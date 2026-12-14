import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type {
  AssembleExercise,
  ChoiceExercise,
  Exercise,
  TypeExercise,
  WorldExercise,
} from '../../src/learning/contract.ts';
import { createExerciseFactory, modelAnswer } from '../../src/learning/exercises.ts';
import { judge } from '../../src/learning/grading.ts';
import type { Lexicon, Sense } from '../../src/lexicon/lexicon.ts';
import { NOW, scopeOf, senseOf } from './learning-helpers.ts';
import { curriculum1, curriculumBoth, lexicon1, lexiconBoth } from './world.ts';

const NO_SCENE = { place: 'test', things: [], actions: [], actors: [] };
const factory1 = createExerciseFactory({ lexicon: lexicon1, curriculum: curriculum1, includeCorrected: true });
const factoryBoth = createExerciseFactory({ lexicon: lexiconBoth, curriculum: curriculumBoth });

/** Zadanie „wpisz słowo po japońsku” dla prawdziwego hasła. */
function recall(sense: Sense, factory = factory1, volumes: readonly (1 | 2)[] = [1]): TypeExercise {
  const exercise = factory.generate({
    mechanic: 'open-recall',
    target: sense.id,
    scope: scopeOf(volumes),
    memory: {},
    facts: NO_SCENE,
    level: 'recall',
    seed: 'ocena',
    now: NOW,
  });
  if (exercise?.kind !== 'type') throw new Error(`brak zadania dla ${sense.id}`);
  return exercise;
}

const typed = (exercise: Exercise, text: string, lexicon: Lexicon = lexicon1) =>
  judge(exercise, { kind: 'type', text }, lexicon);

/** Zadanie pisane złożone ręcznie: do sprawdzenia samej reguły zapisu na słowie, którego nie ma w tomach. */
const handMade = (accepted: string, target: Sense): TypeExercise => ({
  id: 'open-recall:reczne',
  mechanic: 'open-recall',
  skill: 'recall',
  targets: [target.id],
  instruction: 'Wpisz to słowo po japońsku, w romaji.',
  support: [],
  hints: [],
  speak: null,
  kind: 'type',
  prompt: { text: 'Tokio', showSense: null },
  answerIn: 'romaji',
  accepted: [accepted],
  model: accepted,
});

