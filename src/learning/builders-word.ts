import { conjugate, type VerbForm } from '../language/conjugation.ts';
import type { Sense } from '../lexicon/lexicon.ts';
import type { RelationType } from '../lexicon/annotations.ts';
import type { Exercise, TypeExercise } from './contract.ts';
import {
  candidates,
  choice,
  clash,
  distractors,
  head,
  related,
  sameMeaning,
  synonyms,
  typedLevel,
  type Base,
  type Builder,
  type Ctx,
} from './exercise-kit.ts';
import { pick, shuffle } from './random.ts';
import { ASKED_FORMS, FORM_NAMES, relativeDays, weekdays } from './tables.ts';
import {
  displayRomaji,
  polishAnswers,
  polishMeanings,
  romajiAnswers,
  shownPolish,
  soundKeys,
  typeablePolish,
} from './text.ts';

/** Zadania na samych słowach: nie potrzebują sceny ani zdań. */

const say = (text: string): string => `«${text}»`;
const unique = <T>(items: readonly T[]): T[] => [...new Set(items)];
const model = (sense: Sense): string => sense.forms[0] ?? sense.base;

/** Homonimy celu w tomach zakresu. Słowo z wyłączonego tomu dla gracza nie istnieje. */
export const scopeHomonyms = (base: Base, sense: Sense): Sense[] =>
  sense.homonyms.flatMap((id) => base.lexicon.get(id) ?? []).filter((h) => base.scope.volumes.includes(h.volume));

/** Hasło ma polskie znaczenie poza nawiasem i zapis, który da się wpisać. */
const askable = (sense: Sense): boolean => polishMeanings(sense.polish).length > 0 && romajiAnswers(sense).length > 0;

/**
 * Odpowiedź pisana w romaji: zapisy celu oraz innych haseł zakresu o tym samym znaczeniu.
 * Czasownik wolno wpisać także w formie grzecznej: „tabemasu” na pytanie o „jeść” nie jest błędem.
 */
export function typedRomaji(
  ctx: Ctx,
  target: Sense,
  also: readonly Sense[],
): Pick<TypeExercise, 'kind' | 'answerIn' | 'accepted' | 'model'> {
  const polite = inflect(target, 'masu');
  return {
    kind: 'type',
    answerIn: 'romaji',
    accepted: unique([
      ...[target, ...also, ...synonyms(ctx, target)].flatMap(romajiAnswers),
      ...(polite ? [polite] : []),
    ]),
    model: model(target),
  };
}

export const spellingHints = (answer: string): string[] => [
  `Zaczyna się na ${say(answer.charAt(0))}.`,
  `Liczba liter: ${answer.replace(/[ ']/g, '').length}.`,
];

/** 30. Polskie znaczenie → wpisz słowo. Bez listy opcji na każdym poziomie. */
export const openRecall: Builder = (ctx) => {
  const target = candidates(ctx, askable, 1)[0];
  if (!target) return null;
  return {
    ...head(ctx, {
      mechanic: 'open-recall',
      skill: 'recall',
      targets: [target],
      instruction: 'Wpisz to słowo po japońsku, w romaji.',
      signature: target.polish,
      light: spellingHints(model(target)),
      reveal: `Odpowiedź: ${say(model(target))}.`,
    }),
    prompt: { text: shownPolish(target), showSense: null },
    ...typedRomaji(ctx, target, []),
  };
};

/** Zapis japoński → polskie znaczenie. Homonim nie wchodzi: sam zapis nie wskazuje jednego znaczenia. */
function meaningOf(ctx: Ctx, mechanic: 'reverse-translation' | 'audio-identification'): Exercise | null {
  const heard = mechanic === 'audio-identification';
  if (heard && !ctx.speech) return null;
  const eligible = (s: Sense): boolean =>
    askable(s) && scopeHomonyms(ctx, s).length === 0 && (!heard || s.speechText.length > 0);
  for (const target of candidates(ctx, eligible)) {
    const common = {
      mechanic,
      skill: heard ? ('listening' as const) : ('recognition' as const),
      targets: [target],
      speak: heard ? target.speechText : null,
    };
    const prompt = { text: heard ? null : displayRomaji(target), showSense: null };
    if (!heard && typedLevel(ctx.level) && typeablePolish(target.polish)) {
      const first = polishMeanings(target.polish)[0] ?? '';
      return {
        ...head(ctx, {
          ...common,
          instruction: 'Co znaczy to słowo? Wpisz po polsku.',
          signature: `typed|${target.id}`,
          light: [`Polskie słowo zaczyna się na ${say(first.charAt(0))}.`],
          reveal: `Odpowiedź: ${say(target.polish)}.`,
        }),
        kind: 'type',
        prompt,
        answerIn: 'polish',
        accepted: polishAnswers(target.polish),
        model: target.polish,
      };
    }
    const wrong = distractors(ctx, target, { label: 'polish' });
    if (!wrong) continue;
    const built = choice(
      ctx,
      {
        ...common,
        instruction: heard ? 'Posłuchaj i wybierz znaczenie.' : 'Co znaczy to słowo?',
        light: wrong[0] ? [`To nie jest ${say(shownPolish(wrong[0]))}.`] : [],
      },
      prompt,
      { label: shownPolish(target), sense: target },
      wrong.map((s) => ({ label: shownPolish(s), sense: s })),
    );
    if (built) return built;
  }
  return null;
}

