import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BASE_SITUATIONAL } from '../../src/content/base/actions.ts';
import { CLOCK_SCENE, flagSpot, lanternSpot, SIGN_DEEDS, STONES, TRAY } from '../../src/content/base/clock.ts';
import { attend, direct, doDeed, layStones, stonesOnTray } from '../../src/content/base/director.ts';
import { BASE_PLACES } from '../../src/content/base/places.ts';
import { BASE_PROPERTIES } from '../../src/content/base/properties.ts';
import { BASE_SKY_WORDS, isDark } from '../../src/content/base/sky.ts';
import type { Context } from '../../src/semantics/contract.ts';
import { createSentenceEngine } from '../../src/semantics/engine.ts';
import { clockText, sayClock } from '../../src/semantics/time.ts';
import type { Simulation } from '../../src/sim/simulation.ts';
import { lexicon1, lexiconBoth, makeClock, makeHome, makeTown } from './world.ts';

/** Zegar nieba: wskazówki, cofanie, krąg dni i miesięcy, taca do liczenia i zdania o czasie. */

const deps = { situational: BASE_SITUATIONAL, properties: BASE_PROPERTIES, sky: BASE_SKY_WORDS };
const engine = createSentenceEngine({ lexicon: lexicon1, ...deps });
const engineBoth = createSentenceEngine({ lexicon: lexiconBoth, ...deps });
const ctx: Context = { actor: 'resident', selected: null, focusRoom: null, history: [] };

const say = (sim: Simulation, text: string, using = engine) => using.run(text, sim, ctx).outcome;
const env = (sim: Simulation) => sim.world.env;
const deedOf = (kind: string, index = 0) => {
  const sign = SIGN_DEEDS[kind]?.[index];
  if (!sign) throw new Error(`Znak ${kind} nie ma przycisku ${index}`);
  return sign.deed;
};

describe('wskazówki', () => {
  it('minutowa przeprowadzona przez dwunastkę zmienia godzinę, w obie strony', () => {
    const { sim } = makeClock();
    sim.setEnvironment({ minute: 10 * 60 + 50 });
    sim.turnHand('minute', 5 / 60);
    expect(clockText(env(sim).minute)).toBe('11:05');
    sim.turnHand('minute', 55 / 60);
    expect(clockText(env(sim).minute)).toBe('10:55');
  });

  it('godzinowa przeprowadzona przez północ zmienia dzień tygodnia', () => {
    const { sim } = makeClock();
    sim.setEnvironment({ minute: 23 * 60 + 30, weekday: 6 });
    sim.turnHand('hour', 0.5 / 12);
    expect([clockText(env(sim).minute), env(sim).weekday]).toEqual(['00:30', 0]);
    sim.turnHand('hour', 11 / 12);
    expect([clockText(env(sim).minute), env(sim).weekday]).toEqual(['23:00', 6]);
  });

  it('dowolny obrót ustawia wskazówkę tam, gdzie puścił ją gracz', () => {
    const { sim } = makeClock();
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1439 }), fc.integer({ min: 0, max: 59 }), (start, target) => {
        sim.setEnvironment({ minute: start });
        sim.turnHand('minute', target / 60);
        const now = env(sim).minute;
        expect(Math.round(now % 60) % 60).toBe(target);
        expect(Number.isInteger(now)).toBe(true);
      }),
    );
  });
});

