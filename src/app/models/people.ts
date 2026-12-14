import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import type { Vec3 } from '../../sim/types.ts';
import { P } from '../kit/palette.ts';
import { shape } from '../kit/shape.ts';
import { str, type Builder, type Look, type ModelDef, type PartDef, type State } from './types.ts';

/**
 * Postać: figurka z przegubami. Symulacja mówi, co postać robi (state.act, gait, posture),
 * a ten plik zamienia to na kąty przegubów. Kąty są wygładzane w obrazie, więc przejście
 * z chodu w siad nie jest skokiem.
 */

/** Indeksy wektora przegubów. */
export const J = {
  rootY: 0,
  rootPitch: 1,
  rootRoll: 2,
  rootZ: 3,
  lean: 4,
  twist: 5,
  headPitch: 6,
  headYaw: 7,
  headRoll: 8,
  armAPitch: 9,
  armAOut: 10,
  elbowA: 11,
  armBPitch: 12,
  armBOut: 13,
  elbowB: 14,
  legAPitch: 15,
  legAOut: 16,
  kneeA: 17,
  legBPitch: 18,
  legBOut: 19,
  kneeB: 20,
  eyes: 21,
} as const;
export const JOINTS = 22;

export interface Rig {
  /** Docelowe kąty przegubów dla stanu postaci w chwili `time`. `seatHeight` to wysokość siedziska nad podłogą. */
  target(state: State, time: number, seatHeight: number, out: Float32Array): void;
  /** Macierze części w układzie postaci, w kolejności `parts`. */
  solve(joints: Float32Array, out: Matrix4[]): void;
}

export interface RiggedModel extends ModelDef {
  rig: Rig;
}

const UPPER = 0.26;
const FORE = 0.24;
const THIGH = 0.38;
const SHIN = 0.33;
const FOOT = 0.05;
const SHOULDER_X = 0.168;
const SHOULDER_Y = 0.45;
const NECK_Y = 0.52;
const HIP_X = 0.078;

