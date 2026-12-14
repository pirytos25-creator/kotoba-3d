import type { Sense } from '../lexicon/lexicon.ts';
import type { Exercise, Mechanic, Skill, WorldExercise, WorldGoal } from './contract.ts';
import { isHour, isLocation } from './corpus.ts';
import {
  candidates,
  choice,
  commands,
  distractors,
  head,
  idsOf,
  supportFor,
  typedLevel,
  type Builder,
  type Command,
  type Ctx,
  type NamedThing,
  type SceneAction,
} from './exercise-kit.ts';
import { inflect, spellingHints, typedRomaji } from './builders-word.ts';
import { pick, shuffle } from './random.ts';
import { numerals, REGULAR_HOURS } from './tables.ts';
import { capitalize, displayRomaji, romajiAnswers } from './text.ts';

/** Zadania oparte na scenie: rzeczy, czynności, położenie, liczenie, zegar. */

const say = (text: string): string => `«${text}»`;
const unique = <T>(items: readonly T[]): T[] => [...new Set(items)];
const model = (sense: Sense): string => sense.forms[0] ?? sense.base;
const sameSense = (a: Sense, b: Sense | null | undefined): boolean => !!b && a.canonicalId === b.canonicalId;
const named = (thing: NamedThing, sense: Sense): boolean => thing.names.some((n) => sameSense(n, sense));

/** Rzecz sceny → jej główne hasło: z tego ocenianie odczyta, z czym pomylono wskazanie. */
const nameMap = (ctx: Ctx): Record<string, string> =>
  Object.fromEntries(ctx.things.map((t) => [t.entity, t.primary.id]));

/** Rzecz należy do kategorii nazwanej celem (kot jest zwierzęciem): też jest poprawnym wskazaniem. */
const inCategory = (ctx: Ctx, thing: NamedThing, category: Sense): boolean =>
  thing.names.some((n) =>
    idsOf(n).some((id) =>
      ctx.lexicon.relationsOf(id).some((r) => r.type === 'category' && r.from === id && idsOf(category).includes(r.to)),
    ),
  );

/** Wskaż rzecz nazwaną słowem (pisanym albo odczytanym przez lektora). */
function pointAt(ctx: Ctx, mechanic: 'object-identification' | 'listening-to-reality'): Exercise | null {
  const heard = mechanic === 'listening-to-reality';
  if (heard && !ctx.speech) return null;
  if (new Set(ctx.things.map((t) => t.primary.canonicalId)).size < 2) return null;
  const visible = new Set(ctx.things.flatMap((t) => t.names.map((n) => n.canonicalId)));
  // Dwa znaczenia tego samego zapisu w jednej scenie (tori: kurczak i ptak): samo słowo nie wskazuje rzeczy.
  const ambiguous = (s: Sense): boolean => s.homonyms.some((id) => visible.has(ctx.lexicon.get(id)?.canonicalId ?? ''));
  const eligible = (s: Sense): boolean =>
    visible.has(s.canonicalId) && !ambiguous(s) && (!heard || s.speechText.length > 0);
  const target = candidates(ctx, eligible, 1)[0];
  if (!target) return null;
  const entities = ctx.things.filter((t) => named(t, target) || inCategory(ctx, t, target)).map((t) => t.entity);
  if (entities.length === 0 || entities.length === ctx.things.length) return null;
  return {
    ...head(ctx, {
      mechanic,
      skill: heard ? 'listening' : 'recognition',
      targets: [target],
      instruction: heard ? 'Posłuchaj i wskaż tę rzecz.' : 'Wskaż tę rzecz w świecie.',
      signature: target.id,
      light: [`Po polsku: ${say(target.polish)}.`],
      reveal: 'Właściwa rzecz jest podświetlona.',
      speak: heard ? target.speechText : null,
    }),
    kind: 'world',
    prompt: { text: heard ? null : displayRomaji(target), showSense: null },
    goal: { type: 'select', entities },
    model: `${displayRomaji(target)}: ${target.polish}`,
    names: nameMap(ctx),
  };
}

/** 01. Wskaż rzecz w świecie. */
export const objectIdentification: Builder = (ctx) => pointAt(ctx, 'object-identification');
/** 22. Zrób to, co słyszysz: lektor czyta słowo, gracz wskazuje rzecz. Wymaga japońskiego głosu. */
export const listeningToReality: Builder = (ctx) => pointAt(ctx, 'listening-to-reality');