describe('czas świata da się cofnąć', () => {
  it('cofnięcie godziny nie cofa rzeczy ani postaci', () => {
    const { sim } = makeHome();
    const window = sim.entities().find((e) => sim.has(e, 'openable'))!;
    sim.checkpointSky();
    sim.shiftTime(180);
    const minute = env(sim).minute;
    // Tak zmienia świat postać: bez własnego kroku cofania.
    sim.setState(window.id, 'open', !window.state.open, false);
    const open = sim.entity(window.id)!.state.open;
    expect(sim.undo()).toBe(true);
    expect(env(sim).minute).toBe((minute - 180 + 1440) % 1440);
    expect(sim.entity(window.id)!.state.open).toBe(open);
  });

  it('polecenie z porą cofa się jednym krokiem: czynność razem z godziną', () => {
    const { sim } = makeClock();
    const before = env(sim).minute;
    const depth = () => {
      let count = 0;
      while (sim.undo()) count++;
      return count;
    };
    expect(say(sim, 'Yoru hachi ji ni suwatte kudasai.').status).toBe('executed');
    expect(clockText(env(sim).minute)).toBe('20:00');
    sim.settle();
    expect(depth()).toBe(1);
    expect(env(sim).minute).toBe(before);
    expect(sim.entity('resident')!.state.pose ?? 'stand').not.toBe('sit');
  });

  it('dwie chwile: zamiana tam i z powrotem wraca do punktu wyjścia', () => {
    const { sim } = makeClock();
    expect(sim.swapMoments()).toBe(false);
    sim.markMoment(true);
    const first = { minute: env(sim).minute, weekday: env(sim).weekday, month: env(sim).month };
    sim.shiftTime(1440 + 300);
    const second = { minute: env(sim).minute, weekday: env(sim).weekday, month: env(sim).month };
    expect(sim.swapMoments()).toBe(true);
    expect(env(sim)).toMatchObject({ ...first, mark: second });
    sim.swapMoments();
    expect(env(sim)).toMatchObject({ ...second, mark: first });
    sim.markMoment(false);
    expect(env(sim).mark).toBeNull();
  });

  it('na czas pytania zegar stoi, a potem znowu idzie', () => {
    const { sim } = makeClock();
    sim.setEnvironment({ flow: 15 });
    const start = env(sim).minute;
    sim.clockHeld = true;
    for (let i = 0; i < 60; i++) sim.step(1 / 60);
    expect(env(sim).minute).toBe(start);
    sim.clockHeld = false;
    for (let i = 0; i < 60; i++) sim.step(1 / 60);
    expect(env(sim).minute).toBeGreaterThan(start + 10);
  });
});

describe('reżyser otoczenia', () => {
  it('świeci dokładnie jeden dzień i jeden miesiąc, a latarnie stoją przy właściwych dniach', () => {
    const { sim } = makeClock();
    const stop = attend(sim);
    const lit = (prefix: string) =>
      sim
        .entities()
        .filter((e) => e.kind.startsWith(prefix) && e.state.on === true)
        .map((e) => e.id);
    for (let weekday = 0; weekday < 7; weekday++) {
      sim.setEnvironment({ weekday });
      expect(lit('day-').filter((id) => id !== 'day-after')).toEqual([`day-${weekday}`]);
      expect(sim.entity('today')!.pos).toEqual(lanternSpot(weekday));
      expect(sim.entity('yesterday')!.pos).toEqual(lanternSpot((weekday + 6) % 7));
      expect(sim.entity('tomorrow')!.pos).toEqual(lanternSpot((weekday + 1) % 7));
      expect(sim.entity('day-after')!.pos).toEqual(lanternSpot((weekday + 2) % 7));
    }
    for (let month = 1; month <= 12; month++) {
      sim.setEnvironment({ month });
      expect(lit('month-')).toEqual([`month-${month}`]);
      expect(sim.entity('next-month')!.pos).toEqual(flagSpot((month % 12) + 1));
      expect(sim.entity('last-month')!.pos).toEqual(flagSpot(((month + 10) % 12) + 1));
    }
    stop();
  });

  it('w dzień stoi na łuku słońce, w nocy księżyc, a miasteczko zapala światła o zmroku', () => {
    const { sim } = makeClock();
    const stop = attend(sim);
    for (let minute = 0; minute < 1440; minute += 30) {
      sim.setEnvironment({ minute });
      const day = minute >= 360 && minute < 1080;
      expect(sim.entity('sun')!.state.hidden).toBe(!day);
      expect(sim.entity('moon')!.state.hidden).toBe(day);
      expect(sim.entity('mini-town')!.state.on).toBe(isDark(env(sim)));
    }
    stop();
  });

  it('zmiany reżysera nie trafiają do cofania', () => {
    const { sim } = makeClock();
    sim.setEnvironment({ weekday: 5, month: 11, minute: 1400 });
    direct(sim);
    expect(sim.canUndo()).toBe(false);
  });

  it('każdy znak robi to, co obiecuje jego przycisk', () => {
    for (const [kind, deeds] of Object.entries(SIGN_DEEDS)) {
      expect(
        CLOCK_SCENE.entities.some((e) => e.kind === kind),
        `znak ${kind} stoi w scenie`,
      ).toBe(true);
      deeds.forEach((_, index) => {
        const { sim } = makeClock();
        direct(sim);
        const before = JSON.stringify(sim.world);
        const changed = doDeed(sim, deedOf(kind, index));
        expect(JSON.stringify(sim.world) !== before, `${kind} ${index}`).toBe(changed);
        if (!changed) return;
        expect(sim.undo(), `${kind} ${index} da się cofnąć`).toBe(true);
        direct(sim);
        expect(JSON.parse(JSON.stringify(sim.world)), `${kind} ${index}`).toEqual(JSON.parse(before));
      });
    }
  });
});

