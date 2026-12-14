import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BASE_SITUATIONAL } from '../../src/content/base/actions.ts';
import { buildLexicon } from '../../src/lexicon/lexicon.ts';
import type { Context, PropertySpec, Run, SentenceEngine } from '../../src/semantics/contract.ts';
import { createSentenceEngine } from '../../src/semantics/engine.ts';
import type { ActionRequest } from '../../src/sim/types.ts';
import { curriculum1, lexicon1, lexiconBoth, makeHome } from './world.ts';

/** Cechy z Tomu I, które mieszkanie potrafi pokazać: pusty i pełny to stan naczynia. */
const PROPERTIES: PropertySpec[] = [
  { adjective: 't1-w0438', key: 'amount', value: 0 },
  { adjective: 't1-w0439', key: 'amount', value: 1 },
];

const engine = createSentenceEngine({ lexicon: lexicon1, situational: BASE_SITUATIONAL, properties: PROPERTIES });
const engineBoth = createSentenceEngine({
  lexicon: lexiconBoth,
  situational: BASE_SITUATIONAL,
  properties: PROPERTIES,
});

const ctx = (over: Partial<Context> = {}): Context => ({
  actor: 'resident',
  selected: null,
  focusRoom: null,
  history: [],
  ...over,
});

/** Mieszkanie z historią zakończonych czynności, tak jak prowadzi ją aplikacja. */
function home() {
  const world = makeHome();
  const history: Array<{ request: ActionRequest; verb: string | null }> = [];
  world.bus.on('ActionCompleted', (e) => history.push({ request: e.request, verb: e.verb }));
  const say = (
    text: string,
    over: Partial<Context> = {},
    options: { dryRun?: boolean; queue?: boolean } = {},
    e: SentenceEngine = engine,
  ) => e.run(text, world.sim, ctx({ history, ...over }), options);
  return { ...world, history, say };
}

const requests = (run: Run): ActionRequest[] =>
  run.outcome.status === 'executed' || run.outcome.status === 'already' ? run.outcome.requests : [];
const kinds = (run: Run) => run.parse.issues.map((i) => i.kind);

