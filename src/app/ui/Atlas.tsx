import { useEffect, useMemo, useRef, useState } from 'react';
import { BASE_PLACES } from '../../content/base/places.ts';
import type { Manifestation, Spot } from '../../content/base/manifest.ts';
import type { PartOfSpeech, RelationType } from '../../lexicon/annotations.ts';
import type { Sense } from '../../lexicon/lexicon.ts';
import { useApp } from '../state/store.ts';
import { recordOf, statusOf, type Status } from '../../learning/scope.ts';
import { useLearning } from '../state/learning.ts';
import { MemoryLine } from './MemoryLine.tsx';
import { fitAtlas, layoutAtlas, starAt, type Star } from './atlasLayout.ts';

/**
 * Atlas słów: nocne niebo, na którym każde hasło aktywnych tomów jest gwiazdą, a dział dokumentu
 * gwiazdozbiorem. Słowo z obrazem w świecie ma poświatę i przejście prosto do swojej rzeczy.
 */

const POS_LABEL: Record<PartOfSpeech, string> = {
  verb: 'czasownik',
  noun: 'rzeczownik',
  'i-adjective': 'przymiotnik na -i',
  'na-adjective': 'przymiotnik na -na',
  adverb: 'przysłówek',
  particle: 'partykuła',
  numeral: 'liczebnik',
  counter: 'klasyfikator',
  pronoun: 'zaimek',
  demonstrative: 'zaimek wskazujący',
  question: 'słowo pytające',
  conjunction: 'spójnik',
  expression: 'zwrot',
};

/** Nazwa powiązania czytana od wybranego słowa: [gdy słowo jest źródłem, gdy jest celem]. */
const RELATION_LABEL: Record<RelationType, [string, string]> = {
  antonym: ['przeciwieństwo', 'przeciwieństwo'],
  converse: ['odwrotność', 'odwrotność'],
  'acts-on': ['robi się to z', 'to się z tym robi'],
  category: ['należy do', 'obejmuje'],
  'part-of': ['jest częścią', 'ma część'],
  'located-in': ['zwykle jest w', 'tu zwykle jest'],
  sequence: ['potem', 'przedtem'],
  describes: ['opisuje', 'bywa'],
  'used-with': ['razem z', 'razem z'],
  confusable: ['łatwo pomylić z', 'łatwo pomylić z'],
};

const PLACE_TITLE = new Map(BASE_PLACES.map((place) => [place.id, place.scene.title]));

function portalText(how: Manifestation): string | null {
  switch (how.kind) {
    case 'thing':
      return `pokaż w świecie · ${PLACE_TITLE.get(how.spot.place) ?? ''}`;
    case 'place':
      return `zabierz mnie tam · ${PLACE_TITLE.get(how.spot.place) ?? ''}`;
    case 'action':
      return how.spot ? 'pokaż rzecz, z którą to się robi' : null;
    case 'situation':
      return 'pokaż miejsce tej sytuacji';
    case 'property':
      return how.spot ? 'pokaż rzecz, która taka jest' : null;
    case 'sky':
      return 'zmień tym słowem niebo';
  }
}

interface Link {
  star: Star;
  label: string;
  why: string;
}

export function Atlas() {
  const open = useApp((s) => s.atlas);
  const ready = useApp((s) => Boolean(s.lexicon && s.curriculum));
  return open && ready ? <AtlasSky /> : null;
}

