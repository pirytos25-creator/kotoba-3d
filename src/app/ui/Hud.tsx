import { useEffect, useRef, useState, type FormEvent } from 'react';
import { BASE_PLACES } from '../../content/base/places.ts';
import { CLOCK_SCENE } from '../../content/base/clock.ts';
import { BASE_SKY_WORDS, FLOW } from '../../content/base/sky.ts';
import type { Token } from '../../semantics/contract.ts';
import { useLearning } from '../state/learning.ts';
import { QUALITY_LABEL, SHARPNESS, type Quality } from '../state/quality.ts';
import { MAX_SENTENCE, senseOf, useApp, WEEKDAYS } from '../state/store.ts';
import { clockText } from '../view/atmosphere.ts';
import { useSimVersion } from './Labels.tsx';

/** Stała obsługa na krawędziach kadru: gdzie jesteśmy, pole zdania i ostatnia odpowiedź świata. */

const KIND_LABEL: Partial<Record<Token['kind'], string>> = {
  particle: 'partykuła',
  verb: 'czasownik',
  adjective: 'przymiotnik',
  copula: 'łącznik',
  auxiliary: 'końcówka',
};

const SKY_GROUPS = [
  ['time', 'Pora dnia'],
  ['flow', 'Tempo czasu'],
  ['weekday', 'Dzień tygodnia'],
  ['month', 'Miesiąc'],
  ['weather', 'Pogoda'],
  ['wind', 'Wiatr'],
  ['season', 'Pora roku'],
  ['sky', 'Na niebie'],
] as const;

/** W skrócie przy zegarze widać porę, pogodę i porę roku; resztę odsłania rozwinięcie. */
const SUMMARY = new Set(['time', 'weather', 'season', 'weekday']);

/** Sterowanie zegarem świata: przewijanie, zatrzymanie i porównanie dwóch chwil. Każdy krok da się cofnąć. */
function TimeControls() {
  const sim = useApp((s) => s.sim);
  const app = useApp.getState;
  useSimVersion();
  if (!sim) return null;
  const { flow, mark } = sim.world.env;
  const step = (label: string, title: string, minutes: number) => (
    <li>
      <button type="button" aria-label={title} title={title} onClick={() => app().shiftTime(minutes)}>
        {label}
      </button>
    </li>
  );
  return (
    <ul className="timeline" aria-label="Zegar świata">
      {step('− dzień', 'Cofnij o dzień', -1440)}
      {step('− godzina', 'Cofnij o godzinę', -60)}
      <li>
        <button type="button" aria-pressed={flow > 0} onClick={() => app().setFlow(flow > 0 ? 0 : FLOW.slow)}>
          {flow > 0 ? 'zatrzymaj czas' : 'niech czas płynie'}
        </button>
      </li>
      {step('+ godzina', 'Godzinę później', 60)}
      {step('+ dzień', 'Dzień później', 1440)}
      <li className="timeline-mark">
        {mark ? (
          <>
            <button type="button" onClick={() => app().swapMoments()}>
              porównaj z: {clockText(Math.floor(mark.minute))}, {WEEKDAYS[mark.weekday]}
            </button>
            <button type="button" aria-label="Zapomnij zapamiętaną chwilę" onClick={() => app().markMoment(false)}>
              zapomnij
            </button>
          </>
        ) : (
          <button type="button" onClick={() => app().markMoment(true)}>
            zapamiętaj tę chwilę
          </button>
        )}
      </li>
    </ul>
  );
}

