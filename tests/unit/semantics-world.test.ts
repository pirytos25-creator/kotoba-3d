import { describe, expect, it } from 'vitest';
import { BASE_SITUATIONAL } from '../../src/content/base/actions.ts';
import { BASE_PROPERTIES } from '../../src/content/base/properties.ts';
import { buildLexicon } from '../../src/lexicon/lexicon.ts';
import type { Context, DescribeForm, Run } from '../../src/semantics/contract.ts';
import { createSentenceEngine } from '../../src/semantics/engine.ts';
import type { Simulation } from '../../src/sim/simulation.ts';
import type { ActionRequest } from '../../src/sim/types.ts';
import { curriculum1, curriculumBoth, lexicon1, lexiconBoth, makeHome } from './world.ts';

/** Silnik złożony dokładnie tak, jak składa go aplikacja. */
const engine = createSentenceEngine({ lexicon: lexicon1, situational: BASE_SITUATIONAL, properties: BASE_PROPERTIES });
const engineBoth = createSentenceEngine({
  lexicon: lexiconBoth,
  situational: BASE_SITUATIONAL,
  properties: BASE_PROPERTIES,
});

const ctx = (over: Partial<Context> = {}): Context => ({
  actor: 'resident',
  selected: null,
  focusRoom: null,
  history: [],
  ...over,
});
const requests = (run: Run): ActionRequest[] =>
  run.outcome.status === 'executed' || run.outcome.status === 'already' ? run.outcome.requests : [];
const core = (r: ActionRequest | undefined) => ({
  action: r?.action,
  object: r?.object,
  target: r?.target,
  room: r?.room,
});

/** Każda prośba, jaką da się złożyć z czynności i rzeczy mieszkania, niezależnie od tego, czy świat ją przyjmie. */
function candidates(sim: Simulation, actor: string): ActionRequest[] {
  const out: ActionRequest[] = [];
  const other = sim.actors().find((a) => a.id !== actor);
  const things = sim.entities().filter((e) => e.id !== actor);
  for (const spec of sim.actionList()) {
    const base = { action: spec.key, actor };
    const alone = !spec.object || spec.object.optional === true;
    const target = spec.target;
    if (spec.object) {
      for (const thing of things) {
        if (!spec.object.traits.some((t) => sim.has(thing, t))) continue;
        if (target?.kind === 'actor' && other && other.id !== thing.id)
          out.push({ ...base, object: thing.id, target: other.id });
        if (!target || target.optional === true) out.push({ ...base, object: thing.id });
      }
    }
    if (!alone) continue;
    if (target?.kind === 'room') for (const room of sim.roomList()) out.push({ ...base, room: room.id });
    if (target?.kind === 'entity')
      for (const thing of things)
        if (target.traits?.some((t) => sim.has(thing, t))) out.push({ ...base, target: thing.id });
    if (!target || target.optional === true) out.push(base);
  }
  return out;
}

