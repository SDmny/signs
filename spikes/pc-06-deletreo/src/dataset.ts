/**
 * PC-06 · Ráfagas, ejemplos de entrenamiento y el archivo del conjunto de datos.
 *
 * Una ráfaga es un video de ~30 s en el que el autor repite la misma letra o
 * número: sube la mano, hace la seña, la sostiene y baja la mano fuera del
 * cuadro. Cada vez que la mano aparece y desaparece queda una repetición
 * (un `Segment`). De cada repetición salen varias ventanas de entrenamiento:
 * las del centro llevan la etiqueta de la letra y las de los bordes (subir y
 * bajar la mano) la clase "nada".
 *
 * El archivo `.pc06.json.gz` guarda solo puntos de la mano cuantizados a int16
 * con el codec de PC-03: nada de imagen.
 */
import {
  base64ToBytes,
  bytesToBase64,
  gunzip,
  gzip,
  packBitset,
  packInt16,
  packUint32,
  unpackBitset,
  unpackInt16,
  unpackUint32,
} from "../../pc-03-codec/codec.ts";
import { HAND_VALUES, shapeDistance, type HandFrame } from "./hand.ts";
import { rng } from "./mlp.ts";
import { CLASSES, NONE, entryById, type Mode } from "./vocab.ts";
import { DEFAULT_WINDOW, windowFeatures, type WindowOptions } from "./window.ts";

export interface Segment {
  entry: string; // id de vocab.ENTRIES: "A", "doble:L", "31"...
  round: number; // 1 o 2: la ronda 2 se usa para evaluar
  frames: HandFrame[]; // t en ms desde que apareció la mano
}

/** Un intento de deletreo o número en vivo, con lo esperado y lo reconocido. */
export interface Attempt {
  at: string;
  mode: Mode;
  expected: string;
  recognized: string;
  fps: number;
  letterLatencyMs: number[];
  frames: HandFrame[];
}

export interface Dataset {
  version: 1;
  dominant: "left" | "right";
  segments: Segment[];
  attempts: Attempt[];
}

export function emptyDataset(dominant: "left" | "right" = "right"): Dataset {
  return { version: 1, dominant, segments: [], attempts: [] };
}

export interface SplitOptions {
  minMs: number; // repeticiones más cortas se descartan (la mano solo pasó)
  gapMs: number; // huecos de detección más cortos no cortan la repetición
}

export const DEFAULT_SPLIT: SplitOptions = { minMs: 400, gapMs: 250 };

/** Corta una ráfaga en repeticiones: tramos con la mano a la vista separados por huecos de al menos `gapMs`. */
export function splitBurst(frames: HandFrame[], opts: SplitOptions = DEFAULT_SPLIT): HandFrame[][] {
  const out: HandFrame[][] = [];
  let start = -1;
  let lastSeen = -1;
  const close = () => {
    if (start < 0) return;
    const run = frames.slice(start, lastSeen + 1);
    const t0 = run[0].t;
    if (run.at(-1)!.t - t0 >= opts.minMs) out.push(run.map((f) => ({ t: f.t - t0, lm: f.lm })));
    start = -1;
  };
  frames.forEach((f, i) => {
    if (!f.lm) {
      if (start >= 0 && f.t - frames[lastSeen].t >= opts.gapMs) close();
      return;
    }
    if (start < 0) start = i;
    lastSeen = i;
  });
  close();
  return out;
}

export interface Example {
  x: Float32Array;
  y: number; // índice en CLASSES
}

