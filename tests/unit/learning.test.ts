import fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadCurriculum } from '../../src/data/curriculum.ts';
import { createReviewScheduler, type Grade, type ReviewScheduler } from '../../src/learning/scheduler.ts';
import { parseSave, readSave, SAVE_KEY, serializeSave, writeSave, type Save } from '../../src/storage/save.ts';
import type { Memory } from '../../src/learning/contract.ts';
import { manualRate, recordAnswer } from '../../src/learning/memory.ts';
import { BASE_ACTIONS } from '../../src/content/base/actions.ts';
import { HOME_ARCHETYPES, HOME_SCENE } from '../../src/content/base/home.ts';
import { createEventBus } from '../../src/sim/events.ts';
import { Simulation } from '../../src/sim/simulation.ts';
import { pickJapaneseVoice } from '../../src/speech/speech.ts';
import { volumeSchema } from '../../src/data/schema.ts';
import { tom1 } from './data.ts';

const NOW = new Date('2026-01-01T12:00:00Z');
const DAY = 86_400_000;

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, v),
  };
}

describe('izolacja Tomu I i Tomu II', () => {
  it('plik tomu z cudzym albo powtórzonym identyfikatorem jest odrzucany', () => {
    const [first, ...rest] = tom1.entries;
    if (!first) throw new Error('pusty tom');
    const withFirst = (id: string) => ({ ...tom1, entries: [{ ...first, id }, ...rest] });
    expect(volumeSchema.safeParse(withFirst('t2-w0001')).success).toBe(false);
    expect(volumeSchema.safeParse(withFirst('t1-w0002')).success).toBe(false);
  });

  it('program nauki z samym Tomem I nie zawiera ani jednego rekordu Tomu II', async () => {
    const onlyTom1 = await loadCurriculum([1]);
    expect(onlyTom1.entries).toHaveLength(612);
    expect([...onlyTom1.entries, ...onlyTom1.sentences].every((x) => x.volume === 1 && x.id.startsWith('t1-'))).toBe(
      true,
    );
  });
});

describe('powtórki FSRS', () => {
  let scheduler: ReviewScheduler;
  beforeAll(async () => {
    scheduler = await createReviewScheduler();
  });

  it('lepsza ocena daje późniejszy termin', () => {
    const due = scheduler.previewDue(scheduler.create('t1-w0031', NOW), NOW);
    expect(due.again < due.hard && due.hard < due.good && due.good < due.easy).toBe(true);
  });

  it('kolejne dobre odpowiedzi wydłużają odstępy, a błąd je skraca', () => {
    let card = scheduler.create('t1-w0031', NOW);
    const gaps: number[] = [];
    for (let i = 0, now = NOW; i < 5; i++, now = card.dueAt) {
      card = scheduler.review(card, 'good', now);
      gaps.push((card.dueAt.getTime() - now.getTime()) / DAY);
    }
    expect(gaps).toEqual([...gaps].sort((a, b) => a - b));
    const failed = scheduler.review(card, 'again', card.dueAt);
    expect((failed.dueAt.getTime() - card.dueAt.getTime()) / DAY).toBeLessThan(gaps.at(-1) ?? 0);
  });

  it('termin nigdy nie wypada przed powtórką', () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.constantFrom<Grade>('again', 'hard', 'good', 'easy'), fc.integer({ min: 0, max: 200 })), {
          minLength: 1,
          maxLength: 12,
        }),
        (history) => {
          let card = scheduler.create('x', NOW);
          let now = NOW;
          for (const [grade, days] of history) {
            now = new Date(now.getTime() + days * DAY);
            card = scheduler.review(card, grade, now);
            expect(card.dueAt.getTime()).toBeGreaterThanOrEqual(now.getTime());
          }
        },
      ),
    );
  });
});