describe('tokeny i morfologia', () => {
  it('rozkłada prośbę na rzeczownik, partykułę, czasownik i słowo prośby', () => {
    const parse = engine.parse('Mado wo akete kudasai.', ctx());
    expect(parse.status).toBe('ok');
    expect(parse.tokens.map((t) => [t.text, t.kind, t.sense, t.role])).toEqual([
      ['mado', 'noun', 't1-w0158', 'object'],
      ['wo', 'particle', 't1-w0546', 'object'],
      ['akete', 'verb', 't1-w0028', 'predicate'],
      ['kudasai', 'auxiliary', 't1-w0533', 'predicate'],
    ]);
    const verb = parse.tokens[2]!;
    expect(verb.dictionary).toBe('akeru');
    expect(verb.form).toBe('prośba (-te kudasai)');
    expect(parse.text.slice(verb.start, verb.end)).toBe('akete');
    expect(parse.frame).toMatchObject({
      type: 'action',
      modality: 'request',
      politeness: 'polite',
      tense: 'nonpast',
      question: false,
    });
    expect(parse.frame?.roles.object?.sense).toBe('t1-w0158');
    expect(parse.polish.toLowerCase()).toContain('otworzyć');
  });

  it('nie zważa na wielkość liter, znaki i podwójne spacje', () => {
    const a = engine.parse('  MADO   wo AKETE kudasai!!  ', ctx());
    expect(a.status).toBe('ok');
    expect(a.tokens.map((t) => t.sense)).toEqual(['t1-w0158', 't1-w0546', 't1-w0028', 't1-w0533']);
    expect(engine.parse('mado o akete kudasai', ctx()).tokens[1]).toMatchObject({
      kind: 'particle',
      sense: 't1-w0546',
    });
  });

  it('hasło wielowyrazowe jest jednym tokenem', () => {
    const cook = engine.parse('ryouri shite kudasai', ctx());
    expect(cook.tokens[0]).toMatchObject({
      text: 'ryouri shite',
      kind: 'verb',
      sense: 't1-w0107',
      dictionary: 'ryouri suru',
    });
    const soup = engine.parse('miso shiru wo tabemasu', ctx());
    expect(soup.tokens[0]).toMatchObject({ text: 'miso shiru', kind: 'noun', sense: 't1-w0205' });
    const study = engine.parse('Mainichi nihongo wo benkyou shimasu.', ctx());
    expect(study.status).toBe('ok');
    expect(study.tokens.find((t) => t.kind === 'verb')).toMatchObject({ text: 'benkyou shimasu', sense: 't1-w0035' });
  });

  it('uznaje różne zapisy tej samej długiej samogłoski, a zgubioną długość nazywa literówką', () => {
    for (const spelling of ['koohii', 'kouhii', 'kōhī', 'Kōhī'])
      expect(engine.parse(`${spelling} wo nomimasu`, ctx()).tokens[0], spelling).toMatchObject({
        sense: 't1-w0226',
        kind: 'noun',
      });
    expect(engine.parse('reizooko wo akete kudasai', ctx()).status).toBe('ok');
    const lost = engine.parse('reizoko wo akete kudasai', ctx());
    expect(lost.status).toBe('language-error');
    expect(lost.issues[0]).toMatchObject({ kind: 'spelling', suggestion: 'reizouko', start: 0, end: 7 });
  });

  it('poprawka pisowni z adnotacji działa obok zapisu autora', () => {
    const corrected = buildLexicon(curriculum1, [
      {
        schemaVersion: 1,
        volume: 1,
        senses: [],
        relations: [],
        corrections: [
          {
            id: 't1-w0166',
            original: 'teburu',
            proposed: 'teeburu',
            reason: 'テーブル',
            verification: 'narzędzie',
            exerciseImpact: 'Oba zapisy są uznawane.',
            applied: { shownAsNote: true, acceptedInAnswers: true, usedForSpeech: true },
          },
        ],
      },
    ]);
    const local = createSentenceEngine({ lexicon: corrected });
    for (const spelling of ['teburu', 'teeburu']) {
      const parse = local.parse(`${spelling} no ue ni ringo ga arimasu`, ctx());
      expect(parse.status, spelling).toBe('ok');
      expect(parse.tokens[0]).toMatchObject({ sense: 't1-w0166', kind: 'noun' });
    }
  });

  it('nazywa formę i podaje formę słownikową', () => {
    const cases: Array<[string, string, string]> = [
      ['terebi wo mite imasu', 'miru', 'czynność w trakcie (-te imasu)'],
      ['ringo wo tabetai desu', 'taberu', 'chęć „chcę zrobić” (-tai desu)'],
      ['hon wo yomimashita', 'yomu', 'czas przeszły grzeczny (-mashita)'],
      ['mizu wo nomimasen deshita', 'nomu', 'przeczenie w czasie przeszłym (-masen deshita)'],
      ['ringo wo tabete mo ii desu ka', 'taberu', 'pytanie o pozwolenie (-te mo ii desu ka)'],
      ['ringo wo tabete wa ikemasen', 'taberu', 'zakaz (-te wa ikemasen)'],
      ['gakkou ni ikanakereba narimasen', 'iku', 'obowiązek „muszę zrobić” (-nakereba narimasen)'],
      ['nihon ni iku tsumori desu', 'iku', 'zamiar „planuję zrobić” (tsumori desu)'],
      ['ringo wo tabete miru', 'taberu', 'próba „spróbuję zrobić” (-te miru)'],
    ];
    for (const [text, dictionary, form] of cases) {
      const parse = engine.parse(text, ctx());
      expect(parse.status, text).toBe('ok');
      expect(
        parse.tokens.find((t) => t.kind === 'verb'),
        text,
      ).toMatchObject({ dictionary, form });
    }
    expect(engine.parse('hon wo yomemasu', ctx()).frame).toMatchObject({ modality: 'ability' });
    expect(engine.parse('gakkou ni ikanakereba narimasen', ctx()).frame).toMatchObject({ modality: 'obligation' });
  });

  it('przymiotniki i kopuła: czas, przeczenie i „na” przed rzeczownikiem', () => {
    expect(engine.parse('Sono ki wa ookii desu.', ctx()).frame).toMatchObject({
      type: 'property',
      tense: 'nonpast',
      polarity: 'affirmative',
    });
    expect(engine.parse('hon wa takakatta desu', ctx()).frame).toMatchObject({ type: 'property', tense: 'past' });
    expect(engine.parse('hon wa takaku nai desu', ctx()).frame).toMatchObject({
      type: 'property',
      polarity: 'negative',
    });
    expect(engine.parse('hon wa yokatta desu', ctx()).frame?.predicate).toMatchObject({
      dictionary: 'ii',
      sense: 't1-w0419',
    });
    expect(engine.parse('heya wa shizuka ja nai desu', ctx()).frame).toMatchObject({
      type: 'property',
      polarity: 'negative',
    });
    expect(engine.parse('watashi wa gakusei deshita', ctx()).frame).toMatchObject({ type: 'identity', tense: 'past' });
    const attributive = engine.parse('taisetsu na hon wo yomimasu', ctx());
    expect(attributive.status).toBe('ok');
    expect(attributive.frame?.roles.object?.attributes).toEqual([{ sense: 't1-w0432', surface: 'taisetsu' }]);
  });

  it('błędnie zbudowaną formę nazywa błędem odmiany i podpowiada poprawną', () => {
    const a = engine.parse('ringo wo taberimasu', ctx());
    expect(a.status).toBe('language-error');
    expect(a.issues[0]).toMatchObject({ kind: 'conjugation', suggestion: 'tabemasu' });
    expect(a.tokens.find((t) => t.text === 'taberimasu')).toMatchObject({
      kind: 'verb',
      sense: 't1-w0007',
      dictionary: 'taberu',
    });
    const b = engine.parse('mizu wo nomite kudasai', ctx());
    expect(b.issues[0]).toMatchObject({ kind: 'conjugation', suggestion: 'nonde' });
    expect(b.issues[0]?.message).toContain('nonde');
  });

  it('nieznane słowo wskazuje dokładnie w tekście', () => {
    const parse = engine.parse('Xyzzy wo akete kudasai.', ctx());
    expect(parse.status).toBe('language-error');
    expect(parse.issues).toHaveLength(1);
    expect(parse.issues[0]).toMatchObject({ kind: 'unknown-word', start: 0, end: 5 });
    expect(parse.tokens[0]).toMatchObject({ kind: 'unknown', sense: null, graded: false });
  });

  it('„ni” jest liczebnikiem przed licznikiem i partykułą po rzeczowniku', () => {
    const parse = engine.parse('Ni ji ni okimasu.', ctx());
    expect(parse.status).toBe('ok');
    expect(parse.tokens[0]).toMatchObject({ text: 'ni', kind: 'numeral', sense: 't1-w0327' });
    expect(parse.tokens[2]).toMatchObject({ text: 'ni', kind: 'particle', sense: 't1-w0547', role: 'time' });
    const family = engine.parse('Watashi no kazoku wa go nin desu.', ctx());
    expect(family.status).toBe('ok');
    expect(family.tokens.find((t) => t.text === 'go')).toMatchObject({ kind: 'numeral', sense: 't1-w0330' });
  });

  it('„ima” to salon z partykułą miejsca, a „teraz” bez niej', () => {
    expect(engine.parse('ima de yasumimasu', ctx()).tokens[0]).toMatchObject({ sense: 't1-w0156' });
    expect(engine.parse('ima nanji desu ka', ctx()).tokens[0]).toMatchObject({ sense: 't1-w0321' });
  });
});