/** Nazwij pokazaną rzecz: z listy na niższych poziomach, z pamięci od poziomu przypominania. */
export function nameThing(
  ctx: Ctx,
  thing: NamedThing,
  target: Sense,
  as: { mechanic: Mechanic; typed: boolean; skill: Skill; instruction: string; context?: string },
): Exercise | null {
  const prompt = { text: null, showSense: target.id };
  const common = { mechanic: as.mechanic, targets: [target], focus: [thing.entity] };
  if (as.typed)
    return {
      ...head(ctx, {
        ...common,
        skill: as.skill,
        instruction: as.instruction,
        signature: `${thing.entity}|typed`,
        light: spellingHints(model(target)),
        reveal: `Odpowiedź: ${say(model(target))}.`,
        ...(as.context !== undefined && { context: as.context }),
      }),
      prompt,
      // Każda nazwa tej rzeczy jest poprawna (hito i gakusei dla tej samej postaci).
      ...typedRomaji(ctx, target, thing.names),
    };
  const wrong = distractors(ctx, target, { label: 'romaji', avoid: thing.names });
  if (!wrong) return null;
  return choice(
    ctx,
    { ...common, skill: 'recognition', instruction: as.instruction, light: [`Po polsku: ${say(target.polish)}.`] },
    prompt,
    { label: displayRomaji(target), sense: target },
    wrong.map((s) => ({ label: displayRomaji(s), sense: s })),
  );
}

/** 02. Nazwij rzecz. */
export const objectNaming: Builder = (ctx) => {
  const wanted = ctx.wanted;
  const things = wanted ? ctx.things.filter((t) => named(t, wanted)) : ctx.things.filter((t) => ctx.isStudy(t.primary));
  const typed = typedLevel(ctx.level);
  for (const thing of shuffle(ctx.rng, things).slice(0, 24)) {
    const built = nameThing(ctx, thing, wanted ?? thing.primary, {
      mechanic: 'object-naming',
      typed,
      skill: 'recall',
      instruction: typed ? 'Jak nazywa się ta rzecz? Wpisz w romaji.' : 'Jak nazywa się ta rzecz?',
    });
    if (built) return built;
  }
  return null;
};

/** Czynności sceny, których czasownik jest celem nauki (albo żądanym hasłem). */
function actionsToAsk(ctx: Ctx): SceneAction[] {
  const wanted = ctx.wanted;
  return shuffle(
    ctx.rng,
    ctx.actions.filter((a) => (wanted ? sameSense(a.verb, wanted) : ctx.isStudy(a.verb))),
  );
}

const focusOf = (ctx: Ctx, action: SceneAction): string[] => {
  const object = pick(ctx.rng, action.objects);
  return object ? [object] : [];
};

/** 03. Świat pokazuje czynność, gracz wybiera czasownik. */
export const actionIdentification: Builder = (ctx) => {
  const effects = new Map<string, Set<string>>();
  for (const a of ctx.actions)
    effects.set(a.verb.canonicalId, (effects.get(a.verb.canonicalId) ?? new Set()).add(a.effect));
  for (const action of actionsToAsk(ctx).slice(0, 24)) {
    const mine = effects.get(action.verb.canonicalId) ?? new Set<string>();
    // Błędną odpowiedzią może być tylko czasownik, którego czynność w tej scenie wygląda inaczej.
    const wrong = distractors(ctx, action.verb, {
      label: 'romaji',
      allow: (s) => {
        const theirs = effects.get(s.canonicalId);
        return !!theirs && ![...theirs].some((e) => mine.has(e));
      },
    });
    if (!wrong) continue;
    const built = choice(
      ctx,
      {
        mechanic: 'action-identification',
        skill: 'recognition',
        targets: [action.verb],
        instruction: 'Która to czynność?',
        light: [`Po polsku: ${say(action.verb.polish)}.`],
        focus: focusOf(ctx, action),
      },
      { text: null, showSense: action.verb.id },
      { label: model(action.verb), sense: action.verb },
      wrong.map((s) => ({ label: model(s), sense: s })),
    );
    if (built) return built;
  }
  return null;
};

/** Formy, w których można opisać widzianą czynność: słownikowa, grzeczna, przeszła i trwająca. */
function verbAnswers(verb: Sense): string[] {
  const te = inflect(verb, 'te');
  const forms = [
    inflect(verb, 'masu'),
    inflect(verb, 'mashita'),
    inflect(verb, 'ta'),
    te && `${te} imasu`,
    te && `${te} iru`,
  ];
  return [...romajiAnswers(verb), ...forms.flatMap((f) => f ?? [])];
}

