import { useEffect, useMemo, useRef, useState } from 'react';
import { SKILLS, type Skill } from '../../learning/contract.ts';
import { IMPLEMENTED } from '../../learning/exercises.ts';
import { STATUSES, type Status } from '../../learning/scope.ts';
import { memoryStats, STATS_RULES } from '../../learning/stats.ts';
import { MECHANICS } from '../../learning/contract.ts';
import { useLearning } from '../state/learning.ts';
import { useApp } from '../state/store.ts';

const STATUS_LABEL: Record<Status, string> = {
  new: 'jeszcze niespotkane',
  seen: 'spotkane',
  due: 'czeka na powtórkę',
  known: 'dobrze znane',
  troubled: 'sprawia kłopot',
};

const SKILL_LABEL: Record<Skill, string> = {
  recognition: 'rozpoznawanie',
  recall: 'przypominanie',
  production: 'własne zdania',
  listening: 'słuchanie',
  context: 'użycie w świecie',
};

const percent = (rate: number): string => `${Math.round(rate * 100)}%`;

/** Zapis i przywracanie: plik eksportu, import, osobne zerowanie świata i nauki. */
function Archive() {
  const savedAt = useLearning((s) => s.savedAt);
  const saveProblem = useLearning((s) => s.saveProblem);
  const [message, setMessage] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'world' | 'learning' | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const download = () => {
    const blob = new Blob([useLearning.getState().exportText()], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `kotoba-zapis-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
    setMessage('Plik z zapisem trafił do pobranych.');
  };
  const upload = async (chosen: File | undefined) => {
    if (!chosen) return;
    const notes = await useLearning.getState().importText(await chosen.text());
    setMessage(notes.length ? notes.join(' ') : 'Zapis z pliku jest wczytany.');
    if (file.current) file.current.value = '';
  };
  const reset = (what: 'world' | 'learning') => {
    if (what === 'world') useLearning.getState().resetWorld();
    else useLearning.getState().resetLearning();
    setConfirm(null);
    setMessage(
      what === 'world'
        ? 'Świat wrócił do stanu początkowego. Nauka została.'
        : 'Pamięć słów jest pusta. Świat został, jak był.',
    );
  };

  return (
    <section className="obs-block" aria-label="Archiwum">
      <h3>Archiwum</h3>
      <p className="obs-meta">
        {saveProblem ?? 'Gra zapisuje się sama w tej przeglądarce.'}{' '}
        {savedAt ? `Ostatni zapis: ${new Date(savedAt).toLocaleString('pl-PL')}.` : 'Zapisu jeszcze nie było.'}
      </p>
      <p className="obs-actions">
        <button type="button" onClick={download}>
          Zapisz do pliku
        </button>
        <button type="button" onClick={() => file.current?.click()}>
          Wczytaj z pliku
        </button>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          className="visually-hidden"
          aria-label="Plik z zapisem gry"
          onChange={(event) => void upload(event.target.files?.[0])}
        />
        <button type="button" onClick={() => setConfirm('world')}>
          Ustaw świat od nowa
        </button>
        <button type="button" onClick={() => setConfirm('learning')}>
          Wyczyść pamięć słów
        </button>
      </p>
      {confirm && (
        <p className="obs-confirm" role="alertdialog" aria-label="Potwierdzenie">
          {confirm === 'world'
            ? 'Wszystkie rzeczy wrócą na swoje miejsca. Nauka zostaje.'
            : 'Zniknie cała historia odpowiedzi i terminy powtórek. Tego nie da się cofnąć, chyba że masz plik z zapisem.'}{' '}
          <button type="button" onClick={() => reset(confirm)}>
            Tak, zrób to
          </button>
          <button type="button" onClick={() => setConfirm(null)}>
            Zostaw
          </button>
        </p>
      )}
      {message && (
        <p className="obs-meta" role="status">
          {message}
        </p>
      )}
    </section>
  );
}

/** Obserwatorium pamięci: wyłącznie liczby policzone z prawdziwych odpowiedzi gracza. */
export function Observatory() {
  const open = useLearning((s) => s.observatory);
  const memory = useLearning((s) => s.memory);
  const lexicon = useApp((s) => s.lexicon);
  const curriculum = useApp((s) => s.curriculum);
  const volumes = useApp((s) => s.volumes);
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    close.current?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        useLearning.getState().closeObservatory();
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [open]);

  const stats = useMemo(
    () =>
      open && lexicon && curriculum
        ? memoryStats({
            lexicon,
            scope: { volumes, sections: [], topics: [], customSet: null, status: 'all' },
            memory,
            now: new Date(),
            sections: curriculum.sections,
            confusionLimit: 8,
          })
        : null,
    [open, lexicon, curriculum, volumes, memory],
  );
  if (!open || !stats || !lexicon) return null;

  const met = stats.total - stats.byStatus.new;
  const answers = SKILLS.reduce((sum, skill) => sum + stats.bySkill[skill].right + stats.bySkill[skill].wrong, 0);
  const busiest = Math.max(1, ...stats.forecast.map((day) => day.due));
  const name = (id: string): string => {
    const sense = lexicon.get(id);
    return sense ? `${sense.base} (${sense.polish.toLowerCase()})` : id;
  };

  return (
    <section className="atlas observatory" role="dialog" aria-modal="true" aria-label="Obserwatorium pamięci">
      <header className="atlas-head">
        <p className="brand">Kotoba</p>
        <h2>Obserwatorium pamięci</h2>
        <p className="atlas-count">
          {volumes.includes(2) ? 'Tom I i Tom II' : 'Tom I'}: {stats.total} słów. Spotkane: {met}. Zapisane próby
          (zadania i własne zdania): {answers}.
        </p>
      </header>
      <button
        type="button"
        className="atlas-close"
        ref={close}
        onClick={() => useLearning.getState().closeObservatory()}
      >
        Wróć do świata
      </button>

      <div className="obs-body">
        {met === 0 && (
          <p className="obs-empty">
            Tu jeszcze nic nie ma. Obserwatorium pokazuje tylko to, co naprawdę się wydarzyło: obejrzane słowa,
            odpowiedzi w lekcjach i terminy powtórek. Wskaż coś w świecie albo zacznij lekcję.
          </p>
        )}

        <section className="obs-block" aria-label="Stan słów">
          <h3>Stan słów</h3>
          <ul className="obs-status">
            {STATUSES.map((status) => (
              <li key={status}>
                <b>{stats.byStatus[status]}</b> <span>{STATUS_LABEL[status]}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="obs-block" aria-label="Umiejętności">
          <h3>Umiejętności</h3>
          <ul className="obs-skills">
            {SKILLS.map((skill) => {
              const row = stats.bySkill[skill];
              const count = row.right + row.wrong;
              return (
                <li key={skill}>
                  <span>{SKILL_LABEL[skill]}</span>{' '}
                  <b>
                    {row.accuracy === null
                      ? count === 0
                        ? 'brak odpowiedzi'
                        : `${count} odp., za mało na wynik`
                      : `${percent(row.accuracy)} z ${count} odp.`}
                  </b>
                </li>
              );
            })}
          </ul>
          <p className="obs-meta">
            Wynik pojawia się od {STATS_RULES.minAnswersForAccuracy} odpowiedzi. Rozpoznanie słowa nie liczy się jako
            jego przypomnienie.
          </p>
          <p className="obs-meta">
            Utrzymanie po co najmniej dobie przerwy:{' '}
            {stats.retention.rate === null
              ? `za mało powtórek (${stats.retention.reviews} z ${STATS_RULES.minReviewsForRetention} potrzebnych).`
              : `${percent(stats.retention.rate)} z ${stats.retention.reviews} powtórek.`}
          </p>
        </section>

        <section className="obs-block" aria-label="Powtórki">
          <h3>Powtórki w najbliższych dniach</h3>
          <ol className="obs-forecast">
            {stats.forecast.map((day) => (
              <li key={day.day} title={`${day.date}: ${day.due}`}>
                <i style={{ height: `${(day.due / busiest) * 100}%` }} />
                <b>{day.due}</b>
                <span>{day.day === 0 ? 'dziś' : `+${day.day}`}</span>
              </li>
            ))}
          </ol>
          <p className="obs-meta">
            Dziś obejmuje też zaległe. Później niż za {STATS_RULES.forecastDays} dni: {stats.dueLater}.
          </p>
        </section>

        <section className="obs-block" aria-label="Działy">
          <h3>Działy</h3>
          <ul className="obs-sections">
            {stats.bySection.map((section) => {
              const seen = section.total - section.byStatus.new;
              return (
                <li key={section.section}>
                  <span>{section.title ?? section.section}</span>
                  <i aria-hidden="true">
                    <em style={{ width: `${(seen / Math.max(1, section.total)) * 100}%` }} />
                    <u style={{ width: `${(section.byStatus.known / Math.max(1, section.total)) * 100}%` }} />
                  </i>
                  <b>
                    {seen} z {section.total}
                  </b>
                </li>
              );
            })}
          </ul>
          <p className="obs-meta">Jaśniejszy pasek: słowa spotkane. Złoty: dobrze znane.</p>
        </section>

        <section className="obs-block" aria-label="Pomyłki">
          <h3>Mylone pary</h3>
          {stats.confusions.length === 0 ? (
            <p className="obs-meta">Nie ma jeszcze zapisanych pomyłek między słowami.</p>
          ) : (
            <ul className="obs-confusions">
              {stats.confusions.map((pair) => (
                <li key={`${pair.a}|${pair.b}`}>
                  {name(pair.a)} ↔ {name(pair.b)} <b>{pair.count}×</b>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="obs-block" aria-label="Rodzaje zadań">
          <h3>Rodzaje zadań</h3>
          <p className="obs-meta">
            Gra potrafi dziś ułożyć {IMPLEMENTED.length} z {MECHANICS.length} zaplanowanych rodzajów zadań. Pozostałe
            nie są jeszcze zbudowane i nie pojawiają się w lekcjach.
          </p>
        </section>

        <Archive />
      </div>
    </section>
  );
}
