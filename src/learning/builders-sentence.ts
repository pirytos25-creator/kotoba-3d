import { foldPolish, type Sense } from '../lexicon/lexicon.ts';
import type { Frame } from '../semantics/contract.ts';
import type { AssembleExercise, Exercise } from './contract.ts';
import { permutations, phrasing, type Word } from './corpus.ts';
import {
  cached,
  choice,
  head,
  outsideVolumes,
  synonyms,
  usableSentences,
  type Builder,
  type Ctx,
  type Support,
  type Usable,
} from './exercise-kit.ts';
import { nameThing } from './builders-scene.ts';
import { spellingHints } from './builders-word.ts';
import { shuffle } from './random.ts';
import { PARTICLE_GLOSS, particleSenses, SAFE_PARTICLE_DISTRACTORS } from './tables.ts';
import { cleanRomaji, polishMeanings, romajiAnswers } from './text.ts';

/** Zadania na zdaniach: zdania autora z zakresu, a gdy jest silnik zdań i scena, także jego podpowiedzi. */

const say = (text: string): string => `«${text}»`;
const unique = <T>(items: readonly T[]): T[] => [...new Set(items)];
const sameSense = (a: Sense, b: Sense | null | undefined): boolean => !!b && a.canonicalId === b.canonicalId;
const COPULA = ['desu', 'deshita', 'da'];

/** Słowo, które może być orzeczeniem samo: czasownik albo przymiotnik. Rzeczownik przed „desu” nim nie jest. */
const predicative = (word: Word): boolean =>
  word.form !== null ||
  word.senses.some((s) => s.verbGroup !== null || s.pos === 'i-adjective' || s.pos === 'na-adjective');

interface Assembly {
  blocks: string[];
  solutions: string[][];
}

/**
 * Klocki i wszystkie poprawne kolejności zdania autora. Zdanie odpada, gdy istnieje inna poprawna
 * kolejność, której nie da się wyliczyć: kilka fraz o nieprzestawialnych partykułach albo zdanie
 * „A wa B desu” z rzeczownikiem, które po odwróceniu („B wa A desu”) nadal jest poprawne.
 */
function assemblyOf(usable: Usable): Assembly | null {
  const { analysed } = usable;
  const { phrases, tail, movable } = phrasing(analysed);
  const blocks = analysed.words.map((w) => w.text);
  if (blocks.length < 3 || blocks.length > 9) return null;
  if (phrases.length >= 2 && !movable) return null;
  const tailWords = analysed.words.slice(analysed.words.length - tail.length);
  const [first, second] = tailWords;
  if (phrases.length >= 1 && first && second && COPULA.includes(second.text) && !predicative(first)) return null;
  const orders = movable ? permutations(phrases) : [phrases];
  return { blocks, solutions: orders.map((order) => [...order.flat(), ...tail]) };
}

/** Tasuje klocki tak, żeby układ startowy nie był już rozwiązaniem. */
function scramble(ctx: Ctx, assembly: Assembly): string[] {
  const solved = new Set(assembly.solutions.map((s) => s.join(' ')));
  let tokens = shuffle(ctx.rng, assembly.blocks);
  for (let turn = 0; turn < assembly.blocks.length && solved.has(tokens.join(' ')); turn++)
    tokens = [...tokens.slice(1), tokens[0] as string];
  return tokens;
}

interface Source {
  polish: string;
  romaji: string;
  assembly: Assembly;
  targets: Sense[];
  support: readonly Support[];
  context: string | undefined;
}

/** Oceniane słowa zdania: te, które należą do haseł do nauki. Zdanie bez takiego słowa nie jest zadaniem. */
const gradedOf = (ctx: Ctx, senses: readonly Sense[]): Sense[] =>
  unique(senses.filter((s) => ctx.isStudy(s) || sameSense(s, ctx.wanted)));

function authorSources(ctx: Ctx): Source[] {
  const all = cached(ctx, 'assemblies', () =>
    usableSentences(ctx).flatMap((usable) => {
      const assembly = assemblyOf(usable);
      return assembly ? [{ usable, assembly }] : [];
    }),
  );
  return all.flatMap(({ usable, assembly }) => {
    const targets = gradedOf(
      ctx,
      usable.graded.map((g) => g.sense),
    );
    const { sentence } = usable.analysed;
    return targets.length > 0
      ? [
          {
            polish: sentence.polish,
            romaji: sentence.romaji,
            assembly,
            targets,
            support: usable.support,
            context: sentence.id,
          },
        ]
      : [];
  });
}

