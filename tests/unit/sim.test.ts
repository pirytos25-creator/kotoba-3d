import { describe, expect, it } from 'vitest';
import { BASE_ACTIONS } from '../../src/content/base/actions.ts';
import { HOME_ARCHETYPES, HOME_SCENE } from '../../src/content/base/home.ts';
import { BASE_PLACES } from '../../src/content/base/places.ts';
import { DLC_NAMES } from '../../src/content/dlc/names.ts';
import { expectedForms } from '../../src/content/ref.ts';
import { buildCurriculum } from '../../src/data/curriculum.ts';
import { buildLexicon } from '../../src/lexicon/lexicon.ts';
import { createEventBus, type KotobaEvent } from '../../src/sim/events.ts';
import { Simulation } from '../../src/sim/simulation.ts';
import { tom1, tom2 } from './data.ts';

function home() {
  const bus = createEventBus();
  const events: KotobaEvent[] = [];
  bus.onAny((e) => events.push(e));
  const sim = new Simulation({ scene: HOME_SCENE, archetypes: HOME_ARCHETYPES, actions: BASE_ACTIONS, bus });
  return { sim, events };
}

describe('treść świata a słownik autora', () => {
  const lexicon = buildLexicon(buildCurriculum([tom1, tom2]));
  it('każde odwołanie wskazuje hasło o spodziewanym zapisie', () => {
    const wrong = [...expectedForms()].filter(([id, romaji]) => !lexicon.get(id)?.forms.includes(romaji));
    expect(wrong).toEqual([]);
  });
  it('świat podstawowy nie odwołuje się do Tomu II', () => {
    const kinds = BASE_PLACES.flatMap((p) => p.archetypes).flatMap((a) => [a.noun, ...(a.alsoNouns ?? [])]);
    const rooms = BASE_PLACES.flatMap((p) => [
      p.scene.noun ?? null,
      ...p.scene.rooms.flatMap((r) => [r.noun, ...(r.alsoNouns ?? [])]),
    ]);
    const verbs = BASE_ACTIONS.flatMap((a) => a.verbs);
    expect([...kinds, ...rooms, ...verbs].filter((id) => id?.startsWith('t2-'))).toEqual([]);
  });
  it('czasownik czynności jest czasownikiem w dokumencie', () => {
    const notVerbs = BASE_ACTIONS.flatMap((a) => a.verbs).filter((id) => !lexicon.get(id)?.verbGroup);
    expect(notVerbs).toEqual([]);
  });
});

