import type { Curriculum } from '../data/curriculum.ts';
import type { Lexicon, Sense } from '../lexicon/lexicon.ts';
import { SKILLS, type Confusion, type Memory, type Scope, type Skill } from './contract.ts';
import { passed } from './memory.ts';
import { findConfusions } from './misconceptions.ts';
import { recordOf, scopedSenses, sectionKey, statusOf, STATUSES, type Status } from './scope.ts';

/**
 * Liczby dla Obserwatorium pamięci. Wszystko jest policzone z zapisanych odpowiedzi i kart;
 * gdy danych jest za mało, wynikiem jest null, a nie zero ani wartość „na oko”.
 */

/**
 * Najmniejsze próby, od których podaje się odsetek. To umowne progi projektu (założenie):
 * poniżej nich odsetek z kilku odpowiedzi mówiłby więcej o przypadku niż o pamięci.
 */
export const STATS_RULES = { minAnswersForAccuracy: 5, minReviewsForRetention: 10, forecastDays: 14 } as const;

const DAY = 24 * 60 * 60 * 1000;

export interface SkillAccuracy {
  right: number;
  wrong: number;
  /** Odsetek poprawnych odpowiedzi (0–1); null, gdy odpowiedzi jest mniej niż próg. */
  accuracy: number | null;
}

export interface MemoryStats {
  /** Liczba haseł zakresu (każde znaczenie raz). */
  total: number;
  byStatus: Record<Status, number>;
  /** Działy w postaci „tom:dział”, w kolejności autora. Tytuł autora jest znany, gdy podano `sections`. */
  bySection: ReadonlyArray<{ section: string; title: string | null; total: number; byStatus: Record<Status, number> }>;
  bySkill: Record<Skill, SkillAccuracy>;
  /**
   * Powtórki w kolejnych dobach licząc od teraz. Doba 0 obejmuje także powtórki zaległe.
   * Prognoza wynika z terminów kart i nie uwzględnia odpowiedzi, których jeszcze nie było.
   */
  forecast: ReadonlyArray<{ day: number; date: string; due: number }>;
  /** Powtórki z terminem późniejszym niż okno prognozy. */
  dueLater: number;
  confusions: readonly Confusion[];
  /** Hasła zakresu, których gracz nigdy nie spotkał. */
  neverSeen: readonly string[];
  /**
   * Utrzymanie: udział poprawnych odpowiedzi wśród powtórek po co najmniej dobie przerwy.
   * Liczone z zachowanej historii (ostatnie odpowiedzi każdego hasła), nie z całego życia zapisu.
   */
  retention: { reviews: number; correct: number; rate: number | null };
}

export interface StatsInput {
  lexicon: Lexicon;
  scope: Scope;
  memory: Memory;
  now: Date;
  /** Ile par pomyłek zwrócić; domyślnie 10. */
  confusionLimit?: number;
  /** Działy z programu (`Curriculum.sections`): dają statystykom tytuły autora. */
  sections?: Curriculum['sections'];
}

const emptyStatus = (): Record<Status, number> =>
  Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<Status, number>;

export function memoryStats(input: StatsInput): MemoryStats {
  const { lexicon, memory, now } = input;
  // Statystyki opisują cały zakres: filtr stanu nauki nie zawęża ich do jednego stanu.
  const scope: Scope = { ...input.scope, status: 'all' };
  const senses = scopedSenses(lexicon, scope, memory, now);

  const byStatus = emptyStatus();
  const titles = new Map((input.sections ?? []).map((s) => [`${s.volume}:${s.number}`, s.title]));
  const sections = new Map<
    string,
    { section: string; title: string | null; total: number; byStatus: Record<Status, number> }
  >();
  const bySkill = Object.fromEntries(SKILLS.map((s) => [s, { right: 0, wrong: 0, accuracy: null }])) as Record<
    Skill,
    SkillAccuracy
  >;
  const forecast = Array.from({ length: STATS_RULES.forecastDays }, (_, day) => ({
    day,
    date: new Date(now.getTime() + day * DAY).toISOString().slice(0, 10),
    due: 0,
  }));
  const neverSeen: string[] = [];
  let dueLater = 0;
  let reviews = 0;
  let correct = 0;

  const count = (sense: Sense): void => {
    const record = recordOf(memory, sense);
    const status = statusOf(record, now);
    byStatus[status] += 1;
    const key = sectionKey(sense);
    const section = sections.get(key) ?? {
      section: key,
      title: titles.get(key) ?? null,
      total: 0,
      byStatus: emptyStatus(),
    };
    section.total += 1;
    section.byStatus[status] += 1;
    sections.set(key, section);
    if (status === 'new') neverSeen.push(sense.id);
    if (!record) return;

    for (const skill of SKILLS) {
      bySkill[skill].right += record.bySkill[skill].right;
      bySkill[skill].wrong += record.bySkill[skill].wrong;
    }
    if (record.card) {
      const day = Math.max(0, Math.floor((record.card.dueAt.getTime() - now.getTime()) / DAY));
      const slot = forecast[day];
      if (slot) slot.due += 1;
      else dueLater += 1;
    }
    // Powtórka po przerwie: oceniona odpowiedź, którą od poprzedniej ocenionej dzieli co najmniej doba.
    const graded = record.history.filter((h) => h.grade !== null);
    graded.forEach((answer, at) => {
      const before = graded[at - 1];
      if (!before || new Date(answer.at).getTime() - new Date(before.at).getTime() < DAY) return;
      reviews += 1;
      if (passed(answer)) correct += 1;
    });
  };
  senses.forEach(count);

  for (const skill of SKILLS) {
    const { right, wrong } = bySkill[skill];
    bySkill[skill].accuracy = right + wrong >= STATS_RULES.minAnswersForAccuracy ? right / (right + wrong) : null;
  }

  return {
    total: senses.length,
    byStatus,
    bySection: [...sections.values()],
    bySkill,
    forecast,
    dueLater,
    confusions: findConfusions(memory, lexicon, { scope, limit: input.confusionLimit ?? 10 }),
    neverSeen,
    retention: { reviews, correct, rate: reviews >= STATS_RULES.minReviewsForRetention ? correct / reviews : null },
  };
}