describe('zakres: sam Tom I i oba tomy', () => {
  const samples = [
    'Watashi wa kono hon wo yomimasu.',
    'Ringo wa teburu no ue ni arimasu.',
    'Koko ni kite kudasai.',
    'Kore wa nan desu ka?',
    'Neko ga isu no shita ni imasu.',
    'Anata no koto ga suki desu.',
    'Tsukue no shita ni arimasu.',
    'Umi de oyogimasu.',
  ];

  it('przy samym Tomie I żaden token nie dostaje hasła Tomu II', () => {
    const { sim } = makeHome();
    for (const text of samples) {
      const run = engine.run(text, sim, ctx(), { dryRun: true });
      expect(run.parse.status, text).toBe('ok');
      for (const token of run.parse.tokens)
        expect(token.sense?.startsWith('t2-') ?? false, `${text}: ${token.text}`).toBe(false);
      expect(run.graded.filter((id) => id.startsWith('t2-'))).toEqual([]);
    }
  });

  it('słowo strukturalne spoza Tomu I jest pomocnicze: z tłumaczeniem i bez oceny', () => {
    const { sim } = makeHome();
    const run = engine.run('Ringo wa teburu no ue ni arimasu.', sim, ctx(), { dryRun: true });
    const ue = run.parse.tokens.find((t) => t.text === 'ue');
    expect(ue).toMatchObject({ sense: null, graded: false });
    expect(ue?.polish.length).toBeGreaterThan(1);
    expect(run.auxiliary.map((a) => a.romaji)).toEqual(expect.arrayContaining(['ue', 'no']));
    expect(run.graded).toEqual(expect.arrayContaining(['t1-w0214', 't1-w0166', 't1-w0001']));
  });

  it('po włączeniu Tomu II to samo słowo jest hasłem ze słownika', () => {
    const parse = engineBoth.parse('Watashi wa kono hon wo yomimasu.', ctx());
    expect(parse.tokens.find((t) => t.text === 'watashi')).toMatchObject({
      sense: 't2-w0724',
      graded: true,
      kind: 'pronoun',
    });
    expect(parse.tokens.find((t) => t.text === 'kono')).toMatchObject({ sense: 't2-w1292', graded: true });
    const ue = engineBoth.parse('Ringo wa teburu no ue ni arimasu.', ctx()).tokens.find((t) => t.text === 'ue');
    expect(ue).toMatchObject({ sense: 't2-w0180', graded: true });
  });
});