/** 31. Romaji → polski. */
export const reverseTranslation: Builder = (ctx) => meaningOf(ctx, 'reverse-translation');
/** 23. Rozpoznaj słowo ze słuchu. Wymaga japońskiego głosu. */
export const audioIdentification: Builder = (ctx) => meaningOf(ctx, 'audio-identification');

/**
 * 27. Homonim: zapis ma kilka znaczeń. Zadanie podaje pozostałe znaczenia i pyta o brakujące,
 * więc poprawna odpowiedź jest dokładnie jedna, a kontekstem są znaczenia już pokazane.
 */
export const homonym: Builder = (ctx) => {
  const shownFor = (s: Sense): Sense[] => unique(scopeHomonyms(ctx, s).flatMap((h) => ctx.rep(h.id) ?? []));
  for (const target of candidates(ctx, (s) => askable(s) && shownFor(s).length > 0)) {
    const all = scopeHomonyms(ctx, target);
    const shown = shownFor(target).filter((s) => s.canonicalId !== target.canonicalId);
    // „kawaii: Uroczy” i „kawaii: uroczy/a!” to u autora dwa wpisy tego samego znaczenia: pytanie o „drugie znaczenie” nie miałoby sensu.
    if (shown.some((s) => sameMeaning(s, target))) continue;
    // Znaczenie spoza zakresu też jest prawdziwym znaczeniem tego zapisu: gdyby go nie pokazać, pytanie „które jeszcze” miałoby dwie odpowiedzi.
    if (shown.length === 0 || all.some((h) => !shown.some((s) => s.canonicalId === h.canonicalId))) continue;
    const sounds = new Set(shown.flatMap(romajiAnswers).map((a) => soundKeys(a).strict));
    const shared = romajiAnswers(target).find((a) => sounds.has(soundKeys(a).strict)) ?? model(target);
    const wrong = distractors(ctx, target, { label: 'polish', avoid: all });
    if (!wrong) continue;
    const built = choice(
      ctx,
      {
        mechanic: 'homonym',
        skill: 'recognition',
        targets: [target],
        instruction: 'To słowo ma jeszcze jedno znaczenie. Które?',
        light: wrong[0] ? [`To nie jest ${say(shownPolish(wrong[0]))}.`] : [],
      },
      { text: `${shared}: ${shown.map(shownPolish).join('; ')}`, showSense: null },
      { label: shownPolish(target), sense: target },
      wrong.map((s) => ({ label: shownPolish(s), sense: s })),
    );
    if (built) return built;
  }
  return null;
};

/**
 * Relacje, w których poprawna odpowiedź jest jedna i da się to sprawdzić. Relacje typowości
 * (acts-on, describes, used-with, located-in, category) nie są tu używane: adnotacje nie są
 * wyczerpujące, więc nie da się dowieść, że inne słowo jest błędne.
 */
const CRISP: Partial<Record<RelationType, string>> = {
  antonym: 'Wybierz przeciwieństwo tego słowa.',
  converse: 'Wybierz czynność odwrotną.',
  sequence: 'Te słowa idą po kolei. Co następuje po tym?',
};

/** 26. Połącz słowa relacją z adnotacji. Bez adnotacji zadanie nie powstaje. */
export const semanticAssociation: Builder = (ctx) => {
  const { lexicon } = ctx;
  const pairs: Array<{ type: RelationType; from: Sense; to: Sense }> = [];
  for (const r of lexicon.relations) {
    if (!CRISP[r.type]) continue;
    const a = ctx.rep(r.from);
    const b = ctx.rep(r.to);
    if (!a || !b || a.canonicalId === b.canonicalId) continue;
    pairs.push({ type: r.type, from: a, to: b });
    // Przeciwieństwo i odwrotność działają w obie strony; następstwo tylko w jedną.
    if (r.type !== 'sequence') pairs.push({ type: r.type, from: b, to: a });
  }
  const wanted = ctx.wanted;
  const usable = pairs.filter((p) => (wanted ? p.to.canonicalId === wanted.canonicalId : ctx.isStudy(p.to)));
  for (const { type, from, to } of shuffle(ctx.rng, usable).slice(0, 24)) {
    if (clash(lexicon, from, to)) continue;
    // Wszystko, co jakkolwiek wiąże się ze słowem z pytania, mogłoby uchodzić za poprawne.
    const wrong = distractors(ctx, to, { label: 'romaji', avoid: [from], allow: (s) => !related(lexicon, from, s) });
    if (!wrong) continue;
    const built = choice(
      ctx,
      {
        mechanic: 'semantic-association',
        skill: 'recognition',
        targets: [to],
        instruction: CRISP[type] ?? '',
        light: [`Szukane słowo znaczy ${say(to.polish)}.`],
      },
      { text: displayRomaji(from), showSense: null },
      { label: displayRomaji(to), sense: to },
      wrong.map((s) => ({ label: displayRomaji(s), sense: s })),
    );
    if (built) return built;
  }
  return null;
};