/** 06. Zobacz czynność i nazwij ją czasownikiem. */
export const reverseAction: Builder = (ctx) => {
  const action = actionsToAsk(ctx)[0];
  if (!action) return null;
  const { verb } = action;
  // Czynności, które wyglądają tak samo (motsu i tsukamu), są równie dobrym opisem.
  const alike = unique(
    ctx.actions.filter((a) => a.effect === action.effect && !sameSense(a.verb, verb)).map((a) => a.verb),
  );
  return {
    ...head(ctx, {
      mechanic: 'reverse-action',
      skill: 'recall',
      targets: [verb],
      instruction: 'Co robi postać? Wpisz czasownik w romaji.',
      signature: `${action.action}|${verb.id}`,
      light: spellingHints(model(verb)),
      reveal: `Odpowiedź: ${say(model(verb))}.`,
      focus: focusOf(ctx, action),
    }),
    kind: 'type',
    prompt: { text: null, showSense: verb.id },
    answerIn: 'romaji',
    accepted: unique([verb, ...alike].flatMap(verbAnswers)),
    model: model(verb),
  };
};

// ───────────── polecenia ─────────────

/** Znaczenie polecenia bez odmiany polskich słów: generator nie udaje, że umie je odmienić. */
const meaning = (c: Command): string => `czynność ${say(c.verb.polish)}, rzecz ${say(c.noun.polish)}`;

/** Polecenia, w których celem nauki jest czasownik albo rzecz. */
function commandsToAsk(ctx: Ctx): Command[] {
  const wanted = ctx.wanted;
  return shuffle(
    ctx.rng,
    commands(ctx).filter((c) =>
      wanted ? sameSense(c.verb, wanted) || sameSense(c.noun, wanted) : ctx.isStudy(c.verb) || ctx.isStudy(c.noun),
    ),
  );
}

/** Oceniane są te słowa polecenia, które należą do haseł do nauki. */
const gradedIn = (ctx: Ctx, c: Command): Sense[] =>
  [c.verb, c.noun].filter((s) => ctx.isStudy(s) || sameSense(s, ctx.wanted));

/** 04. Wykonaj w świecie polecenie napisane po japońsku. */
export const actionExecution: Builder = (ctx) => {
  const c = commandsToAsk(ctx)[0];
  if (!c) return null;
  return {
    ...head(ctx, {
      mechanic: 'action-execution',
      skill: 'recognition',
      targets: gradedIn(ctx, c),
      instruction: 'Wykonaj to polecenie w świecie.',
      signature: c.romaji,
      light: [`Czasownik znaczy ${say(c.verb.polish)}.`],
      reveal: `Polecenie znaczy: ${meaning(c)}.`,
      support: c.support,
    }),
    kind: 'world',
    prompt: { text: c.romaji, showSense: null },
    goal: { type: 'action', action: c.action, objects: c.objects },
    model: meaning(c),
  };
};

/** 17. Napisz zdanie, które uruchomi czynność. Zaliczenie zgłasza aplikacja, gdy cel osiągnięto zdaniem gracza. */
export const sentenceExecution: Builder = (ctx) => {
  const c = commandsToAsk(ctx)[0];
  if (!c) return null;
  return {
    ...head(ctx, {
      mechanic: 'sentence-execution',
      skill: 'production',
      targets: gradedIn(ctx, c),
      instruction: 'Napisz po japońsku prośbę o tę czynność. Postać ją wykona.',
      signature: c.romaji,
      light: [`Czasownik: ${say(model(c.verb))}.`],
      reveal: `Odpowiedź: ${say(c.romaji)}.`,
      support: c.support,
    }),
    kind: 'world',
    prompt: { text: meaning(c), showSense: null },
    goal: { type: 'action', action: c.action, objects: c.objects },
    model: c.romaji,
  };
};

