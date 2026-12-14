import { useEffect } from 'react';
import { Scene } from './scene/Scene.tsx';
import { useLearning } from './state/learning.ts';
import { useApp } from './state/store.ts';
import { Atlas } from './ui/Atlas.tsx';
import { Hud } from './ui/Hud.tsx';
import { Labels } from './ui/Labels.tsx';
import { Lesson } from './ui/Lesson.tsx';
import { Observatory } from './ui/Observatory.tsx';
import { TextWorld } from './ui/TextWorld.tsx';

export function App() {
  const phase = useApp((s) => s.phase);
  const error = useApp((s) => s.error);
  const sim = useApp((s) => s.sim);
  const models = useApp((s) => s.models);
  const motion = useApp((s) => s.motion);
  const text = useApp((s) => s.quality === 'text');

  // Bez listy zależności: po podmianie modułu stanu w trakcie pracy nowy stan też musi wystartować.
  useEffect(() => {
    void useApp.getState().boot();
  });

  // Nauka i zapis startują, gdy świat już stoi: wczytany zapis trafia do gotowych miejsc.
  useEffect(() => {
    if (phase === 'ready') void useLearning.getState().init();
  }, [phase]);

  useEffect(() => {
    document.documentElement.dataset.motion = motion;
  }, [motion]);

  useEffect(() => {
    document.documentElement.dataset.view = text ? 'text' : 'scene';
  }, [text]);

  return (
    <main className="world">
      <div className="sky" aria-hidden="true">
        <div className="sun" />
        <div className="moon" />
        <div className="clouds" />
      </div>
      {phase === 'ready' && sim && models && !text && (
        <div className="stage">
          <Scene key={sim.scene.id} sim={sim} models={models} />
        </div>
      )}
      {phase === 'ready' && sim && text && <TextWorld key={sim.scene.id} />}
      <div className="veil" aria-hidden="true" />
      {phase === 'loading' && (
        <p className="boot" role="status">
          Układam świat…
        </p>
      )}
      {phase === 'failed' && (
        <p className="boot" role="alert">
          Nie udało się wczytać świata. {error}
        </p>
      )}
      {phase === 'ready' && (
        <>
          <Labels />
          <Hud />
          <Lesson />
          <Atlas />
          <Observatory />
        </>
      )}
    </main>
  );
}