/** 40. Para z własnych pomyłek gracza: oba słowa obok siebie, jedno pytanie. */
export const adaptiveContrast: Builder = (ctx) => {
  const pairs: Array<{ target: Sense; other: Sense; count: number }> = [];
  for (const [key, record] of Object.entries(ctx.memory)) {
    const target = ctx.rep(key);
    if (!target) continue;
    for (const [otherKey, count] of Object.entries(record.confusions)) {
      const other = ctx.rep(otherKey);
      if (other && count > 0 && !clash(ctx.lexicon, target, other)) pairs.push({ target, other, count });
    }
  }
  const wanted = ctx.wanted;
  const mine = pairs.filter((p) => (wanted ? p.target.canonicalId === wanted.canonicalId : ctx.isStudy(p.target)));
  const ordered = shuffle(ctx.rng, mine).sort((a, b) => b.count - a.count);
  for (const { target, other } of ordered.slice(0, 12)) {
    // Kierunek zależy od ziarna; zapis homonimu nie może być pytaniem o znaczenie.
    const toRomaji = ctx.rng() < 0.5 || scopeHomonyms(ctx, target).length > 0;
    const label = (s: Sense): string => (toRomaji ? displayRomaji(s) : shownPolish(s));
    const extra = distractors(ctx, target, { label: toRomaji ? 'romaji' : 'polish', avoid: [other], count: 2, min: 1 });
    if (!extra || !askable(target)) continue;
    const built = choice(
      ctx,
      {
        mechanic: 'adaptive-contrast',
        skill: 'recognition',
        targets: [target],
        instruction: 'Te słowa łatwo pomylić. Wybierz właściwe.',
        light: [`To nie jest ${say(label(extra[0] ?? other))}.`],
      },
      { text: toRomaji ? shownPolish(target) : displayRomaji(target), showSense: null },
      { label: label(target), sense: target },
      [other, ...extra].map((s) => ({ label: label(s), sense: s })),
    );
    if (built) return built;
  }
  return null;
};

const DISTRACTOR_FORMS: readonly VerbForm[] = [
  'dictionary',
  'masu',
  'mashita',
  'masen',
  'te',
  'ta',
  'nai',
  'tai',
  'potential',
];

/**
 * Formy, których czasownik nie tworzy. To, co dzieje się samo (aru, aku, furu „pada”), nie ma „mogę” ani
 * „chcę”; kilka czasowników nie ma tylko „mogę” (wakaru). Znaczniki pochodzą z adnotacji haseł.
 */
const lacks = (verb: Sense, form: VerbForm): boolean =>
  (form === 'potential' && (verb.tags.includes('samoistne') || verb.tags.includes('bez-moge'))) ||
  (form === 'tai' && verb.tags.includes('samoistne'));

/**
 * Forma czasownika wyłącznie z `conjugate`; null, gdy hasła nie da się odmienić (grupa niezgodna z końcówką)
 * albo gdy czasownik takiej formy nie tworzy.
 */
export function inflect(verb: Sense, form: VerbForm): string | null {
  if (!verb.verbGroup || lacks(verb, form)) return null;
  try {
    const text = conjugate(verb.base, verb.verbGroup, form);
    // Przy „móc” rzecz stoi z „ga”: geemu wo suru → geemu ga dekiru.
    return form === 'potential' ? text.replace(/ wo dekiru$/, ' ga dekiru') : text;
  } catch {
    return null;
  }
}

/**
 * 19. Czasownik i żądana forma. Hasło stoi w poleceniu, więc odpowiedź mówi o znajomości formy,
 * a nie słowa: pamięć zapisuje ją w statystyce umiejętności i nie rusza karty.
 * Hasło z nierozstrzygniętą poprawką pisowni nie wchodzi, bo jego odmiana byłaby niepewna.
 */