/** 07. Zmień cechę rzeczy: liczy się stan po zmianie, dowolną drogą. Tylko dla rzeczy jedynej w scenie, żeby cel był jednoznaczny. */
export const propertyTransformation: Builder = (ctx) => {
  const c = commandsToAsk(ctx).find((x) => x.sets !== null && x.objects.length === 1);
  if (!c?.sets) return null;
  return {
    ...head(ctx, {
      mechanic: 'property-transformation',
      skill: 'recognition',
      targets: gradedIn(ctx, c),
      instruction: 'Doprowadź rzecz do stanu, o który prosi zdanie.',
      signature: c.romaji,
      light: [`Czasownik znaczy ${say(c.verb.polish)}.`],
      reveal: `Zdanie znaczy: ${meaning(c)}.`,
      support: c.support,
    }),
    kind: 'world',
    prompt: { text: c.romaji, showSense: null },
    goal: { type: 'state', entities: c.objects, key: c.sets.key, value: c.sets.value },
    model: meaning(c),
  };
};

/** 28. Kilka poleceń po kolei. Kroki dotyczą różnych rzeczy i czynności, więc jeden nie psuje drugiego. */
export const multiStep: Builder = (ctx) => {
  const wantedSteps = ctx.level === 'assisted' || ctx.level === 'recognition' ? 2 : 3;
  const chosen: Command[] = [];
  for (const c of [...commandsToAsk(ctx), ...shuffle(ctx.rng, commands(ctx))]) {
    if (chosen.length >= wantedSteps) break;
    const free = chosen.every(
      (x) => !sameSense(x.verb, c.verb) && !sameSense(x.noun, c.noun) && !x.objects.some((o) => c.objects.includes(o)),
    );
    if (free) chosen.push(c);
  }
  if (chosen.length < 2) return null;
  // Zamówione słowo musi naprawdę wystąpić w którymś poleceniu; inaczej lekcja ćwiczyłaby co innego, niż zaplanowała.
  const wanted = ctx.wanted;
  if (wanted && !chosen.some((c) => sameSense(c.verb, wanted) || sameSense(c.noun, wanted))) return null;
  const steps: WorldGoal[] = chosen.map((c) => ({ type: 'action', action: c.action, objects: c.objects }));
  const targets = unique(chosen.flatMap((c) => gradedIn(ctx, c)));
  const last = steps.at(-1);
  if (!last || targets.length === 0) return null;
  const text = chosen.map((c, at) => `${at + 1}. ${c.romaji}`).join('\n');
  return {
    ...head(ctx, {
      mechanic: 'multi-step',
      skill: 'recognition',
      targets,
      instruction: 'Wykonaj polecenia po kolei.',
      signature: text,
      light: [`Pierwsze polecenie: ${meaning(chosen[0] as Command)}.`],
      reveal: chosen.map((c, at) => `${at + 1}. ${meaning(c)}`).join(' '),
      support: chosen.flatMap((c) => c.support),
    }),
    kind: 'world',
    prompt: { text, showSense: null },
    goal: last,
    steps,
    model: chosen.map(meaning).join('; '),
  };
};

// ───────────── położenie ─────────────

const PLACE_WORD = { on: 'ue', in: 'naka' } as const;

interface Placement {
  thing: NamedThing;
  host: NamedThing;
  relation: 'on' | 'in';
}

/** Rzeczy, które jedno słowo nazywa w scenie jednoznacznie. */
function uniquelyNamed(ctx: Ctx): NamedThing[] {
  return ctx.things.filter((t) => ctx.things.every((o) => o === t || !named(o, t.primary)));
}

/** Wspólna część zadań o położeniu: zdanie „X wa Y no ue ni arimasu.” ze wzorca autora. */
function placementSentence(ctx: Ctx, p: Placement) {
  const { lexicon, scope } = ctx;
  if (!ctx.corpus.attests(scope.volumes, isLocation)) return null;
  const aru = lexicon.lookup('aru').find((s) => s.verbGroup === 'G1' && scope.volumes.includes(s.volume));
  const exists = aru ? inflect(aru, 'masu') : null;
  const word = PLACE_WORD[p.relation];
  const support = supportFor(ctx, ['wa', 'no', word, 'ni', 'arimasu']);
  if (!exists || !support) return null;
  const place = lexicon.lookup(word).flatMap((s) => ctx.rep(s.id) ?? [])[0];
  const blocks = [p.thing.primary.base, 'wa', p.host.primary.base, 'no', word, 'ni', exists];
  const candidatesForGrade = [p.thing.primary, p.host.primary, ...(place ? [place] : [])];
  return {
    blocks,
    romaji: `${capitalize(blocks.join(' '))}.`,
    support,
    targets: candidatesForGrade.filter((s) => ctx.isStudy(s) || sameSense(s, ctx.wanted)),
  };
}