describe('trwałość zapisu', () => {
  const blank = (memory: Memory = {}, worlds: Save['worlds'] = {}): Save => ({
    version: 2,
    savedAt: NOW.toISOString(),
    volumes: [1],
    place: 'home',
    settings: { motion: 'reduced', minutes: 5 },
    worlds,
    memory,
  });

  it('po zapisie i odczycie FSRS liczy dalej identycznie, a świat i ustawienia wracają bez zmian', async () => {
    const scheduler = await createReviewScheduler();
    const memory = recordAnswer(
      {},
      {
        sense: 't1-w0031',
        mechanic: 'open-recall',
        skill: 'recall',
        verdict: { correct: true, quality: 'exact', mistakenFor: null },
        hint: 0,
        context: 'home',
        evidence: 'retrieval',
      },
      NOW,
      scheduler,
    );
    const bus = createEventBus();
    const sim = new Simulation({ scene: HOME_SCENE, archetypes: HOME_ARCHETYPES, actions: BASE_ACTIONS, bus });
    sim.setState('window-kitchen', 'open', true);
    const save = blank(memory, { home: sim.snapshot() });
    const storage = memoryStorage();
    writeSave(storage, save);
    const loaded = readSave(storage, NOW);
    if (loaded.kind !== 'ok') throw new Error(loaded.kind);
    expect(loaded.migratedFrom).toBeNull();
    expect(loaded.save.settings).toEqual(save.settings);
    expect(loaded.save.worlds.home?.entities['window-kitchen']?.state.open).toBe(true);
    const card = memory['t1-w0031']?.card;
    const restored = loaded.save.memory['t1-w0031']?.card;
    if (!card || !restored) throw new Error('brak karty');
    expect(scheduler.review(restored, 'good', card.dueAt)).toEqual(scheduler.review(card, 'good', card.dueAt));
    // Zapisany świat da się wczytać do nowej symulacji.
    const fresh = new Simulation({ scene: HOME_SCENE, archetypes: HOME_ARCHETYPES, actions: BASE_ACTIONS, bus });
    expect(fresh.restore(loaded.save.worlds.home!)).toBe(true);
    expect(fresh.entity('window-kitchen')?.state.open).toBe(true);
  });

  it('brak zapisu to nie błąd, a uszkodzony zapis trafia do kopii', () => {
    const storage = memoryStorage();
    expect(readSave(storage, NOW)).toEqual({ kind: 'empty' });
    storage.setItem(SAVE_KEY, '{"version":2,');
    expect(readSave(storage, NOW).kind).toBe('damaged');
    expect(storage.getItem(`${SAVE_KEY}.damaged`)).toBe('{"version":2,');
    readSave(storage, NOW);
    storage.setItem(SAVE_KEY, '{drugi');
    readSave(storage, NOW);
    expect([storage.getItem(`${SAVE_KEY}.damaged`), storage.getItem(`${SAVE_KEY}.damaged2`)]).toEqual([
      '{"version":2,',
      '{drugi',
    ]);
    expect(storage.length).toBe(3);
  });

  it('zepsute słowo, miejsce albo ustawienie przepada samo, a reszta zapisu zostaje', async () => {
    const scheduler = await createReviewScheduler();
    const memory = manualRate(manualRate({}, 't1-w0031', 'good', NOW, scheduler), 't1-w0032', 'good', NOW, scheduler);
    const file = JSON.parse(serializeSave(blank(memory))) as {
      memory: { records: Record<string, unknown> };
      worlds: Record<string, unknown>;
      settings: unknown;
    };
    file.memory.records['t1-w0032'] = { sense: 't1-w0032', card: 'zepsuta' };
    file.worlds.town = { scene: 'town', entities: { a: { id: 'a', pos: 'nigdzie' } } };
    file.settings = { motion: 'szybko' };
    const parsed = parseSave(JSON.stringify(file), NOW);
    expect(parsed.complete).toBe(false);
    expect(Object.keys(parsed.save?.memory ?? {})).toEqual(['t1-w0031']);
    expect(parsed.save?.worlds).toEqual({});
    expect(parsed.save?.settings).toEqual({});
    expect(parsed.notes).toHaveLength(3);
  });

  it('zapis wersji 1 jest przenoszony: karty zostają, stara scena próbna znika', async () => {
    const scheduler = await createReviewScheduler();
    const card = scheduler.review(scheduler.create('t1-w0031', NOW), 'good', NOW);
    const storage = memoryStorage();
    const old = { version: 1, volumes: [1], world: { lamp: 'off', door: 'open' }, cards: { 't1-w0031': card } };
    storage.setItem(SAVE_KEY, JSON.stringify(old));
    const loaded = readSave(storage, NOW);
    if (loaded.kind !== 'ok') throw new Error(loaded.kind);
    expect(loaded.migratedFrom).toBe(1);
    expect(loaded.save.worlds).toEqual({});
    const restored = loaded.save.memory['t1-w0031']?.card;
    if (!restored) throw new Error('brak karty');
    expect(scheduler.review(restored, 'good', card.dueAt)).toEqual(scheduler.review(card, 'good', card.dueAt));
    // Po przeniesieniu zapis jest już w nowej wersji i czyta się bez migracji.
    writeSave(storage, loaded.save);
    expect(readSave(storage, NOW)).toMatchObject({ kind: 'ok', migratedFrom: null });
  });

  it('zapis z nowszej wersji gry nie jest ruszany ani nadpisywany domysłami', () => {
    const parsed = parseSave(JSON.stringify({ version: 3, volumes: [1] }), NOW);
    expect(parsed.save).toBeNull();
    expect(parsed.notes[0]).toContain('nowszej wersji');
  });
});

describe('wybór głosu', () => {
  it('bierze lokalny głos japoński, a bez japońskiego żaden', () => {
    const pl = { lang: 'pl-PL', localService: true };
    const online = { lang: 'ja-JP', localService: false };
    const local = { lang: 'ja-JP', localService: true };
    expect(pickJapaneseVoice([pl, online, local])).toBe(local);
    expect(pickJapaneseVoice([pl, online])).toBe(online);
    expect(pickJapaneseVoice([pl])).toBeNull();
  });
});
