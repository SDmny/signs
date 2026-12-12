/**
 * PC-06 · Decodificador en vivo: de cuadros de la mano a letras o números.
 *
 * El deletreo encadena letras sin volver a la pose neutra, así que no sirve la
 * segmentación de señas sueltas (AD-08). Aquí se segmenta por "sostener":
 * 1. En cada cuadro se clasifica la ventana de los últimos 0.45 s.
 * 2. Una letra se acepta cuando la misma clase gana durante `holdMs` (0.15 s)
 *    con probabilidad de al menos `minProb` (50 %), y no en los primeros 0.2 s
 *    después de que aparece la mano.
 * 3. La misma letra no se acepta dos veces seguidas a menos que la mano salga
 *    del cuadro entre una y otra. Una letra repetida
 *    en LSM se seña arrastrando la letra: eso es el modificador "doble".
 * 4. Doble: tras aceptar una letra, cuando la mano está quieta se fija un
 *    ancla; si la muñeca se desplaza de lado más de `doubleThreshold` palmas (0.8)
 *    sin cambiar la forma de la mano, la letra se marca como doble (LL, RR...).
 *    El ancla exige quietud para que el trazo de la Z o la J no cuente como arrastre.
 */
import { palmSize, shapeDistance, wrist, type HandFrame } from "./hand.ts";
import { argmax } from "./mlp.ts";
import { parseNumber, type ParsedNumber } from "./numbers.ts";
import { CLASSES, MOVING_LETTERS, NONE } from "./vocab.ts";
import { DEFAULT_WINDOW, windowFeatures, type WindowOptions } from "./window.ts";

export interface DecoderOptions {
  window: WindowOptions;
  holdMs: number;
  minProb: number;
  resetMs: number; // mano fuera del cuadro este tiempo = separación
  doubleThreshold: number; // desplazamiento lateral, en palmas
  shapeHold: number; // distancia de forma máxima para seguir siendo "la misma letra"
  stillSpeed: number; // palmas por segundo por debajo de las cuales la mano está quieta
  stillMs: number;
  /** Multiplica la probabilidad de "nada" antes de decidir (< 1 = el modelo duda menos en las transiciones). */
  noneScale: number;
  /** Una letra sin movimiento solo se acepta con la muñeca quieta (evita letras falsas al subir la mano). */
  requireStill: boolean;
  /**
   * Velocidad de cambio de la forma (palmas por segundo, suavizada) por debajo de la cual la forma
   * está "sostenida". Una letra sin movimiento solo se acepta si la forma lleva `holdMs` sostenida:
   * así no se aceptan las formas de paso (de H a O la mano pasa por C). Infinity = apagado.
   */
  shapeStillSpeed: number;
  /** Tras aparecer la mano, no se acepta nada durante este tiempo (la mano todavía sube y pasa por formas de paso). */
  settleMs: number;
}

/**
 * Valores afinados con la ronda 1 de SD (2026-12-09, 867 repeticiones). Antes: sostener 0.3 s con
 * 60 % de probabilidad y umbral de doble 1.2 palmas; muchas letras nunca se aceptaban (SD sostiene
 * ~0.5 s) y su arrastre de doble mide 1.2 a 2.4 palmas, contra 0.46 de una letra sencilla (p95).
 */
export const DEFAULT_DECODER: DecoderOptions = {
  window: DEFAULT_WINDOW,
  holdMs: 150,
  minProb: 0.5,
  resetMs: 250,
  doubleThreshold: 0.8,
  shapeHold: 0.6,
  stillSpeed: 2,
  stillMs: 120,
  noneScale: 0.1,
  requireStill: false,
  shapeStillSpeed: Infinity,
  settleMs: 200,
};

export interface Token {
  label: string;
  double: boolean;
  at: number; // ms del cuadro en que se aceptó
  latencyMs: number; // desde que esa clase empezó a ganar hasta que se aceptó
  /** Mayor desplazamiento lateral (palmas) medido con la forma sostenida; sirve para calibrar el umbral. */
  maxLateral: number;
  /** false si la mano nunca se quedó quieta tras aceptar la letra (no se pudo medir el arrastre). */
  anchored: boolean;
}

export type Classify = (x: Float32Array) => Float32Array;

interface Committed {
  token: Token;
  lm: number[];
  palm: number;
  anchorX: number | null;
}