describe('wykonanie w mieszkaniu', () => {
  it('prośba otwiera okno, a powtórzona mówi, że już jest otwarte', () => {
    const { sim, say } = home();
    const run = say('Mado wo akete kudasai.');
    expect(run.outcome).toMatchObject({
      status: 'executed',
      requests: [{ action: 'open', actor: 'resident', object: 'window-kitchen', verb: 't1-w0028' }],
    });
    expect(run.graded).toEqual(['t1-w0158', 't1-w0546', 't1-w0028', 't1-w0533']);
    expect(run.parse.frame?.roles.object?.entities[0]).toBe('window-kitchen');
    expect(run.parse.frame?.roles.object?.entities).toHaveLength(4);
    sim.settle();
    expect(sim.entity('window-kitchen')?.state.open).toBe(true);
    const again = say('mado wo akete kudasai');
    expect(again.outcome).toMatchObject({
      status: 'already',
      requests: [{ action: 'open', object: 'window-kitchen' }],
    });
    expect(again.feedback.length).toBeGreaterThan(5);
  });

  it.each([
    'mado wo akemasu',
    'mado wo akeru',
    'mado wo akete mimasu',
    'mado wo akete miru',
    'mado wo akete',
    'mado wo akemashou',
  ])('„%s” też wykonuje czynność', (text) => {
    const { sim, say } = home();
    expect(say(text).outcome).toMatchObject({ status: 'executed', requests: [{ action: 'open' }] });
    sim.settle();
    expect(sim.entity('window-kitchen')?.state.open).toBe(true);
  });

  it('zła partykuła to błąd języka z wyjaśnieniem, a świat zostaje nietknięty', () => {
    const { sim, events, say } = home();
    const version = sim.version;
    const run = say('Mado ni akete kudasai.');
    expect(run.outcome.status).toBe('language-error');
    expect(run.parse.status).toBe('language-error');
    expect(run.parse.issues[0]).toMatchObject({ kind: 'particle', suggestion: 'mado wo akete kudasai' });
    expect(run.parse.issues[0]?.message).toContain('«wo»');
    expect(run.parse.text.slice(run.parse.issues[0]!.start, run.parse.issues[0]!.end)).toBe('ni');
    expect(run.feedback).toContain('«ni»');
    expect(sim.version).toBe(version);
    expect(events).toEqual([]);
  });

  it.each([
    ['gakkou wo ikimasu', 'particle'],
    ['neko wo suki desu', 'particle'],
    ['ringo wo arimasu', 'particle'],
    ['daidokoro de ringo ga arimasu', 'particle'],
    ['mado akete kudasai', 'missing'],
    ['mado wo', 'missing'],
    ['neko ga arimasu', 'agreement'],
    ['ringo ga imasu', 'agreement'],
    ['tomodachi wa ima ni arimasu', 'agreement'],
    ['blorp wo akete kudasai', 'unknown-word'],
  ])('błąd języka: „%s” → %s', (text, kind) => {
    const { events, say } = home();
    const run = say(text);
    expect(run.outcome.status, run.feedback).toBe('language-error');
    expect(kinds(run)).toContain(kind);
    expect(run.feedback.length).toBeGreaterThan(20);
    expect(events).toEqual([]);
  });

  it('poprawne zdanie o rzeczy bez właściwej cechy jest niewykonalne, nie błędne', () => {
    const { say, events } = home();
    const run = say('Ranpu wo tabete kudasai.');
    expect(run.parse.status).toBe('ok');
    expect(run.outcome).toMatchObject({ status: 'not-executable', failure: { code: 'wrong-object', action: 'eat' } });
    expect(run.feedback).toContain('ranpu');
    expect(run.feedback.toLowerCase()).toContain('lampa');
    expect(events.filter((e) => e.type !== 'ActionFailed')).toEqual([]);
  });

  it('mleko w zamkniętej lodówce: niewykonalne z nazwą lodówki po japońsku i po polsku', () => {
    const { say } = home();
    const run = say('Gyuunyuu wo nonde kudasai.');
    expect(run.outcome).toMatchObject({
      status: 'not-executable',
      failure: { code: 'closed-inside', object: 'milk', container: 'fridge' },
    });
    expect(run.feedback).toContain('reizouko');
    expect(run.feedback.toLowerCase()).toContain('lodówk');
    expect(run.feedback).toContain('gyuunyuu');
  });

  it('rzeczy, której nie ma w scenie, nie da się użyć', () => {
    const { say } = home();
    const run = say('Inu wo mite kudasai.');
    expect(run.parse.status).toBe('ok');
    expect(run.outcome).toMatchObject({ status: 'not-executable', failure: { code: 'missing' } });
    expect(run.feedback).toContain('inu');
    expect(run.parse.frame?.roles.object?.entities).toEqual([]);
  });

  it('czasownik bez czynności w świecie jest niewykonalny, a sytuacyjny ma swoje miejsce', () => {
    const { say } = home();
    expect(say('ie wo tsukurimasu').outcome).toMatchObject({
      status: 'not-executable',
      failure: { code: 'unknown-action' },
    });
    const run = say('Nihongo ga wakarimasu.');
    expect(run.outcome).toMatchObject({ status: 'situational', shownIn: 'hall' });
    expect(say('hon wo kaimasu').outcome).toMatchObject({ status: 'situational', shownIn: 'shop' });
  });

  it('kolejka dwóch czynności: -te kara otwiera lodówkę, potem postać pije mleko', () => {
    const { sim, say } = home();
    const run = say('Reizouko wo akete kara gyuunyuu wo nonde kudasai.');
    expect(run.parse.status).toBe('ok');
    expect(run.parse.sequence).toHaveLength(2);
    expect(run.outcome).toMatchObject({
      status: 'executed',
      requests: [
        { action: 'open', object: 'fridge' },
        { action: 'drink', object: 'milk' },
      ],
    });
    expect(sim.world.queue).toHaveLength(1);
    sim.settle();
    expect(sim.entity('fridge')?.state.open).toBe(true);
    expect(sim.entity('milk')?.state.amount).toBe(0);
  });

  it('sama forma -te i -nagara też dają dwie czynności po kolei', () => {
    const a = home();
    const te = a.say('Terebi wo tsukete, ocha wo nonde kudasai.');
    expect(requests(te).map((r) => r.action)).toEqual(['turn-on', 'drink']);
    a.sim.settle();
    expect(a.sim.entity('tv')?.state.on).toBe(true);
    expect(a.sim.entity('tea')?.state.amount).toBe(0);
    const b = home();
    const nagara = b.say('Terebi wo minagara ocha wo nomimasu.');
    expect(requests(nagara).map((r) => r.action)).toEqual(['watch', 'drink']);
  });

  it('kolejka niewykonalna w drugim kroku nie zaczyna pierwszego', () => {
    const { sim, say, events } = home();
    const run = say('Mado wo akete kara ranpu wo tabete kudasai.');
    expect(run.outcome).toMatchObject({ status: 'not-executable', failure: { code: 'wrong-object' } });
    expect(sim.idle()).toBe(true);
    expect(events.filter((e) => e.type === 'ActionStarted')).toEqual([]);
  });

  it('dryRun ocenia wykonalność i niczego nie zmienia', () => {
    const { sim, events, say } = home();
    const before = JSON.stringify(sim.world);
    const version = sim.version;
    const ok = say('Mado wo akete kudasai.', {}, { dryRun: true });
    expect(ok.outcome).toMatchObject({ status: 'executed', requests: [{ action: 'open', object: 'window-kitchen' }] });
    expect(say('Gyuunyuu wo nonde kudasai.', {}, { dryRun: true }).outcome.status).toBe('not-executable');
    expect(say('Reizouko wo akete kara gyuunyuu wo nonde kudasai.', {}, { dryRun: true }).outcome.status).toBe(
      'executed',
    );
    expect(JSON.stringify(sim.world)).toBe(before);
    expect(sim.version).toBe(version);
    expect(events).toEqual([]);
    expect(sim.canUndo()).toBe(false);
  });

  it('opcja queue ustawia polecenie za trwającą czynnością', () => {
    const { sim, say } = home();
    say('Mado wo akete kudasai.');
    const second = say('Terebi wo tsukete kudasai.', {}, { queue: true });
    expect(second.outcome.status).toBe('executed');
    expect(sim.world.queue.map((q) => q.action)).toEqual(['turn-on']);
    sim.settle();
    expect(sim.entity('tv')?.state.on).toBe(true);
    expect(sim.entity('window-kitchen')?.state.open).toBe(true);
  });

  it('podmiot wskazuje postać, „watashi” i brak podmiotu to aktor z kontekstu', () => {
    const { say } = home();
    expect(requests(say('Tomodachi wa terebi wo tsukemasu.', {}, { dryRun: true }))[0]).toMatchObject({
      actor: 'friend',
      action: 'turn-on',
    });
    expect(requests(say('Watashi wa mado wo akemasu.', {}, { dryRun: true }))[0]).toMatchObject({ actor: 'resident' });
    expect(requests(say('Gakusei ga mado wo akemasu.', {}, { dryRun: true }))[0]).toMatchObject({ actor: 'resident' });
    expect(requests(say('Mado wo akemasu.', { actor: 'friend' }, { dryRun: true }))[0]).toMatchObject({
      actor: 'friend',
    });
    expect(say('Neko wa mado wo akemasu.', {}, { dryRun: true }).outcome).toMatchObject({
      status: 'not-executable',
      failure: { code: 'no-actor' },
    });
  });

  it('cel i miejsce trafiają do target i room', () => {
    const { say } = home();
    expect(requests(say('Tomodachi ni hon wo agete kudasai.', {}, { dryRun: true }))[0]).toMatchObject({
      action: 'give',
      object: 'book',
      target: 'friend',
    });
    expect(requests(say('Ima ni itte kudasai.', {}, { dryRun: true }))[0]).toMatchObject({
      action: 'go',
      room: 'living',
    });
    expect(requests(say('Shinshitsu e ikimasu.', {}, { dryRun: true }))[0]).toMatchObject({
      action: 'go',
      room: 'bedroom',
    });
    expect(say('Daidokoro ni itte kudasai.', {}, { dryRun: true }).outcome.status).toBe('already');
    expect(requests(say('Heya wo souji shite kudasai.', { focusRoom: 'living' }, { dryRun: true }))[0]).toMatchObject({
      action: 'tidy',
    });
    expect(requests(say('Beddo de nete kudasai.', {}, { dryRun: true }))[0]).toMatchObject({
      action: 'sleep',
      target: 'bed',
    });
    expect(requests(say('Tomodachi to hanashite kudasai.', {}, { dryRun: true }))[0]).toMatchObject({
      action: 'talk',
      object: 'friend',
    });
  });
});