describe('taca do liczenia', () => {
  it('liczebnik kładzie dokładnie tyle kamieni i granice są pilnowane', () => {
    const { sim } = makeClock();
    expect(stonesOnTray(sim)).toBe(3);
    for (let count = 1; count <= STONES.length; count++) {
      layStones(sim, count);
      expect(stonesOnTray(sim)).toBe(count);
      const spots = STONES.slice(0, count).map((id) => sim.entity(id)!.pos.join(','));
      expect(new Set(spots).size, 'kamienie nie leżą na sobie').toBe(count);
    }
    expect(doDeed(sim, { type: 'stones', by: 1 })).toBe(false);
    layStones(sim, 0);
    expect(doDeed(sim, { type: 'stones', by: -1 })).toBe(false);
  });

  it('kamień wyniesiony z tacy przestaje się liczyć, a liczebnik układa wszystko od nowa', () => {
    const { sim } = makeClock();
    const bench = sim.entity('bench')!;
    expect(sim.move('stone-1', { pos: [bench.pos[0], 0, bench.pos[2] - 1.5] })).toBeNull();
    expect(stonesOnTray(sim)).toBe(2);
    expect(doDeed(sim, deedOf('number-3'))).toBe(true);
    expect(stonesOnTray(sim)).toBe(3);
    expect(sim.entity('stone-1')!.anchor?.host).toBe(TRAY);
  });
});

describe('zapis świata a przebudowana scena', () => {
  it('stary zapis nie odstawia stałych rzeczy na dawne miejsca, a to, co na nich leży, idzie za nimi', () => {
    const { sim } = makeClock();
    layStones(sim, 5);
    const saved = sim.snapshot();
    // Tak wygląda zapis sprzed zmiany układu: taca i wskazówka stoją gdzie indziej, kamień leży na tacy.
    saved.entities[TRAY]!.pos = [4, 0, 9];
    saved.entities['hour-hand']!.pos = [0, 0.1, 0];
    const shift = (pos: number[]): void => {
      pos[0]! += 4;
      pos[2]! -= 1.2;
    };
    for (const id of STONES) if (saved.entities[id]) shift(saved.entities[id].pos);
    const fresh = makeClock().sim;
    const tray = [...fresh.entity(TRAY)!.pos];
    const hand = [...fresh.entity('hour-hand')!.pos];
    fresh.restore(saved);
    expect(fresh.entity(TRAY)!.pos).toEqual(tray);
    expect(fresh.entity('hour-hand')!.pos).toEqual(hand);
    expect(stonesOnTray(fresh)).toBe(5);
    for (const id of STONES.slice(0, 5)) {
      expect(Math.abs(fresh.entity(id)!.pos[0] - tray[0]!)).toBeLessThan(1.4);
      expect(Math.abs(fresh.entity(id)!.pos[2] - tray[2]!)).toBeLessThan(0.7);
    }
  });

  it('wczytanie własnego zapisu niczego nie zmienia', () => {
    for (const make of [makeHome, makeTown, makeClock]) {
      const { sim } = make();
      const saved = sim.snapshot();
      const fresh = make().sim;
      fresh.restore(saved);
      expect(fresh.snapshot()).toEqual(saved);
    }
  });
});