export class Decoder {
  readonly tokens: Token[] = [];
  private readonly opts: DecoderOptions;
  private readonly frames: HandFrame[] = [];
  private candidate = -1;
  private candidateSince = 0;
  private lastSeen = -Infinity;
  private appearedAt = -Infinity;
  private separated = true;
  private stillSince: number | null = null;
  /** Cuadros recientes con la muñeca quieta (último segundo): candidatos a ancla del arrastre. */
  private stillFrames: { x: number; t: number; lm: number[] }[] = [];
  private shapeSpeed = 0;
  private shapeStillSince: number | null = null;
  private last: Committed | null = null;
  private prev: HandFrame | null = null;

  private readonly classify: Classify;

  constructor(classify: Classify, opts: Partial<DecoderOptions> = {}) {
    this.classify = classify;
    this.opts = { ...DEFAULT_DECODER, ...opts };
  }

  /** Procesa un cuadro. Devuelve la letra aceptada en este cuadro, si hubo, o la que se volvió doble. */
  push(frame: HandFrame): Token | null {
    const o = this.opts;
    this.frames.push(frame);
    while (this.frames.length > 2 && frame.t - this.frames[0].t > Math.max(1000, o.window.windowMs * 2)) this.frames.shift();

    if (!frame.lm) {
      if (frame.t - this.lastSeen >= o.resetMs) {
        this.separated = true;
        this.candidate = -1;
      }
      this.prev = null;
      return null;
    }
    if (frame.t - this.lastSeen >= o.resetMs) {
      this.appearedAt = frame.t;
      this.candidate = -1; // lo que ganaba antes de salir la mano ya no cuenta
    }
    this.lastSeen = frame.t;
    this.trackStill(frame);
    this.trackShape(frame);
    const doubled = this.trackDouble(frame);
    this.prev = frame;
    if (doubled) return doubled;

    const x = windowFeatures(this.frames, this.frames.length - 1, o.window);
    if (!x) return null;
    const probs = this.classify(x);
    const none = CLASSES.length - 1;
    if (o.noneScale !== 1) {
      const removed = probs[none] * (1 - o.noneScale);
      probs[none] -= removed;
      for (let i = 0; i < probs.length; i++) probs[i] /= 1 - removed;
    }
    const k = argmax(probs);
    // "Nada" o duda: no se acepta nada. No cuenta como separación: entre dos letras
    // la ventana mezcla ambas formas y el modelo duda; solo bajar la mano separa.
    if (CLASSES[k] === NONE || probs[k] < o.minProb) {
      this.candidate = -1;
      return null;
    }
    if (frame.t - this.appearedAt < o.settleMs) return null;
    if (k !== this.candidate) {
      this.candidate = k;
      this.candidateSince = frame.t;
    }
    if (frame.t - this.candidateSince < o.holdMs) return null;
    if (!MOVING_LETTERS.has(CLASSES[k])) {
      if (o.requireStill && !this.isStill(frame)) return null;
      if (this.shapeStillSince === null || frame.t - this.shapeStillSince < o.holdMs) return null;
    }
    if (this.last && this.last.token.label === CLASSES[k] && !this.separated) return null;
    return this.commit(k, frame);
  }

  private commit(k: number, frame: HandFrame): Token {
    const token: Token = {
      label: CLASSES[k],
      double: false,
      at: frame.t,
      latencyMs: frame.t - this.candidateSince,
      maxLateral: 0,
      anchored: false,
    };
    this.tokens.push(token);
    const palm = Math.max(1e-6, palmSize(frame.lm!));
    // Ancla: el último punto del último segundo donde la mano estuvo quieta con esta misma forma
    // (si la persona ya empezó a arrastrar cuando la letra se acepta, el arrastre cuenta igual).
    // En las letras con movimiento (J, Z...) el ancla espera a que la mano se detenga después del
    // trazo: si se tomara un punto quieto de antes del trazo, el trazo mismo contaría como arrastre.
    // Si la mano nunca estuvo quieta (seña rápida a 10 fps: el arrastre cabe en 1 o 2 cuadros),
    // el ancla es el primer cuadro reciente con la misma forma.
    const same = (lm: number[]) => shapeDistance(lm, frame.lm!) <= this.opts.shapeHold;
    let anchorX: number | null = null;
    if (!MOVING_LETTERS.has(token.label)) {
      const still = this.stillFrames.findLast((f) => same(f.lm));
      const first = this.frames.find((f) => f.lm && f.t >= this.appearedAt && same(f.lm));
      anchorX = still ? still.x : first ? wrist(first.lm!)[0] : null;
    }
    token.anchored = anchorX !== null;
    this.last = { token, lm: frame.lm!, palm, anchorX };
    this.separated = false;
    // El arrastre pudo terminar antes de aceptar la letra: se mide ya.
    if (anchorX !== null) {
      token.maxLateral = Math.abs(wrist(frame.lm!)[0] - anchorX) / palm;
      token.double = token.maxLateral >= this.opts.doubleThreshold;
    }
    return token;
  }