/** Rama w postaci do porównania: kto, co, na czym. Dwie kolejności o tej samej ramie znaczą to samo. */
const frameKey = (frame: Frame | null): string =>
  frame
    ? JSON.stringify([
        frame.type,
        frame.predicate?.sense ?? frame.predicate?.dictionary ?? null,
        frame.tense,
        frame.polarity,
        frame.modality,
        frame.question,
        Object.entries(frame.roles)
          .map(([role, ref]) => `${role}:${ref.sense ?? ref.surface}`)
          .sort(),
      ])
    : '';

/** Zdania podpowiadane przez silnik dla tej sceny. Inna kolejność fraz jest uznana tylko wtedy, gdy silnik odczyta ją tak samo. */
function engineSources(ctx: Ctx): Source[] {
  const { engine, world, lexicon, scope } = ctx;
  if (!engine || !world) return [];
  const out: Source[] = [];
  for (const d of engine.suggest(world.sim, world.context, 24)) {
    const tokens = d.tokens.filter((t) => cleanRomaji(t.text));
    if (tokens.length < 3 || tokens.length > 9 || tokens.some((t) => outsideVolumes(lexicon, scope, t.sense))) continue;
    const targets = gradedOf(
      ctx,
      tokens.flatMap((t) => (t.graded && t.sense ? (ctx.rep(t.sense) ?? []) : [])),
    );
    if (targets.length === 0) continue;
    const blocks = tokens.map((t) => cleanRomaji(t.text));
    const phrases: string[][] = [];
    let current: string[] = [];
    tokens.forEach((t, at) => {
      current.push(blocks[at] as string);
      if (t.kind === 'particle' && tokens[at + 1]?.kind !== 'particle' && at < tokens.length - 1) {
        phrases.push(current);
        current = [];
      }
    });
    const wanted = frameKey(d.frame);
    const others =
      phrases.length >= 2 && phrases.length <= 3
        ? permutations(phrases)
            .slice(1)
            .map((order) => [...order.flat(), ...current])
            .filter((order) => {
              const parsed = engine.parse(order.join(' '), world.context);
              return parsed.status === 'ok' && frameKey(parsed.frame) === wanted;
            })
        : [];
    out.push({
      polish: d.polish,
      romaji: d.romaji,
      assembly: { blocks, solutions: [blocks, ...others] },
      targets,
      support: tokens
        .filter((t) => !(t.sense && ctx.rep(t.sense)))
        .map((t) => ({ romaji: cleanRomaji(t.text), polish: t.polish })),
      context: undefined,
    });
  }
  return out;
}

function assemble(
  ctx: Ctx,
  mechanic: 'sentence-assembly' | 'source-sentence',
  sources: readonly Source[],
): AssembleExercise | null {
  const wanted = ctx.wanted;
  const asked = sources.filter((s) => !wanted || s.targets.some((t) => sameSense(t, wanted)));
  const source = shuffle(ctx.rng, asked)[0];
  if (!source) return null;
  const first = source.assembly.solutions[0]?.[0] ?? '';
  return {
    ...head(ctx, {
      mechanic,
      skill: 'production',
      targets: source.targets,
      instruction: mechanic === 'source-sentence' ? 'Odtwórz zdanie autora z klocków.' : 'Ułóż zdanie o tym znaczeniu.',
      signature: source.romaji,
      light: [`Zdanie zaczyna się od ${say(first)}.`],
      reveal: `Wzorzec: ${say(source.romaji)}.`,
      support: source.support,
      ...(source.context !== undefined && { context: source.context }),
    }),
    kind: 'assemble',
    prompt: { text: source.polish, showSense: null },
    tokens: scramble(ctx, source.assembly),
    solutions: source.assembly.solutions,
    model: source.romaji,
  };
}

/** 16. Ułóż zdanie: podpowiedzi silnika dla sceny, a gdy ich nie ma, zdania autora z zakresu. */
export const sentenceAssembly: Builder = (ctx) => {
  const fromEngine = engineSources(ctx);
  // Co drugie zadanie zostaje przy zdaniach autora, żeby scena nie wyparła materiału.
  const preferEngine = fromEngine.length > 0 && ctx.rng() < 0.5;
  return (
    assemble(ctx, 'sentence-assembly', preferEngine ? fromEngine : authorSources(ctx)) ??
    assemble(ctx, 'sentence-assembly', preferEngine ? authorSources(ctx) : fromEngine)
  );
};