describe('rzeczy o tej samej nazwie', () => {
  it('cztery krzesła w kuchni: zaznaczone, potem pokój kamery, potem najbliższe', () => {
    const { say } = home();
    const near = say('Isu ni suwatte kudasai.', {}, { dryRun: true });
    expect(requests(near)[0]).toMatchObject({ action: 'sit', target: 'chair-3' });
    const chairs = near.parse.frame?.roles.destination?.entities ?? [];
    expect(chairs).toHaveLength(6);
    expect(chairs.slice(0, 4).sort()).toEqual(['chair-1', 'chair-2', 'chair-3', 'chair-4']);
    expect(requests(say('Isu ni suwatte kudasai.', { selected: 'chair-2' }, { dryRun: true }))[0]).toMatchObject({
      target: 'chair-2',
    });
    expect(requests(say('Isu ni suwatte kudasai.', { focusRoom: 'study' }, { dryRun: true }))[0]).toMatchObject({
      target: 'chair-desk',
    });
    const both = say('Isu ni suwatte kudasai.', { focusRoom: 'study', selected: 'chair-balcony' }, { dryRun: true });
    expect(both.parse.frame?.roles.destination?.entities.slice(0, 2)).toEqual(['chair-balcony', 'chair-desk']);
  });

  it('trzy książki i kilka okien', () => {
    const { say } = home();
    const books = say('Hon wo yonde kudasai.', {}, { dryRun: true });
    expect(books.parse.frame?.roles.object?.entities.slice().sort()).toEqual(['book', 'book-blue', 'book-green']);
    expect(requests(say('Hon wo yonde kudasai.', { selected: 'book-green' }, { dryRun: true }))[0]).toMatchObject({
      object: 'book-green',
    });
    expect(['book-blue', 'book-green']).toContain(
      requests(say('Hon wo yonde kudasai.', { focusRoom: 'study' }, { dryRun: true }))[0]?.object,
    );
    expect(requests(say('Mado wo akete kudasai.', { focusRoom: 'bedroom' }, { dryRun: true }))[0]).toMatchObject({
      object: 'window-bedroom',
    });
    expect(
      requests(say('Kono mado wo akete kudasai.', { selected: 'window-study' }, { dryRun: true }))[0],
    ).toMatchObject({
      object: 'window-study',
    });
  });

  it('zaznaczenie innej rzeczy nie zmienia wyboru', () => {
    const { say } = home();
    expect(requests(say('Mado wo akete kudasai.', { selected: 'apple' }, { dryRun: true }))[0]).toMatchObject({
      object: 'window-kitchen',
    });
  });

  it('liczebnik z licznikiem liczy rzeczy w scenie', () => {
    const { say } = home();
    const six = say('Isu ga roku ko arimasu.', {}, { dryRun: true });
    expect(six.outcome.status).toBe('true');
    expect(six.parse.frame?.roles.agent?.count).toBe(6);
    expect(say('Isu ga ni ko arimasu.', {}, { dryRun: true }).outcome.status).toBe('false');
  });
});