/** 10. Ustaw rzecz tak, jak mówi zdanie. Tylko rzeczy przenośne i miejsca, na które lub do których da się coś położyć. */
export const spatialReconstruction: Builder = (ctx) => {
  const unique1 = uniquelyNamed(ctx);
  const movable = unique1.filter(
    (t) => t.raw.anchor !== undefined && t.raw.traits.includes('portable') && !t.raw.traits.includes('actor'),
  );
  const options: Placement[] = [];
  for (const host of unique1) {
    const traits = host.raw.traits;
    const relation = traits.includes('surface') ? 'on' : traits.includes('container') ? 'in' : null;
    // Do zamkniętej szafki nic się nie włoży: zadanie byłoby nierozwiązywalne w jednym ruchu.
    if (
      !relation ||
      traits.includes('portable') ||
      (relation === 'in' && traits.includes('openable') && host.raw.state.open !== true)
    )
      continue;
    for (const thing of movable) {
      const there = thing.raw.anchor?.host === host.entity;
      const circular = host.raw.anchor?.host === thing.entity;
      if (thing !== host && !there && !circular) options.push({ thing, host, relation });
    }
  }
  const wanted = ctx.wanted;
  const asked = options.filter((p) =>
    wanted
      ? sameSense(p.thing.primary, wanted) || sameSense(p.host.primary, wanted)
      : ctx.isStudy(p.thing.primary) || ctx.isStudy(p.host.primary),
  );
  const p = pick(ctx.rng, asked);
  const sentence = p ? placementSentence(ctx, p) : null;
  if (!p || !sentence || sentence.targets.length === 0) return null;
  return {
    ...head(ctx, {
      mechanic: 'spatial-reconstruction',
      skill: 'recognition',
      targets: sentence.targets,
      instruction: 'Ustaw rzecz tak, jak mówi zdanie.',
      signature: sentence.romaji,
      light: [`Rzecz do przeniesienia: ${say(p.thing.primary.polish)}.`],
      reveal: `${p.thing.primary.polish} → ${p.host.primary.polish} (${p.relation === 'on' ? 'na wierzch' : 'do środka'}).`,
      support: sentence.support,
    }),
    kind: 'world',
    prompt: { text: sentence.romaji, showSense: null },
    goal: { type: 'place', entity: p.thing.entity, relation: p.relation, host: p.host.entity },
    model: `${p.thing.primary.polish}: ${p.relation === 'on' ? 'na' : 'w'} ${say(p.host.primary.polish)}`,
  };
};

/** 11. Opisz, gdzie leży rzecz: ułóż zdanie z klocków. Obie kolejności fraz są poprawne. */
export const spatialDescription: Builder = (ctx) => {
  const unique1 = uniquelyNamed(ctx);
  const wanted = ctx.wanted;
  const placed: Placement[] = [];
  for (const thing of unique1) {
    const anchor = thing.raw.anchor;
    const host = anchor ? unique1.find((t) => t.entity === anchor.host) : undefined;
    if (!anchor || !host || anchor.relation === 'held' || thing.raw.traits.includes('actor')) continue;
    const asked = wanted
      ? sameSense(thing.primary, wanted) || sameSense(host.primary, wanted)
      : ctx.isStudy(thing.primary) || ctx.isStudy(host.primary);
    if (asked) placed.push({ thing, host, relation: anchor.relation });
  }
  const p = pick(ctx.rng, placed);
  const sentence = p ? placementSentence(ctx, p) : null;
  if (!p || !sentence || sentence.targets.length === 0) return null;
  const [x, wa, y, no, word, ni, exists] = sentence.blocks as [string, string, string, string, string, string, string];
  const solutions = [sentence.blocks, [y, no, word, ni, x, wa, exists]];
  let tokens = shuffle(ctx.rng, sentence.blocks);
  if (solutions.some((s) => s.join(' ') === tokens.join(' '))) tokens = [...tokens.slice(1), tokens[0] as string];
  return {
    ...head(ctx, {
      mechanic: 'spatial-description',
      skill: 'production',
      targets: sentence.targets,
      instruction: 'Gdzie jest ta rzecz? Ułóż zdanie.',
      signature: sentence.romaji,
      light: [`Zdanie kończy się słowem ${say(exists)}.`],
      reveal: `Wzorzec: ${say(sentence.romaji)}.`,
      support: sentence.support,
      focus: [p.thing.entity, p.host.entity],
    }),
    kind: 'assemble',
    prompt: { text: null, showSense: p.thing.primary.id },
    tokens,
    solutions,
    model: sentence.romaji,
  };
};

