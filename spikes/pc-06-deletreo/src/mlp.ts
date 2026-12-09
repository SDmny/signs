/**
 * PC-06 · Red neuronal pequeña (perceptrón de una capa oculta) escrita a mano.
 *
 * Entrada (ventana de 260 rasgos) → capa oculta ReLU → softmax con una
 * probabilidad por clase. Se entrena en el navegador con Adam en unos segundos,
 * sin Python ni librerías: para la prueba basta y deja ver cada paso.
 * En la app el modelo se entrenaría con PyTorch y se exportaría a ONNX (AD-07).
 */

/** Generador pseudoaleatorio con semilla (mulberry32): mismos resultados en cada corrida. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rand: () => number): number {
  const u = Math.max(1e-12, rand());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

export interface MlpJson {
  inputs: number;
  hidden: number;
  outputs: number;
  mean: number[];
  std: number[];
  w1: number[];
  b1: number[];
  w2: number[];
  b2: number[];
}

export class Mlp {
  readonly inputs: number;
  readonly hidden: number;
  readonly outputs: number;
  mean: Float32Array;
  std: Float32Array;
  w1: Float32Array; // hidden × inputs
  b1: Float32Array;
  w2: Float32Array; // outputs × hidden
  b2: Float32Array;

  constructor(inputs: number, hidden: number, outputs: number, seed = 1) {
    this.inputs = inputs;
    this.hidden = hidden;
    this.outputs = outputs;
    this.mean = new Float32Array(inputs);
    this.std = new Float32Array(inputs).fill(1);
    const rand = rng(seed);
    // Inicialización de He: varianza 2/entradas, adecuada para ReLU.
    this.w1 = Float32Array.from({ length: hidden * inputs }, () => gaussian(rand) * Math.sqrt(2 / inputs));
    this.b1 = new Float32Array(hidden);
    this.w2 = Float32Array.from({ length: outputs * hidden }, () => gaussian(rand) * Math.sqrt(2 / hidden));
    this.b2 = new Float32Array(outputs);
  }

  /** Calcula media y desviación de cada rasgo para estandarizar (z-score). */
  fitScaler(samples: Float32Array[]): void {
    const n = samples.length;
    this.mean.fill(0);
    this.std.fill(0);
    for (const x of samples) for (let i = 0; i < this.inputs; i++) this.mean[i] += x[i] / n;
    for (const x of samples) for (let i = 0; i < this.inputs; i++) this.std[i] += (x[i] - this.mean[i]) ** 2 / n;
    for (let i = 0; i < this.inputs; i++) this.std[i] = Math.sqrt(this.std[i]) + 1e-3;
  }

  scale(x: Float32Array, out = new Float32Array(this.inputs)): Float32Array {
    for (let i = 0; i < this.inputs; i++) out[i] = (x[i] - this.mean[i]) / this.std[i];
    return out;
  }

  /** Paso hacia adelante con la entrada ya estandarizada. Llena `h` (oculta) y devuelve logits. */
  forwardScaled(xs: Float32Array, h: Float32Array, logits: Float32Array): Float32Array {
    const { inputs, hidden, outputs, w1, b1, w2, b2 } = this;
    for (let j = 0; j < hidden; j++) {
      let s = b1[j];
      const row = j * inputs;
      for (let i = 0; i < inputs; i++) s += w1[row + i] * xs[i];
      h[j] = s > 0 ? s : 0;
    }
    for (let k = 0; k < outputs; k++) {
      let s = b2[k];
      const row = k * hidden;
      for (let j = 0; j < hidden; j++) s += w2[row + j] * h[j];
      logits[k] = s;
    }
    return logits;
  }

  /** Probabilidad por clase. `allowed` apaga clases (p. ej., solo letras en modo deletreo). */
  predict(x: Float32Array, allowed?: boolean[]): Float32Array {
    const logits = this.forwardScaled(this.scale(x), new Float32Array(this.hidden), new Float32Array(this.outputs));
    return softmax(logits, allowed);
  }

  toJSON(): MlpJson {
    return {
      inputs: this.inputs,
      hidden: this.hidden,
      outputs: this.outputs,
      mean: [...this.mean],
      std: [...this.std],
      w1: [...this.w1],
      b1: [...this.b1],
      w2: [...this.w2],
      b2: [...this.b2],
    };
  }

  static fromJSON(j: MlpJson): Mlp {
    const m = new Mlp(j.inputs, j.hidden, j.outputs);
    m.mean = Float32Array.from(j.mean);
    m.std = Float32Array.from(j.std);
    m.w1 = Float32Array.from(j.w1);
    m.b1 = Float32Array.from(j.b1);
    m.w2 = Float32Array.from(j.w2);
    m.b2 = Float32Array.from(j.b2);
    return m;
  }
}