describe('homonimy', () => {
  it('pozycja w zdaniu: „ofuro” jako cel ruchu to łazienka, zaznaczona wanna wygrywa', () => {
    const { say } = home();
    const room = say('Ofuro ni haitte kudasai.', {}, { dryRun: true });
    expect(requests(room)[0]).toMatchObject({ action: 'enter', room: 'bath' });
    expect(room.parse.tokens[0]).toMatchObject({ sense: 't1-w0153' });
    const tub = say('Ofuro ni haitte kudasai.', { selected: 'tub' }, { dryRun: true });
    expect(requests(tub)[0]).toMatchObject({ action: 'enter', target: 'tub' });
    expect(tub.parse.tokens[0]).toMatchObject({ sense: 't1-w0188' });
  });

  it('scena: „tori” to kurczak, bo ptaka w mieszkaniu nie ma', () => {
    const { say } = home();
    const run = say('Tori wo tabete kudasai.', {}, { dryRun: true });
    expect(run.parse.tokens[0]).toMatchObject({ sense: 't1-w0206' });
    expect(run.outcome).toMatchObject({
      status: 'not-executable',
      failure: { code: 'closed-inside', object: 'chicken' },
    });
    expect(run.graded).toContain('t1-w0206');
  });

  it('gdy scena nie rozstrzyga, silnik pyta zamiast zgadywać, a zaznaczenie rozstrzyga', () => {
    const { sim, say } = home();
    sim.registerArchetypes([
      { key: 'bird', noun: 't1-w0378', model: 'bird', traits: ['animal'], size: [0.2, 0.2, 0.2] },
    ]);
    sim.spawn({ id: 'bird', kind: 'bird', room: 'living', pos: [2, 0, 1] });
    sim.setState('fridge', 'open', true);
    const unclear = say('Tori wo mite kudasai.', {}, { dryRun: true });
    expect(unclear.outcome.status).toBe('language-error');
    expect(unclear.parse.issues[0]).toMatchObject({ kind: 'homonym' });
    expect(unclear.parse.issues[0]?.message.toLowerCase()).toContain('kurczak');
    expect(unclear.parse.issues[0]?.message.toLowerCase()).toContain('ptak');
    expect(unclear.graded).not.toContain('t1-w0206');
    const chosen = say('Tori wo mite kudasai.', { selected: 'bird' }, { dryRun: true });
    expect(requests(chosen)[0]).toMatchObject({ action: 'watch', object: 'bird' });
    expect(chosen.parse.tokens[0]).toMatchObject({ sense: 't1-w0378' });
    // Cechy też rozstrzygają: zjeść da się tylko kurczaka.
    expect(requests(say('Tori wo tabete kudasai.', {}, { dryRun: true }))[0]).toMatchObject({
      action: 'eat',
      object: 'chicken',
    });
  });

  it('znaczenie, którego nie da się ustalić, nie trafia do ocenianych', () => {
    const { say } = home();
    const run = say('Hi ga suki desu.', {}, { dryRun: true });
    expect(run.outcome.status).toBe('understood');
    expect(run.graded).not.toContain('t1-w0065');
    expect(run.graded).not.toContain('t1-w0093');
    expect(run.parse.tokens[0]?.polish).toContain('/');
  });

  it('czasowniki o tym samym brzmieniu w obu tomach: grupa i scena wskazują właściwy', () => {
    const { sim } = makeHome();
    const come = engineBoth.run('Ima ni kite kudasai.', sim, ctx(), { dryRun: true });
    expect(requests(come)[0]).toMatchObject({ action: 'come', room: 'living', verb: 't1-w0005' });
    expect(engineBoth.parse('kitte kudasai', ctx()).tokens[0]).toMatchObject({ sense: 't2-w0027', dictionary: 'kiru' });
    expect(engineBoth.parse('neko ga imasu', ctx()).frame).toMatchObject({ type: 'existence' });
    expect(engineBoth.parse('okane ga irimasu', ctx()).tokens.find((t) => t.kind === 'verb')).toMatchObject({
      sense: 't2-w0050',
    });
  });
});

describe('zdania sprawdzane w świecie', () => {
  it('istnienie: rzecz jest albo jej nie ma', () => {
    const { say } = home();
    expect(say('Ringo ga arimasu.').outcome.status).toBe('true');
    expect(say('Neko ga imasu.').outcome.status).toBe('true');
    expect(say('Inu ga imasu.').outcome.status).toBe('false');
    expect(say('Ringo ga arimasen.').outcome.status).toBe('false');
    expect(say('Inu ga imasen.').outcome.status).toBe('true');
    expect(say('Tomodachi ga imasu.').outcome.status).toBe('true');
  });

  it('istnienie w miejscu: pokój i relacje przestrzenne', () => {
    const { say } = home();
    const cases: Array<[string, 'true' | 'false']> = [
      ['Ringo wa osara no ue ni arimasu.', 'true'],
      ['Ringo wa teburu no ue ni arimasu.', 'true'],
      ['Teburu no ue ni ringo ga arimasu.', 'true'],
      ['Ringo wa reizouko no naka ni arimasu.', 'false'],
      ['Gyuunyuu wa reizouko no naka ni arimasu.', 'true'],
      ['Reizouko ni gyuunyuu ga arimasu.', 'true'],
      ['Daidokoro ni ringo ga arimasu.', 'true'],
      ['Ima ni ringo ga arimasu.', 'false'],
      ['Ima ni tomodachi ga imasu.', 'true'],
      ['Daidokoro ni tomodachi ga imasu.', 'false'],
      ['Neko wa ima ni imasu.', 'true'],
      ['Ringo wa teburu no shita ni arimasu.', 'false'],
    ];
    for (const [text, expected] of cases) expect(say(text).outcome.status, text).toBe(expected);
    const because = say('Ringo wa reizouko no naka ni arimasu.').outcome;
    expect(because.status === 'false' && because.because.length > 10).toBe(true);
  });

  it('pytania o miejsce, rzeczy i osoby dostają odpowiedź pełnym zdaniem', () => {
    const { say } = home();
    const where = say('Hon wa doko ni arimasu ka?', { selected: 'book' });
    expect(where.outcome).toMatchObject({ status: 'answered' });
    expect(where.outcome.status === 'answered' && where.outcome.answer).toBe('Hon wa teburu no ue ni arimasu.');
    expect(where.outcome.status === 'answered' && where.outcome.polish.toLowerCase()).toContain('stół');
    const cat = say('Neko wa doko desu ka?');
    expect(cat.outcome.status === 'answered' && cat.outcome.answer).toBe('Neko wa ima ni imasu.');
    const what = say('Reizouko ni nani ga arimasu ka?');
    expect(what.outcome.status === 'answered' && what.outcome.answer.toLowerCase()).toContain('gyuunyuu');
    expect(what.outcome.status === 'answered' && what.outcome.answer.endsWith('ga arimasu.')).toBe(true);
    const who = say('Dare ga imasu ka?');
    expect(who.outcome.status === 'answered' && who.outcome.answer).toBe('Hito to tomodachi ga imasu.');
    const here = say('Daidokoro ni dare ga imasu ka?');
    expect(here.outcome.status === 'answered' && here.outcome.answer).toBe('Hito ga imasu.');
    const yes = say('Ringo ga arimasu ka?');
    expect(yes.outcome.status === 'answered' && yes.outcome.answer).toBe('Hai, arimasu.');
    const no = say('Inu ga imasu ka?');
    expect(no.outcome.status === 'answered' && no.outcome.answer).toBe('Iie, imasen.');
    const thing = say('Kore wa nan desu ka?', { selected: 'apple' });
    expect(thing.outcome.status === 'answered' && thing.outcome.answer).toBe('Sore wa ringo desu.');
  });

  it('„kore wa X desu” sprawdza zaznaczoną rzecz, a przymiotnik sprawdza jej cechę', () => {
    const { say } = home();
    expect(say('Kore wa ringo desu.', { selected: 'apple' }).outcome.status).toBe('true');
    expect(say('Kore wa hon desu.', { selected: 'apple' }).outcome.status).toBe('false');
    expect(say('Kore wa ringo ja nai desu.', { selected: 'apple' }).outcome.status).toBe('false');
    expect(say('Kore wa ringo desu.').outcome.status).toBe('not-executable');
    expect(say('Koppu wa karappo desu.').outcome.status).toBe('true');
    expect(say('Mizu wa karappo desu.').outcome.status).toBe('false');
    expect(say('Mizu wa ippai desu.').outcome.status).toBe('true');
    expect(say('Neko wa doubutsu desu.').outcome.status).toBe('true');
    expect(say('Neko wa isu desu.').outcome.status).toBe('false');
    expect(say('Ringo wa oishii desu.').outcome.status).toBe('understood');
  });

  it('czas przeszły sprawdza historię sesji', () => {
    const { sim, say } = home();
    expect(say('Ringo wo tabemashita.').outcome.status).toBe('false');
    expect(say('Ringo wo tabemasen deshita.').outcome.status).toBe('true');
    say('Ringo wo tabete kudasai.');
    sim.settle();
    expect(sim.entity('apple')).toBeNull();
    expect(say('Ringo wo tabemashita.').outcome.status).toBe('true');
    expect(say('Ringo wo tabeta.').outcome.status).toBe('true');
    expect(say('Pan wo tabemashita.').outcome.status).toBe('false');
    expect(say('Tomodachi wa ringo wo tabemashita.').outcome.status).toBe('false');
  });

  it('-te imasu sprawdza, co postać właśnie robi', () => {
    const { sim, say } = home();
    expect(say('Hon wo yonde imasu.').outcome.status).toBe('false');
    say('Hon wo yonde kudasai.');
    expect(say('Hon wo yonde imasu.').outcome.status).toBe('true');
    sim.settle();
    expect(say('Hon wo yonde imasu.').outcome.status).toBe('true');
    expect(say('Terebi wo mite imasu.').outcome.status).toBe('false');
    expect(say('Hon wo yonde imasen.').outcome.status).toBe('false');
    say('Isu ni suwatte kudasai.');
    sim.settle();
    expect(say('Suwatte imasu.').outcome.status).toBe('true');
    expect(say('Tomodachi wa suwatte imasu.').outcome.status).toBe('false');
  });
});

