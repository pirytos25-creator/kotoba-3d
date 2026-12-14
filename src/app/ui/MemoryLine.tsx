import { recordOf, statusOf, type Status } from '../../learning/scope.ts';
import type { Sense } from '../../lexicon/lexicon.ts';
import { useLearning } from '../state/learning.ts';
import { useApp } from '../state/store.ts';

const STATUS_TEXT: Record<Status, string> = {
  new: 'nowe słowo',
  seen: 'spotkane',
  due: 'czeka na powtórkę',
  known: 'dobrze znane',
  troubled: 'sprawia kłopot',
};

const DAY = 86_400_000;

/** Kiedy wypada powtórka, słowami: bez dat i bez liczenia zaległości. */
function dueText(due: Date, now: Date): string {
  const days = Math.round((due.getTime() - now.getTime()) / DAY);
  if (days <= 0) return 'powtórka dziś';
  if (days === 1) return 'powtórka jutro';
  return `powtórka za ${days} dni`;
}

/**
 * Stan jednego słowa w pamięci gracza i wejście do ćwiczenia go. Pokazuje wyłącznie to, co
 * zapisano naprawdę: liczbę spotkań, termin karty, ręczną ocenę.
 */
export function MemoryLine({ sense, rating = false }: { sense: Sense; rating?: boolean }) {
  const memory = useLearning((s) => s.memory);
  const ready = useLearning((s) => s.ready);
  const stage = useLearning((s) => s.stage);
  const volumes = useApp((s) => s.volumes);
  if (!ready || !volumes.includes(sense.volume)) return null;
  const now = new Date();
  const record = recordOf(memory, sense);
  const status = statusOf(record, now);
  const busy = stage === 'asking' || stage === 'intro';
  const practice = () => {
    useApp.getState().closeAtlas();
    useLearning.getState().practice(sense.id);
  };
  return (
    <p className="memory-line">
      <span>
        {STATUS_TEXT[status]}
        {record && record.contacts > 0 ? ` · spotkane ${record.contacts}×` : ''}
        {record?.card ? ` · ${dueText(record.card.dueAt, now)}` : ''}
      </span>
      <button type="button" disabled={busy} onClick={practice}>
        ćwicz
      </button>
      {rating && (
        <>
          <button type="button" onClick={() => useLearning.getState().rate(sense.id, 'easy')}>
            znam
          </button>
          <button type="button" onClick={() => useLearning.getState().rate(sense.id, 'again')}>
            nie znam
          </button>
        </>
      )}
    </p>
  );
}