  /** Lleva la cuenta de desde cuándo la muñeca está quieta. */
  private trackStill(frame: HandFrame): void {
    const palm = Math.max(1e-6, palmSize(frame.lm!));
    if (this.wristSpeed(frame) / palm > this.opts.stillSpeed) this.stillSince = null;
    else this.stillSince ??= frame.t;
    if (this.isStill(frame)) this.stillFrames.push({ x: wrist(frame.lm!)[0], t: frame.t, lm: frame.lm! });
    while (this.stillFrames.length > 0 && frame.t - this.stillFrames[0].t > 1000) this.stillFrames.shift();
  }

  /** Velocidad suavizada con que cambia la forma de la mano. */
  private trackShape(frame: HandFrame): void {
    if (this.prev?.lm && frame.t > this.prev.t) {
      const v = shapeDistance(frame.lm!, this.prev.lm) / ((frame.t - this.prev.t) / 1000);
      this.shapeSpeed = 0.5 * this.shapeSpeed + 0.5 * v;
    } else this.shapeSpeed = 0;
    if (this.shapeSpeed > this.opts.shapeStillSpeed) this.shapeStillSince = null;
    else this.shapeStillSince ??= frame.t;
  }

  private isStill(frame: HandFrame): boolean {
    return this.stillSince !== null && frame.t - this.stillSince >= this.opts.stillMs;
  }

  /** Revisa el arrastre lateral de la última letra aceptada. */
  private trackDouble(frame: HandFrame): Token | null {
    const c = this.last;
    if (!c || this.separated) return null;
    // Otra letra ya está ganando: el arrastre ya no es de la última aceptada.
    if (this.candidate >= 0 && CLASSES[this.candidate] !== c.token.label) return null;
    if (shapeDistance(frame.lm!, c.lm) > this.opts.shapeHold) return null;
    const [x] = wrist(frame.lm!);
    if (c.anchorX === null) {
      if (this.isStill(frame)) c.anchorX = x;
      c.token.anchored = c.anchorX !== null;
      return null;
    }
    const lateral = Math.abs(x - c.anchorX) / c.palm;
    c.token.maxLateral = Math.max(c.token.maxLateral, lateral);
    // Ya doble: se sigue midiendo el arrastre (para calibrar) pero no se repite el aviso.
    if (c.token.double || lateral < this.opts.doubleThreshold) return null;
    c.token.double = true;
    return c.token;
  }

  private wristSpeed(frame: HandFrame): number {
    if (!this.prev?.lm) return Infinity;
    const dt = (frame.t - this.prev.t) / 1000;
    if (dt <= 0) return 0;
    const [x1, y1] = wrist(this.prev.lm);
    const [x2, y2] = wrist(frame.lm!);
    return Math.hypot(x2 - x1, y2 - y1) / dt;
  }

  /** Etiquetas con las dobles repetidas: L doble → ["L", "L"]. */
  labels(): string[] {
    return this.tokens.flatMap((t) => (t.double ? [t.label, t.label] : [t.label]));
  }

  text(): string {
    return this.labels().join("");
  }

  number(): ParsedNumber {
    return parseNumber(this.labels());
  }
}

/** Corre el decodificador sobre cuadros ya grabados (para evaluar repeticiones e intentos sin cámara). */
export function decodeFrames(frames: HandFrame[], classify: Classify, opts: Partial<DecoderOptions> = {}): Decoder {
  const d = new Decoder(classify, opts);
  for (const f of frames) d.push(f);
  return d;
}