export interface ExampleOptions {
  window: WindowOptions;
  positives: number; // ventanas con etiqueta por repetición
  negatives: number; // ventanas "nada" por repetición (al subir y al bajar la mano)
  center: [number, number]; // fracción de la repetición donde terminan las ventanas con etiqueta
  seed: number;
  splices: number; // empalmes de dos letras por repetición (ver spliceExamples)
  /**
   * Una ventana del borde solo es "nada" si la forma de la mano ya no es la de la seña
   * (distancia de forma mayor a esto, en palmas). Muchas personas forman la letra mientras
   * suben la mano: etiquetar esos cuadros como "nada" le enseña al modelo a ignorar la letra.
   */
  noneMinShape: number;
  /**
   * Giros de la mano en el plano de la imagen (radianes) para aumentar los datos: cada repetición
   * se copia girada alrededor de la muñeca. Entre la ronda 1 y la 2 de SD la mano cambió de
   * inclinación y distancia; con ±0.15 rad (≈ 9°) las letras de la ronda 2 pasan de 75 % a 82-84 %.
   */
  rotations: number[];
}

export const DEFAULT_EXAMPLES: ExampleOptions = {
  window: DEFAULT_WINDOW,
  positives: 6,
  negatives: 2,
  center: [0.45, 0.8],
  seed: 3,
  splices: 2,
  noneMinShape: 0.4,
  rotations: [-0.15, 0.15],
};

/** Índices de cuadros con mano cuyo tiempo cae en [from, to] de la duración. */
function framesBetween(frames: HandFrame[], from: number, to: number): number[] {
  const d = frames.at(-1)!.t;
  const idx: number[] = [];
  frames.forEach((f, i) => {
    if (f.lm && f.t >= from * d && f.t <= to * d) idx.push(i);
  });
  return idx;
}

function pick(idx: number[], count: number, rand: () => number): number[] {
  if (idx.length <= count) return idx;
  // Repartidas a lo largo del tramo, con un pequeño desplazamiento aleatorio.
  const step = idx.length / count;
  return Array.from({ length: count }, (_, k) => idx[Math.min(idx.length - 1, Math.floor(k * step + rand() * step))]);
}

export function examplesFromSegment(seg: Segment, opts: ExampleOptions = DEFAULT_EXAMPLES, rand = rng(opts.seed)): Example[] {
  const entry = entryById(seg.entry);
  if (!entry || seg.frames.length < 2) return [];
  const label = CLASSES.indexOf(entry.label);
  const none = CLASSES.indexOf(NONE);
  const out: Example[] = [];
  const add = (indices: number[], y: number) => {
    for (const i of indices) {
      const x = windowFeatures(seg.frames, i, opts.window);
      if (x) out.push({ x, y });
    }
  };
  const center = framesBetween(seg.frames, opts.center[0], opts.center[1]);
  add(pick(center, opts.positives, rand), label);
  const ref = center.length > 0 ? seg.frames[center[Math.floor(center.length / 2)]].lm! : null;
  const unlike = (i: number) => !ref || shapeDistance(seg.frames[i].lm!, ref) > opts.noneMinShape;
  const half = Math.ceil(opts.negatives / 2);
  add(pick(framesBetween(seg.frames, 0.05, 0.2).filter(unlike), half, rand), none);
  add(pick(framesBetween(seg.frames, 0.92, 1).filter(unlike), opts.negatives - half, rand), none);
  return out;
}

/** Parte central de una repetición (la seña sostenida), sin subir ni bajar la mano. */
function core(seg: Segment, from = 0.3, to = 0.8): HandFrame[] {
  const d = seg.frames.at(-1)!.t;
  return seg.frames.filter((f) => f.lm && f.t >= from * d && f.t <= to * d);
}

function shifted(frames: HandFrame[], dt: number, dx: number, dy: number): HandFrame[] {
  return frames.map((f) => ({
    t: f.t + dt,
    lm: f.lm!.map((v, i) => (i % 3 === 0 ? v + dx : i % 3 === 1 ? v + dy : v)),
  }));
}

const TRANSITION_MS = 150;

/**
 * Empalme de dos repeticiones: la letra X sostenida, 150 ms de transición y la
 * letra Y, con Y movida para que su muñeca empiece donde terminó la de X.
 * Al deletrear en vivo la ventana de 0.45 s mezcla la letra anterior con la nueva;
 * las repeticiones sueltas nunca muestran eso. Con estos ejemplos el modelo
 * aprende a seguir a la letra nueva sin esperar a que la ventana se limpie
 * (aumento de datos: ejemplos nuevos armados con los que ya hay).
 */
