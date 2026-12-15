import type { Sense } from '../lexicon/lexicon.ts';
import { calendar as calendarOnPaper, typedRomaji } from './builders-word.ts';
import type { Exercise, SceneFacts } from './contract.ts';
import { choice, head, supportFor, typedLevel, type Builder, type Ctx } from './exercise-kit.ts';
import { pick, shuffle } from './random.ts';
import { numerals, relativeDays, weekdays } from './tables.ts';
import { capitalize } from './text.ts';

/** Zadania przy zegarze świata: ilość na tacy, dni w ogrodzie, pogoda i pora dnia. */

const say = (text: string): string => `«${text}»`;
const model = (sense: Sense): string => sense.forms[0] ?? sense.base;
const sameSense = (a: Sense, b: Sense | null | undefined): boolean => !!b && a.canonicalId === b.canonicalId;
const wrap = (value: number, round: number): number => ((value % round) + round) % round;

/** Po polsku z liczebnikiem: 1 rzecz, 2 rzeczy, 5 rzeczy. */
const things = (count: number): string => `${count} ${count === 1 ? 'rzecz' : 'rzeczy'}`;

/** 12. Połóż na tacy tyle rzeczy, ile mówi liczebnik. */
export const quantityManifestation: Builder = (ctx) => {
  const { tally } = ctx.facts;
  if (!tally) return null;
  const asked = numerals(ctx.lexicon).flatMap(({ value, sense }) => {
    const rep = ctx.rep(sense.id);
    if (!rep || value > tally.max || value === tally.count) return [];
    return (ctx.wanted ? sameSense(rep, ctx.wanted) : ctx.isStudy(rep)) ? [{ value, sense: rep }] : [];
  });
  const chosen = pick(ctx.rng, asked);
  if (!chosen) return null;
  const text = model(chosen.sense);
  return {
    ...head(ctx, {
      mechanic: 'quantity-manifestation',
      skill: 'recognition',
      targets: [chosen.sense],
      instruction: 'Połóż na tacy dokładnie tyle kamieni.',
      signature: text,
      light: ['Liczbę kamieni zmienisz na karcie tacy albo na karcie stolika z kropkami.'],
      reveal: `To ${things(chosen.value)}.`,
    }),
    kind: 'world',
    prompt: { text, showSense: null },
    goal: { type: 'count', kind: tally.kind, count: chosen.value, host: tally.host },
    model: `${text}: ${things(chosen.value)}`,
  };
};

interface Garden {
  /** Znak dnia tygodnia w ogrodzie: indeks 0 = poniedziałek. */
  posts: ReadonlyArray<{ index: number; sense: Sense; entity: string }>;
  today: number;
  shifts: ReadonlyArray<{ offset: number; sense: Sense }>;
}

/** Krąg dni w ogrodzie; null, gdy w tym miejscu nie stoi cały tydzień albo nie widać, który dzień jest dziś. */
function gardenOf(ctx: Ctx): Garden | null {
  const posts = weekdays(ctx.lexicon).flatMap(({ index, sense }) => {
    const rep = ctx.rep(sense.id);
    const thing = rep && ctx.things.find((t) => sameSense(t.primary, rep) && t.raw.traits.includes('sign'));
    return rep && thing ? [{ index, sense: rep, entity: thing.entity }] : [];
  });
  const lit = posts.filter((p) => ctx.things.find((t) => t.entity === p.entity)?.raw.state.on === true);
  if (new Set(posts.map((p) => p.index)).size < 7 || lit.length !== 1) return null;
  const shifts = relativeDays(ctx.lexicon).flatMap(({ offset, sense }) => {
    const rep = ctx.rep(sense.id);
    return rep ? [{ offset, sense: rep }] : [];
  });
  return { posts, today: lit[0]!.index, shifts };
}

const nameMap = (ctx: Ctx): Record<string, string> =>
  Object.fromEntries(ctx.things.map((t) => [t.entity, t.primary.id]));

/** Wskaż w ogrodzie dzień, który nazywa słowo „jutro”, „wczoraj”, „pojutrze”. */
function pointAtDay(ctx: Ctx, garden: Garden): Exercise | null {
  const asked = garden.shifts.filter(
    (s) => s.offset !== 0 && (ctx.wanted ? sameSense(s.sense, ctx.wanted) : ctx.isStudy(s.sense)),
  );
  const shift = pick(ctx.rng, asked);
  const day = shift && garden.posts.find((p) => p.index === wrap(garden.today + shift.offset, 7));
  if (!shift || !day) return null;
  // Latarnia tego dnia stoi obok znaku, więc też jest poprawnym wskazaniem.
  const lantern = ctx.things.filter((t) => sameSense(t.primary, shift.sense)).map((t) => t.entity);
  return {
    ...head(ctx, {
      mechanic: 'calendar',
      skill: 'recognition',
      targets: [shift.sense],
      instruction: 'W ogrodzie świeci dzisiejszy dzień. Wskaż dzień, który nazywa to słowo.',
      signature: `${model(shift.sense)}|${garden.today}`,
      light: ['Dni idą po kręgu tak, jak wskazówka zegara.'],
      reveal: `${capitalize(model(shift.sense))}: ${shift.sense.polish}.`,
    }),
    kind: 'world',
    prompt: { text: model(shift.sense), showSense: null },
    goal: { type: 'select', entities: [day.entity, ...lantern] },
    model: `${model(shift.sense)}: ${shift.sense.polish}`,
    names: nameMap(ctx),
  };
}

