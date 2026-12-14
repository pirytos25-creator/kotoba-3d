import { describe, expect, it } from 'vitest';
import { BASE_SITUATIONAL } from '../../src/content/base/actions.ts';
import { BASE_PROPERTIES } from '../../src/content/base/properties.ts';
import { romajiToKana } from '../../src/language/romaji.ts';
import { inflect } from '../../src/learning/builders-word.ts';
import { SAFE_PARTICLE_DISTRACTORS } from '../../src/learning/tables.ts';
import type { Context, Run } from '../../src/semantics/contract.ts';
import { createSentenceEngine } from '../../src/semantics/engine.ts';
import { countedForm, parseQuantityWord } from '../../src/semantics/structural.ts';
import type { Simulation } from '../../src/sim/simulation.ts';
import { senseOf } from './learning-helpers.ts';
import { lexicon1, lexiconBoth, makeHome, makeTown } from './world.ts';

/** Błędy znalezione w audycie japońskiego (grudzień 2026): każdy ma tu swój przykład, żeby nie wrócił. */

const options = { situational: BASE_SITUATIONAL, properties: BASE_PROPERTIES };
const engine = createSentenceEngine({ lexicon: lexicon1, ...options });
const both = createSentenceEngine({ lexicon: lexiconBoth, ...options });
const ctx: Context = { actor: 'resident', selected: null, focusRoom: null, history: [] };

const inHome = (text: string, e = engine): { run: Run; sim: Simulation } => {
  const { sim } = makeHome();
  const run = e.run(text, sim, ctx);
  sim.settle();
  return { run, sim };
};
const answerOf = (text: string): string | null => {
  const { outcome } = inHome(text).run;
  return outcome.status === 'answered' ? outcome.answer : null;
};
/** Zdanie z błędem i jego poprawna wersja, którą gra ma podać. */
const corrected = (text: string, e = engine): string | null => {
  const parse = e.parse(text, ctx);
  expect(parse.status, text).toBe('language-error');
  return parse.issues[0]?.suggestion ?? null;
};

describe('liczenie', () => {
  it('ludzi, zwierzęta i rzeczy liczy właściwym licznikiem', () => {
    expect(countedForm(1, 'nin')).toBe('hitori');
    expect(countedForm(3, 'nin')).toBe('sannin');
    expect(countedForm(3, 'hiki')).toBe('sanbiki');
    expect(countedForm(2, 'tsu')).toBe('futatsu');
    expect(answerOf('Hito wa nannin imasu ka.')).toBe('Hito wa hitori imasu.');
    expect(answerOf('Neko wa nanbiki imasu ka.')).toBe('Neko wa ippiki imasu.');
    expect(answerOf('Doa wa ikutsu arimasu ka.')).toBe('Doa wa itsutsu arimasu.');
  });

  it('brak to „imasen” albo „arimasen”, a nie puste miejsce po liczbie', () => {
    expect(answerOf('Inu wa ikutsu imasu ka.')).toBe('Inu wa imasen.');
  });

  it('liczba osób w zdaniu jest sprawdzana także wtedy, gdy licznik jest hasłem Tomu II', () => {
    expect(inHome('Hito ga hitori imasu.', both).run.outcome.status).toBe('true');
    expect(inHome('Hito ga futari imasu.', both).run.outcome.status).toBe('false');
    expect(inHome('Hito ga sannin imasu.', both).run.outcome.status).toBe('false');
  });

  it('poprawia zły licznik i źle zrośniętą formę', () => {
    expect(corrected('Neko ga hitotsu imasu.')).toBe('neko ga ippiki imasu');
    expect(corrected('Hon ga san arimasu.')).toBe('hon ga mittsu arimasu');
    expect(corrected('Neko ga ichihiki imasu.')).toBe('ippiki');
    expect(corrected('Ima yonji desu.')).toBe('yoji');
    for (const good of ['Ima yoji desu.', 'Ima kuji desu.', 'Hon ga sansatsu arimasu.'])
      expect(engine.parse(good, ctx).status, good).toBe('ok');
  });

  it('zwykłych słów nie bierze za liczebniki', () => {
    for (const word of ['niku', 'kutsu', 'ichigo', 'zenzen', 'gozen']) expect(parseQuantityWord(word), word).toBeNull();
    expect(parseQuantityWord('nijuugo')).toMatchObject({ value: 25 });
    expect(parseQuantityWord('sanbyaku')).toMatchObject({ value: 300 });
    expect(parseQuantityWord('sannin')).toMatchObject({ value: 3, counter: 'nin' });
  });
});