export function splice(x: Segment, y: Segment): { frames: HandFrame[]; yStart: number } | null {
  const a = core(x);
  const b = core(y);
  if (a.length < 2 || b.length < 2) return null;
  const endA = a.at(-1)!;
  const [ax, ay] = [endA.lm![0], endA.lm![1]];
  const bFirst = b[0];
  const dx = ax - bFirst.lm![0];
  const dy = ay - bFirst.lm![1];
  const tA = a[0].t;
  const first = shifted(a, -tA, 0, 0);
  const yStart = first.at(-1)!.t + TRANSITION_MS;
  const second = shifted(b, yStart - bFirst.t, dx, dy);
  // Transición: interpolación lineal de la última forma de X a la primera de Y.
  const steps = 4;
  const mid: HandFrame[] = [];
  for (let s = 1; s < steps; s++) {
    const w = s / steps;
    mid.push({
      t: first.at(-1)!.t + (TRANSITION_MS * s) / steps,
      lm: first.at(-1)!.lm!.map((v, i) => v * (1 - w) + second[0].lm![i] * w),
    });
  }
  return { frames: [...first, ...mid, ...second], yStart };
}

/** Ventanas de empalmes: terminan entre 0.25 y 0.5 s después de que empieza Y, con la etiqueta de Y. */
export function spliceExamples(segments: Segment[], count: number, opts: ExampleOptions, rand: () => number): Example[] {
  const byMode = new Map<string, Segment[]>();
  for (const s of segments) {
    const e = entryById(s.entry);
    if (!e) continue;
    const key = e.kind === "numero" ? "n" : "l";
    byMode.set(key, [...(byMode.get(key) ?? []), s]);
  }
  const out: Example[] = [];
  for (const group of byMode.values()) {
    if (group.length < 2) continue;
    const n = Math.round((count * group.length) / Math.max(1, segments.length));
    for (let i = 0; i < n; i++) {
      const x = group[Math.floor(rand() * group.length)];
      const y = group[Math.floor(rand() * group.length)];
      const ex = entryById(x.entry)!;
      const ey = entryById(y.entry)!;
      if (ex.label === ey.label) continue;
      const sp = splice(x, y);
      if (!sp) continue;
      const end = sp.yStart + 250 + rand() * 250;
      let idx = sp.frames.findIndex((f) => f.t >= end);
      if (idx < 0) idx = sp.frames.length - 1;
      const feats = windowFeatures(sp.frames, idx, opts.window);
      if (feats) out.push({ x: feats, y: CLASSES.indexOf(ey.label) });
    }
  }
  return out;
}

/** La mano girada `angle` radianes alrededor de la muñeca, en el plano de la imagen (z no cambia). */
export function rotateHand(lm: number[], angle: number): number[] {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const [wx, wy] = [lm[0], lm[1]];
  const out = lm.slice();
  for (let i = 0; i < lm.length; i += 3) {
    const x = lm[i] - wx;
    const y = lm[i + 1] - wy;
    out[i] = wx + c * x - s * y;
    out[i + 1] = wy + s * x + c * y;
  }
  return out;
}

export function rotateSegment(seg: Segment, angle: number): Segment {
  return { ...seg, frames: seg.frames.map((f) => ({ t: f.t, lm: f.lm && rotateHand(f.lm, angle) })) };
}

export function examples(segments: Segment[], opts: ExampleOptions = DEFAULT_EXAMPLES): Example[] {
  const rand = rng(opts.seed);
  const rotated = opts.rotations.flatMap((a) => segments.map((s) => rotateSegment(s, a)));
  const single = [...segments, ...rotated].flatMap((s) => examplesFromSegment(s, opts, rand));
  return [...single, ...spliceExamples(segments, segments.length * opts.splices, opts, rand)];
}

