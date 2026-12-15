import { useEffect } from 'react';
import type { Entity, Environment } from '../../sim/types.ts';
import { useLearning } from '../state/learning.ts';
import { senseOf, useApp } from '../state/store.ts';
import { useSimVersion } from './Labels.tsx';

const WEATHER: Readonly<Record<Environment['weather'], string>> = {
  clear: 'słonecznie',
  cloudy: 'pochmurno',
  rain: 'pada deszcz',
  snow: 'pada śnieg',
  fog: 'mgła',
  storm: 'burza z piorunami',
};
const RELATION: Record<string, string> = { on: 'na', in: 'w', held: 'w ręce' };

/**
 * Świat bez obrazu 3D: te same pokoje, rzeczy, czynności i zdania, zapisane słowami. Ratuje grę
 * na komputerze, który nie narysuje sceny, i jest pełnoprawnym sposobem gry z czytnikiem ekranu.
 * Niczego nie udaje: to ta sama symulacja, tylko pokazana listą. Przenoszenia rzeczy ręką tu nie
 * ma; rzeczy przenosi się zdaniem albo czynnością.
 */
export function TextWorld() {
  const sim = useApp((s) => s.sim);
  const lexicon = useApp((s) => s.lexicon);
  const selected = useApp((s) => s.selected);
  const marked = useApp((s) => s.marked);
  const exam = useApp((s) => s.exam);
  const focus = useApp((s) => s.room);
  const webgl = useApp((s) => s.webgl);
  useSimVersion();

  // Czas świata płynie także bez obrazu: postacie muszą kończyć to, co zaczęły.
  useEffect(() => {
    if (!sim) return;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      sim.step(Math.min((now - last) / 1000, 0.1));
      last = now;
    }, 50);
    return () => clearInterval(timer);
  }, [sim]);

  useEffect(() => {
    if (!sim || !new URLSearchParams(location.search).has('debug')) return;
    const hook: NonNullable<typeof window.__kotoba> = {
      stats: () => ({ calls: 0, triangles: 0, geometries: 0, textures: 0, renderer: 'tekst', instances: 0, fps: 0 }),
      app: useApp,
      learning: useLearning,
      screen: () => null,
      project: () => [0, 0],
      advance: (seconds) => {
        for (let t = 0; t < seconds; t += 1 / 60) sim.step(1 / 60);
      },
    };
    window.__kotoba = hook;
    // Scena 3D sprząta po sobie z opóźnieniem: usuwamy tylko własny zaczep.
    return () => {
      if (window.__kotoba === hook) delete window.__kotoba;
    };
  }, [sim]);

  if (!sim || !lexicon) return null;
  const rooms = sim.roomList().filter((room) => focus === null || room.id === focus);
  const things = sim.entities().filter((entity) => !entity.gone && sim.visible(entity));
  /** Nazwa rzeczy do pokazania: w trakcie pytania tylko po polsku, żeby lista nie podpowiadała słów. */
  const nameOf = (entity: Entity): { main: string; side: string | null } | null => {
    const sense = senseOf(sim, lexicon, entity);
    const label = sim.archetype(entity).label ?? null;
    if (sense)
      return exam === 'off'
        ? { main: sense.base, side: sense.polish.toLowerCase() }
        : { main: sense.polish, side: null };
    return label ? { main: label, side: null } : null;
  };

  return (
    <section className="textworld" aria-label={`${sim.scene.title}: lista rzeczy`}>
      <p className="textworld-note">
        {webgl
          ? 'Tryb bez obrazu 3D. Świat działa tak samo: wskaż rzecz na liście albo napisz zdanie.'
          : 'Ta przeglądarka nie narysuje sceny 3D, więc świat jest pokazany listą. Działa tak samo: wskaż rzecz albo napisz zdanie.'}
      </p>
      <p className="textworld-note">Niebo: {WEATHER[sim.world.env.weather]}.</p>
      {rooms.map((room) => {
        const here = things.filter((entity) => entity.room === room.id);
        if (here.length === 0) return null;
        const title = room.noun && exam === 'off' ? lexicon.get(room.noun) : undefined;
        return (
          <div key={room.id} className="textworld-room">
            <h3>
              {title ? title.base : room.label}
              {title && <span> · {room.label}</span>}
            </h3>
            <ul>
              {here.map((entity) => {
                const name = nameOf(entity);
                if (!name) return null;
                const host = entity.anchor ? sim.entity(entity.anchor.host) : null;
                const hostName = host ? nameOf(host) : null;
                return (
                  <li key={entity.id}>
                    <button
                      type="button"
                      aria-pressed={selected === entity.id}
                      className={marked === entity.id ? 'marked' : undefined}
                      onClick={() => useApp.getState().select(selected === entity.id ? null : entity.id)}
                    >
                      {marked === entity.id && <span className="visually-hidden">Wskazane przez lekcję: </span>}
                      <b>{name.main}</b>
                      {name.side && <span> {name.side}</span>}
                      {hostName && entity.anchor && (
                        <i>
                          {' '}
                          {RELATION[entity.anchor.relation] ?? 'przy'}: {hostName.main.toLowerCase()}
                        </i>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