describe('odpowiedź pisana w romaji', () => {
  const gakkou = senseOf(lexicon1, 'gakkou');
  const koohii = senseOf(lexicon1, 'koohii');
  const school = recall(gakkou);
  const coffee = recall(koohii);

  it('wklejony bardzo długi tekst jest zwykłą błędną odpowiedzią, a nie awarią', () => {
    expect(typed(school, 'mado'.repeat(2500))).toMatchObject({ correct: false, quality: 'wrong' });
  });

  it('zapis autora jest poprawny dokładnie; wielkość liter i odstępy nie mają znaczenia', () => {
    expect(typed(school, 'gakkou')).toMatchObject({ correct: true, quality: 'exact', mistakenFor: null });
    expect(typed(school, '  Gakkou ')).toMatchObject({ correct: true, quality: 'exact' });
    expect(typed(school, '')).toMatchObject({ correct: false, quality: 'wrong' });
  });

  it('gakko: brak długiej samogłoski zmienia słowo, więc odpowiedź nie jest uznana, ale błąd ma nazwę', () => {
    const verdict = typed(school, 'gakko');
    expect(verdict).toMatchObject({ correct: false, quality: 'near', mistakenFor: null, model: 'gakkou' });
    expect(verdict.feedback).toBe('Brakuje długiej samogłoski: «gakkou», nie «gakko».');
    expect(typed(school, 'gakou')).toMatchObject({ correct: false, quality: 'near' });
    expect(typed(school, 'gakou').feedback).toContain('podwojonej spółgłoski');
  });

  it('inny zapis tego samego brzmienia jest uznany jako różnica kosmetyczna', () => {
    expect(typed(school, 'gakkō')).toMatchObject({ correct: true, quality: 'cosmetic' });
    expect(typed(school, 'gakkoo')).toMatchObject({ correct: true, quality: 'cosmetic' });
    expect(typed(coffee, 'kouhii')).toMatchObject({ correct: true, quality: 'cosmetic' });
    expect(typed(coffee, 'kōhī')).toMatchObject({ correct: true, quality: 'cosmetic' });
    expect(typed(coffee, 'koohii')).toMatchObject({ correct: true, quality: 'exact' });
  });

  it('kohi: skrócone samogłoski to „near”, nie zaliczenie', () => {
    expect(typed(coffee, 'kohi')).toMatchObject({ correct: false, quality: 'near' });
    expect(typed(coffee, 'koohi')).toMatchObject({ correct: false, quality: 'near' });
  });

  it('toukyou / tokyo / tookyoo na zadaniu złożonym ręcznie (słowa nie ma w tomach)', () => {
    const tokyo = handMade('toukyou', gakkou);
    expect(typed(tokyo, 'toukyou')).toMatchObject({ correct: true, quality: 'exact' });
    expect(typed(tokyo, 'tookyoo')).toMatchObject({ correct: true, quality: 'cosmetic' });
    expect(typed(tokyo, 'tōkyō')).toMatchObject({ correct: true, quality: 'cosmetic' });
    expect(typed(tokyo, 'tokyo')).toMatchObject({ correct: false, quality: 'near' });
    expect(typed(tokyo, 'tokyo').feedback).toBe('Brakuje długiej samogłoski: «toukyou», nie «tokyo».');
    expect(typed(tokyo, 'kyouto')).toMatchObject({ correct: false, quality: 'wrong' });
  });

  it('nie ma pobłażliwości dla literówek: zamiana, brak albo nadmiar litery to błąd', () => {
    for (const text of ['gakkuo', 'gakkau', 'gakkoux', 'akkou', 'gakkou desu', 'gakk'])
      expect(typed(school, text), text).toMatchObject({ correct: false, quality: 'wrong' });
  });

  it('inne hasło ze słownika to pomyłka słów z nazwanym hasłem, nie literówka', () => {
    const sensei = senseOf(lexicon1, 'sensei');
    const verdict = typed(school, 'sensei');
    expect(verdict).toMatchObject({ correct: false, quality: 'wrong', mistakenFor: sensei.canonicalId });
    expect(verdict.feedback).toContain('Nauczyciel');
  });

  it('obasan zamiast obaasan: różnica długości, ale to inne słowo, więc pomyłka słów', () => {
    const grandma = senseOf(lexiconBoth, 'obaasan');
    const aunt = senseOf(lexiconBoth, 'obasan');
    const verdict = typed(recall(grandma, factoryBoth, [2]), 'obasan', lexiconBoth);
    expect(verdict).toMatchObject({ correct: false, quality: 'wrong', mistakenFor: aunt.canonicalId });
  });

  it('komunikat o błędzie nie zdradza słowa z wyłączonego tomu', () => {
    const konbini = senseOf(lexiconBoth, 'konbini');
    const exercise = recall(senseOf(lexiconBoth, 'gakkou'), factoryBoth, [1]);
    const verdict = typed(exercise, 'konbini', lexiconBoth);
    expect(verdict).toMatchObject({ correct: false, quality: 'wrong', mistakenFor: null });
    expect(verdict.feedback).not.toContain(konbini.polish);
    expect(JSON.stringify(verdict)).not.toContain('t2-');
    // Jawnie podane tomy pozwalają nazwać słowo, gdy oba są aktywne.
    expect(judge(exercise, { kind: 'type', text: 'konbini' }, lexiconBoth, { volumes: [1, 2] }).mistakenFor).toBe(
      konbini.canonicalId,
    );
  });

  it('każdy zapis autora i przyjęta poprawka pisowni są uznane', () => {
    const bath = senseOf(lexicon1, 'basu', 'Wanna');
    expect(bath.forms).toEqual(['ofuro', 'basu']);
    expect(typed(recall(bath), 'basu')).toMatchObject({ correct: true, quality: 'exact' });
    expect(typed(recall(bath), 'ofuro')).toMatchObject({ correct: true, quality: 'exact' });

    const corrected = lexicon1.senses.find((s) => s.correction?.applied.acceptedInAnswers && !s.verbGroup);
    if (!corrected?.correction) throw new Error('brak hasła z przyjętą poprawką');
    const exercise = recall(corrected);
    expect(typed(exercise, corrected.correction.proposed).correct).toBe(true);
    expect(typed(exercise, corrected.forms[0] ?? '')).toMatchObject({ correct: true, quality: 'exact' });
  });

  it('synonim z zakresu jest inną poprawną odpowiedzią, a dowód należy się podanemu hasłu', () => {
    const samui = senseOf(lexicon1, 'samui');
    const tsumetai = senseOf(lexicon1, 'tsumetai');
    expect(samui.polish).toBe(tsumetai.polish);
    const verdict = typed(recall(samui), 'tsumetai');
    expect(verdict).toMatchObject({
      correct: true,
      quality: 'other-valid',
      credited: tsumetai.canonicalId,
      mistakenFor: null,
    });
    // „Być (rzeczy)” i „Być (żywi)” synonimami nie są: nawias zmienia pytanie.
    const aru = senseOf(lexicon1, 'aru');
    const iru = senseOf(lexicon1, 'iru');
    expect(typed(recall(aru), 'iru')).toMatchObject({ correct: false, quality: 'wrong', mistakenFor: iru.canonicalId });
  });

  it('czasownik w formie grzecznej jest uznany i zostaje dowodem dla tego samego hasła', () => {
    const taberu = senseOf(lexicon1, 'taberu');
    const verdict = typed(recall(taberu), 'tabemasu');
    expect(verdict).toMatchObject({ correct: true, quality: 'other-valid' });
    expect(verdict.credited).toBeUndefined();
    expect(typed(recall(taberu), 'tabemashita').correct).toBe(false);
  });

  it('odpowiedź wzorcowa każdego hasła Tomu I przechodzi, a dopisana litera nie', () => {
    const askable = lexicon1.senses.filter((s) => s.id === s.canonicalId);
    fc.assert(
      fc.property(fc.constantFrom(...askable), (sense) => {
        const exercise = factory1.generate({
          mechanic: 'open-recall',
          target: sense.id,
          scope: scopeOf([1]),
          memory: {},
          facts: NO_SCENE,
          level: 'unassisted',
          seed: 1,
          now: NOW,
        });
        if (!exercise) return true;
        const model = judge(exercise, modelAnswer(exercise), lexicon1);
        const spoiled = typed(exercise, `${exercise.kind === 'type' ? exercise.model : ''}qx`);
        return model.correct && model.quality === 'exact' && !spoiled.correct;
      }),
      { numRuns: 300 },
    );
  });
});