describe('mieszkanie', () => {
  it('buduje się w całości i każda rzecz ma wzorzec oraz pokój', () => {
    const { sim } = home();
    expect(sim.entities().length).toBeGreaterThan(110);
    for (const e of sim.entities()) expect(sim.room(e.room), e.id).not.toBeNull();
  });

  it('rzeczy na blacie nie leżą jedna w drugiej', () => {
    const { sim } = home();
    const onTable = sim.entities().filter((e) => e.anchor?.host === 'table');
    for (const a of onTable)
      for (const b of onTable)
        if (a.id < b.id)
          expect(Math.hypot(a.pos[0] - b.pos[0], a.pos[2] - b.pos[2]), `${a.id}/${b.id}`).toBeGreaterThan(0.08);
  });

  it('otwarcie okna zmienia stan dopiero po dojściu postaci', () => {
    const { sim, events } = home();
    const result = sim.request({ action: 'open', actor: 'resident', object: 'window-kitchen' });
    expect(result).toMatchObject({ ok: true, outcome: 'started' });
    expect(sim.entity('window-kitchen')?.state.open).toBe(false);
    sim.settle();
    expect(sim.entity('window-kitchen')?.state.open).toBe(true);
    expect(events.map((e) => e.type)).toEqual(
      expect.arrayContaining(['ActionStarted', 'ObjectStateChanged', 'ActionCompleted']),
    );
    expect(sim.request({ action: 'open', actor: 'resident', object: 'window-kitchen' })).toMatchObject({
      outcome: 'already',
    });
  });

  it('mleko w zamkniętej lodówce jest nieosiągalne, a po otwarciu da się je wypić', () => {
    const { sim } = home();
    const closed = sim.request({ action: 'drink', actor: 'resident', object: 'milk' });
    expect(closed).toMatchObject({ ok: false, failure: { code: 'closed-inside', container: 'fridge' } });
    sim.request({ action: 'open', actor: 'resident', object: 'fridge' });
    sim.settle();
    expect(sim.request({ action: 'drink', actor: 'resident', object: 'milk' })).toMatchObject({ ok: true });
    sim.settle();
    expect(sim.entity('milk')?.state.amount).toBe(0);
    expect(sim.request({ action: 'drink', actor: 'resident', object: 'milk' })).toMatchObject({ ok: false });
  });

  it('zjedzone jabłko znika, a cofnięcie je przywraca', () => {
    const { sim } = home();
    sim.request({ action: 'eat', actor: 'resident', object: 'apple' });
    sim.settle();
    expect(sim.entity('apple')).toBeNull();
    expect(sim.undo()).toBe(true);
    expect(sim.entity('apple')?.state.amount).toBe(1);
  });

  it('nie pozwala zjeść lampy ani surowej mąki', () => {
    const { sim } = home();
    expect(sim.request({ action: 'eat', actor: 'resident', object: 'lamp-floor' })).toMatchObject({
      ok: false,
      failure: { code: 'wrong-object' },
    });
    sim.request({ action: 'open', actor: 'resident', object: 'fridge' });
    expect(sim.request({ action: 'eat', actor: 'resident', object: 'flour' })).toMatchObject({ ok: false });
  });

  it('postać przechodzi przez drzwi, otwiera je i trafia do innego pokoju', () => {
    const { sim } = home();
    sim.request({ action: 'sleep', actor: 'resident' });
    sim.settle();
    const resident = sim.entity('resident')!;
    expect(resident.room).toBe('bedroom');
    expect(resident.state.posture).toBe('lie');
    expect(sim.entity('door-bedroom')?.state.open).toBe(true);
    sim.request({ action: 'get-up', actor: 'resident' });
    sim.settle();
    expect(resident.state.posture).not.toBe('lie');
  });

  it('dawanie przenosi rzecz do rąk drugiej postaci', () => {
    const { sim } = home();
    sim.request({ action: 'give', actor: 'resident', object: 'book', target: 'friend' });
    sim.settle();
    expect(sim.entity('friend')?.state.holding).toBe('book');
    expect(sim.entity('book')?.anchor).toEqual({ relation: 'held', host: 'friend' });
  });

  it('sprzątanie usuwa śmieci z pokoju, a drugi raz nie ma już czego sprzątać', () => {
    const { sim } = home();
    expect(sim.named('t1-w0190').length).toBe(2);
    sim.request({ action: 'tidy', actor: 'friend', room: 'living' });
    sim.settle();
    expect(sim.named('t1-w0190').length).toBe(0);
    expect(sim.request({ action: 'tidy', actor: 'friend', room: 'living' })).toMatchObject({ outcome: 'already' });
  });

  it('kolejka wykonuje czynności po kolei', () => {
    const { sim, events } = home();
    sim.request({ action: 'open', actor: 'resident', object: 'window-kitchen' }, { queue: true });
    sim.request({ action: 'drink', actor: 'resident', object: 'water' }, { queue: true });
    sim.request({ action: 'read', actor: 'resident', object: 'book' }, { queue: true });
    sim.settle();
    const done = events.filter((e) => e.type === 'ActionCompleted').map((e) => e.request.action);
    expect(done).toEqual(['open', 'drink', 'read']);
    expect(sim.entity('resident')?.state.doing).toBe('read');
  });

  it('przywrócenie sceny cofa wszystkie zmiany, a zapis i odczyt zachowują stan', () => {
    const { sim } = home();
    sim.request({ action: 'turn-on', actor: 'resident', object: 'tv' });
    sim.settle();
    const saved = sim.snapshot();
    const again = new Simulation({
      scene: HOME_SCENE,
      archetypes: HOME_ARCHETYPES,
      actions: BASE_ACTIONS,
      bus: createEventBus(),
      saved,
    });
    expect(again.entity('tv')?.state.on).toBe(true);
    sim.reset();
    expect(sim.entity('tv')?.state.on).toBe(false);
  });

  it('przeniesienie ręką gracza odkłada rzecz na blat i daje się cofnąć', () => {
    const { sim } = home();
    expect(sim.move('book', { on: 'table' })).toBeNull();
    expect(sim.entity('book')?.anchor).toEqual({ relation: 'on', host: 'table' });
    expect(sim.entity('book')?.room).toBe('kitchen');
    expect(sim.move('book', { in: 'fridge' })).toMatchObject({ code: 'closed-inside' });
    sim.undo();
    expect(sim.entity('book')?.anchor).toEqual({ relation: 'on', host: 'low-table' });
  });
});

