import type { Lexicon, Sense } from '../lexicon/lexicon.ts';
import type { Memory, MemoryRecord, Scope } from './contract.ts';

/**
 * Zakres materiału i stan nauki hasła. Stan wynika wyłącznie z zapisanych danych: karty FSRS
 * i historii odpowiedzi. Nic tu nie jest zgadywane ani zaokrąglane na korzyść gracza.
 */

export type Status = Exclude<Scope['status'], 'all'>;
export const STATUSES = ['new', 'seen', 'due', 'known', 'troubled'] as const satisfies readonly Status[];

/**
 * Progi stanów. To umowne granice projektu (założenie), a nie wynik badania skuteczności;
 * zmiana liczby zmienia tylko etykietę, nie terminy powtórek.
 *
 * - `troubled`: wśród ostatnich `troubleWindow` ocenionych odpowiedzi co najmniej `troubleErrors`
 *   skończyło się oceną „again” (błąd albo odpowiedź dopiero po odsłonięciu rozwiązania).
 * - `known`: karta ma stabilność co najmniej `knownStabilityDays` dni. Stabilność w modelu FSRS
 *   to odstęp, po którym model przewiduje 90% szans przypomnienia. Jedna dobra odpowiedź daje
 *   około 4 dni, dwie rozłożone w czasie około 11, więc „known” wymaga co najmniej dwóch udanych
 *   powtórek w odstępie albo ręcznej oceny „easy”.
 */
export const STATUS_RULES = { troubleWindow: 5, troubleErrors: 2, knownStabilityDays: 7 } as const;

/** Dział w postaci „tom:dział”, np. „1:5”. */
export const sectionKey = (sense: Pick<Sense, 'volume' | 'entry'>): string => `${sense.volume}:${sense.entry.section}`;

/**
 * Czy hasło należy do zakresu (bez filtra stanu nauki). Tom spoza `scope.volumes` nie przechodzi
 * nigdy, także wtedy, gdy jego identyfikator trafił do własnego zestawu.
 */
export function inScope(sense: Sense, scope: Scope): boolean {
  if (!scope.volumes.includes(sense.volume)) return false;
  if (scope.sections.length > 0 && !scope.sections.includes(sectionKey(sense))) return false;
  if (scope.topics.length > 0 && (sense.entry.topic === null || !scope.topics.includes(sense.entry.topic)))
    return false;
  const custom = scope.customSet;
  // Duplikat autora to to samo hasło: wystarczy, że w zestawie jest którykolwiek z jego wpisów.
  if (custom && ![sense.id, ...sense.duplicates].some((id) => custom.includes(id))) return false;
  return true;
}

export const isEmptyRecord = (record: MemoryRecord): boolean =>
  record.contacts === 0 && record.history.length === 0 && record.card === null && record.manual === null;

/** Termin powtórki minął. Hasło bez karty nie ma terminu. */
export const isDue = (record: MemoryRecord | undefined, now: Date): boolean =>
  !!record?.card && record.card.dueAt.getTime() <= now.getTime();

/** Ostatnie odpowiedzi pokazują kłopot (patrz STATUS_RULES). */
export function isTroubled(record: MemoryRecord | undefined): boolean {
  if (!record) return false;
  const graded = record.history.filter((h) => h.grade !== null).slice(-STATUS_RULES.troubleWindow);
  return graded.filter((h) => h.grade === 'again').length >= STATUS_RULES.troubleErrors;
}

/**
 * Stan nauki hasła. Kolejność rozstrzygania: troubled → due → known → seen.
 *
 * - `new`: brak zapisu (hasło nigdy nie pojawiło się przed graczem).
 * - `seen`: był kontakt albo odpowiedź, ale nie ma jeszcze podstaw do „known”.
 * - `due`: karta istnieje i jej termin minął.
 * - `known`: stabilność karty ≥ progu i termin jeszcze nie minął.
 * - `troubled`: ostatnie odpowiedzi były błędne; ma pierwszeństwo, bo takie hasło wymaga innej pracy niż zwykła powtórka.
 */
export function statusOf(record: MemoryRecord | undefined, now: Date): Status {
  if (!record || isEmptyRecord(record)) return 'new';
  if (isTroubled(record)) return 'troubled';
  if (isDue(record, now)) return 'due';
  if (record.card && record.card.stability >= STATUS_RULES.knownStabilityDays) return 'known';
  return 'seen';
}

/** Zapis pamięci hasła. Duplikaty autora mają jeden wspólny zapis pod `canonicalId`. */
export const recordOf = (memory: Memory, sense: Pick<Sense, 'canonicalId'>): MemoryRecord | undefined =>
  memory[sense.canonicalId];

/**
 * Hasła zakresu, każde znaczenie raz. Z kilku wpisów tego samego słowa zostaje jeden: ten,
 * pod którym prowadzi się pamięć, a jeśli jest poza zakresem, pierwszy z pozostałych.
 */
export function scopedSenses(lexicon: Lexicon, scope: Scope, memory: Memory, now: Date): Sense[] {
  const byKey = new Map<string, Sense>();
  for (const sense of lexicon.senses) {
    if (!inScope(sense, scope)) continue;
    const kept = byKey.get(sense.canonicalId);
    if (!kept || sense.id === sense.canonicalId) byKey.set(sense.canonicalId, sense);
  }
  const all = [...byKey.values()];
  if (scope.status === 'all') return all;
  return all.filter((sense) => statusOf(recordOf(memory, sense), now) === scope.status);
}