describe('zdania, których świat nie wykonuje', () => {
  it('chęć podpowiada zdanie-prośbę', () => {
    const { say, events } = home();
    const want = say('Ringo wo tabetai desu.');
    expect(want.outcome.status).toBe('understood');
    expect(want.feedback).toContain('Ringo wo tabete kudasai.');
    const thing = say('Ringo ga hoshii desu.');
    expect(thing.outcome.status).toBe('understood');
    expect(thing.parse.frame).toMatchObject({ type: 'wanting' });
    expect(events).toEqual([]);
  });

  it('lubienie, zwroty i powitania są zrozumiane z polskim znaczeniem', () => {
    const { say } = home();
    const like = say('Neko ga suki desu.');
    expect(like.outcome.status).toBe('understood');
    expect(like.parse.frame).toMatchObject({ type: 'liking' });
    for (const [text, polish] of [
      ['Konnichiwa!', 'dzień dobry'],
      ['Arigatou.', 'dziękuję'],
      ['Itadakimasu!', 'przed jedzeniem'],
      ['Sou desu ka.', 'naprawdę'],
      ['Sumimasen, nihongo ga wakarimasen.', 'przepraszam'],
    ] as const) {
      const run = say(text);
      expect(['understood', 'situational'], text).toContain(run.outcome.status);
      expect(run.parse.polish.toLowerCase(), text).toContain(polish);
    }
  });

  it('przeczenie, zakaz i pytanie o czynność niczego nie uruchamiają', () => {
    const { say, events } = home();
    for (const text of [
      'Mado wo akemasen.',
      'Mado wo akete wa ikemasen.',
      'Mado wo akenaide kudasai.',
      'Mado wo akemasu ka?',
      'Nani wo tabemasu ka?',
    ])
      expect(say(text).outcome.status, text).toBe('understood');
    expect(events).toEqual([]);
  });

  it('pytanie o pozwolenie i forma potencjalna mówią, czy da się to zrobić', () => {
    const { say } = home();
    const may = say('Ringo wo tabete mo ii desu ka?');
    expect(may.outcome.status === 'answered' && may.outcome.answer.startsWith('Hai')).toBe(true);
    const cannot = say('Ranpu wo tabete mo ii desu ka?');
    expect(cannot.outcome.status === 'answered' && cannot.outcome.answer.startsWith('Iie')).toBe(true);
    expect(say('Hon wo yomemasu.').outcome.status).toBe('true');
    expect(say('Gyuunyuu wo nomemasu.').outcome.status).toBe('false');
  });
});