export const conjugation: Builder = (ctx) => {
  const eligible = (s: Sense): boolean => !!s.verbGroup && !s.correction && inflect(s, 'masu') !== null;
  for (const target of candidates(ctx, eligible)) {
    const form = pick(
      ctx.rng,
      ASKED_FORMS.filter((asked) => inflect(target, asked) !== null),
    );
    const answer = form ? inflect(target, form) : null;
    if (!form || !answer) continue;
    const common = { mechanic: 'conjugation' as const, skill: 'production' as const, targets: [target] };
    const prompt = { text: `${target.base} (${target.polish}) → ${FORM_NAMES[form] ?? form}`, showSense: null };
    const light = [`Grupa czasownika: ${target.verbGroup}.`];
    if (typedLevel(ctx.level))
      return {
        ...head(ctx, {
          ...common,
          instruction: 'Wpisz czasownik w podanej formie.',
          signature: `${form}|typed`,
          light,
          reveal: `Odpowiedź: ${say(answer)}.`,
        }),
        kind: 'type',
        prompt,
        answerIn: 'romaji',
        accepted: [answer],
        model: answer,
      };
    const taken = new Set([soundKeys(answer).strict]);
    const others: string[] = [];
    for (const other of shuffle(ctx.rng, DISTRACTOR_FORMS)) {
      const text = other === form ? null : inflect(target, other);
      if (!text || taken.has(soundKeys(text).strict)) continue;
      taken.add(soundKeys(text).strict);
      others.push(text);
    }
    const built = choice(
      ctx,
      { ...common, instruction: 'Wybierz podaną formę czasownika.', light },
      prompt,
      { label: answer, sense: null },
      others.slice(0, 3).map((label) => ({ label, sense: null })),
    );
    if (built && others.length >= 2) return built;
  }
  return null;
};

/**
 * 15. Kalendarz: dziś jest podany dzień tygodnia; jaki dzień będzie jutro, a jaki był wczoraj.
 * Zadanie składa się z samych haseł autora, bez układania japońskiego zdania.
 */
export const calendar: Builder = (ctx) => {
  const days = weekdays(ctx.lexicon).flatMap(({ index, sense }) => {
    const rep = ctx.rep(sense.id);
    return rep ? [{ index, sense: rep }] : [];
  });
  const shifts = relativeDays(ctx.lexicon).flatMap(({ offset, sense }) => {
    const rep = ctx.rep(sense.id);
    return rep ? [{ offset, sense: rep }] : [];
  });
  const today = shifts.find((s) => s.offset === 0)?.sense;
  if (!today || new Set(days.map((d) => d.index)).size < 7) return null;
  const dayAt = (index: number): Sense | undefined => days.find((d) => d.index === ((index % 7) + 7) % 7)?.sense;
  const wanted = ctx.wanted;
  const questions = shuffle(
    ctx.rng,
    shifts.filter((s) => s.offset !== 0).flatMap((shift) => [0, 1, 2, 3, 4, 5, 6].map((start) => ({ shift, start }))),
  );
  for (const { shift, start } of questions) {
    const given = dayAt(start);
    const answer = dayAt(start + shift.offset);
    if (!given || !answer) continue;
    // Oceniane są tylko hasła z zakresu nauki; drugie słowo pary jest wtedy pomocą.
    const asked = (t: Sense): boolean => t.canonicalId === wanted?.canonicalId;
    const targets = [shift.sense, answer].filter((t) => asked(t) || ctx.isStudy(t));
    if (targets.length === 0 || (wanted && !targets.some(asked))) continue;
    const common = { mechanic: 'calendar' as const, targets, light: [`${model(shift.sense)}: ${shift.sense.polish}.`] };
    const prompt = { text: `${model(today)} = ${model(given)} · ${model(shift.sense)} = ?`, showSense: null };
    if (typedLevel(ctx.level))
      return {
        ...head(ctx, {
          ...common,
          skill: 'recall',
          instruction: 'Jaki to dzień tygodnia? Wpisz w romaji.',
          signature: `${prompt.text}|typed`,
          reveal: `Odpowiedź: ${say(model(answer))}.`,
        }),
        prompt,
        ...typedRomaji(ctx, answer, []),
      };
    const wrong = shuffle(
      ctx.rng,
      days.filter((d) => d.sense.canonicalId !== answer.canonicalId && !clash(ctx.lexicon, answer, d.sense)),
    ).slice(0, 3);
    const built = choice(
      ctx,
      { ...common, skill: 'recognition', instruction: 'Jaki to dzień tygodnia?' },
      prompt,
      { label: model(answer), sense: answer },
      wrong.map((d) => ({ label: model(d.sense), sense: d.sense })),
    );
    if (built && wrong.length >= 2) return built;
  }
  return null;
};