describe('odmiana', () => {
  it('inna forma tego samego czasownika jest błędem z nazwą', () => {
    const taberu = senseOf(lexicon1, 'taberu');
    const exercise: TypeExercise = {
      ...handMade('tabemashita', taberu),
      id: 'conjugation:t',
      mechanic: 'conjugation',
      skill: 'production',
    };
    expect(typed(exercise, 'tabemashita')).toMatchObject({ correct: true, quality: 'exact' });
    const verdict = typed(exercise, 'tabemasu');
    expect(verdict).toMatchObject({ correct: false, quality: 'wrong' });
    expect(verdict.feedback).toContain('inna forma tego czasownika');
    expect(typed(exercise, 'tabemashta')).toMatchObject({ correct: false, quality: 'wrong' });
  });
});

describe('odpowiedź pisana po polsku', () => {
  const meaning = (sense: Sense): TypeExercise => {
    const exercise = factory1.generate({
      mechanic: 'reverse-translation',
      target: sense.id,
      scope: scopeOf([1]),
      memory: {},
      facts: NO_SCENE,
      level: 'recall',
      seed: 'pl',
      now: NOW,
    });
    if (exercise?.kind !== 'type' || exercise.answerIn !== 'polish') throw new Error(`brak zadania dla ${sense.id}`);
    return exercise;
  };

  it('bez polskich znaków i wielkości liter; każda z alternatyw autora osobno', () => {
    const kiku = meaning(senseOf(lexicon1, 'kiku'));
    expect(kiku.model).toBe('Słuchać/Pytać');
    for (const text of ['słuchać', 'SLUCHAC', 'Pytać', 'pytac', 'słuchać/pytać', ' Słuchać / Pytać '])
      expect(typed(kiku, text), text).toMatchObject({ correct: true, quality: 'exact' });
    expect(typed(kiku, 'słuch')).toMatchObject({ correct: false, quality: 'wrong' });
  });

  it('tekst w nawiasie można pominąć', () => {
    const aru = meaning(senseOf(lexicon1, 'aru'));
    expect(aru.model).toBe('Być (rzeczy)');
    expect(typed(aru, 'być').correct).toBe(true);
    expect(typed(aru, 'Być (rzeczy)').correct).toBe(true);
  });

  it('inne znaczenie z materiału jest błędem z nazwanym hasłem i spokojnym wyjaśnieniem', () => {
    const gakkou = meaning(senseOf(lexicon1, 'gakkou'));
    const sensei = senseOf(lexicon1, 'sensei');
    const verdict = typed(gakkou, 'nauczyciel');
    expect(verdict).toMatchObject({ correct: false, quality: 'wrong', mistakenFor: sensei.canonicalId });
    expect(verdict.feedback).toContain('sensei');
    expect(verdict.feedback).not.toContain('!');
    expect(typed(gakkou, 'budynek z klasami')).toMatchObject({ correct: false, mistakenFor: null });
  });
});