/** 38. Odtwórz zdanie autora. Zawsze z materiału, nigdy z silnika; zdanie trafia do pamięci jako kontekst. */
export const sourceSentence: Builder = (ctx) => assemble(ctx, 'source-sentence', authorSources(ctx));

/** Zdanie autora z jednym słowem zastąpionym luką, w zapisie autora. */
function withGap(usable: Usable, word: Word): string {
  const { raw } = usable.analysed;
  const tail = /[.,!?…]+$/.exec(raw[word.to - 1] ?? '')?.[0] ?? '';
  return [...raw.slice(0, word.from), `___${tail}`, ...raw.slice(word.to)].join(' ');
}

/**
 * 18. Wybierz partykułę w zdaniu autora. Błędne odpowiedzi pochodzą z krótkiej listy partykuł,
 * które w tym miejscu nie dają zdania o tym samym znaczeniu; silnik zdań, jeśli jest, odrzuca
 * dodatkowo każdą, z którą odczytuje zdanie tak samo jak zdanie autora, oraz każdą, którą rozumie,
 * gdy samego zdania autora nie rozumie (wtedy nie ma czego porównać).
 */
export const particleSelection: Builder = (ctx) => {
  const { lexicon, engine } = ctx;
  const inPool = (romaji: string): Sense | undefined =>
    particleSenses(lexicon, romaji).flatMap((s) => ctx.rep(s.id) ?? [])[0];
  const wanted = ctx.wanted;
  const gaps: Array<{ usable: Usable; word: Word; target: Sense; beforeVerb: boolean }> = [];
  for (const usable of usableSentences(ctx)) {
    const { words } = usable.analysed;
    words.forEach((word, at) => {
      const before = words[at - 1];
      const after = words[at + 1];
      if (word.kind !== 'particle' || !SAFE_PARTICLE_DISTRACTORS[word.text] || !before || !after) return;
      // Po orzeczeniu „kara”, „ga”, „to” są spójnikami, a obok drugiej partykuły tworzą złożenie: to inne zadania.
      if (
        before.kind === 'particle' ||
        after.kind === 'particle' ||
        predicative(before) ||
        COPULA.includes(before.text)
      )
        return;
      const target = inPool(word.text);
      if (!target || !(wanted ? sameSense(target, wanted) : ctx.isStudy(target))) return;
      // Luka tuż przed zwykłym czasownikiem kończącym zdanie („anime ___ mimasu”). Hasło wielowyrazowe
      // („kami wo tokasu”) zaczyna się od rzeczownika, więc się nie liczy.
      const beforeVerb =
        after.to - after.from === 1 &&
        after.senses.length > 0 &&
        after.senses.every((s) => s.verbGroup !== null && !s.base.endsWith(' suru')) &&
        words.slice(at + 2).every((w) => w.kind === 'helper' || w.kind === 'particle');
      gaps.push({ usable, word, target, beforeVerb });
    });
  }
  const context = ctx.world?.context ?? {
    actor: ctx.facts.actors[0] ?? '',
    selected: null,
    focusRoom: null,
    history: [],
  };
  for (const { usable, word, target, beforeVerb } of shuffle(ctx.rng, gaps).slice(0, 24)) {
    const { sentence, raw } = usable.analysed;
    const original = engine?.parse(raw.join(' '), context);
    const wrong = (SAFE_PARTICLE_DISTRACTORS[word.text] ?? [])
      .flatMap((romaji) => {
        const sense = inPool(romaji);
        return sense ? [{ romaji, sense }] : [];
      })
      // „no” przed rzeczownikiem daje poprawną grupę („eki no doko”, „heya no souji shimasu”), więc jest
      // błędną odpowiedzią tylko tam, gdzie po luce stoi sam czasownik.
      .filter(({ romaji }) => romaji !== 'no' || beforeVerb)
      .filter(({ romaji }) => {
        if (!engine || !original) return true;
        const parsed = engine.parse([...raw.slice(0, word.from), romaji, ...raw.slice(word.to)].join(' '), context);
        if (parsed.status !== 'ok') return true;
        // Silnik rozumie zdanie z inną partykułą. Błędną odpowiedzią zostaje ona tylko wtedy, gdy silnik
        // rozumie też zdanie autora i czyta oba inaczej („hon ga yomimasu” to nie „hon wo yomimasu”).
        return original.status === 'ok' && frameKey(parsed.frame) !== frameKey(original.frame);
      });
    if (wrong.length < 2) continue;
    const built = choice(
      ctx,
      {
        mechanic: 'particle-selection',
        skill: 'recognition',
        targets: [target],
        instruction: 'Wybierz partykułę, z którą zdanie znaczy to, co po polsku.',
        light: [`Funkcja szukanej partykuły: ${PARTICLE_GLOSS[word.text] ?? ''}.`],
        support: usable.support,
        context: sentence.id,
      },
      { text: `${withGap(usable, word)}\n${sentence.polish}`, showSense: null },
      { label: word.text, sense: target },
      shuffle(ctx.rng, wrong)
        .slice(0, 3)
        .map(({ romaji, sense }) => ({ label: romaji, sense })),
    );
    if (built) return built;
  }
  return null;
};

