import { DefaultScheduler, Rating } from 'ts-fsrs';
import { z } from 'zod';

export type Grade = 'again' | 'hard' | 'good' | 'easy';
const RATING = { again: Rating.Again, hard: Rating.Hard, good: Rating.Good, easy: Rating.Easy } as const;

const makeScheduler = () => DefaultScheduler(); // domyślnie FSRS-7
type Scheduler = Awaited<ReturnType<typeof makeScheduler>>;
export type Card = ReturnType<Scheduler['newCard']>;

// Nie samo coerce: zamienia null na rok 1970.
const savedDate = z.union([z.date(), z.iso.datetime()]).pipe(z.coerce.date());

/** Karta w zapisie gry: daty wracają z tekstu jako Date. Nowe pola biblioteki przechodzą dalej. */
export const cardSchema = z.looseObject({
  cardId: z.string(),
  stability: z.number(),
  stabilityFast: z.number(),
  difficulty: z.number(),
  state: z.number(),
  scheduleStatus: z.string(),
  dueAt: savedDate,
  lastReviewAt: savedDate.nullable(),
});

export interface ReviewScheduler {
  create(entryId: string, now: Date): Card;
  review(card: Card, grade: Grade, now: Date): Card;
  previewDue(card: Card, now: Date): Record<Grade, Date>;
}

export async function createReviewScheduler(): Promise<ReviewScheduler> {
  const scheduler = await makeScheduler();
  return {
    create: (entryId, now) => scheduler.newCard({ now, cardId: entryId }),
    review(card, grade, now) {
      // FSRS odrzuca powtórkę sprzed poprzedniej, a zegar komputera bywa cofany.
      const last = card.lastReviewAt;
      return scheduler.review({ card, grade: RATING[grade], now: last && last > now ? last : now }).card;
    },
    previewDue(card, now) {
      const due = new Map([...scheduler.preview({ card, now })].map((p) => [p.grade as number, p.card.dueAt]));
      const at = (g: Grade): Date => {
        const date = due.get(RATING[g]);
        if (!date) throw new Error(`FSRS nie zwrócił terminu dla oceny ${g}`);
        return date;
      };
      return { again: at('again'), hard: at('hard'), good: at('good'), easy: at('easy') };
    },
  };
}