describe('partykuły', () => {
  it.each([
    ['Mado ga akete kudasai.', 'mado wo akete kudasai'],
    ['Tomodachi wo hanashite kudasai.', 'tomodachi to hanashite kudasai'],
    ['Tomodachi wo kiite kudasai.', 'tomodachi ni kiite kudasai'],
    ['Isu de suwatte kudasai.', 'isu ni suwatte kudasai'],
    ['Michi ni aruite kudasai.', 'michi wo aruite kudasai'],
    ['Ohashi ni gohan wo tabete kudasai.', 'ohashi de gohan wo tabete kudasai'],
    ['Daidokoro ni hon wo yonde kudasai.', 'daidokoro de hon wo yonde kudasai'],
    ['Ashita ni ikimasu.', 'ashita ikimasu'],
    ['Kirei hana desu.', 'kirei na hana'],
  ])('„%s” poprawia na „%s”', (wrong, right) => {
    expect(corrected(wrong)).toBe(right);
  });

  it.each([
    ['Mado wo akimasu.', 'mado ga akimasu'],
    ['Nihon de sunde imasu.', 'nihon ni sunde imasu'],
    ['Kuruma wo notte kudasai.', 'kuruma ni notte kudasai'],
  ])('z Tomem II „%s” poprawia na „%s”', (wrong, right) => {
    expect(corrected(wrong, both)).toBe(right);
  });

  it('poprawnych zdań nie nazywa błędem', () => {
    for (const good of [
      'Umi wo oyoide kudasai.',
      'Iie, chigaimasu.',
      'Sakana ga imasu.',
      'Sakana ga arimasu.',
      'Neko wa nanbiki imasu ka.',
      'Daidokoro made itte kudasai.',
      'Mado wo akete kuremasen ka.',
    ])
      expect(engine.parse(good, ctx).status, good).toBe('ok');
    for (const good of [
      'Hai, sou desu.',
      'Atama ga itai desu.',
      'Tomodachi ni atte kudasai.',
      'Nooto ni kaite kudasai.',
    ])
      expect(both.parse(good, ctx).status, good).toBe('ok');
    expect(both.parse('Atama ga itai desu.', ctx).frame?.type).toBe('property');
  });

  it('żadna błędna odpowiedź w zadaniu o partykułach nie jest drugą poprawną', () => {
    // „Gakkou de/ni”, „tomodachi to/ni”, „kara/ni”: pary, które w wielu zdaniach obie są dobre.
    expect(SAFE_PARTICLE_DISTRACTORS.to).not.toContain('ni');
    expect(SAFE_PARTICLE_DISTRACTORS.kara).not.toContain('ni');
    expect(SAFE_PARTICLE_DISTRACTORS.de).not.toContain('ni');
  });
});

describe('wychodzenie', () => {
  it('„X wo dete” wyprowadza z X, a spoza X jest odmową', () => {
    const { run, sim } = inHome('Daidokoro wo dete kudasai.');
    expect(run.outcome.status).toBe('executed');
    expect(sim.entity('resident')?.room).not.toBe('kitchen');
    expect(inHome('Ofuro kara dete kudasai.').run.outcome.status).toBe('not-executable');
  });

  it('gra mówi „wo dete” o pomieszczeniu, a „ni dete” tylko o miejscu pod gołym niebem', () => {
    const home = makeHome().sim;
    expect(engine.describe({ action: 'exit', actor: 'resident' }, home, 'request')?.romaji).toBe(
      'Daidokoro wo dete kudasai.',
    );
    expect(engine.describe({ action: 'exit', actor: 'resident', room: 'bath' }, home, 'request')).toBeNull();
    const town = makeTown().sim;
    expect(engine.describe({ action: 'exit', actor: 'resident', room: 'garden' }, town, 'request')?.romaji).toBe(
      'Niwa ni dete kudasai.',
    );
  });

  it('„ie wo dete” i „ie ni haitte” prowadzą przez próg domu', () => {
    const out = inHome('Ie wo dete kudasai.').run.outcome;
    expect(out.status === 'executed' && out.requests[0]).toMatchObject({ action: 'exit', target: 'door-entrance' });
    const { sim } = makeTown();
    const into = engine.run('Ie ni haitte kudasai.', sim, ctx).outcome;
    expect(into.status === 'executed' && into.requests[0]).toMatchObject({ action: 'enter', target: 'house' });
  });
});

describe('odpowiedzi i opisy', () => {
  it('na pytanie o cechę odpowiada cechą', () => {
    expect(answerOf('Neko wa kawaii desu ka.')).toBe('Hai, kawaii desu.');
    expect(answerOf('Reizouko wa chiisai desu ka.')).toBe('Iie, chiisakunai desu.');
  });

  it('osoby się pyta, a nie „słucha jak radia”; w zeszycie się pisze „ni”', () => {
    const { sim } = makeHome(true);
    const romaji = (request: Parameters<typeof engine.describe>[0], e = engine) =>
      e.describe(request, sim, 'request')?.romaji;
    expect(romaji({ action: 'listen', actor: 'resident', target: 'friend' })).toMatch(/ ni kiite kudasai\.$/);
    expect(romaji({ action: 'talk', actor: 'resident', object: 'friend' })).toMatch(/ to hanashite kudasai\.$/);
    expect(romaji({ action: 'write', actor: 'resident', object: 'notebook' }, both)).toBe('Nooto ni kaite kudasai.');
  });

  it('niemowlę jest żywe: „akachan ga imasu”', () => {
    const { sim } = makeTown();
    expect(engine.run('Akachan ga imasu.', sim, ctx).outcome.status).toBe('true');
    expect(engine.run('Akachan ga arimasu.', sim, ctx).outcome.status).toBe('language-error');
  });
});

describe('odmiana', () => {
  it('o tym, co dzieje się samo, nie pyta „mogę” ani „chcę”', () => {
    const verb = (romaji: string) => senseOf(lexiconBoth, romaji);
    for (const alone of ['aru', 'aku', 'furu', 'saku']) {
      expect(inflect(verb(alone), 'potential'), alone).toBeNull();
      expect(inflect(verb(alone), 'tai'), alone).toBeNull();
      expect(inflect(verb(alone), 'masu'), alone).not.toBeNull();
    }
    expect(inflect(verb('wakaru'), 'potential')).toBeNull();
    expect(inflect(verb('taberu'), 'potential')).toBe('taberareru');
  });
});

describe('lektor', () => {
  it('„ti” i „di” w zapożyczeniach to ティ i ディ, nie チ i ヂ', () => {
    expect(romajiToKana('paatii')).not.toContain('ち');
    expect(romajiToKana('paatii')).toContain('てぃ');
  });
});
