import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  SUPPORT_LEVELS,
  type AssembleExercise,
  type ChoiceExercise,
  type Exercise,
  type Scope,
  type SupportLevel,
  type TypeExercise,
  type WorldExercise,
} from '../../learning/contract.ts';
import { MAX_ANSWER } from '../../learning/grading.ts';
import { sectionKey } from '../../learning/scope.ts';
import { sessionSummary, type SessionLength, type StepReason } from '../../learning/session.ts';
import { memoryStats } from '../../learning/stats.ts';
import { speakJapanese } from '../../speech/speech.ts';
import { needsDeclaration } from '../state/goals.ts';
import { useLearning } from '../state/learning.ts';
import { useApp } from '../state/store.ts';
import { useSimVersion } from './Labels.tsx';

const LENGTHS: ReadonlyArray<{ minutes: SessionLength; label: string }> = [
  { minutes: 3, label: '3' },
  { minutes: 5, label: '5' },
  { minutes: 10, label: '10' },
  { minutes: 15, label: '15' },
  { minutes: 30, label: '30' },
  { minutes: null, label: 'bez limitu' },
];

const LEVEL_LABEL: Record<SupportLevel, string> = {
  assisted: 'z pełną pomocą',
  recognition: 'rozpoznawanie',
  recall: 'przypominanie',
  production: 'własne zdania',
  transfer: 'nowe sytuacje',
  unassisted: 'bez pomocy',
};

const STATUS_LABEL: Record<Scope['status'], string> = {
  all: 'wszystkie słowa',
  new: 'tylko nowe',
  seen: 'już widziane',
  due: 'czekające na powtórkę',
  known: 'dobrze znane',
  troubled: 'sprawiające kłopot',
};

const REASON_LABEL: Record<StepReason, string> = {
  troubled: 'słowo, które sprawia kłopot',
  due: 'powtórka',
  new: 'nowe słowo',
  retry: 'wraca po pomyłce',
  closing: 'na koniec',
};