function AtlasSky() {
  const lexicon = useApp((s) => s.lexicon)!;
  const curriculum = useApp((s) => s.curriculum)!;
  const manifest = useApp((s) => s.manifest);
  const word = useApp((s) => s.atlasWord);
  const motion = useApp((s) => s.motion);
  const memory = useLearning((s) => s.memory);
  const [size, setSize] = useState({ w: innerWidth, h: innerHeight });
  const [hover, setHover] = useState<Star | null>(null);
  const [query, setQuery] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const resize = () => setSize({ w: innerWidth, h: innerHeight });
    window.addEventListener('resize', resize);
    search.current?.focus();
    return () => window.removeEventListener('resize', resize);
  }, []);

  // Układ zależy od proporcji ekranu z dokładnością do ćwiartki, żeby nie przeliczać go co piksel.
  const aspect = Math.round((size.w / Math.max(size.h, 1)) * 4) / 4;
  const layout = useMemo(() => layoutAtlas(lexicon, curriculum.sections, aspect), [lexicon, curriculum, aspect]);
  const fit = useMemo(() => fitAtlas(layout, size.w, size.h), [layout, size]);
  const selected = word ? (layout.byId.get(lexicon.get(word)?.canonicalId ?? '') ?? null) : null;
  // Stan nauki każdej gwiazdy: tylko dla słów, które gracz naprawdę spotkał.
  const marks = useMemo(() => {
    const now = new Date();
    const out = new Map<Star, Status>();
    for (const star of layout.stars) {
      const record = recordOf(memory, star.sense);
      if (record) out.set(star, statusOf(record, now));
    }
    return out;
  }, [layout, memory]);

  const links = useMemo<Link[]>(() => {
    if (!selected) return [];
    const out: Link[] = [];
    for (const relation of lexicon.relationsOf(selected.sense.id)) {
      const outward = relation.from === selected.sense.id;
      const other = layout.byId.get(lexicon.get(outward ? relation.to : relation.from)?.canonicalId ?? '');
      if (other && other !== selected)
        out.push({ star: other, label: RELATION_LABEL[relation.type][outward ? 0 : 1], why: relation.why });
    }
    for (const id of selected.sense.homonyms) {
      const other = layout.byId.get(lexicon.get(id)?.canonicalId ?? '');
      if (other && other !== selected)
        out.push({ star: other, label: 'to samo brzmienie, inne znaczenie', why: 'Homonim w dokumencie autora.' });
    }
    return out;
  }, [selected, lexicon, layout]);

  const found = useMemo(() => {
    const seen = new Set<string>();
    return lexicon.search(query, 10).filter((sense) => {
      if (seen.has(sense.canonicalId) || !layout.byId.has(sense.canonicalId)) return false;
      seen.add(sense.canonicalId);
      return true;
    });
  }, [lexicon, query, layout]);

  // Rysowanie nieba. Gwiazdy migoczą powoli; przy ograniczonym ruchu obraz stoi.
  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext('2d');
    if (!element || !ctx) return;
    const dpr = Math.min(devicePixelRatio, 2);
    element.width = Math.round(size.w * dpr);
    element.height = Math.round(size.h * dpr);
    const linked = new Set(links.map((link) => link.star));
    const matched = new Set(found.map((sense) => sense.canonicalId));
    const focused = Boolean(selected) || matched.size > 0;
    const big = Math.min(1.5, Math.max(0.8, fit.unit / 200));
    let frame = 0;
    const draw = (now: number) => {
      const t = motion === 'full' ? now / 1000 : 0;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size.w, size.h);
      const at = (star: Star) => starAt(fit, star);
      if (selected) {
        const [sx, sy] = at(selected);
        ctx.strokeStyle = 'rgb(255 217 160 / 0.5)';
        ctx.lineWidth = 1;
        for (const link of links) {
          const [lx, ly] = at(link.star);
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(lx, ly);
          ctx.stroke();
        }
      }
      layout.stars.forEach((star, index) => {
        const [x, y] = at(star);
        const shown = manifest.has(star.sense.id);
        const lit = star === selected || linked.has(star) || matched.has(star.sense.id);
        const twinkle = 0.8 + 0.2 * Math.sin(t * (0.7 + (index % 7) * 0.13) + index * 1.7);
        const alpha = (focused && !lit ? 0.28 : 1) * twinkle * (shown ? 1 : 0.62);
        const radius = (shown ? 2.1 : 1.25) * big * (lit ? 1.5 : 1);
        const tint = star.sense.volume === 1 ? '255 236 200' : '190 216 255';
        if (shown || lit) {
          const glow = ctx.createRadialGradient(x, y, 0, x, y, radius * 4.2);
          glow.addColorStop(0, `rgb(${tint} / ${(alpha * 0.42).toFixed(3)})`);
          glow.addColorStop(1, `rgb(${tint} / 0)`);
          ctx.fillStyle = glow;
          ctx.fillRect(x - radius * 4.2, y - radius * 4.2, radius * 8.4, radius * 8.4);
        }
        ctx.fillStyle = `rgb(${tint} / ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
        const mark = marks.get(star);
        if (mark && mark !== 'new') {
          // Pierścień pamięci: złoty przy słowie dobrze znanym, różowy przy kłopotliwym, tętniący przy powtórce.
          const ring = mark === 'troubled' ? '255 199 181' : mark === 'seen' ? '230 219 198' : '255 217 160';
          const strength = mark === 'seen' ? 0.45 : mark === 'due' ? 0.6 + 0.3 * Math.sin(t * 2.4 + index) : 0.9;
          ctx.strokeStyle = `rgb(${ring} / ${(strength * (focused && !lit ? 0.4 : 1)).toFixed(3)})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(x, y, radius + 2.6, 0, Math.PI * 2);
          ctx.stroke();
        }
      });
      for (const [star, strength] of [
        [selected, 0.95],
        [hover, 0.6],
      ] as const) {
        if (!star) continue;
        const [x, y] = at(star);
        ctx.strokeStyle = `rgb(255 217 160 / ${strength})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(x, y, 9 + (star === selected ? Math.sin(t * 2.2) * 1.4 : 0), 0, Math.PI * 2);
        ctx.stroke();
      }
      if (motion === 'full') frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [layout, fit, size, selected, hover, links, found, manifest, motion, marks]);

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      if (query) setQuery('');
      else useApp.getState().closeAtlas();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [query]);

  const nearest = (event: { clientX: number; clientY: number }): Star | null => {
    let best: Star | null = null;
    let bestDistance = 18 * 18;
    for (const star of layout.stars) {
      const [x, y] = starAt(fit, star);
      const dx = x - event.clientX;
      const dy = y - event.clientY;
      const distance = dx * dx + dy * dy;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = star;
      }
    }
    return best;
  };
  const choose = (sense: Sense | null) => {
    useApp.getState().openAtlas(sense ? sense.canonicalId : null);
    if (sense) useApp.getState().bus.emit({ type: 'VocabularyDiscovered', sense: sense.canonicalId, context: 'atlas' });
  };

  const total = layout.stars.length;
  const shownCount = layout.stars.filter((star) => manifest.has(star.sense.id)).length;
  const volumes = lexicon.volumes.map((v) => (v === 1 ? 'Tom I' : 'Tom II')).join(' i ');
  const sense = selected?.sense ?? null;
  const section = selected ? layout.clusters[selected.cluster]?.section : undefined;
  const places = useApp((s) => s.places);
  const portals = sense
    ? uniquePortals(
        (manifest.get(sense.id) ?? []).filter((how) => how.kind === 'sky' || !how.spot || places[how.spot.place]),
      )
    : [];

  return (
    <section className="atlas" role="dialog" aria-modal="true" aria-label="Atlas słów">
      <canvas
        ref={canvas}
        aria-hidden="true"
        onPointerMove={(event) => setHover(nearest(event))}
        onPointerLeave={() => setHover(null)}
        onClick={(event) => choose(nearest(event)?.sense ?? null)}
        style={{ cursor: hover ? 'pointer' : 'default' }}
      />
      {layout.clusters.map((cluster) => (
        <p
          key={`${cluster.section.volume}-${cluster.section.number}`}
          className="atlas-title"
          style={{
            left: fit.dx + cluster.x * fit.sx,
            top: fit.dy + cluster.y * fit.sy + cluster.radius * fit.unit + 6,
            width: fit.sx * 0.94,
          }}
        >
          {cluster.section.title}
        </p>
      ))}
      {hover && hover !== selected && (
        <p
          className="atlas-hover"
          style={{ left: starAt(fit, hover)[0], top: starAt(fit, hover)[1] - 14 }}
          aria-hidden="true"
        >
          <b>{hover.sense.base}</b> {hover.sense.polish.toLowerCase()}
        </p>
      )}

      <header className="atlas-head">
        <p className="brand">Kotoba</p>
        <h2>Atlas słów</h2>
        <p className="atlas-count">
          {volumes}: {total} haseł, {shownCount} ma już obraz w świecie (jaśniejsza poświata).
          {marks.size > 0 ? ` Pierścień: słowo już spotkane (${marks.size}); złoty: dobrze znane.` : ''}
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (found[0]) choose(found[0]);
          }}
        >
          <label htmlFor="atlas-search" className="visually-hidden">
            Szukaj słowa po polsku albo w romaji
          </label>
          <input
            id="atlas-search"
            ref={search}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="szukaj: okno albo mado"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
          />
        </form>
        {query.trim() !== '' && (
          <ul className="atlas-found" aria-label="Znalezione słowa">
            {found.length === 0 && <li>W aktywnych tomach nie ma takiego słowa.</li>}
            {found.map((item) => (
              <li key={item.id}>
                <button type="button" onClick={() => choose(item)}>
                  <b>{item.base}</b> <span>{item.polish.toLowerCase()}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </header>

      <button type="button" className="atlas-close" onClick={() => useApp.getState().closeAtlas()}>
        Wróć do świata
      </button>

      {sense && (
        <aside className="atlas-word" aria-live="polite">
          <p className="word-romaji">
            <button
              type="button"
              className="listen"
              onClick={() => void useApp.getState().hear(sense)}
              aria-label={`Posłuchaj słowa ${sense.base}`}
            >
              {sense.base}
            </button>
          </p>
          <p className="word-polish">{sense.polish}</p>
          <MemoryLine sense={sense} rating />
          <p className="atlas-meta">
            {POS_LABEL[sense.pos]} · {sense.volume === 1 ? 'Tom I' : 'Tom II'}
            {section ? ` · ${section.title}` : ''}
          </p>
          {sense.correction && (
            <p className="atlas-meta">
              Zapis w dokumencie: „{sense.correction.original}”. Proponowany: „{sense.correction.proposed}” — czeka na
              decyzję autora, gra przyjmuje oba.
            </p>
          )}
          {portals.length > 0 ? (
            <ul className="atlas-portals">
              {portals.map((portal) => (
                <li key={portal.key}>
                  <button type="button" onClick={portal.go}>
                    {portal.text}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="atlas-meta">To słowo nie ma jeszcze obrazu w świecie.</p>
          )}
          {links.length > 0 && (
            <ul className="atlas-links" aria-label="Powiązane słowa">
              {links.slice(0, 9).map((link, index) => (
                <li key={`${link.star.sense.id}-${index}`}>
                  <span>{link.label}</span>{' '}
                  <button type="button" onClick={() => choose(link.star.sense)} title={link.why}>
                    <b>{link.star.sense.base}</b> {link.star.sense.polish.toLowerCase()}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {links.length > 0 && (
            <p className="atlas-note">Powiązania dopisano pomocniczo; nie są częścią dokumentu autora.</p>
          )}
        </aside>
      )}
    </section>
  );
}

/** Jedno przejście na każde miejsce w świecie; słowo nieba dostaje przełącznik zamiast podróży. */
function uniquePortals(list: readonly Manifestation[]): Array<{ key: string; text: string; go: () => void }> {
  const out = new Map<string, { key: string; text: string; go: () => void }>();
  for (const how of list) {
    const text = portalText(how);
    if (!text) continue;
    const spot: Spot | null = how.kind === 'sky' ? null : how.spot;
    // Rzecz, która stoi w kilku egzemplarzach, dostaje jedno przejście na miejsce.
    const key = !spot
      ? 'sky'
      : how.kind === 'thing'
        ? `thing:${spot.place}`
        : `${spot.place}:${spot.entity ?? spot.room ?? ''}`;
    if (out.has(key)) continue;
    out.set(key, {
      key,
      text,
      go: () => {
        const app = useApp.getState();
        if (spot) return app.portal(spot);
        const sense = app.atlasWord;
        app.closeAtlas();
        if (sense) app.setSky(sense);
      },
    });
  }
  return [...out.values()];
}