function personParts(k: number, look: Look): PartDef[] {
  const skin = str(look, 'skin', P.skin);
  const hair = str(look, 'hair', '#2b2320');
  const top = str(look, 'top', P.cream);
  const bottom = str(look, 'bottom', P.indigo);
  const sock = '#f4f1ea';
  const s = (n: number) => n * k;

  const torso = shape()
    .ball(s(0.118), bottom, [0, 0, 0], { seg: 10, scale: [1.08, 0.8, 0.82] })
    .cyl(s(0.128), s(0.104), s(0.36), top, [0, s(0.02), 0], { seg: 12, scale: [1, 1, 0.74] })
    .ball(s(0.13), top, [0, s(0.38), 0], { seg: 10, scale: [1.12, 0.6, 0.78] })
    .cyl(s(0.036), s(0.04), s(0.08), skin, [0, s(0.44), 0], { seg: 8 })
    .box([s(0.1), s(0.03), s(0.012)], '#e9dcc0', [0, s(0.4), s(0.092)], { round: s(0.005), shade: 0 });

  const head = shape().ball(s(0.136), skin, [0, s(0.135), 0], { seg: 14, scale: [1, 1.06, 0.98] });
  head.ball(s(0.148), hair, [0, s(0.165), s(-0.03)], { seg: 14, scale: [1.02, 1, 1] });
  head.ball(s(0.1), hair, [0, s(0.225), s(0.07)], { seg: 10, scale: [1.3, 0.45, 0.7] });
  head
    .ball(s(0.022), skin, [s(0.134), s(0.125), 0], { seg: 6 })
    .ball(s(0.022), skin, [s(-0.134), s(0.125), 0], { seg: 6 });
  if (str(look, 'style', 'short') === 'bob') {
    head.ball(s(0.07), hair, [s(0.118), s(0.09), s(-0.01)], { seg: 8, scale: [0.6, 1.5, 1] });
    head.ball(s(0.07), hair, [s(-0.118), s(0.09), s(-0.01)], { seg: 8, scale: [0.6, 1.5, 1] });
    head.ball(s(0.12), hair, [0, s(0.07), s(-0.07)], { seg: 10, scale: [1.1, 1, 0.6] });
  } else {
    head.ball(s(0.06), hair, [s(0.05), s(0.27), s(0.02)], { seg: 6, scale: [1, 0.6, 1.2] });
  }
  head.ball(s(0.02), '#f0a8a0', [s(0.078), s(0.092), s(0.108)], { seg: 6, scale: [1.3, 0.7, 0.3], shade: 0 });
  head.ball(s(0.02), '#f0a8a0', [s(-0.078), s(0.092), s(0.108)], { seg: 6, scale: [1.3, 0.7, 0.3], shade: 0 });
  head.box([s(0.03), s(0.008), s(0.006)], '#b5564e', [0, s(0.072), s(0.13)], { round: 0, shade: 0 });

  const eyes = shape()
    .ball(s(0.017), '#2a2224', [s(0.05), 0, 0], { seg: 8, scale: [0.9, 1.35, 0.35], shade: 0 })
    .ball(s(0.017), '#2a2224', [s(-0.05), 0, 0], { seg: 8, scale: [0.9, 1.35, 0.35], shade: 0 })
    .ball(s(0.006), '#ffffff', [s(0.054), s(0.008), s(0.006)], { seg: 5, shade: 0 })
    .ball(s(0.006), '#ffffff', [s(-0.046), s(0.008), s(0.006)], { seg: 5, shade: 0 });

  const upperArm = () =>
    shape()
      .ball(s(0.052), top, [0, 0, 0], { seg: 8 })
      .cyl(s(0.044), s(0.038), s(UPPER), top, [0, s(-UPPER), 0], { seg: 8 });
  const foreArm = () =>
    shape()
      .ball(s(0.038), top, [0, 0, 0], { seg: 6 })
      .cyl(s(0.036), s(0.03), s(FORE - 0.04), skin, [0, s(-FORE + 0.04), 0], { seg: 8 })
      .ball(s(0.04), skin, [0, s(-FORE), 0], { seg: 8, scale: [0.9, 1.1, 1] });
  const thigh = () =>
    shape()
      .ball(s(0.064), bottom, [0, 0, 0], { seg: 8 })
      .cyl(s(0.064), s(0.052), s(THIGH), bottom, [0, s(-THIGH), 0], { seg: 8 });
  const shin = () =>
    shape()
      .ball(s(0.052), bottom, [0, 0, 0], { seg: 6 })
      .cyl(s(0.05), s(0.04), s(SHIN), bottom, [0, s(-SHIN), 0], { seg: 8 })
      .box([s(0.085), s(FOOT), s(0.18)], sock, [0, s(-SHIN - FOOT), s(0.04)], { round: s(0.022) });

  return [
    { name: 'torso', shape: torso },
    { name: 'head', shape: head },
    { name: 'eyes', shape: eyes },
    { name: 'arm-a', shape: upperArm() },
    { name: 'fore-a', shape: foreArm() },
    { name: 'arm-b', shape: upperArm() },
    { name: 'fore-b', shape: foreArm() },
    { name: 'leg-a', shape: thigh() },
    { name: 'shin-a', shape: shin() },
    { name: 'leg-b', shape: thigh() },
    { name: 'shin-b', shape: shin() },
  ];
}

const sin = Math.sin;
const cos = Math.cos;
const abs = Math.abs;
const HALF = Math.PI / 2;