describe('świat → język → świat', () => {
  it('opis każdej możliwej czynności wraca do tej samej czynności, rzeczy i celu', () => {
    const { sim } = makeHome();
    const start = sim.snapshot();
    let possible = 0;
    let described = 0;
    const wordless = new Set<string>();
    const broken: string[] = [];
    for (const actor of ['resident', 'friend']) {
      // Mieszkaniec przechodzi wszystko; drugiej postaci wystarcza po jednej prośbie z każdej czynności.
      const seen = new Set<string>();
      for (const candidate of candidates(sim, actor)) {
        if (actor !== 'resident' && seen.has(candidate.action)) continue;
        const result = sim.request(candidate);
        if (!result.ok) continue;
        sim.restore(start);
        seen.add(candidate.action);
        possible++;
        const description = engine.describe(candidate, sim, 'request');
        if (!description) {
          wordless.add(`${candidate.action}:${candidate.object ?? candidate.target ?? candidate.room ?? ''}`);
          continue;
        }
        described++;
        const selected = candidate.object ?? candidate.target ?? null;
        const run = engine.run(description.romaji, sim, ctx({ actor, selected }), { dryRun: true });
        const got = core(requests(run)[0]);
        const want = core(result.request);
        if (JSON.stringify(got) !== JSON.stringify(want))
          broken.push(
            `${description.romaji} → ${run.outcome.status} ${JSON.stringify(got)}, a miało być ${JSON.stringify(want)}`,
          );
      }
    }
    expect(broken).toEqual([]);
    expect(sim.snapshot()).toEqual(start);
    // Mieszkanie ma ponad tysiąc możliwych próśb; bez zdania zostają tylko rzeczy i pokoje bez słowa w Tomie I.
    expect(possible).toBeGreaterThan(900);
    expect(described).toBeGreaterThan(850);
    expect(wordless.size).toBeLessThan(80);
  }, 120_000);

  it('rzecz o jedynej nazwie wraca bez zaznaczania jej w scenie', () => {
    const { sim } = makeHome();
    for (const request of [
      { action: 'open', actor: 'resident', object: 'fridge' },
      { action: 'turn-on', actor: 'resident', object: 'tv' },
      { action: 'go', actor: 'resident', room: 'bedroom' },
      { action: 'give', actor: 'resident', object: 'glass', target: 'friend' },
    ] satisfies ActionRequest[]) {
      const description = engine.describe(request, sim, 'request');
      expect(description, request.action).not.toBeNull();
      const run = engine.run(description!.romaji, sim, ctx(), { dryRun: true });
      expect(core(requests(run)[0]), description!.romaji).toMatchObject(
        JSON.parse(JSON.stringify(core(request))) as object,
      );
    }
  });

  it('opisuje tę samą czynność w każdej formie i sam rozumie własne zdanie', () => {
    const { sim } = makeHome();
    const request: ActionRequest = { action: 'open', actor: 'resident', object: 'window-kitchen' };
    const expected: Record<DescribeForm, [string, string]> = {
      request: ['Mado wo akete kudasai.', 'request'],
      nonpast: ['Hito wa mado wo akemasu.', 'plain'],
      progressive: ['Hito wa mado wo akete imasu.', 'plain'],
      past: ['Hito wa mado wo akemashita.', 'plain'],
      negative: ['Hito wa mado wo akemasen.', 'plain'],
      desire: ['Hito wa mado wo aketai desu.', 'desire'],
    };
    for (const form of Object.keys(expected) as DescribeForm[]) {
      const description = engine.describe(request, sim, form);
      expect(description?.romaji, form).toBe(expected[form][0]);
      expect(description?.frame.modality, form).toBe(expected[form][1]);
      expect(description?.frame.roles.object?.sense).toBe('t1-w0158');
      expect(description?.tokens.every((t) => t.sense === null || t.sense.startsWith('t1-'))).toBe(true);
      expect(engine.parse(description!.romaji, ctx()).status).toBe('ok');
    }
    expect(engine.describe(request, sim, 'past')?.frame.tense).toBe('past');
    expect(engine.describe(request, sim, 'negative')?.frame.polarity).toBe('negative');
    expect(engine.describe(request, sim, 'progressive')?.frame.aspect).toBe('progressive');
  });

  it('nie układa zdania, gdy w aktywnym tomie brakuje słowa', () => {
    const { sim } = makeHome();
    expect(engine.describe({ action: 'nie-ma-takiej', actor: 'resident' }, sim, 'request')).toBeNull();
    expect(
      engine.describe({ action: 'open', actor: 'resident', object: 'nie-ma-takiej-rzeczy' }, sim, 'request'),
    ).toBeNull();
  });

  it('opis stanu zaczyna od miejsca rzeczy i zgadza się ze światem', () => {
    const { sim } = makeHome();
    const book = engine.describeState('book', sim);
    expect(book.length).toBeGreaterThan(0);
    expect(book[0]?.frame.type).toBe('existence');
    expect(book[0]?.romaji.toLowerCase()).toContain('hon wa');
    expect(book[0]?.romaji.toLowerCase()).toContain('no ue ni arimasu');
    for (const id of ['book', 'cat', 'fridge', 'window-kitchen', 'milk', 'friend']) {
      for (const description of engine.describeState(id, sim)) {
        const run = engine.run(description.romaji, sim, ctx({ selected: id }), { dryRun: true });
        expect(run.parse.status, description.romaji).toBe('ok');
        // Opis stanu to zdanie o świecie: świat je potwierdza albo nie umie sprawdzić, nigdy mu nie przeczy.
        expect(['true', 'understood'], description.romaji).toContain(run.outcome.status);
        if (description.frame.type === 'existence') expect(run.outcome.status, description.romaji).toBe('true');
      }
    }
    expect(engine.describeState('cat', sim)[0]?.romaji.toLowerCase()).toContain('imasu');
    expect(engine.describeState('nie-ma', sim)).toEqual([]);
  });

  it('opis stanu idzie za rzeczą po jej przeniesieniu', () => {
    const { sim } = makeHome();
    const before = engine.describeState('glass', sim).find((d) => d.frame.type === 'existence')?.romaji;
    expect(before).toBe('Koppu wa teburu no ue ni arimasu.');
    expect(sim.move('glass', { on: 'bed' })).toBeNull();
    const after = engine.describeState('glass', sim).find((d) => d.frame.type === 'existence');
    expect(after?.romaji).toBe('Koppu wa beddo no ue ni arimasu.');
    // Zdanie o nowym miejscu zgadza się ze światem, a zdanie o starym już nie.
    const now = engine.run(after!.romaji, sim, ctx({ selected: 'glass' }), { dryRun: true });
    expect(now.outcome.status).toBe('true');
    const then = engine.run(before!, sim, ctx({ selected: 'glass' }), { dryRun: true });
    expect(then.outcome.status).toBe('false');
  });

  it('podpowiada różne zdania, które da się teraz wykonać', () => {
    const { sim } = makeHome();
    const start = sim.snapshot();
    const hints = engine.suggest(sim, ctx(), 12);
    expect(hints).toHaveLength(12);
    expect(new Set(hints.map((h) => h.romaji)).size).toBe(12);
    expect(new Set(hints.map((h) => h.frame.predicate?.sense)).size).toBeGreaterThanOrEqual(8);
    for (const hint of hints) {
      const run = engine.run(hint.romaji, sim, ctx(), { dryRun: true });
      expect(run.outcome.status, hint.romaji).toBe('executed');
    }
    expect(sim.snapshot()).toEqual(start);
    expect(engine.suggest(sim, ctx(), 0)).toEqual([]);
    expect(engine.suggest(sim, ctx(), 3)).toHaveLength(3);
  });
});