/** Zegar i niebo: słowa pory dnia, pogody i pory roku są tu przełącznikami świata. */
function SkyWords() {
  const sim = useApp((s) => s.sim);
  const lexicon = useApp((s) => s.lexicon);
  const place = useApp((s) => s.place);
  const [open, setOpen] = useState(false);
  useSimVersion();
  if (!sim || !lexicon) return null;
  const env = sim.world.env;
  const words = BASE_SKY_WORDS.flatMap((word) => {
    const sense = lexicon.get(word.sense);
    return sense ? [{ word, sense, now: word.holds(env) }] : [];
  });
  return (
    <div className="skywords">
      <button type="button" className="clock" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="clock-time">{clockText(Math.floor(env.minute))}</span>
        {words
          .filter((w) => w.now && SUMMARY.has(w.word.group))
          .map((w) => (
            <span key={w.sense.id}> · {w.sense.base}</span>
          ))}
        <span className="visually-hidden"> — zmień porę dnia, dzień, miesiąc albo pogodę</span>
      </button>
      {(open || place === CLOCK_SCENE.id) && <TimeControls />}
      {open &&
        SKY_GROUPS.map(([group, label]) => (
          <ul key={group} className="sky-group" aria-label={label}>
            {words
              .filter((w) => w.word.group === group)
              .map((w) => (
                <li key={w.sense.id}>
                  <button type="button" aria-pressed={w.now} onClick={() => useApp.getState().setSky(w.word.sense)}>
                    <b>{w.sense.base}</b> <span>{w.sense.polish.toLowerCase()}</span>
                  </button>
                </li>
              ))}
          </ul>
        ))}
    </div>
  );
}