/** Ustaw dzień tak, żeby zdanie ze wzorca autora („Kyou wa ka youbi desu.”) było prawdą. */
function makeTrue(ctx: Ctx, garden: Garden): Exercise | null {
  const options = shuffle(
    ctx.rng,
    garden.shifts.flatMap((shift) => garden.posts.map((day) => ({ shift, day }))),
  );
  for (const { shift, day } of options) {
    const goal = wrap(day.index - shift.offset, 7);
    const asked = (s: Sense): boolean => sameSense(s, ctx.wanted);
    const targets = [day.sense, shift.sense].filter((s) => asked(s) || ctx.isStudy(s));
    if (goal === garden.today || targets.length === 0 || (ctx.wanted && !targets.some(asked))) continue;
    const be = shift.offset < 0 ? 'deshita' : 'desu';
    const text = `${capitalize(model(shift.sense))} wa ${model(day.sense)} ${be}.`;
    const support = supportFor(ctx, ['wa', be]);
    if (!support) return null;
    const wanted = garden.posts.find((p) => p.index === goal)!;
    return {
      ...head(ctx, {
        mechanic: 'calendar',
        skill: 'recognition',
        targets,
        instruction: 'Ustaw dzień tygodnia tak, żeby to zdanie było prawdą.',
        signature: text,
        light: [`${capitalize(model(shift.sense))}: ${shift.sense.polish}.`],
        reveal: `Dzisiaj musi być ${say(model(wanted.sense))}.`,
        support,
      }),
      kind: 'world',
      prompt: { text, showSense: null },
      goal: { type: 'calendar', weekday: goal },
      model: `Kyou wa ${model(wanted.sense)} desu.`,
    };
  }
  return null;
}

/** 15. Kalendarz: w ogrodzie zegara na prawdziwym kręgu dni, gdzie indziej na samych słowach. */
export const calendar: Builder = (ctx) => {
  const garden = gardenOf(ctx);
  if (!garden) return calendarOnPaper(ctx);
  const order = shuffle(ctx.rng, [pointAtDay, makeTrue, calendarOnPaper]);
  for (const build of order) {
    const exercise = build(ctx, garden);
    if (exercise) return exercise;
  }
  return null;
};

const MONTHS = 'styczeń luty marzec kwiecień maj czerwiec lipiec sierpień wrzesień październik listopad grudzień'.split(
  ' ',
);
const two = (value: number): string => String(value).padStart(2, '0');

type Sky = NonNullable<SceneFacts['sky']>;

/**
 * O co wolno zapytać, patrząc na świat. Pora dnia tylko w środku swojego przedziału: o siedemnastej
 * jedni powiedzą „dzień”, a inni „wieczór”, więc gra o to nie pyta.
 */
const QUESTIONS: ReadonlyArray<{
  group: Sky['words'][number]['group'];
  ask: string;
  evidence(sky: Sky): string | null;
  clear(sky: Sky): boolean;
}> = [
  {
    group: 'weather',
    ask: 'Popatrz na świat. Jaka jest teraz pogoda?',
    evidence: () => null,
    clear: () => true,
  },
  {
    group: 'time',
    ask: 'Zegar świata pokazuje tę godzinę. Jaka to pora dnia?',
    evidence: (sky) => `${two(Math.floor(sky.minute / 60))}:${two(Math.floor(sky.minute % 60))}`,
    clear: ({ minute }) =>
      [
        [330, 600],
        [720, 930],
        [1140, 1440],
        [0, 240],
      ].some(([from, to]) => minute >= from! && minute <= to!),
  },
  {
    group: 'season',
    ask: 'W świecie jest teraz ten miesiąc. Jaka to pora roku?',
    evidence: (sky) => MONTHS[sky.month - 1] ?? null,
    clear: () => true,
  },
];

/** 36. Opisz otoczenie: nazwij pogodę, porę dnia albo porę roku, która jest teraz w świecie. */
export const environmentDescription: Builder = (ctx) => {
  const { sky } = ctx.facts;
  if (!sky) return null;
  for (const question of shuffle(ctx.rng, QUESTIONS)) {
    if (!question.clear(sky)) continue;
    const words = sky.words.flatMap((w) => {
      const rep = w.group === question.group ? ctx.rep(w.sense) : undefined;
      return rep ? [{ sense: rep, now: w.now }] : [];
    });
    const right = words.filter((w) => w.now).map((w) => w.sense);
    const target = right.find((s) => (ctx.wanted ? sameSense(s, ctx.wanted) : ctx.isStudy(s)));
    if (!target) continue;
    const common = { mechanic: 'environment-description' as const, targets: [target], light: [] };
    const prompt = { text: question.evidence(sky), showSense: null };
    if (typedLevel(ctx.level))
      return {
        ...head(ctx, {
          ...common,
          skill: 'production',
          instruction: `${question.ask} Wpisz słowo w romaji.`,
          signature: `${question.group}|${target.id}|${prompt.text ?? ''}|typed`,
          reveal: `Odpowiedź: ${say(model(target))}.`,
        }),
        prompt,
        ...typedRomaji(ctx, target, right),
      };
    const taken = new Set(right.map(model));
    const wrong = shuffle(
      ctx.rng,
      words.filter((w) => !w.now && !taken.has(model(w.sense))),
    )
      .filter((w, at, all) => all.findIndex((other) => model(other.sense) === model(w.sense)) === at)
      .slice(0, ctx.level === 'assisted' ? 2 : 3);
    if (wrong.length < 2) continue;
    const built = choice(
      ctx,
      { ...common, skill: 'recognition', instruction: question.ask },
      prompt,
      { label: model(target), sense: target },
      wrong.map((w) => ({ label: model(w.sense), sense: w.sense })),
    );
    if (built) return built;
  }
  return null;
};