/** Ronda 1 para entrenar y ronda 2 para evaluar; con una sola ronda, 1 de cada 4 repeticiones evalúa. */
export function splitTrainTest(segments: Segment[]): { train: Segment[]; test: Segment[]; how: string } {
  if (segments.some((s) => s.round === 2) && segments.some((s) => s.round === 1)) {
    return {
      train: segments.filter((s) => s.round !== 2),
      test: segments.filter((s) => s.round === 2),
      how: "entrena con la ronda 1 y evalúa con la ronda 2 (otra sesión)",
    };
  }
  const seen = new Map<string, number>();
  const train: Segment[] = [];
  const test: Segment[] = [];
  for (const s of segments) {
    const n = seen.get(s.entry) ?? 0;
    seen.set(s.entry, n + 1);
    (n % 4 === 3 ? test : train).push(s);
  }
  return { train, test, how: "una sola ronda: 3 de cada 4 repeticiones entrenan y 1 evalúa (resultado optimista)" };
}

// ---------------------------------------------------------------- archivo

interface EncodedFrames {
  n: number;
  t: string; // uint32
  mask: string; // bitset
  lm: string; // int16 × 1e-4, solo cuadros con mano
}

function encodeFrames(frames: HandFrame[]): EncodedFrames {
  const seen = frames.filter((f) => f.lm);
  const values = new Float64Array(seen.length * HAND_VALUES);
  seen.forEach((f, i) => values.set(f.lm!, i * HAND_VALUES));
  return {
    n: frames.length,
    t: bytesToBase64(packUint32(frames.map((f) => Math.max(0, Math.round(f.t))))),
    mask: bytesToBase64(packBitset(frames.map((f) => f.lm !== null))),
    lm: bytesToBase64(packInt16(values, HAND_VALUES, null, { clamped: 0 })),
  };
}

function decodeFrames(e: EncodedFrames): HandFrame[] {
  const t = unpackUint32(base64ToBytes(e.t));
  const mask = unpackBitset(base64ToBytes(e.mask), e.n);
  const lm = unpackInt16(base64ToBytes(e.lm));
  let k = 0;
  return Array.from({ length: e.n }, (_, i) => {
    if (!mask[i]) return { t: t[i], lm: null };
    const values = Array.from(lm.subarray(k * HAND_VALUES, (k + 1) * HAND_VALUES));
    k++;
    return { t: t[i], lm: values };
  });
}

export async function writeDataset(ds: Dataset): Promise<Uint8Array> {
  const doc = {
    format: "pc06-deletreo",
    version: ds.version,
    dominant: ds.dominant,
    segments: ds.segments.map((s) => ({ entry: s.entry, round: s.round, frames: encodeFrames(s.frames) })),
    attempts: ds.attempts.map((a) => ({ ...a, frames: encodeFrames(a.frames) })),
  };
  return gzip(new TextEncoder().encode(JSON.stringify(doc)));
}

export async function readDataset(bytes: Uint8Array): Promise<Dataset> {
  const doc = JSON.parse(new TextDecoder().decode(await gunzip(bytes)));
  if (doc.format !== "pc06-deletreo" || doc.version !== 1) throw new Error("No es un archivo de PC-06 (.pc06.json.gz)");
  return {
    version: 1,
    dominant: doc.dominant === "left" ? "left" : "right",
    segments: doc.segments.map((s: { entry: string; round: number; frames: EncodedFrames }) => ({
      entry: s.entry,
      round: s.round,
      frames: decodeFrames(s.frames),
    })),
    attempts: doc.attempts.map((a: Omit<Attempt, "frames"> & { frames: EncodedFrames }) => ({ ...a, frames: decodeFrames(a.frames) })),
  };
}

/** Cuántas repeticiones hay por entrada y ronda: para ver qué falta grabar. */
export function counts(ds: Dataset): Map<string, [number, number]> {
  const out = new Map<string, [number, number]>();
  for (const s of ds.segments) {
    const c = out.get(s.entry) ?? [0, 0];
    c[s.round === 2 ? 1 : 0]++;
    out.set(s.entry, c);
  }
  return out;
}