function Setup() {
  const minutes = useLearning((s) => s.minutes);
  const level = useLearning((s) => s.level);
  const sections = useLearning((s) => s.sections);
  const status = useLearning((s) => s.status);
  const memory = useLearning((s) => s.memory);
  const note = useLearning((s) => s.note);
  const speech = useLearning((s) => s.speech);
  const lexicon = useApp((s) => s.lexicon);
  const curriculum = useApp((s) => s.curriculum);
  const learning = useLearning.getState();

  const stats = useMemo(
    () =>
      lexicon
        ? memoryStats({ lexicon, scope: { ...learning.scope(), sections, status: 'all' }, memory, now: new Date() })
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- zakres zależy od tych pól
    [lexicon, memory, sections],
  );
  const all = curriculum?.sections ?? [];
  const toggle = (key: string) =>
    learning.configure({ sections: sections.includes(key) ? sections.filter((s) => s !== key) : [...sections, key] });

  return (
    <>
      <h2>Lekcja</h2>
      {stats && (
        <p className="lesson-meta">
          W zakresie jest {stats.total} słów: {stats.byStatus.due} czeka na powtórkę, {stats.byStatus.troubled} sprawia
          kłopot, {stats.byStatus.new} jest nowych.
        </p>
      )}
      <fieldset className="lesson-pick">
        <legend>Ile minut</legend>
        {LENGTHS.map((option) => (
          <button
            key={option.label}
            type="button"
            aria-pressed={minutes === option.minutes}
            onClick={() => learning.configure({ minutes: option.minutes })}
          >
            {option.label}
          </button>
        ))}
      </fieldset>
      <fieldset className="lesson-pick">
        <legend>Ile pomocy</legend>
        {SUPPORT_LEVELS.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={level === option}
            onClick={() => learning.configure({ level: option })}
          >
            {LEVEL_LABEL[option]}
          </button>
        ))}
      </fieldset>
      <fieldset className="lesson-pick">
        <legend>Które słowa</legend>
        {(Object.keys(STATUS_LABEL) as Array<Scope['status']>).map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={status === option}
            onClick={() => learning.configure({ status: option })}
          >
            {STATUS_LABEL[option]}
          </button>
        ))}
      </fieldset>
      <details className="lesson-sections">
        <summary>
          Działy: {sections.length === 0 ? 'wszystkie' : `${sections.length} z ${all.length}`}
          {sections.length > 0 && (
            <button type="button" onClick={() => learning.configure({ sections: [] })}>
              wróć do wszystkich
            </button>
          )}
        </summary>
        <ul>
          {all.map((section) => {
            const key = sectionKey({ volume: section.volume, entry: { section: section.number } } as never);
            return (
              <li key={key}>
                <button type="button" aria-pressed={sections.includes(key)} onClick={() => toggle(key)}>
                  {section.title} <span>· Tom {section.volume === 1 ? 'I' : 'II'}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </details>
      {!speech && (
        <p className="lesson-meta">To urządzenie nie ma japońskiego głosu, więc zadań ze słuchu nie będzie.</p>
      )}
      {note && (
        <p className="lesson-note" role="status">
          {note}
        </p>
      )}
      <p className="lesson-actions">
        <button type="button" className="primary" onClick={() => learning.start()}>
          Zacznij
        </button>
        <button type="button" onClick={() => learning.close()}>
          Wróć do świata
        </button>
      </p>
    </>
  );
}

function Intro() {
  const step = useLearning((s) => s.step);
  const lexicon = useApp((s) => s.lexicon);
  const sense = step ? lexicon?.get(step.sense) : undefined;
  if (!sense) return null;
  return (
    <>
      <p className="lesson-kind">Nowe słowo</p>
      <p className="lesson-word">
        <button type="button" className="listen" onClick={() => void useApp.getState().hear(sense)}>
          {sense.base}
        </button>
      </p>
      <p className="lesson-polish">{sense.polish}</p>
      {sense.correction && <p className="lesson-meta">Zapis w dokumencie: {sense.entry.romaji}.</p>}
      <p className="lesson-actions">
        <button type="button" className="primary" onClick={() => useLearning.getState().ask()}>
          Dalej
        </button>
        <button type="button" onClick={() => useLearning.getState().skip()}>
          Pomiń
        </button>
      </p>
    </>
  );
}

function Choice({ exercise }: { exercise: ChoiceExercise }) {
  return (
    <ul className="lesson-options">
      {exercise.options.map((option) => (
        <li key={option.id}>
          <button type="button" onClick={() => useLearning.getState().answer({ kind: 'choice', option: option.id })}>
            {option.label}
          </button>
        </li>
      ))}
    </ul>
  );
}

function Typed({ exercise }: { exercise: TypeExercise }) {
  const [text, setText] = useState('');
  const [script, setScript] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), [exercise.id]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim()) return;
    // Kana albo kanji to nie błędna odpowiedź, tylko inny zapis: prosimy o romaji i niczego nie oceniamy.
    if (exercise.answerIn === 'romaji' && !/\p{Script=Latin}/u.test(text)) return setScript(true);
    useLearning.getState().answer({ kind: 'type', text });
  };
  return (
    <form className="lesson-type" onSubmit={submit}>
      <label htmlFor="lesson-input">
        {exercise.answerIn === 'romaji' ? 'Odpowiedź w romaji' : 'Odpowiedź po polsku'}
      </label>
      <input
        id="lesson-input"
        ref={input}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setScript(false);
        }}
        maxLength={MAX_ANSWER}
        aria-describedby={script ? 'lesson-script' : undefined}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        lang={exercise.answerIn === 'romaji' ? 'ja-Latn' : 'pl'}
      />
      <button type="submit" className="primary" disabled={!text.trim()}>
        Sprawdź
      </button>
      {script && (
        <p id="lesson-script" className="lesson-note" role="status">
          Tu potrzebny jest zapis romaji, czyli literami łacińskimi. Ta próba się nie liczy.
        </p>
      )}
    </form>
  );
}

function Assemble({ exercise }: { exercise: AssembleExercise }) {
  // Klocki rozróżnia pozycja, nie treść: to samo słowo może wystąpić dwa razy.
  const [picked, setPicked] = useState<number[]>([]);
  const left = exercise.tokens.map((_, index) => index).filter((index) => !picked.includes(index));
  return (
    <div className="lesson-assemble">
      <p className="lesson-built" aria-label="Ułożone zdanie" aria-live="polite">
        {picked.length === 0 ? <span className="lesson-meta">Wybieraj klocki po kolei.</span> : null}
        {picked.map((index) => (
          <button
            key={index}
            type="button"
            onClick={() => setPicked(picked.filter((p) => p !== index))}
            aria-label={`Zdejmij ${exercise.tokens[index]}`}
          >
            {exercise.tokens[index]}
          </button>
        ))}
      </p>
      <p className="lesson-tokens">
        {left.map((index) => (
          <button key={index} type="button" onClick={() => setPicked([...picked, index])}>
            {exercise.tokens[index]}
          </button>
        ))}
      </p>
      <button
        type="button"
        className="primary"
        disabled={left.length > 0}
        onClick={() =>
          useLearning
            .getState()
            .answer({ kind: 'assemble', tokens: picked.map((index) => exercise.tokens[index] ?? '') })
        }
      >
        Sprawdź
      </button>
    </div>
  );
}