/** Docelowe kąty przegubów. Wszystkie w radianach; „pitch” dodatni = kończyna do przodu. */
function target(k: number, state: State, time: number, seatHeight: number, j: Float32Array): void {
  j.fill(0);
  const t = time;
  const posture = state.posture;
  const act = typeof state.act === 'string' ? state.act : typeof state.doing === 'string' ? state.doing : null;
  const gait = state.gait;
  const mood = state.mood;
  const asleep = state.asleep === true;
  const hip = (THIGH + SHIN + FOOT) * k;

  // ── oddech, mruganie, drobny ruch głowy: postać nigdy nie stoi jak słup ──
  const breath = sin(t * 1.7);
  j[J.lean] = breath * 0.012;
  j[J.armAOut] = 0.07 + breath * 0.01;
  j[J.armBOut] = 0.07 + breath * 0.01;
  j[J.headYaw] = sin(t * 0.31) * 0.16 + sin(t * 0.13) * 0.1;
  j[J.headPitch] = sin(t * 0.23) * 0.04;
  const blink = (t * 0.27) % 1;
  j[J.eyes] = asleep ? 0.08 : blink > 0.965 ? 0.1 : 1;

  // ── pozycja ciała ──
  if (posture === 'lie') {
    j[J.rootPitch] = -HALF;
    j[J.rootY] = -hip + 0.09 * k;
    j[J.rootZ] = 0.1 * k;
    j[J.armAOut] = 0.12;
    j[J.armBOut] = 0.12;
    j[J.headYaw] = asleep ? 0.25 : sin(t * 0.3) * 0.15;
    j[J.lean] = breath * 0.02;
    if (!act || act === 'lie') return;
  } else if (posture === 'sit') {
    const low = seatHeight < 0.3;
    j[J.rootY] = -hip + 0.085 * k;
    j[J.legAPitch] = low ? 1.36 : 1.5;
    j[J.legBPitch] = low ? 1.36 : 1.5;
    j[J.legAOut] = low ? 0.55 : 0.06;
    j[J.legBOut] = low ? 0.55 : 0.06;
    j[J.kneeA] = low ? 2.35 : 1.5;
    j[J.kneeB] = low ? 2.35 : 1.5;
    j[J.armAPitch] = 0.42;
    j[J.armBPitch] = 0.42;
    j[J.elbowA] = 0.55;
    j[J.elbowB] = 0.55;
    j[J.lean] = j[J.lean]! + (low ? 0.06 : -0.03);
  } else if (gait === 'walk' || gait === 'run') {
    const run = gait === 'run';
    const phase = t * (run ? 13.5 : 8.2);
    const swing = run ? 0.95 : 0.55;
    j[J.legAPitch] = sin(phase) * swing;
    j[J.legBPitch] = -sin(phase) * swing;
    j[J.kneeA] = Math.max(0, -cos(phase)) * (run ? 1.5 : 0.75) + 0.08;
    j[J.kneeB] = Math.max(0, cos(phase)) * (run ? 1.5 : 0.75) + 0.08;
    j[J.armAPitch] = -sin(phase) * swing * 0.8;
    j[J.armBPitch] = sin(phase) * swing * 0.8;
    j[J.elbowA] = run ? 1.45 : 0.25;
    j[J.elbowB] = run ? 1.45 : 0.25;
    j[J.rootY] = abs(sin(phase)) * (run ? 0.05 : 0.022) * k;
    j[J.lean] = run ? 0.24 : 0.05;
    j[J.twist] = sin(phase) * 0.07;
    j[J.headYaw] = 0;
    if (typeof state.holding === 'string') carry(j);
    return;
  }

  if (typeof state.holding === 'string') carry(j);

  // ── nastrój, gdy postać nic nie robi ──
  if (!act) {
    if (mood === 'happy') {
      j[J.rootY] = j[J.rootY]! + abs(sin(t * 3.2)) * 0.012 * k;
      j[J.rootRoll] = sin(t * 1.6) * 0.03;
    } else if (mood === 'sad') {
      j[J.headPitch] = 0.32;
      j[J.lean] = j[J.lean]! + 0.1;
    }
    return;
  }

  // ── czynności ──
  const both = (pitch: number, out: number, elbow: number) => {
    j[J.armAPitch] = pitch;
    j[J.armBPitch] = pitch;
    j[J.armAOut] = out;
    j[J.armBOut] = out;
    j[J.elbowA] = elbow;
    j[J.elbowB] = elbow;
  };
  const armA = (pitch: number, out: number, elbow: number) => {
    j[J.armAPitch] = pitch;
    j[J.armAOut] = out;
    j[J.elbowA] = elbow;
  };
  switch (act) {
    case 'reach':
    case 'press':
    case 'take':
    case 'pick':
    case 'grab':
    case 'give':
    case 'show':
      armA(1.25 + sin(t * 5) * 0.08, 0.05, 0.25 + sin(t * 5) * 0.1);
      j[J.lean] = j[J.lean]! + (act === 'pick' ? 0.5 : 0.1);
      if (act === 'pick') j[J.kneeA] = j[J.kneeB] = 0.5;
      if (act === 'pick') j[J.legAPitch] = j[J.legBPitch] = 0.4;
      if (act === 'pick') j[J.rootY] = j[J.rootY]! - 0.1 * k;
      break;
    case 'eat': {
      const bite = (sin(t * 4.6) + 1) / 2;
      armA(0.85 + bite * 0.25, 0.12, 1.25 + bite * 1.05);
      j[J.headPitch] = 0.18 - bite * 0.12;
      j[J.headYaw] = 0;
      break;
    }
    case 'drink': {
      const sip = (sin(t * 2.4) + 1) / 2;
      armA(0.95 + sip * 0.25, 0.1, 1.5 + sip * 0.75);
      j[J.headPitch] = -0.05 - sip * 0.3;
      j[J.headYaw] = 0;
      break;
    }
    case 'read':
      both(0.82, 0.02, 1.35);
      j[J.headPitch] = 0.36 + sin(t * 0.7) * 0.03;
      j[J.headYaw] = sin(t * 0.9) * 0.07;
      break;
    case 'write':
    case 'study':
    case 'type':
    case 'craft':
      both(0.7, 0.04, 1.15);
      j[J.armAPitch] = j[J.armAPitch]! + sin(t * 9) * 0.03;
      j[J.elbowA] = j[J.elbowA]! + sin(t * 11) * 0.06;
      j[J.elbowB] = j[J.elbowB]! + (act === 'type' ? sin(t * 10 + 1.5) * 0.06 : 0);
      j[J.lean] = j[J.lean]! + 0.2;
      j[J.headPitch] = 0.38;
      j[J.headYaw] = sin(t * 0.8) * 0.06;
      break;
    case 'look':
      j[J.headYaw] = 0;
      j[J.headPitch] = -0.03;
      j[J.lean] = j[J.lean]! - 0.04;
      break;
    case 'listen':
      armA(0.55, 0.55, 2.3);
      j[J.headRoll] = -0.16;
      j[J.headYaw] = 0.2;
      break;
    case 'talk':
      armA(0.6 + sin(t * 3.1) * 0.18, 0.2, 1.05 + sin(t * 4.3) * 0.3);
      j[J.headPitch] = sin(t * 3.4) * 0.07;
      j[J.headYaw] = sin(t * 1.3) * 0.1;
      break;
    case 'laugh':
      both(0.42, 0.14, 1.6);
      j[J.rootY] = j[J.rootY]! + abs(sin(t * 9)) * 0.016 * k;
      j[J.headPitch] = -0.22 + sin(t * 9) * 0.05;
      j[J.lean] = j[J.lean]! - 0.08;
      j[J.eyes] = 0.2;
      break;
    case 'cry':
      both(1.15, 0.16, 2.3);
      j[J.headPitch] = 0.5;
      j[J.lean] = j[J.lean]! + (0.22 + abs(sin(t * 5)) * 0.03);
      j[J.eyes] = 0.12;
      break;
    case 'shout':
      both(1.35, 0.4, 2.0);
      j[J.lean] = j[J.lean]! - 0.16;
      j[J.headPitch] = -0.2;
      j[J.rootY] = j[J.rootY]! + abs(sin(t * 6)) * 0.01 * k;
      break;
    case 'sing':
      armA(1.0, 0.1, 2.0);
      j[J.armBPitch] = 0.4;
      j[J.armBOut] = 0.7 + sin(t * 2.2) * 0.2;
      j[J.rootRoll] = sin(t * 2.2) * 0.06;
      j[J.headRoll] = sin(t * 2.2) * 0.1;
      j[J.headPitch] = -0.1;
      break;
    case 'dance':
    case 'play': {
      const beat = t * (act === 'dance' ? 5.2 : 4);
      j[J.armAPitch] = 2.3 + sin(beat) * 0.5;
      j[J.armBPitch] = 2.3 - sin(beat) * 0.5;
      j[J.armAOut] = 0.5;
      j[J.armBOut] = 0.5;
      j[J.elbowA] = 0.6 + cos(beat) * 0.3;
      j[J.elbowB] = 0.6 - cos(beat) * 0.3;
      j[J.rootRoll] = sin(beat) * 0.1;
      j[J.rootY] = j[J.rootY]! + abs(sin(beat)) * 0.04 * k;
      j[J.twist] = sin(beat * 0.5) * 0.3;
      j[J.legAPitch] = Math.max(0, sin(beat)) * 0.4;
      j[J.legBPitch] = Math.max(0, -sin(beat)) * 0.4;
      j[J.kneeA] = Math.max(0, sin(beat)) * 0.7;
      j[J.kneeB] = Math.max(0, -sin(beat)) * 0.7;
      j[J.headRoll] = sin(beat) * 0.12;
      break;
    }
    case 'cook':
      both(0.85, 0.05, 0.95);
      j[J.armAPitch] = j[J.armAPitch]! + sin(t * 5) * 0.08;
      j[J.armAOut] = j[J.armAOut]! + cos(t * 5) * 0.1;
      j[J.headPitch] = 0.3;
      j[J.headYaw] = 0;
      break;
    case 'wash':
      both(0.75, 0.02, 1.0);
      j[J.armAPitch] = j[J.armAPitch]! + sin(t * 8) * 0.07;
      j[J.armBPitch] = j[J.armBPitch]! - sin(t * 8) * 0.07;
      j[J.headPitch] = 0.34;
      j[J.lean] = j[J.lean]! + 0.12;
      break;
    case 'sweep':
      both(0.8, 0.02, 0.5);
      j[J.armAOut] = sin(t * 4.4) * 0.3;
      j[J.armBOut] = -sin(t * 4.4) * 0.3;
      j[J.lean] = j[J.lean]! + 0.5;
      j[J.rootY] = j[J.rootY]! - 0.1 * k;
      j[J.kneeA] = j[J.kneeB] = 0.5;
      j[J.legAPitch] = j[J.legBPitch] = 0.36;
      j[J.headPitch] = 0.2;
      break;
    case 'smash':
    case 'throw': {
      const wave = sin(t * 5.4);
      armA(1.4 + wave * 1.3, 0.2, 0.7 - wave * 0.4);
      j[J.twist] = -wave * 0.25;
      j[J.lean] = j[J.lean]! + wave * 0.1;
      break;
    }
    case 'wait':
      both(0.5, -0.22, 1.9);
      j[J.rootRoll] = sin(t * 0.8) * 0.04;
      j[J.headYaw] = sin(t * 0.7) * 0.4;
      break;
    case 'search':
      armA(1.55, 0.3, 2.25);
      j[J.lean] = j[J.lean]! + 0.3;
      j[J.headYaw] = sin(t * 1.7) * 0.7;
      j[J.twist] = sin(t * 1.7) * 0.3;
      break;
    case 'find':
    case 'rise':
      both(2.75, 0.35, 0.2);
      j[J.rootY] = j[J.rootY]! + (act === 'find' ? abs(sin(t * 7)) * 0.05 * k : 0);
      j[J.lean] = j[J.lean]! - 0.08;
      j[J.headPitch] = -0.15;
      break;
    case 'jump': {
      const up = abs(sin(t * 5.2));
      j[J.rootY] = j[J.rootY]! + up * 0.34 * k;
      both(1.6 + up, 0.3, 0.3);
      j[J.kneeA] = j[J.kneeB] = (1 - up) * 0.7;
      j[J.legAPitch] = j[J.legBPitch] = (1 - up) * 0.35;
      break;
    }
    case 'halt':
      armA(1.3, 0.1, 0.3);
      break;
    default:
      break;
  }
}