export function softmax(logits: Float32Array, allowed?: boolean[]): Float32Array {
  const out = new Float32Array(logits.length);
  let max = -Infinity;
  for (let k = 0; k < logits.length; k++) if (!allowed || allowed[k]) max = Math.max(max, logits[k]);
  let sum = 0;
  for (let k = 0; k < logits.length; k++) {
    out[k] = !allowed || allowed[k] ? Math.exp(logits[k] - max) : 0;
    sum += out[k];
  }
  for (let k = 0; k < logits.length; k++) out[k] /= sum;
  return out;
}

export function argmax(v: ArrayLike<number>): number {
  let best = 0;
  for (let k = 1; k < v.length; k++) if (v[k] > v[best]) best = k;
  return best;
}

export interface TrainOptions {
  hidden: number;
  epochs: number;
  batch: number;
  lr: number;
  l2: number;
  seed: number;
  /** Se llama al final de cada época; si devuelve una promesa, se espera (deja respirar a la página). */
  onEpoch?: (epoch: number, loss: number) => void | Promise<void>;
}

export const DEFAULT_TRAIN: TrainOptions = { hidden: 64, epochs: 40, batch: 32, lr: 0.002, l2: 1e-4, seed: 7 };

/** Parámetros y momentos de Adam de un arreglo de pesos. */
class AdamSlot {
  readonly m: Float32Array;
  readonly v: Float32Array;
  readonly g: Float32Array;
  readonly w: Float32Array;
  constructor(w: Float32Array) {
    this.w = w;
    this.m = new Float32Array(w.length);
    this.v = new Float32Array(w.length);
    this.g = new Float32Array(w.length);
  }

  step(lr: number, t: number, l2: number, batch: number): void {
    const b1 = 0.9;
    const b2 = 0.999;
    const c1 = 1 - b1 ** t;
    const c2 = 1 - b2 ** t;
    const { w, m, v, g } = this;
    for (let i = 0; i < w.length; i++) {
      const grad = g[i] / batch + l2 * w[i];
      m[i] = b1 * m[i] + (1 - b1) * grad;
      v[i] = b2 * v[i] + (1 - b2) * grad * grad;
      w[i] -= (lr * (m[i] / c1)) / (Math.sqrt(v[i] / c2) + 1e-8);
    }
    g.fill(0);
  }
}

/** Entrena con entropía cruzada y mini-lotes. `labels[i]` es el índice de clase de `samples[i]`. */
export async function train(samples: Float32Array[], labels: number[], outputs: number, opts: Partial<TrainOptions> = {}): Promise<Mlp> {
  const o = { ...DEFAULT_TRAIN, ...opts };
  if (samples.length === 0) throw new Error("No hay ejemplos para entrenar");
  const inputs = samples[0].length;
  const net = new Mlp(inputs, o.hidden, outputs, o.seed);
  net.fitScaler(samples);
  const scaled = samples.map((x) => net.scale(x));
  const rand = rng(o.seed + 1);
  const slots = [net.w1, net.b1, net.w2, net.b2].map((w) => new AdamSlot(w));
  const [gw1, gb1, gw2, gb2] = slots.map((s) => s.g);
  const h = new Float32Array(o.hidden);
  const logits = new Float32Array(outputs);
  const dh = new Float32Array(o.hidden);
  const order = samples.map((_, i) => i);
  let t = 0;

  for (let epoch = 1; epoch <= o.epochs; epoch++) {
    // Barajar en cada época (Fisher-Yates).
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    let loss = 0;
    for (let start = 0; start < order.length; start += o.batch) {
      const end = Math.min(order.length, start + o.batch);
      for (let n = start; n < end; n++) {
        const idx = order[n];
        const x = scaled[idx];
        const p = softmax(net.forwardScaled(x, h, logits));
        loss -= Math.log(Math.max(1e-12, p[labels[idx]]));
        // Gradiente de la entropía cruzada respecto a los logits: p - y.
        p[labels[idx]] -= 1;
        dh.fill(0);
        for (let k = 0; k < outputs; k++) {
          const row = k * o.hidden;
          gb2[k] += p[k];
          for (let j = 0; j < o.hidden; j++) {
            gw2[row + j] += p[k] * h[j];
            dh[j] += p[k] * net.w2[row + j];
          }
        }
        for (let j = 0; j < o.hidden; j++) {
          if (h[j] <= 0) continue; // ReLU apagada: no pasa gradiente
          gb1[j] += dh[j];
          const row = j * inputs;
          for (let i = 0; i < inputs; i++) gw1[row + i] += dh[j] * x[i];
        }
      }
      t++;
      for (const s of slots) s.step(o.lr, t, o.l2, end - start);
    }
    await o.onEpoch?.(epoch, loss / order.length);
  }
  return net;
}