function Place() {
  const sim = useApp((s) => s.sim);
  const lexicon = useApp((s) => s.lexicon);
  const room = useApp((s) => s.room);
  const place = useApp((s) => s.place);
  const places = useApp((s) => s.places);
  const exam = useApp((s) => s.exam);
  useSimVersion();
  if (!sim || !lexicon) return null;
  // W trakcie pytania kadr nie podpowiada słów: nazwy pokoi, pory dnia i pogody wracają po odpowiedzi.
  if (exam !== 'off')
    return (
      <header className="place">
        <p className="brand">Kotoba</p>
        <h1>{sim.scene.title}</h1>
        <p className="place-quiet">Trwa pytanie. Nazwy wrócą po odpowiedzi.</p>
      </header>
    );
  const current = sim.room(room ?? undefined);
  const rooms = sim.roomList().filter((r) => !r.quiet);
  const titled = sim.scene.noun ? lexicon.get(sim.scene.noun) : undefined;
  return (
    <header className="place">
      <p className="brand">Kotoba</p>
      <h1>
        {titled ? titled.base : sim.scene.title}
        {titled && <span> · {sim.scene.title.toLowerCase()}</span>}
        {current && <span> · {current.label}</span>}
      </h1>
      {Object.keys(places).length > 1 && (
        <nav aria-label="Miejsca świata">
          <ul className="places">
            {BASE_PLACES.filter((p) => places[p.id]).map((p) => (
              <li key={p.id}>
                <button type="button" aria-current={place === p.id} onClick={() => useApp.getState().travel(p.id)}>
                  {p.scene.title}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <SkyWords />
      <nav aria-label="Części tego miejsca">
        <ul className="rooms">
          <li>
            <button
              type="button"
              aria-current={room === null}
              onClick={() => useApp.getState().lookAt({ kind: 'home' })}
            >
              całość
            </button>
          </li>
          {rooms.map((r) => {
            const sense = r.noun ? lexicon.get(r.noun) : undefined;
            return (
              <li key={r.id}>
                <button
                  type="button"
                  aria-current={room === r.id}
                  onClick={() => useApp.getState().lookAt({ kind: 'room', id: r.id })}
                  title={r.label}
                  className={sense ? undefined : 'plain'}
                >
                  {sense ? sense.base : r.label}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
    </header>
  );
}

const PRESETS: readonly Quality[] = ['auto', 'low', 'medium', 'high', 'ultra', 'text'];

/** Obraz i dźwięk: poziom jakości, własne przełączniki i dźwięk świata. Rozwija się pod paskiem narzędzi. */
function Picture() {
  const quality = useApp((s) => s.quality);
  const render = useApp((s) => s.render);
  const webgl = useApp((s) => s.webgl);
  const sound = useApp((s) => s.sound);
  const [open, setOpen] = useState(false);
  const app = useApp.getState;
  return (
    <div className="picture">
      <button type="button" aria-expanded={open} aria-controls="picture-menu" onClick={() => setOpen(!open)}>
        Obraz i dźwięk
      </button>
      {open && (
        <div id="picture-menu" className="picture-menu">
          <p>Jakość obrazu{quality === 'custom' ? ': własna' : ''}</p>
          <ul>
            {PRESETS.map((preset) => (
              <li key={preset}>
                <button
                  type="button"
                  aria-pressed={quality === preset}
                  disabled={!webgl && preset !== 'text'}
                  onClick={() => app().setQuality(preset)}
                >
                  {QUALITY_LABEL[preset]}
                </button>
              </li>
            ))}
          </ul>
          {!webgl && <p className="picture-note">Ta przeglądarka nie narysuje sceny 3D.</p>}
          {webgl && quality !== 'text' && (
            <>
              <p>Własne ustawienie</p>
              <ul>
                <li>
                  <button
                    type="button"
                    aria-pressed={render.shadows}
                    onClick={() => app().setCustom({ shadows: !render.shadows })}
                  >
                    cienie
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    aria-pressed={render.weather}
                    onClick={() => app().setCustom({ weather: !render.weather })}
                  >
                    deszcz, śnieg i para
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    aria-pressed={render.msaa}
                    onClick={() => app().setCustom({ msaa: !render.msaa })}
                  >
                    gładkie krawędzie
                  </button>
                </li>
              </ul>
              <p>Ostrość</p>
              <ul>
                {SHARPNESS.map((dpr) => (
                  <li key={dpr}>
                    <button
                      type="button"
                      aria-pressed={!render.adaptive && render.dpr === dpr}
                      onClick={() => app().setCustom({ dpr })}
                    >
                      {String(dpr).replace('.', ',')}×
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p>Dźwięk</p>
          <ul>
            <li>
              <button type="button" aria-pressed={sound} onClick={() => app().setSound(!sound)}>
                {sound ? 'włączony' : 'wyłączony'}
              </button>
            </li>
          </ul>
          <p className="picture-note">Deszcz, wiatr i krótkie tony zdarzeń. Liczone na tym komputerze, bez nagrań.</p>
        </div>
      )}
    </div>
  );
}

function Tools() {
  const names = useApp((s) => s.names);
  const motion = useApp((s) => s.motion);
  const expansion = useApp((s) => s.expansion);
  const exam = useApp((s) => s.exam);
  const stage = useLearning((s) => s.stage);
  const ready = useLearning((s) => s.ready);
  // W trakcie pytania narzędzia, które pokazują nazwy, czekają na odpowiedź.
  const asking = exam !== 'off';
  return (
    <nav className="tools" aria-label="Narzędzia">
      <button
        type="button"
        aria-pressed={stage !== 'closed'}
        disabled={!ready}
        onClick={() => (stage === 'closed' ? useLearning.getState().open() : useLearning.getState().close())}
      >
        Lekcja
      </button>
      <button type="button" disabled={!ready || asking} onClick={() => useLearning.getState().openObservatory()}>
        Obserwatorium
      </button>
      <button type="button" disabled={asking} onClick={() => useApp.getState().openAtlas()}>
        Atlas słów
      </button>
      <button
        type="button"
        aria-pressed={expansion === 'on'}
        aria-busy={expansion === 'loading'}
        disabled={expansion === 'loading' || stage !== 'closed'}
        title="Rozszerzenie: słownictwo Tomu II"
        onClick={() => void useApp.getState().setExpansion(expansion !== 'on')}
      >
        Tom II
      </button>
      <button type="button" aria-pressed={names} disabled={asking} onClick={() => useApp.getState().setNames(!names)}>
        Nazwy
      </button>
      <button type="button" onClick={() => useApp.getState().undo()}>
        Cofnij
      </button>
      <button
        type="button"
        aria-pressed={motion === 'reduced'}
        onClick={() => useApp.getState().setMotion(motion === 'full' ? 'reduced' : 'full')}
      >
        Mniej ruchu
      </button>
      <Picture />
    </nav>
  );
}

/** Słowo znaczące, którego nie ma wśród haseł aktywnych tomów: gra je tłumaczy, ale nigdy z niego nie ocenia. */
const HELPER_KINDS: ReadonlySet<Token['kind']> = new Set(['particle', 'copula', 'auxiliary', 'unknown']);
const isHelper = (token: Token): boolean => token.sense === null && !token.graded && !HELPER_KINDS.has(token.kind);

function Tokens({ tokens }: { tokens: Token[] }) {
  if (!tokens.length) return null;
  return (
    <>
      <p className="tokens" aria-label="Rozbiór zdania">
        {tokens.map((token, index) => (
          <span
            key={index}
            className={`tok tok-${token.kind}${isHelper(token) ? ' tok-helper' : ''}`}
            title={[
              KIND_LABEL[token.kind],
              token.form,
              token.note,
              isHelper(token) ? 'słowo pomocnicze spoza haseł, nieoceniane' : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          >
            <b>{token.text}</b>
            <i>{token.polish}</i>
          </span>
        ))}
      </p>
      {tokens.some(isHelper) && (
        <p className="tokens-note">Kropkowane podkreślenie: słowo pomocnicze spoza haseł, nieoceniane.</p>
      )}
    </>
  );
}

function Forge() {
  const line = useApp((s) => s.line);
  const sim = useApp((s) => s.sim);
  const lexicon = useApp((s) => s.lexicon);
  const actor = useApp((s) => s.actor);
  const exam = useApp((s) => s.exam);
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const who = sim && lexicon ? sim.entity(actor) : null;
  const whoSense = who && sim && lexicon ? senseOf(sim, lexicon, who) : null;

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
      if (event.key === '/' && !typing) {
        event.preventDefault();
        input.current?.focus();
      } else if (event.key === 'Escape') {
        const app = useApp.getState();
        if (typing) input.current?.blur();
        else if (app.selected) app.select(null);
        else app.lookAt({ kind: 'home' });
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !typing) {
        event.preventDefault();
        useApp.getState().undo();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const run = useApp.getState().say(text);
    if (run && (run.outcome.status === 'executed' || run.outcome.status === 'already')) setText('');
  };

  return (
    <section className="forge" aria-label="Zdanie">
      <div className="line" role="status" aria-live="polite">
        {line && (
          <div key={line.nonce} className={`said said-${line.tone}`}>
            {exam !== 'on' && line.romaji && <p className="said-romaji">{line.romaji}</p>}
            {exam !== 'on' && <Tokens tokens={line.tokens} />}
            <p className="said-polish">{line.polish}</p>
          </div>
        )}
      </div>
      <form onSubmit={submit}>
        <label htmlFor="forge-input">
          Powiedz to po japońsku{whoSense ? `, a zrobi to ${whoSense.base} (${whoSense.polish.toLowerCase()})` : ''}
        </label>
        <input
          id="forge-input"
          ref={input}
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={MAX_SENTENCE}
          // Przykład bywa dokładnie tym zdaniem, o które pyta lekcja, więc w trakcie pytania znika.
          placeholder={
            exam === 'on' ? 'pole wraca po odpowiedzi' : exam === 'off' ? 'np. mado wo akete kudasai' : 'Twoje zdanie'
          }
          disabled={exam === 'on'}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          lang="ja-Latn"
        />
      </form>
    </section>
  );
}

export function Hud() {
  return (
    <>
      <Place />
      <Tools />
      <Forge />
    </>
  );
}