// ───────────── liczenie i zegar ─────────────

/** 13. Policz zaznaczone rzeczy i podaj liczebnik. */
export const quantityRecognition: Builder = (ctx) => {
  const known = numerals(ctx.lexicon).flatMap(({ value, sense }) => {
    const rep = ctx.rep(sense.id);
    return rep ? [{ value, sense: rep }] : [];
  });
  const groups = new Map<string, NamedThing[]>();
  for (const t of ctx.things) {
    const key = `${t.raw.room}|${t.primary.canonicalId}`;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  const wanted = ctx.wanted;
  const typed = typedLevel(ctx.level);
  for (const things of shuffle(ctx.rng, [...groups.values()])) {
    const count = things.length;
    const noun = things[0]?.primary;
    const answers = known.filter((n) => n.value === count);
    const target = answers.find((n) => (wanted ? sameSense(n.sense, wanted) : ctx.isStudy(n.sense)))?.sense;
    if (count < 2 || !noun || !target) continue;
    const common = {
      mechanic: 'quantity-recognition' as const,
      targets: [target],
      focus: things.map((t) => t.entity),
      light: ['Policz tylko rzeczy podświetlone.'],
    };
    const prompt = { text: null, showSense: noun.id };
    if (typed)
      return {
        ...head(ctx, {
          ...common,
          skill: 'recall',
          instruction: 'Policz zaznaczone rzeczy. Wpisz liczebnik w romaji.',
          signature: `${noun.id}|${count}|typed`,
          reveal: `Odpowiedź: ${say(model(target))}.`,
        }),
        prompt,
        // Drugi odczyt tej samej liczby (yon i shi) jest równie poprawny.
        ...typedRomaji(
          ctx,
          target,
          answers.map((n) => n.sense),
        ),
      };
    // Najbliższe liczby są najlepszą pułapką; ta sama liczba w drugim odczycie nie jest błędem.
    const wrong = unique(
      known
        .filter((n) => n.value !== count && n.value <= 10)
        .sort((a, b) => Math.abs(a.value - count) - Math.abs(b.value - count))
        .map((n) => n.value),
    )
      .slice(0, 3)
      .flatMap((value) => known.find((n) => n.value === value)?.sense ?? []);
    const built = choice(
      ctx,
      { ...common, skill: 'recognition', instruction: 'Policz zaznaczone rzeczy i wybierz liczebnik.' },
      prompt,
      { label: model(target), sense: target },
      wrong.map((s) => ({ label: model(s), sense: s })),
    );
    if (built && wrong.length >= 2) return built;
  }
  return null;
};

/**
 * 14. Ustaw zegar na godzinę zapisaną jak u autora: liczebnik i „ji”. Tylko godziny o regularnym
 * odczycie: czwarta, siódma i dziewiąta mają własne formy, których z liczebników złożyć nie wolno.
 */
export const clock: Builder = (ctx) => {
  const { lexicon, scope } = ctx;
  if (!ctx.corpus.attests(scope.volumes, isHour)) return null;
  const support = supportFor(ctx, ['ji']);
  if (!support) return null;
  const known = numerals(lexicon).flatMap(({ sense }) => ctx.rep(sense.id) ?? []);
  const hours = REGULAR_HOURS.flatMap(([hour, romaji]) => {
    const sense = known.find((s) => romajiAnswers(s).includes(romaji));
    return sense ? [{ hour, sense }] : [];
  });
  const wanted = ctx.wanted;
  const asked = hours.filter((h) => (wanted ? sameSense(h.sense, wanted) : ctx.isStudy(h.sense)));
  const chosen = pick(ctx.rng, asked);
  if (!chosen) return null;
  const text = `${model(chosen.sense)} ji`;
  const goal: WorldExercise['goal'] = {
    type: 'clock',
    minute: (chosen.hour % 12) * 60,
    tolerance: 10,
    alsoMinute: (chosen.hour % 12) * 60 + 720,
  };
  return {
    ...head(ctx, {
      mechanic: 'clock',
      skill: 'recognition',
      targets: [chosen.sense],
      instruction: 'Ustaw zegar na tę godzinę.',
      signature: text,
      light: ['To pełna godzina.'],
      reveal: `Godzina ${chosen.hour}:00.`,
      support,
    }),
    kind: 'world',
    prompt: { text, showSense: null },
    goal,
    model: `${chosen.hour}:00`,
  };
};
