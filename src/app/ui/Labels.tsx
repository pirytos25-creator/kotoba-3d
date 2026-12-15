import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { Vector3 } from 'three';
import { SIGN_DEEDS } from '../../content/base/clock.ts';
import { BASE_PROPERTIES } from '../../content/base/properties.ts';
import type { Sense } from '../../lexicon/lexicon.ts';
import type { Entity } from '../../sim/types.ts';
import { frame } from '../scene/frame.ts';
import { senseOf, useApp } from '../state/store.ts';
import { MemoryLine } from './MemoryLine.tsx';

/** Napisy przypięte do rzeczy w scenie: podpis pod wskaźnikiem, karta zaznaczonego słowa i warstwa nazw. */

function useAnchor(id: string | null, ref: RefObject<HTMLElement | null>, clamp: boolean): void {
  useEffect(() => {
    const element = ref.current;
    if (!id || !element) return;
    const point = new Vector3();
    return frame.on(({ view, camera, width, height }) => {
      if (!view.labelPoint(id, point)) {
        element.style.visibility = 'hidden';
        return;
      }
      point.project(camera);
      if (point.z > 1) {
        element.style.visibility = 'hidden';
        return;
      }
      let x = (point.x * 0.5 + 0.5) * width;
      let y = (-point.y * 0.5 + 0.5) * height;
      if (clamp) {
        // Karta rośnie w górę od rzeczy: jej górna krawędź ma zostać w kadrze, pod nagłówkiem.
        const tall = (element.firstElementChild as HTMLElement | null)?.offsetHeight ?? 150;
        x = Math.min(Math.max(x, 170), width - 170);
        y = Math.min(Math.max(y, tall + 30), height - 120);
      }
      element.style.visibility = 'visible';
      element.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    });
  }, [id, ref, clamp]);
}

/** Tyle czynności widać od razu; resztę odsłania „jeszcze”. */
const FIRST_VERBS = 5;

interface Verb {
  action: string;
  verb: string | null;
  romaji: string;
  polish: string;
}

function useVerbs(entity: Entity | null): Verb[] {
  const sim = useApp((s) => s.sim);
  const lexicon = useApp((s) => s.lexicon);
  return useMemo(() => {
    if (!sim || !lexicon || !entity) return [];
    const specs = sim.has(entity, 'actor') ? sim.actionsAlone() : sim.actionsOn(entity);
    const verbs: Verb[] = [];
    // Najpierw czynności właściwe tej rzeczy (pić herbatę), potem te, które pasują do wszystkiego (dotknąć).
    const breadth = (spec: (typeof specs)[number]) => spec.object?.traits.length ?? 0;
    for (const spec of [...specs].sort((a, b) => breadth(a) - breadth(b))) {
      const sense = spec.verbs.map((id) => lexicon.get(id)).find((s): s is Sense => Boolean(s));
      if (sense) verbs.push({ action: spec.key, verb: sense.id, romaji: sense.base, polish: spec.label });
      // Czynność bez słowa w tym tomie (puścić wodę): da się ją wykonać, ale przycisk nazywa ją tylko po polsku.
      else if (spec.verbs.length === 0) verbs.push({ action: spec.key, verb: null, romaji: '', polish: spec.label });
    }
    return verbs;
  }, [sim, lexicon, entity]);
}

