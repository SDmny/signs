/**
 * PC-06 · Verificar contra la respuesta esperada (en vez de transcribir libre).
 *
 * En el simulador siempre sabemos qué debía señar la persona ("TUNA", "31"). Transcribir
 * libre obliga al decodificador a adivinar dónde empieza cada letra; aquí, en cambio, se
 * alinea la secuencia esperada con las probabilidades de cada cuadro (alineación forzada,
 * como en reconocimiento de voz o en las apps que califican pronunciación) y luego se
 * califica cada letra en su tramo:
 * - bien si la letra esperada es la más probable del tramo o pasa de `minProb`;
 * - si no, se dice qué parece ("esperaba N, parece Ñ").
 * Las letras dobles (LL, RR) son un solo tramo que además debe arrastrarse de lado.
 * Para números se prueban las formas válidas (TREINTA UNO o TRES UNO) y gana la que mejor se alinea.
 */
import { palmSize, wrist, type HandFrame } from "./hand.ts";
import { waysToSign } from "./numbers.ts";
import { CLASSES, NONE, spell, type Mode } from "./vocab.ts";
import { DEFAULT_WINDOW, windowFeatures, type WindowOptions } from "./window.ts";
import type { Classify } from "./decoder.ts";

export interface VerifyOptions {
  window: WindowOptions;
  /** Probabilidad media mínima de la letra en su tramo si no es la más probable. */
  minProb: number;
  /** Arrastre lateral mínimo (palmas) de una letra doble. */
  doubleThreshold: number;
}

/**
 * minProb 0.3: con la ronda 2 de SD (palabras armadas, modelo de la ronda 1) da por buenas
 * 79 % de las letras correctas y solo 3 % de letras cambiadas al azar (25 % si la cambiada
 * es la que más se le parece, como N por Ñ).
 */
export const DEFAULT_VERIFY: VerifyOptions = { window: DEFAULT_WINDOW, minProb: 0.3, doubleThreshold: 0.8 };

export interface UnitCheck {
  expected: string; // "N", "doble:L", "30"
  ok: boolean;
  prob: number; // probabilidad media de lo esperado en su tramo
  looksLike: string | null; // la clase más probable del tramo
  frames: number; // cuadros con mano en el tramo
  lateral?: number; // arrastre medido (solo dobles)
}

export interface Verification {
  ok: boolean;
  correct: number;
  total: number;
  units: UnitCheck[];
}

interface Unit {
  label: string;
  double: boolean;
}

/** "Llanos" -> L doble, A, N, O, S. Dos letras iguales seguidas se señan como doble. */
export function unitsOf(expected: string, mode: Mode): Unit[][] {
  if (mode === "numero") {
    const value = Number(expected.replace(/\s+/g, ""));
    if (!Number.isInteger(value) || value < 0) return [];
    return waysToSign(value).map((way) => way.map((label) => ({ label, double: false })));
  }
  const units: Unit[] = [];
  for (const l of spell(expected)) {
    const prev = units.at(-1);
    if (prev && prev.label === l && !prev.double) prev.double = true;
    else units.push({ label: l, double: false });
  }
  return units.length === 0 ? [] : [units];
}

/** Probabilidades por cuadro (null sin mano o sin ventana completa). */
export function frameProbs(frames: HandFrame[], classify: Classify, window: WindowOptions = DEFAULT_WINDOW): (Float32Array | null)[] {
  return frames.map((_, i) => {
    const x = windowFeatures(frames, i, window);
    return x ? classify(x) : null;
  });
}

const NONE_INDEX = CLASSES.indexOf(NONE);
const MISSING = Math.log(1e-3); // un cuadro sin mano casi no puede ser una letra
const FLOOR = 1e-6;

/**
 * Alineación forzada (Viterbi) con estados: nada, u1, nada, u2, ..., un, nada.
 * La "nada" entre dos unidades distintas es opcional; entre dos iguales es obligatoria.
 * Devuelve, por cuadro, el índice de la unidad (o -1 si es "nada") y el puntaje total.
 */