const two = (value: number): string => String(value).padStart(2, '0');

function Clock() {
  const sim = useApp((s) => s.sim);
  // Godzinę zmienia suwak albo wskazówka obrócona w świecie: oba czytają ten sam zegar.
  useSimVersion();
  if (!sim) return null;
  const minute = Math.floor(sim.world.env.minute);
  const change = (value: number) => sim.setEnvironment({ minute: value });
  return (
    <p className="lesson-clock">
      <label htmlFor="lesson-clock">Zegar świata</label>
      <input
        id="lesson-clock"
        type="range"
        min={0}
        max={1410}
        step={30}
        value={minute}
        onChange={(event) => change(Number(event.target.value))}
        aria-valuetext={`${two(Math.floor(minute / 60))}:${two(minute % 60)}`}
      />
      <output htmlFor="lesson-clock">
        {two(Math.floor(minute / 60))}:{two(minute % 60)}
      </output>
    </p>
  );
}

function InWorld({ exercise }: { exercise: WorldExercise }) {
  const progress = useLearning((s) => s.progress);
  const goals = exercise.steps ?? [exercise.goal];
  const goal = goals[progress] ?? exercise.goal;
  const how =
    exercise.mechanic === 'sentence-execution'
      ? 'Wpisz zdanie w polu na dole kadru.'
      : goal.type === 'select'
        ? 'Wskaż tę rzecz w świecie.'
        : goal.type === 'clock'
          ? 'Przesuń zegar i potwierdź.'
          : goal.type === 'calendar'
            ? 'Wskaż w ogrodzie dzień, ustaw go na jego karcie i potwierdź.'
            : goal.type === 'count'
              ? 'Zmień liczbę kamieni na tacy i potwierdź.'
              : goal.type === 'place'
                ? 'Przenieś rzecz w świecie.'
                : 'Zrób to w świecie: wskaż rzecz i wybierz czynność.';
  return (
    <div className="lesson-world">
      <p className="lesson-meta">
        {how}
        {goals.length > 1 ? ` Krok ${progress + 1} z ${goals.length}.` : ''}
      </p>
      {goal.type === 'clock' && <Clock />}
      <p className="lesson-actions">
        {needsDeclaration(goal) && (
          <button type="button" className="primary" onClick={() => useLearning.getState().declare(true)}>
            Gotowe
          </button>
        )}
        <button type="button" onClick={() => useLearning.getState().declare(false)}>
          Nie wiem
        </button>
      </p>
    </div>
  );
}

function Prompt({ exercise }: { exercise: Exercise }) {
  const lexicon = useApp((s) => s.lexicon);
  const { text, showSense } = exercise.prompt;
  const shown = showSense ? lexicon?.get(showSense) : undefined;
  const sim = useApp((s) => s.sim);
  const asText = useApp((s) => s.quality === 'text');
  // Bez obrazu nie ma na co patrzeć: czynność opisujemy słowami, po polsku.
  const deed = asText && shown?.pos === 'verb' ? sim?.actionsForVerb(shown.id)[0]?.label : undefined;
  const focus = sim?.entity(exercise.focus?.[0]);
  const thing = sim && focus ? (sim.archetype(focus).label ?? lexicon?.get(sim.nouns(focus)[0] ?? '')?.polish) : null;
  return (
    <>
      {text &&
        text.split('\n').map((part, index) => (
          <p key={index} className={index === 0 ? 'lesson-prompt' : 'lesson-polish'}>
            {part}
          </p>
        ))}
      {exercise.speak && (
        <p className="lesson-prompt">
          <button type="button" className="listen" onClick={() => void speakJapanese(exercise.speak ?? '')}>
            posłuchaj jeszcze raz
          </button>
        </p>
      )}
      {shown && (
        <p className="lesson-meta">
          {deed
            ? `Postać w świecie robi teraz to: ${deed}${thing ? ` (${thing.toLowerCase()})` : ''}.`
            : shown.pos === 'verb'
              ? 'Patrz, co robi postać w świecie.'
              : 'Spójrz na rzecz podświetloną w świecie.'}
        </p>
      )}
    </>
  );
}