/**
 * Czy polskie tłumaczenie zdania zawiera znaczenie hasła, rozpoznane po początku słowa („książka”
 * w „Czytam książkę”). Rozbiór zdań nie rozstrzyga znaczeń: „yoku” to u autora „często”, a w zdaniu
 * bywa „dobrze”. Luka w miejscu słowa ma sens tylko tam, gdzie zdanie używa go w znaczeniu z hasła.
 */
function attested(sense: Sense, polish: string): boolean {
  const words = foldPolish(polish).split(' ');
  return polishMeanings(sense.polish).some((meaning) => {
    const first = meaning.split(' ')[0] ?? '';
    const length = first.length <= 4 ? first.length - 1 : Math.max(3, Math.ceil(first.length * 0.6));
    const stem = first.slice(0, length);
    return stem.length >= 2 && words.some((w) => w.startsWith(stem));
  });
}

/**
 * 39. Znane słowo w nowym miejscu: zdanie autora, którego gracz jeszcze nie widział, z luką
 * w miejscu tego słowa. Gdy takiego zdania nie ma, rzecz o tej nazwie w scenie, w której słowo
 * jeszcze nie padło. Słowo bez żadnej odpowiedzi w pamięci nie jest „znane” i tu nie trafia.
 */
export const contextVariation: Builder = (ctx) => {
  const record = (s: Sense) => ctx.memory[s.canonicalId];
  const known = (s: Sense): boolean => (record(s)?.history.length ?? 0) > 0;
  const fresh = (s: Sense, context: string): boolean => !record(s)?.contexts.includes(context);
  const wanted = ctx.wanted;
  const asks = (s: Sense): boolean => (wanted ? sameSense(s, wanted) : ctx.isStudy(s)) && known(s);

  const gaps = usableSentences(ctx).flatMap((usable) =>
    usable.graded
      // Luka tylko w miejscu słowa nieodmienionego: przy czasowniku poprawnych form byłoby kilka.
      .filter(
        ({ word, sense }) =>
          word.form === null &&
          asks(sense) &&
          fresh(sense, usable.analysed.sentence.id) &&
          attested(sense, usable.analysed.sentence.polish) &&
          // W konkretnym zdaniu pasuje jedno słowo: hasło mające w zakresie synonim dałoby lukę o dwóch odpowiedziach.
          synonyms(ctx, sense).length === 0,
      )
      .map((g) => ({ usable, ...g })),
  );
  const gap = shuffle(ctx.rng, gaps)[0];
  if (gap) {
    const { sentence } = gap.usable.analysed;
    const text = `${withGap(gap.usable, gap.word)}\n${sentence.polish}`;
    const exercise: Exercise = {
      ...head(ctx, {
        mechanic: 'context-variation',
        skill: 'context',
        targets: [gap.sense],
        instruction: 'Znasz to słowo. Uzupełnij nim zdanie.',
        signature: text,
        light: spellingHints(gap.word.text),
        reveal: `Odpowiedź: ${say(gap.word.text)}.`,
        support: gap.usable.support,
        context: sentence.id,
      }),
      kind: 'type',
      prompt: { text, showSense: null },
      answerIn: 'romaji',
      accepted: romajiAnswers(gap.sense),
      model: gap.word.text,
    };
    return exercise;
  }

  const place = ctx.facts.place;
  const things = ctx.things.filter((t) => asks(t.primary) && fresh(t.primary, place));
  for (const thing of shuffle(ctx.rng, things).slice(0, 12)) {
    const built = nameThing(ctx, thing, thing.primary, {
      mechanic: 'context-variation',
      typed: true,
      skill: 'context',
      instruction: 'Znasz to słowo. Nazwij rzecz w tym miejscu.',
      context: place,
    });
    if (built) return built;
  }
  return null;
};