describe('układanie, wybór i zadania w świecie', () => {
  const hon = senseOf(lexicon1, 'hon');
  const base = {
    targets: [hon.id],
    instruction: 'x',
    support: [],
    hints: [],
    speak: null,
    prompt: { text: 'x', showSense: null },
  };

  it('układanie: każda z podanych kolejności jest poprawna, inna nie', () => {
    const exercise: AssembleExercise = {
      ...base,
      id: 'sentence-assembly:t',
      mechanic: 'sentence-assembly',
      skill: 'production',
      kind: 'assemble',
      tokens: ['wo', 'hon', 'de', 'yomimasu', 'ie'],
      solutions: [
        ['ie', 'de', 'hon', 'wo', 'yomimasu'],
        ['hon', 'wo', 'ie', 'de', 'yomimasu'],
      ],
      model: 'Ie de hon wo yomimasu.',
    };
    const put = (tokens: string[]) => judge(exercise, { kind: 'assemble', tokens }, lexicon1);
    expect(put(['ie', 'de', 'hon', 'wo', 'yomimasu'])).toMatchObject({ correct: true, quality: 'exact' });
    expect(put(['hon', 'wo', 'ie', 'de', 'yomimasu'])).toMatchObject({ correct: true, quality: 'other-valid' });
    expect(put(['hon', 'de', 'ie', 'wo', 'yomimasu'])).toMatchObject({ correct: false, quality: 'wrong' });
    expect(put(['hon', 'de', 'ie', 'wo', 'yomimasu']).feedback).toContain('Kolejność');
    expect(put(['hon', 'wo', 'yomimasu']).feedback).toContain('wszystkich klocków');
  });

  it('wybór: liczy się identyfikator opcji, a błędna opcja nazywa pomylone hasło', () => {
    const zasshi = senseOf(lexicon1, 'sensei');
    const exercise: ChoiceExercise = {
      ...base,
      id: 'reverse-translation:t',
      mechanic: 'reverse-translation',
      skill: 'recognition',
      kind: 'choice',
      options: [
        { id: 'o1', label: zasshi.polish, sense: zasshi.id },
        { id: 'o2', label: hon.polish, sense: hon.id },
      ],
      correct: ['o2'],
    };
    expect(judge(exercise, { kind: 'choice', option: 'o2' }, lexicon1)).toMatchObject({
      correct: true,
      quality: 'exact',
    });
    expect(judge(exercise, { kind: 'choice', option: 'o1' }, lexicon1)).toMatchObject({
      correct: false,
      mistakenFor: zasshi.canonicalId,
    });
    expect(judge(exercise, { kind: 'choice', option: hon.polish }, lexicon1).correct).toBe(false);
    expect(judge(exercise, { kind: 'type', text: 'hon' }, lexicon1).correct).toBe(false);
  });

  it('świat: decyduje spełnienie celu; wskazanie innej rzeczy nazywa pomyłkę', () => {
    const sensei = senseOf(lexicon1, 'sensei');
    const exercise: WorldExercise = {
      ...base,
      id: 'object-identification:t',
      mechanic: 'object-identification',
      skill: 'recognition',
      kind: 'world',
      goal: { type: 'select', entities: ['book'] },
      model: 'hon: Książka',
      names: { book: hon.id, friend: sensei.id },
    };
    expect(judge(exercise, { kind: 'world', satisfied: true, touched: ['book'] }, lexicon1).correct).toBe(true);
    expect(judge(exercise, { kind: 'world', satisfied: false, touched: ['friend'] }, lexicon1)).toMatchObject({
      correct: false,
      mistakenFor: sensei.canonicalId,
    });
    expect(judge(exercise, { kind: 'world', satisfied: false, touched: [] }, lexicon1)).toMatchObject({
      correct: false,
      mistakenFor: null,
    });
  });
});