describe('trzy porażki, nigdy mylone', () => {
  const cases: Array<[string, Run['outcome']['status']]> = [
    ['Mado ni akete kudasai.', 'language-error'],
    ['Ringo wo taberimasu.', 'language-error'],
    ['Blorp wo tabete kudasai.', 'language-error'],
    ['Ringo wo tabetara mizu wo nomimasu.', 'unsupported'],
    ['Hon wo yomu hito ga imasu.', 'unsupported'],
    ['Oishii to omoimasu.', 'unsupported'],
    ['Ringo to pan wo tabete kudasai.', 'unsupported'],
    ['Ranpu wo tabete kudasai.', 'not-executable'],
    ['Gyuunyuu wo nonde kudasai.', 'not-executable'],
    ['Inu wo mite kudasai.', 'not-executable'],
  ];
  it.each(cases)('„%s” → %s', (text, status) => {
    const { say, sim } = home();
    const before = JSON.stringify(sim.world);
    const run = say(text);
    expect(run.outcome.status, run.feedback).toBe(status);
    expect(run.parse.status).toBe(status === 'not-executable' ? 'ok' : status);
    expect(run.feedback.length).toBeGreaterThan(15);
    expect(JSON.stringify(sim.world)).toBe(before);
    if (status === 'unsupported') expect(run.parse.issues).toEqual([]);
    if (status === 'language-error') expect(run.parse.issues.length).toBeGreaterThan(0);
  });

  it('każdy rodzaj wyniku ma swoje zdanie w mieszkaniu', () => {
    const { sim, say } = home();
    const seen = new Set<string>();
    const note = (text: string, over: Partial<Context> = {}) => seen.add(say(text, over).outcome.status);
    note('Terebi wo tsukete kudasai.');
    sim.settle();
    note('Terebi wo tsukete kudasai.');
    note('Ringo ga arimasu.');
    note('Inu ga imasu.');
    note('Ranpu wo tabete kudasai.');
    note('Nihongo ga wakarimasu.');
    note('Hon wa doko ni arimasu ka?');
    note('Neko ga suki desu.');
    note('Mado ni akete kudasai.');
    note('Ringo wo tabetara mizu wo nomimasu.');
    expect([...seen].sort()).toEqual(
      [
        'already',
        'answered',
        'executed',
        'false',
        'language-error',
        'not-executable',
        'situational',
        'true',
        'understood',
        'unsupported',
      ].sort(),
    );
  });
});

describe('odporność', () => {
  it('żaden tekst nie wywraca silnika', () => {
    const { sim } = makeHome();
    const words = [
      'mado',
      'wo',
      'ni',
      'akete',
      'kudasai',
      'no',
      'ue',
      'desu',
      'ka',
      'ringo',
      'ga',
      'wa',
      'tabete',
      'kara',
      'imasu',
      'nani',
      'suki',
    ];
    fc.assert(
      fc.property(
        fc.oneof(
          fc.string(),
          fc.array(fc.constantFrom(...words), { maxLength: 9 }).map((w) => w.join(' ')),
        ),
        (text) => {
          const run = engine.run(text, sim, ctx(), { dryRun: true });
          expect(typeof run.feedback).toBe('string');
          for (const token of run.parse.tokens) expect(token.end).toBeGreaterThan(token.start);
        },
      ),
      { numRuns: 300 },
    );
  });

  it('pusty tekst to brak zdania, nie wyjątek', () => {
    const { sim } = makeHome();
    for (const text of ['', '   ', '?!', '...']) {
      const run = engine.run(text, sim, ctx());
      expect(run.outcome.status).toBe('language-error');
      expect(run.parse.tokens).toEqual([]);
    }
  });
});

describe('poprawki po przeglądzie zdań autora', () => {
  it('forma słownikowa albo -masu przed „kudasai” to błąd odmiany z poprawką', () => {
    for (const text of ['Mado wo akeru kudasai.', 'Mado wo akemasu kudasai.']) {
      const run = home().say(text, {}, { dryRun: true });
      expect(run.parse.status, text).toBe('language-error');
      expect(run.parse.issues[0], text).toMatchObject({ kind: 'conjugation', suggestion: 'akete kudasai' });
      expect(run.outcome.status, text).toBe('language-error');
      expect(run.feedback, text).toContain('akete kudasai');
    }
    // Prośba o rzecz zostaje poprawna.
    expect(engine.parse('Mizu wo kudasai.', ctx()).status).toBe('ok');
  });

  it('imię wielką literą w środku zdania nie jest błędem ani hasłem', () => {
    const parse = engine.parse('Watashi wa Maciek desu.', ctx());
    expect(parse.status).toBe('ok');
    expect(parse.tokens.find((t) => t.text.toLowerCase() === 'maciek')).toMatchObject({ sense: null, graded: false });
    // To samo słowo małą literą to nieznane słowo, a literówka wielką literą dalej jest literówką.
    expect(engine.parse('Watashi wa maciek desu.', ctx()).issues.map((i) => i.kind)).toEqual(['unknown-word']);
    expect(engine.parse('Watashi wa Ringoo wo tabemasu.', ctx()).issues.map((i) => i.kind)).toEqual(['spelling']);
  });

  it('przy nieznanym słowie zgłasza tylko to słowo, bez domysłów o partykułach', () => {
    const parse = engine.parse('Xyzzy hon yomimasu.', ctx());
    expect(parse.status).toBe('language-error');
    expect(parse.issues.map((i) => i.kind)).toEqual(['unknown-word']);
    // Bez nieznanego słowa brak partykuły jest zgłaszany.
    expect(engine.parse('Hon yomimasu.', ctx()).issues.map((i) => i.kind)).toEqual(['missing']);
  });

  it('liczebnik z klasyfikatorem i „A no ue no B” nie są błędem', () => {
    expect(engineBoth.parse('Kodomo ga sannin imasu.', ctx()).status).toBe('ok');
    expect(engineBoth.parse('Asagohan ni pan wo tabemasu.', ctx()).status).toBe('ok');
    expect(engine.parse('Teeburu no ue no hon wo yonde kudasai.', ctx()).polish).toContain('na: stół');
  });
});