export function align(probs: (Float32Array | null)[], units: Unit[]): { owner: Int32Array; score: number } {
  const cls = [NONE_INDEX];
  const unitOf = [-1];
  units.forEach((u, k) => {
    cls.push(CLASSES.indexOf(u.label), NONE_INDEX);
    unitOf.push(k, -1);
  });
  const S = cls.length;
  const T = probs.length;
  const owner = new Int32Array(T).fill(-1);
  if (T === 0) return { owner, score: -Infinity };
  const emit = (t: number, s: number) => {
    const p = probs[t];
    if (!p) return cls[s] === NONE_INDEX ? 0 : MISSING;
    return Math.log(Math.max(FLOOR, p[cls[s]]));
  };
  let dp = new Float64Array(S).fill(-Infinity);
  dp[0] = emit(0, 0);
  if (S > 1) dp[1] = emit(0, 1);
  const back: Int32Array[] = [new Int32Array(S).fill(-1)];
  for (let t = 1; t < T; t++) {
    const next = new Float64Array(S).fill(-Infinity);
    const b = new Int32Array(S).fill(-1);
    for (let s = 0; s < S; s++) {
      let best = dp[s];
      let from = s;
      if (s >= 1 && dp[s - 1] > best) [best, from] = [dp[s - 1], s - 1];
      const skip = s >= 2 && unitOf[s] >= 0 && cls[s] !== cls[s - 2];
      if (skip && dp[s - 2] > best) [best, from] = [dp[s - 2], s - 2];
      if (best > -Infinity) {
        next[s] = best + emit(t, s);
        b[s] = from;
      }
    }
    dp = next;
    back.push(b);
  }
  let s = S > 1 && dp[S - 2] > dp[S - 1] ? S - 2 : S - 1;
  const score = dp[s];
  for (let t = T - 1; t >= 0 && s >= 0; t--) {
    owner[t] = unitOf[s];
    s = back[t][s];
  }
  return { owner, score };
}

function lateralOf(frames: HandFrame[], idx: number[]): number {
  const seen = idx.map((i) => frames[i].lm).filter((lm): lm is number[] => lm !== null);
  if (seen.length < 2) return 0;
  const xs = seen.map((lm) => wrist(lm)[0]);
  const palms = seen.map((lm) => palmSize(lm)).sort((a, b) => a - b);
  const palm = palms[palms.length >> 1];
  return palm > 0 ? (Math.max(...xs) - Math.min(...xs)) / palm : 0;
}

function check(frames: HandFrame[], probs: (Float32Array | null)[], units: Unit[], owner: Int32Array, allowed: boolean[], opts: VerifyOptions): UnitCheck[] {
  return units.map((u, k) => {
    const idx: number[] = [];
    owner.forEach((o, t) => {
      if (o === k && probs[t]) idx.push(t);
    });
    const name = u.double ? `doble:${u.label}` : u.label;
    if (idx.length === 0) return { expected: name, ok: false, prob: 0, looksLike: null, frames: 0 };
    const mean = new Float64Array(CLASSES.length);
    for (const t of idx) probs[t]!.forEach((p, c) => (mean[c] += p / idx.length));
    let top = -1;
    for (let c = 0; c < CLASSES.length; c++) if (c !== NONE_INDEX && allowed[c] && (top < 0 || mean[c] > mean[top])) top = c;
    const want = CLASSES.indexOf(u.label);
    const prob = mean[want];
    const ok = top === want || prob >= opts.minProb;
    const r: UnitCheck = { expected: name, ok, prob, looksLike: top >= 0 ? CLASSES[top] : null, frames: idx.length };
    if (u.double) {
      r.lateral = lateralOf(frames, idx);
      r.ok = ok && r.lateral >= opts.doubleThreshold;
    }
    return r;
  });
}

export function verifyFrames(
  frames: HandFrame[],
  classify: Classify,
  expected: string,
  mode: Mode,
  allowed: boolean[],
  opts: Partial<VerifyOptions> = {},
): Verification | null {
  const o = { ...DEFAULT_VERIFY, ...opts };
  const ways = unitsOf(expected, mode);
  if (ways.length === 0 || frames.length === 0) return null;
  const probs = frameProbs(frames, classify, o.window);
  let best: Verification | null = null;
  let bestScore = -Infinity;
  for (const units of ways) {
    const { owner, score } = align(probs, units);
    const checks = check(frames, probs, units, owner, allowed, o);
    const correct = checks.filter((c) => c.ok).length;
    // Entre las formas válidas (TREINTA UNO o TRES UNO) gana la que mejor explica los cuadros.
    if (!best || score > bestScore) {
      best = { ok: correct === checks.length, correct, total: checks.length, units: checks };
      bestScore = score;
    }
  }
  return best;
}

/** "4/4 ✅" o "3/4 · N parece Ñ". */
export function describeVerification(v: Verification | null): string {
  if (!v) return "–";
  if (v.ok) return `${v.correct}/${v.total} ✅`;
  const bad = v.units
    .filter((u) => !u.ok)
    .map((u) => {
      if (u.frames === 0) return `${u.expected} no se vio`;
      if (u.lateral !== undefined && u.looksLike === u.expected.slice(6)) return `${u.expected} sin arrastre`;
      return `${u.expected} parece ${u.looksLike ?? "?"}`;
    });
  return `${v.correct}/${v.total} · ${bad.join(", ")}`;
}