describe('przejścia między miejscami', () => {
  it('każda brama prowadzi do istniejącego miejsca i pokoju, a drogą powrotną da się wrócić', () => {
    for (const place of BASE_PLACES)
      for (const gate of place.scene.gates ?? []) {
        expect(
          place.scene.entities.some((e) => e.id === gate.entity),
          `${place.id}: ${gate.entity}`,
        ).toBe(true);
        const goal = BASE_PLACES.find((p) => p.id === gate.to);
        expect(
          goal?.scene.rooms.some((r) => r.id === gate.arrive),
          `${place.id} → ${gate.to}/${gate.arrive}`,
        ).toBe(true);
        expect(
          goal?.scene.gates?.some((g) => g.to === place.id),
          `powrót z ${gate.to}`,
        ).toBe(true);
      }
  });

  it('„Machi ni itte kudasai” z góry i z mieszkania prowadzi przez próg do miasta, a nie do miniatury', () => {
    for (const [make, gate] of [
      [makeClock, 'stairs-down'],
      [makeHome, 'door-entrance'],
    ] as const) {
      const { sim } = make();
      const outcome = say(sim, 'Machi ni itte kudasai.');
      expect(outcome.status, sim.scene.id).toBe('executed');
      const request = outcome.status === 'executed' ? outcome.requests[0] : undefined;
      expect(request, sim.scene.id).toMatchObject({ action: 'exit', target: gate });
    }
    // W mieście „machi” to samo miasto: nie ma dokąd przejść, próg nie jest używany.
    const town = makeTown().sim;
    const outcome = say(town, 'Machi ni itte kudasai.');
    expect(outcome.status === 'executed' && outcome.requests[0]?.action === 'exit').toBe(false);
  });

  it('mieszkaniec dochodzi do schodów i na górę zwykłym chodzeniem', () => {
    for (const { sim } of [makeTown(), makeClock()])
      for (const gate of sim.scene.gates ?? []) {
        const result = sim.request({
          action: gate.action,
          actor: 'resident',
          target: gate.entity,
          room: sim.entity(gate.entity)!.room,
        });
        expect(result.ok, `${sim.scene.id}: ${gate.entity} ${JSON.stringify(result)}`).toBe(true);
        sim.settle();
        expect(sim.idle()).toBe(true);
      }
  });
});