describe('zdania autora', () => {
  it('żadne ze 110 zdań Tomu I nie jest dla silnika błędem językowym', () => {
    const { sim } = makeHome();
    const start = sim.snapshot();
    expect(curriculum1.sentences).toHaveLength(110);
    const count = { ok: 0, unsupported: 0, 'language-error': 0 };
    const errors: string[] = [];
    for (const sentence of curriculum1.sentences) {
      const run = engine.run(sentence.romaji, sim, ctx(), { dryRun: true });
      count[run.parse.status]++;
      if (run.parse.status === 'language-error') errors.push(`${sentence.id} ${sentence.romaji}: ${run.feedback}`);
      expect(run.feedback.length, sentence.romaji).toBeGreaterThan(0);
      expect(
        run.parse.tokens.every((t) => t.sense === null || t.sense.startsWith('t1-')),
        sentence.romaji,
      ).toBe(true);
      expect(
        run.graded.every((id) => id.startsWith('t1-')),
        sentence.romaji,
      ).toBe(true);
    }
    expect(errors).toEqual([]);
    expect(count.ok).toBeGreaterThanOrEqual(106);
    expect(sim.snapshot()).toEqual(start);
  });

  it('zdania Tomu II nie wywracają silnika i każde dostaje odpowiedź', () => {
    const { sim } = makeHome();
    const tom2 = curriculumBoth.sentences.filter((s) => s.id.startsWith('t2-'));
    expect(tom2).toHaveLength(322);
    let ok = 0;
    for (const sentence of tom2) {
      const run = engineBoth.run(sentence.romaji, sim, ctx(), { dryRun: true });
      if (run.parse.status === 'ok') ok++;
      expect(run.feedback.length, sentence.romaji).toBeGreaterThan(0);
    }
    expect(ok).toBeGreaterThanOrEqual(240);
  });
});

describe('słownik bez adnotacji', () => {
  const bare = createSentenceEngine({
    lexicon: buildLexicon(curriculum1),
    situational: BASE_SITUATIONAL,
    properties: BASE_PROPERTIES,
  });

  it('wykonuje podstawowe zdania na samym słowniku z tomu', () => {
    const { sim } = makeHome();
    const open = bare.run('Mado wo akete kudasai.', sim, ctx(), { dryRun: true });
    expect(core(requests(open)[0])).toMatchObject({ action: 'open', object: 'window-kitchen' });
    const go = bare.run('Shinshitsu ni itte kudasai.', sim, ctx(), { dryRun: true });
    expect(core(requests(go)[0])).toMatchObject({ action: 'go', room: 'bedroom' });
    const cat = bare.run('Neko wa doko ni imasu ka?', sim, ctx(), { dryRun: true });
    expect(cat.outcome.status).toBe('answered');
    expect(bare.run('Mado wo akeru kudasai.', sim, ctx(), { dryRun: true }).parse.status).toBe('language-error');
    expect(bare.describe({ action: 'open', actor: 'resident', object: 'fridge' }, sim, 'request')?.romaji).toBe(
      'Reizouko wo akete kudasai.',
    );
  });

  it('nie uznaje zdań autora za błędne', () => {
    const { sim } = makeHome();
    const errors = curriculum1.sentences
      .map((s) => ({ s, run: bare.run(s.romaji, sim, ctx(), { dryRun: true }) }))
      .filter((r) => r.run.parse.status === 'language-error')
      .map((r) => `${r.s.id} ${r.s.romaji}: ${r.run.feedback}`);
    expect(errors).toEqual([]);
  });
});