/** Ręka A niesie rzecz: łokieć zgięty, dłoń przed biodrem (tam symulacja trzyma przedmiot). */
function carry(j: Float32Array): void {
  j[J.armAPitch] = 0.3;
  j[J.armAOut] = 0.05;
  j[J.elbowA] = 1.25;
}

function makeRig(k: number): Rig {
  const root = new Matrix4();
  const body = new Matrix4();
  const m = new Matrix4();
  const q = new Quaternion();
  const e = new Euler();
  const p = new Vector3();
  const one = new Vector3(1, 1, 1);
  const sc = new Vector3();
  const hip = (THIGH + SHIN + FOOT) * k;
  const local = (
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    order: 'XYZ' | 'ZXY' | 'YXZ' = 'XYZ',
  ) => m.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, order)), one);
  const limb = (
    out: Matrix4[],
    upperIndex: number,
    parent: Matrix4,
    x: number,
    y: number,
    pitch: number,
    spread: number,
    bend: number,
    length: number,
    bendSign: number,
  ) => {
    const upper = out[upperIndex]!;
    upper.copy(parent).multiply(local(x, y, 0, -pitch, 0, spread, 'ZXY'));
    out[upperIndex + 1]!.copy(upper).multiply(local(0, -length, 0, bendSign * bend, 0, 0));
  };
  return {
    target: (state, time, seatHeight, out) => target(k, state, time, seatHeight, out),
    solve(j, out) {
      root.copy(local(0, hip + j[J.rootY]!, j[J.rootZ]!, j[J.rootPitch]!, 0, j[J.rootRoll]!));
      body.copy(root).multiply(local(0, 0, 0, j[J.lean]!, j[J.twist]!, 0, 'YXZ'));
      out[0]!.copy(body);
      const head = out[1]!;
      head.copy(body).multiply(local(0, NECK_Y * k, 0, j[J.headPitch]!, j[J.headYaw]!, j[J.headRoll]!, 'YXZ'));
      m.compose(p.set(0, 0.136 * k, 0.126 * k), q.identity(), sc.set(1, Math.max(0.05, j[J.eyes]!), 1));
      out[2]!.copy(head).multiply(m);
      limb(out, 3, body, SHOULDER_X * k, SHOULDER_Y * k, j[J.armAPitch]!, j[J.armAOut]!, j[J.elbowA]!, UPPER * k, -1);
      limb(out, 5, body, -SHOULDER_X * k, SHOULDER_Y * k, j[J.armBPitch]!, -j[J.armBOut]!, j[J.elbowB]!, UPPER * k, -1);
      limb(out, 7, root, HIP_X * k, 0, j[J.legAPitch]!, j[J.legAOut]!, j[J.kneeA]!, THIGH * k, 1);
      limb(out, 9, root, -HIP_X * k, 0, j[J.legBPitch]!, -j[J.legBOut]!, j[J.kneeB]!, THIGH * k, 1);
    },
  };
}

