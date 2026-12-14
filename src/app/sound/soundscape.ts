import type { EventBus, KotobaEvent } from '../../sim/events.ts';
import type { Simulation } from '../../sim/simulation.ts';

/**
 * Dźwięk świata, w całości liczony w przeglądarce: bez plików, bez pobierania, bez licencji.
 * Dwie warstwy tła idą za pogodą (deszcz, wiatr), a krótkie tony odpowiadają na to, co się
 * naprawdę stało: wskazanie rzeczy, skończoną czynność, odpowiedź w zadaniu. Błędna odpowiedź
 * brzmi spokojnie, nie karząco. Nic nie gra, dopóki gracz sam nie włączy dźwięku.
 */
export interface Soundscape {
  stop(): void;
}

const RAIN = { clear: 0, cloudy: 0, rain: 0.15, snow: 0, storm: 0.24, fog: 0 } as const;
const WIND = { clear: 0.012, cloudy: 0.02, rain: 0.03, snow: 0.035, storm: 0.09, fog: 0.008 } as const;

/** Dwie sekundy szumu: źródło deszczu i wiatru. Ziarno jest stałe, więc każdy start brzmi tak samo. */
function noiseBuffer(context: AudioContext): AudioBuffer {
  const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 22_222;
  for (let i = 0; i < data.length; i++) {
    seed = (seed * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    data[i] = (seed / 4_294_967_296) * 2 - 1;
  }
  return buffer;
}

export function startSoundscape(bus: EventBus, world: () => Simulation | null): Soundscape | null {
  if (typeof AudioContext === 'undefined') return null;
  const context = new AudioContext();
  const master = context.createGain();
  master.gain.value = 0;
  master.connect(context.destination);
  master.gain.setTargetAtTime(0.9, context.currentTime, 0.6);

  const buffer = noiseBuffer(context);
  const layer = (filters: BiquadFilterNode[]): GainNode => {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const gain = context.createGain();
    gain.gain.value = 0;
    let node: AudioNode = source;
    for (const filter of filters) {
      node.connect(filter);
      node = filter;
    }
    node.connect(gain);
    gain.connect(master);
    source.start();
    return gain;
  };
  const filter = (type: BiquadFilterType, frequency: number, q = 0.7): BiquadFilterNode => {
    const node = context.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = q;
    return node;
  };

  const rain = layer([filter('highpass', 1100), filter('lowpass', 7600)]);
  const windTone = filter('bandpass', 300, 0.5);
  const wind = layer([windTone]);

  // Tło idzie za pogodą świata. Wiatr faluje powoli, żeby nie brzmiał jak stały szum.
  let phase = 0;
  const follow = () => {
    const sim = world();
    if (!sim) return;
    const { weather, wind: strength } = sim.world.env;
    const now = context.currentTime;
    phase += 0.5;
    const gust = 0.75 + 0.25 * Math.sin(phase * 0.37) + 0.12 * Math.sin(phase * 1.3);
    rain.gain.setTargetAtTime(RAIN[weather], now, 0.8);
    wind.gain.setTargetAtTime((WIND[weather] + strength * 0.05) * gust, now, 0.9);
    windTone.frequency.setTargetAtTime(240 + strength * 260 + 60 * Math.sin(phase * 0.21), now, 1.2);
  };
  follow();
  const timer = setInterval(follow, 500);

  /** Jeden miękki ton: szybkie wejście, spokojne wybrzmienie. */
  const tone = (frequency: number, at: number, length: number, level: number, type: OscillatorType = 'sine') => {
    const oscillator = context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    const gain = context.createGain();
    const start = context.currentTime + at;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    oscillator.connect(gain);
    gain.connect(master);
    oscillator.start(start);
    oscillator.stop(start + length + 0.05);
  };

  const react = (event: KotobaEvent) => {
    if (context.state !== 'running') return;
    switch (event.type) {
      case 'ObjectSelected':
        tone(1175, 0, 0.09, 0.035);
        break;
      case 'ActionCompleted':
        // Drewniane stuknięcie: niski ton z krótkim przydźwiękiem.
        tone(196, 0, 0.22, 0.11, 'triangle');
        tone(392, 0, 0.08, 0.04);
        break;
      case 'ExerciseAnswered':
        if (event.correct) {
          tone(587.33, 0, 0.5, 0.07);
          tone(880, 0.11, 0.7, 0.06);
        } else tone(293.66, 0, 0.6, 0.06);
        break;
      case 'PlaceEntered':
        tone(440, 0, 0.9, 0.035);
        tone(659.25, 0.16, 0.9, 0.03);
        break;
      default:
    }
  };
  const off = bus.onAny(react);

  return {
    stop() {
      off();
      clearInterval(timer);
      master.gain.setTargetAtTime(0, context.currentTime, 0.15);
      setTimeout(() => void context.close(), 600);
    },
  };
}