describe('zdania o czasie', () => {
  it('każda z 1440 minut: gra mówi godzinę, rozumie ją i uznaje za prawdę, z Tomem II i bez niego', () => {
    const { sim } = makeClock();
    const bad: string[] = [];
    for (let minute = 0; minute < 1440; minute++) {
      sim.setEnvironment({ minute });
      const text = `Ima ${sayClock(minute)} desu.`;
      for (const using of [engine, engineBoth]) {
        const { status } = say(sim, text, using);
        if (status !== 'true') bad.push(`${clockText(minute)} „${text}” → ${status}`);
      }
    }
    expect(bad).toEqual([]);
  }, 60_000);

  it('godzina przesunięta o kilka minut jest nieprawdą, ale nie błędem językowym', () => {
    const { sim } = makeClock();
    for (let minute = 0; minute < 720; minute += 7) {
      sim.setEnvironment({ minute: minute + 30 });
      expect(say(sim, `Ima ${sayClock(minute)} desu.`).status, clockText(minute)).toBe('false');
    }
  });

  it.each([
    ['Ima nanji desu ka?', 'Ima juu ji juppun desu.'],
    ['Kyou wa nan youbi desu ka?', 'Kyou wa ka youbi desu.'],
    ['Ashita wa nan youbi desu ka?', 'Ashita wa sui youbi desu.'],
    ['Kinou wa nan youbi deshita ka?', 'Kinou wa getsu youbi deshita.'],
  ])('%s → %s', (question, expected) => {
    const { sim } = makeClock();
    const outcome = say(sim, question);
    expect(outcome.status).toBe('answered');
    expect(outcome.status === 'answered' && outcome.answer).toBe(expected);
  });

  it.each([
    ['Kyou wa ka youbi desu.', 'true'],
    ['Kyou wa sui youbi desu.', 'false'],
    ['Ashita wa sui youbi desu.', 'true'],
    ['Kinou wa getsu youbi deshita.', 'true'],
    ['Kongetsu wa shigatsu desu.', 'true'],
    ['Kyou wa ame ga futte imasu.', 'false'],
  ])('%s → %s', (text, expected) => {
    expect(say(makeClock().sim, text).status).toBe(expected);
  });

  it('zeszły i przyszły miesiąc to słowa Tomu II: bez rozszerzenia gra ich nie zna', () => {
    const { sim } = makeClock(true);
    expect(say(sim, 'Raigetsu wa gogatsu desu.', engineBoth).status).toBe('true');
    expect(say(sim, 'Sengetsu wa ichigatsu deshita.', engineBoth).status).toBe('false');
    expect(say(sim, 'Raigetsu wa gogatsu desu.').status).toBe('language-error');
    // Miesiące od czerwca nazywa dopiero Tom II.
    expect(say(sim, 'Kongetsu wa hachigatsu desu.', engineBoth).status).toBe('false');
    expect(say(sim, 'Hachigatsu ni suwatte kudasai.', engineBoth).status).toBe('executed');
    expect(env(sim).month).toBe(8);
    expect(say(sim, 'Ima juuichi ji desu.', engineBoth).status).toBe('false');
    sim.setEnvironment({ minute: 11 * 60 });
    expect(say(sim, 'Ima juuichi ji desu.', engineBoth).status).toBe('true');
  });

  it('czwarta i dziewiąta mają własne brzmienie: zła forma dostaje właściwą, a nie samo „nieprawda”', () => {
    const { sim } = makeClock();
    sim.setEnvironment({ minute: 16 * 60 });
    for (const text of ['Ima yo ji desu.', 'Ima yoji desu.']) expect(say(sim, text).status, text).toBe('true');
    for (const [text, proper] of [
      ['Ima yon ji desu.', 'yo ji'],
      ['Ima shi ji desu.', 'yo ji'],
      ['Ima kyuu ji desu.', 'ku ji'],
    ] as const) {
      const parsed = engine.parse(text, ctx);
      expect(parsed.status, text).toBe('language-error');
      expect(parsed.issues[0]?.suggestion, text).toBe(proper);
    }
    expect(say(sim, 'Ima yo ji desu yo.').status).toBe('true');
  });

  it('deszcz i śnieg: zdanie idzie za pogodą świata', () => {
    const { sim } = makeClock();
    sim.setEnvironment({ weather: 'rain' });
    expect(say(sim, 'Ame ga futte imasu.').status).toBe('true');
    expect(say(sim, 'Yuki ga futte imasu.').status).toBe('false');
    sim.setEnvironment({ weather: 'snow' });
    expect(say(sim, 'Yuki ga futte imasu.').status).toBe('true');
  });

  it.each([
    ['Hachi ji ni suwatte kudasai.', '08:00'],
    ['Hachi ji juppun ni suwatte kudasai.', '08:10'],
    ['Yoru hachi ji ni suwatte kudasai.', '20:00'],
    ['Yoru ni suwatte kudasai.', '19:30'],
  ])('%s → na zegarze %s i mieszkaniec siada', (text, clock) => {
    const { sim } = makeClock();
    expect(say(sim, text).status).toBe('executed');
    sim.settle();
    expect(clockText(env(sim).minute)).toBe(clock);
  });

  it('jutro i dzień tygodnia w poleceniu przestawiają kalendarz', () => {
    const { sim } = makeClock();
    expect(say(sim, 'Ashita suwatte kudasai.').status).toBe('executed');
    expect(env(sim).weekday).toBe(2);
    sim.settle();
    expect(say(sim, 'Kin youbi ni tatte kudasai.').status).toBe('executed');
    expect(env(sim).weekday).toBe(4);
  });

  it('próbne uruchomienie nie rusza zegara', () => {
    const { sim } = makeClock();
    const before = sim.snapshot();
    engine.run('Hachi ji ni suwatte kudasai.', sim, ctx, { dryRun: true });
    expect(sim.snapshot()).toEqual(before);
  });

  it('opis nieba: każde zdanie, które gra podpowiada, jest prawdą', () => {
    const { sim } = makeClock();
    for (const [minute, month, weather] of [
      [610, 4, 'clear'],
      [1230, 1, 'snow'],
      [0, 8, 'storm'],
      [1019, 12, 'fog'],
    ] as const) {
      sim.setEnvironment({ minute, month, weather });
      for (const using of [engine, engineBoth]) {
        const lines = using.describeSky(sim);
        expect(lines.length).toBeGreaterThanOrEqual(4);
        for (const line of lines) expect(say(sim, line.romaji, using).status, line.romaji).toBe('true');
      }
    }
  });

  it('kamienie na tacy: ile ich jest, gra wie ze świata', () => {
    const { sim } = makeClock();
    expect(say(sim, 'Ishi ga san ko arimasu.').status).toBe('true');
    layStones(sim, 5);
    expect(say(sim, 'Ishi ga san ko arimasu.').status).toBe('false');
    expect(say(sim, 'Ishi ga go ko arimasu.').status).toBe('true');
  });
});