export const person = (size: Vec3, look: Look): RiggedModel => {
  const k = size[1] / 1.62;
  return { parts: personParts(k, look), rig: makeRig(k) };
};

const cat: Builder = ([w, h, d], look) => {
  const coat = str(look, 'coat', '#e6dccb');
  const patch = str(look, 'patch', '#b9733f');
  const body = shape()
    .ball(w * 0.56, coat, [0, h * 0.36, -d * 0.1], { seg: 12, scale: [1, 1.05, 1.5] })
    .ball(w * 0.5, coat, [0, h * 0.44, d * 0.12], { seg: 10, scale: [0.95, 1.2, 0.9] })
    .ball(w * 0.3, patch, [w * 0.2, h * 0.52, -d * 0.16], { seg: 8, scale: [1, 0.7, 1.3] })
    .box([w * 0.22, h * 0.34, w * 0.26], coat, [w * 0.22, 0, d * 0.22], { round: w * 0.1 })
    .box([w * 0.22, h * 0.34, w * 0.26], coat, [-w * 0.22, 0, d * 0.22], { round: w * 0.1 });
  const head = shape()
    .ball(w * 0.46, coat, [0, 0, 0], { seg: 12, scale: [1.1, 0.95, 0.95] })
    .cone(w * 0.16, w * 0.24, patch, [w * 0.26, w * 0.28, -w * 0.02], { seg: 4 })
    .cone(w * 0.16, w * 0.24, coat, [-w * 0.26, w * 0.28, -w * 0.02], { seg: 4 })
    .ball(w * 0.055, '#2a2224', [w * 0.18, w * 0.05, w * 0.4], { seg: 6, scale: [0.8, 1.2, 0.4], shade: 0 })
    .ball(w * 0.055, '#2a2224', [-w * 0.18, w * 0.05, w * 0.4], { seg: 6, scale: [0.8, 1.2, 0.4], shade: 0 })
    .ball(w * 0.04, '#e58f8a', [0, -w * 0.06, w * 0.45], { seg: 5, shade: 0 })
    .ball(w * 0.2, patch, [w * 0.2, w * 0.24, w * 0.1], { seg: 6, scale: [1, 0.5, 1] });
  const tail = shape();
  for (let i = 0; i < 6; i++)
    tail.ball(w * (0.15 - i * 0.012), i > 3 ? patch : coat, [0, i * w * 0.2, -i * i * w * 0.02], { seg: 6 });
  return {
    parts: [
      { name: 'body', shape: body },
      {
        name: 'head',
        shape: head,
        pose: (_v, pose, time) => {
          pose.pos.set(0, h * 0.86, d * 0.2);
          pose.rot.y = Math.sin(time * 0.4) * 0.35;
          pose.rot.z = Math.sin(time * 0.27) * 0.08;
        },
      },
      {
        name: 'tail',
        shape: tail,
        pose: (_v, pose, time) => {
          pose.pos.set(0, h * 0.2, -d * 0.42);
          pose.rot.x = -0.5 + Math.sin(time * 1.3) * 0.12;
          pose.rot.z = Math.sin(time * 1.9) * 0.4;
        },
      },
    ],
  };
};

export const ANIMALS: Record<string, Builder> = { cat };