function WordCard() {
  const sim = useApp((s) => s.sim);
  const lexicon = useApp((s) => s.lexicon);
  const selected = useApp((s) => s.selected);
  const exam = useApp((s) => s.exam);
  const ref = useRef<HTMLDivElement>(null);
  const entity = sim?.entity(selected ?? undefined) ?? null;
  const verbs = useVerbs(entity);
  // Kamień leży na tacy: kliknięcie w tacę zwykle trafia w niego, więc jego karta ma też przyciski tacy.
  const host = entity?.anchor ? (sim?.entity(entity.anchor.host) ?? null) : null;
  const signer = entity && SIGN_DEEDS[entity.kind] ? entity : host && SIGN_DEEDS[host.kind] ? host : null;
  const deeds = signer ? (SIGN_DEEDS[signer.kind] ?? []) : [];
  const signs = deeds.length > 0 && signer && (
    <ul className="verbs" aria-label="Co zmienia ten znak">
      {deeds.map((sign, index) => (
        <li key={sign.label}>
          <button type="button" onClick={() => useApp.getState().useSign(signer.id, index)}>
            <span>{sign.label}</span>
          </button>
        </li>
      ))}
    </ul>
  );
  // Pełna lista czynności jest rozwinięta tylko dla rzeczy, przy której gracz o nią poprosił.
  const [allFor, setAllFor] = useState<string | null>(null);
  const all = allFor !== null && allFor === selected;
  useAnchor(entity?.id ?? null, ref, true);
  if (!sim || !lexicon || !entity) return null;
  // W trakcie pytania świat nie podpowiada: bez nazwy, bez cech, czynności tylko po polsku.
  if (exam !== 'off') {
    const act = sim.has(entity, 'actor');
    if (exam === 'sentence' || (verbs.length === 0 && !signs)) return null;
    return (
      <div className="anchor" ref={ref}>
        <div className="word" role="group" aria-label="Wskazana rzecz">
          {signs}
          <ul className="verbs" aria-label={act ? 'Co ta postać może zrobić' : 'Co można z tym zrobić'}>
            {verbs.map((v) => (
              <li key={v.action}>
                <button type="button" onClick={() => useApp.getState().act(v.action, act ? null : entity.id, v.verb)}>
                  <span>{v.polish}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  }
  const sense = senseOf(sim, lexicon, entity);
  const isActor = sim.has(entity, 'actor');
  const others = sim
    .nouns(entity)
    .map((id) => lexicon.get(id))
    .filter((s): s is Sense => Boolean(s) && s !== sense);
  // Cechy, które ta rzecz ma teraz: przymiotniki widać w świecie, zanim trafią do zdania.
  const traits = BASE_PROPERTIES.flatMap((property) => {
    const adjective = lexicon.get(property.adjective);
    return adjective && entity.state[property.key] === property.value ? [adjective] : [];
  });
  const gate = sim.scene.gates?.find((g) => g.entity === entity.id);
  const gateVerb = sim
    .spec(gate?.action ?? '')
    ?.verbs.map((id) => lexicon.get(id))
    .find(Boolean);
  const listen = (word: Sense | null = sense) => (word ? useApp.getState().hear(word) : Promise.resolve());
  return (
    <div className="anchor" ref={ref}>
      <div
        className="word"
        role="group"
        aria-label={sense ? `${sense.base}: ${sense.polish}` : (sim.archetype(entity).label ?? 'rzecz')}
      >
        {sense ? (
          <>
            <p className="word-romaji">
              <button
                type="button"
                className="listen"
                onClick={() => void listen()}
                aria-label={`Posłuchaj słowa ${sense.base}`}
              >
                {sense.base}
              </button>
            </p>
            <p className="word-polish">
              {sense.polish}
              {others.map((o) => (
                <span key={o.id} className="word-also">
                  {' '}
                  · też: {o.base} ({o.polish.toLowerCase()})
                </span>
              ))}
            </p>
          </>
        ) : (
          <p className="word-polish word-background">
            {sim.archetype(entity).label ?? 'rzecz'} · tło, bez słowa w tym tomie
          </p>
        )}
        {sense && <MemoryLine sense={sense} />}
        {traits.length > 0 && (
          <ul className="traits" aria-label="Jakie to jest">
            {traits.map((trait) => (
              <li key={trait.id}>
                <button type="button" onClick={() => void listen(trait)} aria-label={`Posłuchaj słowa ${trait.base}`}>
                  <b>{trait.base}</b> <span>{trait.polish.toLowerCase()}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {signs}
        {gate && (
          <ul className="verbs" aria-label="Przejście dalej">
            <li>
              <button type="button" onClick={() => useApp.getState().passGate(gate.entity)}>
                {gateVerb && <b>{gateVerb.base}</b>} <span>{gate.label}</span>
              </button>
            </li>
          </ul>
        )}
        {verbs.length > 0 && (
          <ul className="verbs" aria-label={isActor ? 'Co ta postać może zrobić' : 'Co można z tym zrobić'}>
            {(all ? verbs : verbs.slice(0, FIRST_VERBS)).map((v) => (
              <li key={v.action}>
                <button
                  type="button"
                  onClick={() => useApp.getState().act(v.action, isActor ? null : entity.id, v.verb)}
                >
                  {v.romaji && <b>{v.romaji}</b>} <span>{v.polish}</span>
                </button>
              </li>
            ))}
            {!all && verbs.length > FIRST_VERBS && (
              <li>
                <button type="button" className="more" onClick={() => setAllFor(selected)}>
                  <span>jeszcze {verbs.length - FIRST_VERBS}</span>
                </button>
              </li>
            )}
          </ul>
        )}
      </div>
    </div>
  );
}

function HoverLabel() {
  const sim = useApp((s) => s.sim);
  const lexicon = useApp((s) => s.lexicon);
  const hovered = useApp((s) => s.hovered);
  const selected = useApp((s) => s.selected);
  const names = useApp((s) => s.names);
  const exam = useApp((s) => s.exam);
  const ref = useRef<HTMLDivElement>(null);
  const id = hovered && hovered !== selected && !names && exam === 'off' ? hovered : null;
  useAnchor(id, ref, false);
  const entity = sim?.entity(id ?? undefined) ?? null;
  if (!sim || !lexicon || !entity) return null;
  const sense = senseOf(sim, lexicon, entity);
  return (
    <div className="anchor" ref={ref} aria-hidden="true">
      <p className="hint">{sense ? sense.base : (sim.archetype(entity).label ?? '')}</p>
    </div>
  );
}

/** Warstwa nazw: romaji nad każdą rzeczą, która ma słowo. Napisy, które by się nałożyły, ustępują większym rzeczom. */
function NameLayer() {
  const sim = useApp((s) => s.sim);
  const lexicon = useApp((s) => s.lexicon);
  const room = useApp((s) => s.room);
  const selected = useApp((s) => s.selected);
  const container = useRef<HTMLDivElement>(null);
  // Lista zależy od wersji świata; odświeżamy ją, gdy coś zniknęło albo się pojawiło.
  const version = useSimVersion();
  const items = useMemo(() => {
    void version;
    if (!sim || !lexicon) return [];
    return sim
      .entities()
      .filter((e) => (!room || e.room === room) && e.id !== selected)
      .map((e) => ({ entity: e, sense: senseOf(sim, lexicon, e), size: sim.archetype(e).size }))
      .filter((x): x is { entity: Entity; sense: Sense; size: [number, number, number] } => Boolean(x.sense))
      .sort((a, b) => b.size[0] * b.size[1] * b.size[2] - a.size[0] * a.size[1] * a.size[2]);
  }, [sim, lexicon, room, selected, version]);

  useEffect(() => {
    const root = container.current;
    if (!root) return;
    const point = new Vector3();
    const placed: Array<[number, number, number, number]> = [];
    return frame.on(({ view, camera, width, height }) => {
      placed.length = 0;
      const children = root.children;
      for (let i = 0; i < children.length; i++) {
        const element = children[i] as HTMLElement;
        const item = items[i];
        if (!item || !view.isVisible(item.entity.id) || !view.labelPoint(item.entity.id, point)) {
          element.style.visibility = 'hidden';
          continue;
        }
        point.project(camera);
        const x = (point.x * 0.5 + 0.5) * width;
        const y = (-point.y * 0.5 + 0.5) * height;
        const w = item.sense.base.length * 8 + 14;
        const box: [number, number, number, number] = [x - w / 2, y - 20, x + w / 2, y];
        const free =
          point.z < 1 &&
          x > 0 &&
          x < width &&
          y > 30 &&
          y < height - 90 &&
          placed.length < 44 &&
          !placed.some((o) => box[0] < o[2] && box[2] > o[0] && box[1] < o[3] && box[3] > o[1]);
        if (!free) {
          element.style.visibility = 'hidden';
          continue;
        }
        placed.push(box);
        element.style.visibility = 'visible';
        element.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      }
    });
  }, [items]);

  return (
    <div ref={container} className="names">
      {items.map(({ entity, sense }) => (
        <button
          key={entity.id}
          type="button"
          className="name"
          onClick={() => useApp.getState().select(entity.id)}
          title={sense.polish}
        >
          {sense.base}
        </button>
      ))}
    </div>
  );
}

/** Wersja świata jako stan Reacta: zmienia się tylko przy nieciągłych zmianach (coś zniknęło, otworzyło się). */
export function useSimVersion(): number {
  const sim = useApp((s) => s.sim);
  const subscribe = useMemo(() => (notify: () => void) => sim?.subscribe(notify) ?? (() => undefined), [sim]);
  return useSyncExternalStore(subscribe, () => sim?.version ?? 0);
}

export function Labels() {
  const names = useApp((s) => s.names);
  const exam = useApp((s) => s.exam);
  return (
    <div className="labels">
      {names && exam === 'off' && <NameLayer />}
      <HoverLabel />
      <WordCard />
    </div>
  );
}