function Asking() {
  const exercise = useLearning((s) => s.exercise);
  const step = useLearning((s) => s.step);
  const session = useLearning((s) => s.session);
  const hints = useLearning((s) => s.hints);
  if (!exercise || !step || !session) return null;
  return (
    <>
      <p className="lesson-kind">
        {REASON_LABEL[step.reason]} · krok {session.position + 1} z {session.steps.length}
      </p>
      <h2>{exercise.instruction}</h2>
      <Prompt exercise={exercise} />
      {exercise.support.length > 0 && (
        <p className="lesson-support">
          Słowa pomocnicze, nieoceniane: {exercise.support.map((word) => `${word.romaji} = ${word.polish}`).join(' · ')}
        </p>
      )}
      {exercise.kind === 'choice' && <Choice key={exercise.id} exercise={exercise} />}
      {exercise.kind === 'type' && <Typed key={exercise.id} exercise={exercise} />}
      {exercise.kind === 'assemble' && <Assemble key={exercise.id} exercise={exercise} />}
      {exercise.kind === 'world' && <InWorld key={exercise.id} exercise={exercise} />}
      {hints > 0 && (
        <ul className="lesson-hints" aria-live="polite">
          {exercise.hints.slice(0, hints).map((hint) => (
            <li key={hint}>{hint}</li>
          ))}
        </ul>
      )}
      <p className="lesson-actions quiet">
        {hints < exercise.hints.length && (
          <button type="button" onClick={() => useLearning.getState().hint()}>
            Podpowiedź
          </button>
        )}
        <button type="button" onClick={() => useLearning.getState().skip()}>
          Pomiń
        </button>
        <button type="button" onClick={() => useLearning.getState().close()}>
          Zakończ lekcję
        </button>
      </p>
    </>
  );
}

function Answered() {
  const verdict = useLearning((s) => s.verdict);
  const exercise = useLearning((s) => s.exercise);
  const lexicon = useApp((s) => s.lexicon);
  const next = useRef<HTMLButtonElement>(null);
  useEffect(() => next.current?.focus(), [exercise?.id]);
  if (!verdict || !exercise) return null;
  const targets = exercise.targets.flatMap((id) => lexicon?.get(id) ?? []);
  return (
    <>
      <p className={`lesson-verdict ${verdict.correct ? 'good' : 'bad'}`} role="status">
        {verdict.feedback}
      </p>
      {verdict.model && !verdict.correct && <p className="lesson-prompt">{verdict.model}</p>}
      <ul className="lesson-targets" aria-label="Słowa z tego zadania">
        {targets.map((sense) => (
          <li key={sense.id}>
            <button type="button" className="listen" onClick={() => void useApp.getState().hear(sense)}>
              {sense.base}
            </button>{' '}
            <span>{sense.polish.toLowerCase()}</span>
          </li>
        ))}
      </ul>
      <p className="lesson-actions">
        <button type="button" className="primary" ref={next} onClick={() => useLearning.getState().next()}>
          Dalej
        </button>
        <button type="button" onClick={() => useLearning.getState().close()}>
          Zakończ lekcję
        </button>
      </p>
    </>
  );
}

function Summary() {
  const session = useLearning((s) => s.session);
  const skipped = useLearning((s) => s.skipped);
  const unavailable = useLearning((s) => s.unavailable);
  if (!session) return null;
  const summary = sessionSummary(session);
  return (
    <>
      <h2>Koniec lekcji</h2>
      <p className="lesson-polish">
        Zadań z odpowiedzią: {summary.steps}. Dobrych odpowiedzi: {summary.correct}.
      </p>
      {(skipped > 0 || unavailable > 0) && (
        <p className="lesson-meta">
          {skipped > 0 ? `Pominięte: ${skipped}. ` : ''}
          {unavailable > 0 ? `Dla ${unavailable} słów nie dało się teraz ułożyć zadania w tym miejscu.` : ''}
        </p>
      )}
      <p className="lesson-meta">Terminy powtórek są już zapisane. Wszystkie liczby znajdziesz w obserwatorium.</p>
      <p className="lesson-actions">
        <button
          type="button"
          className="primary"
          onClick={() => {
            useLearning.getState().close();
            useLearning.getState().open();
          }}
        >
          Jeszcze jedna
        </button>
        <button type="button" onClick={() => useLearning.getState().close()}>
          Wróć do świata
        </button>
      </p>
    </>
  );
}

/** Lekcja: tekst na prawym brzegu kadru. Świat zostaje widoczny, bo część zadań wykonuje się w nim. */
export function Lesson() {
  const stage = useLearning((s) => s.stage);
  if (stage === 'closed') return null;
  return (
    <div className="lesson-mist">
      <section className="lesson" aria-label="Lekcja">
        {stage === 'setup' && <Setup />}
        {stage === 'intro' && <Intro />}
        {stage === 'asking' && <Asking />}
        {stage === 'answered' && <Answered />}
        {stage === 'summary' && <Summary />}
      </section>
    </div>
  );
}
