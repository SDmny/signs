/**
 * PC-06 · Datos inventados para las pruebas automáticas y la CI.
 *
 * Cada clase recibe una forma de mano al azar (con semilla fija). Una repetición
 * sube la mano desde abajo, sostiene la forma (las letras con movimiento trazan
 * una curva, las dobles se arrastran de lado) y baja. No se parecen a la LSM:
 * solo sirven para comprobar que el código funciona de punta a punta.
 */
import { emptyDataset, type Dataset, type Segment } from "./dataset.ts";
import { HAND_POINTS, HAND_VALUES, type HandFrame } from "./hand.ts";
import { rng } from "./mlp.ts";
import { CLASSES, ENTRIES, MOVING_LETTERS, NONE, type Entry } from "./vocab.ts";

const PALM = 0.12;
const FPS = 30;

/** Forma de la mano de cada clase, relativa a la muñeca, en coordenadas de imagen. */
function shapes(seed: number): Map<string, number[]> {
  const rand = rng(seed);
  const out = new Map<string, number[]>();
  for (const c of [...CLASSES, "rest"]) {
    if (c === NONE) continue;
    const s = new Array<number>(HAND_VALUES).fill(0);
    for (let i = 1; i < HAND_POINTS; i++) {
      s[i * 3] = (rand() - 0.5) * 2 * PALM;
      s[i * 3 + 1] = -rand() * 2 * PALM;
      s[i * 3 + 2] = (rand() - 0.5) * 0.3 * PALM;
    }
    s[9 * 3] = 0; // nudillo del medio: fija el tamaño de la palma
    s[9 * 3 + 1] = -PALM;
    out.set(c, s);
  }
  return out;
}

const SHAPES = shapes(11);

function handAt(shape: number[], wx: number, wy: number, noise: () => number): number[] {
  const lm = new Array<number>(HAND_VALUES);
  for (let i = 0; i < HAND_POINTS; i++) {
    lm[i * 3] = wx + shape[i * 3] + noise();
    lm[i * 3 + 1] = wy + shape[i * 3 + 1] + noise();
    lm[i * 3 + 2] = shape[i * 3 + 2] + noise();
  }
  return lm;
}

function mix(a: number[], b: number[], w: number): number[] {
  return a.map((v, i) => v * (1 - w) + b[i] * w);
}

export interface Pose {
  label: string;
  holdMs: number;
  double?: boolean;
}

/**
 * Cuadros de una mano que sube, hace las letras de `poses` una tras otra y baja.
 * Entre letras la forma cambia en 150 ms sin bajar la mano (como al deletrear).
 */
export function synthFrames(poses: Pose[], seed: number, t0 = 0): HandFrame[] {
  const rand = rng(seed);
  const noise = () => (rand() - 0.5) * 0.004;
  const frames: HandFrame[] = [];
  const dt = 1000 / FPS;
  let t = t0;
  const baseX = 1.0 + (rand() - 0.5) * 0.1;
  const baseY = 0.55;
  const emit = (shape: number[], wx: number, wy: number) => {
    frames.push({ t: Math.round(t), lm: handAt(shape, wx, wy, noise) });
    t += dt;
  };
  const rest = SHAPES.get("rest")!;
  let current = rest;
  // Subir la mano
  for (let f = 0; f < 10; f++) emit(mix(rest, SHAPES.get(poses[0].label)!, f / 10), baseX, baseY + 0.3 * (1 - f / 10));
  for (const pose of poses) {
    const target = SHAPES.get(pose.label)!;
    for (let f = 0; f < 5; f++) emit(mix(current, target, (f + 1) / 5), baseX, baseY);
    current = target;
    const n = Math.round(pose.holdMs / dt);
    const moving = MOVING_LETTERS.has(pose.label);
    for (let f = 0; f < n; f++) {
      const u = f / n;
      let wx = baseX;
      let wy = baseY;
      if (moving && u < 0.35) {
        wx += Math.sin((u / 0.35) * 2 * Math.PI) * PALM * 0.8;
        wy += (u / 0.35) * PALM * 0.6;
      } else if (moving) wy += PALM * 0.6;
      if (pose.double && u > 0.5 && u < 0.8) wx += ((u - 0.5) / 0.3) * PALM * 2.5;
      else if (pose.double && u >= 0.8) wx += PALM * 2.5;
      emit(current, wx, wy);
    }
  }
  // Bajar la mano y salir del cuadro
  for (let f = 0; f < 10; f++) emit(mix(current, rest, f / 10), baseX, baseY + 0.3 * (f / 10));
  for (let f = 0; f < 12; f++) {
    frames.push({ t: Math.round(t), lm: null });
    t += dt;
  }
  return frames;
}

export function synthSegment(entry: Entry, round: number, seed: number): Segment {
  const frames = synthFrames([{ label: entry.label, holdMs: 900, double: entry.kind === "doble" }], seed).filter((f) => f.lm);
  return { entry: entry.id, round, frames };
}

/** Conjunto de datos inventado: `reps` repeticiones por entrada y por ronda. */
export function synthDataset(reps: number, entries: readonly Entry[] = ENTRIES, seed = 5): Dataset {
  const ds = emptyDataset("right");
  let s = seed;
  for (const round of [1, 2]) for (const e of entries) for (let r = 0; r < reps; r++) ds.segments.push(synthSegment(e, round, s++));
  return ds;
}