describe('zapis i wczytanie stanu miejsca', () => {
  it('wczytany stan odtwarza zmiany, a nieznane rzeczy pomija', () => {
    const first = home();
    first.sim.setState('window-kitchen', 'open', true);
    const saved = first.sim.snapshot();
    saved.entities['nie-ma-takiej'] = { ...saved.entities['window-kitchen']!, id: 'nie-ma-takiej' };
    const second = home();
    expect(second.sim.entity('window-kitchen')?.state.open).toBe(false);
    expect(second.sim.restore(saved)).toBe(true);
    expect(second.sim.entity('window-kitchen')?.state.open).toBe(true);
    expect(second.sim.entity('nie-ma-takiej')).toBeNull();
    expect(second.sim.canUndo()).toBe(false);
  });
  it('zapis innego miejsca jest odrzucany', () => {
    const { sim } = home();
    expect(sim.restore({ ...sim.snapshot(), scene: 'inne' })).toBe(false);
  });
});

describe('nazwy z rozszerzenia', () => {
  const lexicon2 = buildLexicon(buildCurriculum([tom1, tom2]));
  it('każda nazwa z rozszerzenia jest hasłem Tomu II i trafia na istniejącą rzecz albo pokój', () => {
    const problems: string[] = [];
    for (const [placeId, extra] of Object.entries(DLC_NAMES)) {
      const place = BASE_PLACES.find((p) => p.id === placeId);
      if (!place) {
        problems.push(`nieznane miejsce ${placeId}`);
        continue;
      }
      for (const [key, ids] of Object.entries(extra.kinds ?? {})) {
        if (!place.archetypes.some((kind) => kind.key === key)) problems.push(`${placeId}: nie ma wzorca ${key}`);
        for (const id of ids) if (lexicon2.get(id)?.volume !== 2) problems.push(`${id} nie jest hasłem Tomu II`);
      }
      for (const [room, ids] of Object.entries(extra.rooms ?? {})) {
        if (!place.scene.rooms.some((r) => r.id === room)) problems.push(`${placeId}: nie ma pokoju ${room}`);
        for (const id of ids) if (lexicon2.get(id)?.volume !== 2) problems.push(`${id} nie jest hasłem Tomu II`);
      }
    }
    expect(problems).toEqual([]);
  });
  it('bez rozszerzenia kanapa jest tłem, z rozszerzeniem ma słowo, a po wyłączeniu znowu go nie ma', () => {
    const { sim } = home();
    const sofa = sim.entities().find((e) => e.kind === 'sofa')!;
    expect(sim.nouns(sofa)).toEqual([]);
    sim.setState(sofa.id, 'clean', false);
    sim.setExtraNames(DLC_NAMES.home);
    expect(sim.nouns(sim.entity(sofa.id)!)).toEqual(['t2-w0402']);
    expect(sim.roomsNamed('t2-w0398').map((r) => r.id)).toEqual(['hall']);
    // Zmiana nazw nie rusza stanu świata.
    expect(sim.entity(sofa.id)?.state.clean).toBe(false);
    sim.setExtraNames();
    expect(sim.nouns(sim.entity(sofa.id)!)).toEqual([]);
    expect(sim.roomsNamed('t2-w0398')).toEqual([]);
  });
});
