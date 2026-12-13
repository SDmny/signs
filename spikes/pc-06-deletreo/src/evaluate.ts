/**
 * PC-06 · Entrenar con unas repeticiones y medir con otras.
 *
 * Dos medidas:
 * - Por repetición: el promedio de las ventanas del centro, ¿da la letra correcta?
 *   De aquí sale la matriz de confusión (qué letra se confunde con cuál).
 * - De punta a punta: el decodificador en vivo corre sobre la repetición completa
 *   (subir la mano, seña, bajar). ¿Escribe exactamente la letra, la doble o el número?
 */
import { examples, examplesFromSegment, splitTrainTest, type Dataset, type ExampleOptions, DEFAULT_EXAMPLES, type Segment } from "./dataset.ts";
import { decodeFrames, DEFAULT_DECODER, type DecoderOptions } from "./decoder.ts";
import { argmax, train, type Mlp, type TrainOptions } from "./mlp.ts";
import { rng } from "./mlp.ts";
import type { HandFrame } from "./hand.ts";
import { allowedClasses, CLASSES, entryById, LETTERS, modeOf, spell, type Mode } from "./vocab.ts";
import { verifyFrames } from "./verify.ts";

export interface Confusion {
  truth: string;
  predicted: string;
  count: number;
}

export interface ModeResult {
  segments: number;
  correct: number;
  perClass: Record<string, { n: number; correct: number }>;
  confusions: Confusion[]; // solo errores, de más a menos frecuentes
  matrix: { labels: string[]; counts: number[][] }; // filas = verdad, columnas = predicción
}

export interface SequenceResult {
  segments: number;
  exact: number;
  errors: { entry: string; got: string }[];
}

export interface LateralStats {
  singles: number[]; // desplazamiento lateral máximo en letras sencillas
  doubles: number[]; // en letras dobles
  suggested: number | null;
}

/** Palabras armadas con repeticiones reales de prueba (ver `wordTest`). */
export interface WordResult {
  words: number;
  exact: number;
  letters: number;
  lettersOk: number; // letras de la palabra menos la distancia de edición
  examples: { expected: string; got: string }[];
  /** Verificación contra la palabra esperada (verify.ts). */
  verified: number; // palabras con todas las letras bien
  unitsOk: number; // letras dadas por buenas
  /** Misma seña, pero se esperaba otra palabra con una letra cambiada al azar: ¿la da por buena? */
  swapped: number;
  swappedAccepted: number;
}

export interface Evaluation {
  how: string;
  trainSegments: number;
  testSegments: number;
  trainExamples: number;
  trainMs: number;
  finalLoss: number;
  byMode: Partial<Record<Mode, ModeResult>>;
  sequence: { letras: SequenceResult; dobles: SequenceResult; numeros: SequenceResult };
  lateral: LateralStats;
  words?: WordResult;
}

export function classifier(model: Mlp, mode: Mode) {
  const allowed = allowedClasses(mode);
  return (x: Float32Array) => model.predict(x, allowed);
}

/** Clase de una repetición: promedio de probabilidades de sus ventanas con etiqueta. */
export function classifySegment(model: Mlp, seg: Segment, opts: ExampleOptions = DEFAULT_EXAMPLES): string | null {
  const entry = entryById(seg.entry);
  const mode = entry && modeOf(entry.label);
  if (!entry || !mode) return null;
  const allowed = allowedClasses(mode);
  const none = CLASSES.length - 1;
  // Solo las ventanas del centro (sin las de "nada") y sin la clase "nada" en la decisión.
  const windows = examplesFromSegment(seg, { ...opts, negatives: 0 }, rng(1));
  if (windows.length === 0) return null;
  const mean = new Float32Array(CLASSES.length);
  for (const w of windows) {
    const p = model.predict(w.x, allowed);
    for (let k = 0; k < mean.length; k++) mean[k] += p[k];
  }
  mean[none] = -1;
  return CLASSES[argmax(mean)];
}

function emptyMode(labels: string[]): ModeResult {
  return {
    segments: 0,
    correct: 0,
    perClass: {},
    confusions: [],
    matrix: { labels, counts: labels.map(() => labels.map(() => 0)) },
  };
}

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const i = Math.min(sorted.length - 1, Math.max(0, Math.round((p / 100) * (sorted.length - 1))));
  return sorted[i];
}

/** Umbral de "doble": a medio camino entre lo que se mueve una letra sencilla (p95) y una doble (p5). */
export function suggestThreshold(singles: number[], doubles: number[]): number | null {
  if (singles.length === 0 || doubles.length === 0) return null;
  return (percentile(singles, 95) + percentile(doubles, 5)) / 2;
}

export function evaluateModel(
  model: Mlp,
  test: Segment[],
  decoder: Partial<DecoderOptions> = {},
  opts: ExampleOptions = DEFAULT_EXAMPLES,
): Pick<Evaluation, "byMode" | "sequence" | "lateral"> {
  const byMode: Partial<Record<Mode, ModeResult>> = {};
  const sequence = {
    letras: { segments: 0, exact: 0, errors: [] } as SequenceResult,
    dobles: { segments: 0, exact: 0, errors: [] } as SequenceResult,
    numeros: { segments: 0, exact: 0, errors: [] } as SequenceResult,
  };
  const lateral: LateralStats = { singles: [], doubles: [], suggested: null };

  for (const seg of test) {
    const entry = entryById(seg.entry);
    const mode = entry && modeOf(entry.label);
    if (!entry || !mode) continue;

    // 1. Por repetición
    const predicted = classifySegment(model, seg, opts);
    if (predicted) {
      const labels = CLASSES.filter((c, k) => allowedClasses(mode)[k] && c !== "_");
      const r = (byMode[mode] ??= emptyMode(labels));
      r.segments++;
      const pc = (r.perClass[entry.label] ??= { n: 0, correct: 0 });
      pc.n++;
      const ok = predicted === entry.label;
      if (ok) {
        r.correct++;
        pc.correct++;
      }
      const ti = labels.indexOf(entry.label);
      const pi = labels.indexOf(predicted);
      if (ti >= 0 && pi >= 0) r.matrix.counts[ti][pi]++;
    }

    // 2. De punta a punta con el decodificador
    const d = decodeFrames(seg.frames, classifier(model, mode), { ...DEFAULT_DECODER, ...decoder });
    const got = d.labels().join(mode === "numero" ? " " : "");
    const expected = entry.kind === "doble" ? entry.label + entry.label : entry.label;
    const bucket = entry.kind === "doble" ? sequence.dobles : entry.kind === "numero" ? sequence.numeros : sequence.letras;
    bucket.segments++;
    if (got === expected) bucket.exact++;
    else bucket.errors.push({ entry: entry.id, got });
    const first = d.tokens.find((t) => t.label === entry.label);
    if (first?.anchored && entry.kind !== "numero") (entry.kind === "doble" ? lateral.doubles : lateral.singles).push(first.maxLateral);
  }

  for (const r of Object.values(byMode)) {
    const { labels, counts } = r.matrix;
    r.confusions = counts
      .flatMap((row, t) => row.map((count, p) => ({ truth: labels[t], predicted: labels[p], count })))
      .filter((c) => c.truth !== c.predicted && c.count > 0)
      .sort((a, b) => b.count - a.count);
  }
  lateral.suggested = suggestThreshold(lateral.singles, lateral.doubles);
  return { byMode, sequence, lateral };
}

/** Nombres para la prueba de palabras: cubren casi todo el alfabeto, incluidas J, K, Ñ, Q, X y Z. */
export const TEST_WORDS = [
  "HOLA", "SANDRA", "DIEGO", "MARIA", "JUAN", "PEÑA", "LUCIA", "ROSA", "PEDRO", "KARLA",
  "XIMENA", "QUIQUE", "FABIOLA", "TOMAS", "VICTOR", "GUADALUPE", "WENDY", "YOLANDA", "BEATRIZ", "ENRIQUE",
];

/** Distancia de edición (Levenshtein): cuántas letras hay que agregar, quitar o cambiar. */
export function editDistance(a: string[], b: string[]): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row.push(Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    prev = row;
  }
  return prev[b.length];
}

/**
 * Arma una palabra con repeticiones reales: la primera letra con la mano subiendo, las demás
 * con su parte sostenida, pegadas con 150 ms de transición, y al final la mano sale del cuadro.
 * Es más difícil que una letra suelta y más fácil que deletrear de verdad (las transiciones son rectas).
 */
export function composeWord(segs: Segment[]): HandFrame[] {
  const d0 = segs[0].frames.at(-1)!.t;
  let frames = segs[0].frames.filter((f) => f.lm && f.t <= 0.8 * d0);
  for (const seg of segs.slice(1)) {
    const d = seg.frames.at(-1)!.t;
    const part = seg.frames.filter((f) => f.lm && f.t >= 0.3 * d && f.t <= 0.8 * d);
    if (part.length === 0) continue;
    const last = frames.at(-1)!;
    const dx = last.lm![0] - part[0].lm![0];
    const dy = last.lm![1] - part[0].lm![1];
    const dt = last.t + 150 - part[0].t;
    frames = frames.concat(part.map((f) => ({ t: f.t + dt, lm: f.lm!.map((v, k) => (k % 3 === 0 ? v + dx : k % 3 === 1 ? v + dy : v)) })));
  }
  const end = frames.at(-1)!.t;
  for (let k = 1; k <= 20; k++) frames.push({ t: end + k * 66, lm: null });
  return frames;
}

export function wordTest(
  model: Mlp,
  test: Segment[],
  decoder: Partial<DecoderOptions> = {},
  words: readonly string[] = TEST_WORDS,
  rounds = 3,
): WordResult | undefined {
  const byEntry = new Map<string, Segment[]>();
  for (const s of test) byEntry.set(s.entry, [...(byEntry.get(s.entry) ?? []), s]);
  const rand = rng(5);
  const r: WordResult = { words: 0, exact: 0, letters: 0, lettersOk: 0, examples: [], verified: 0, unitsOk: 0, swapped: 0, swappedAccepted: 0 };
  const classify = classifier(model, "deletreo");
  const allowed = allowedClasses("deletreo");
  for (let round = 0; round < rounds; round++) {
    for (const w of words) {
      const letters = spell(w);
      const groups = letters.map((l) => byEntry.get(l));
      if (groups.some((g) => !g)) continue;
      const frames = composeWord(groups.map((g) => g![Math.floor(rand() * g!.length)]));
      const got = decodeFrames(frames, classify, decoder).labels();
      r.words++;
      if (got.join("") === letters.join("")) r.exact++;
      else if (r.examples.length < 8) r.examples.push({ expected: w, got: got.join("") });
      r.letters += letters.length;
      r.lettersOk += letters.length - Math.min(letters.length, editDistance(got, letters));
      const v = verifyFrames(frames, classify, w, "deletreo", allowed, { window: decoder.window ?? DEFAULT_DECODER.window });
      if (v?.ok) r.verified++;
      r.unitsOk += v?.correct ?? 0;
      // Una letra cambiada por otra al azar (distinta de sus vecinas): la verificación debe marcarla.
      const k = Math.floor(rand() * letters.length);
      const others = LETTERS.filter((l) => l !== letters[k] && l !== letters[k - 1] && l !== letters[k + 1]);
      const wrong = letters.slice();
      wrong[k] = others[Math.floor(rand() * others.length)];
      const vw = verifyFrames(frames, classify, wrong.join(""), "deletreo", allowed, { window: decoder.window ?? DEFAULT_DECODER.window });
      const unit = vw?.units.length === wrong.length ? vw.units[k] : undefined;
      if (vw && unit) {
        r.swapped++;
        if (unit.ok) r.swappedAccepted++;
      }
    }
  }
  return r.words > 0 ? r : undefined;
}

export interface RunOptions {
  train: Partial<TrainOptions>;
  examples: ExampleOptions;
  decoder: Partial<DecoderOptions>;
}

/** Entrena con la ronda 1 y evalúa con la ronda 2. Devuelve el modelo entrenado con TODO para usarlo en vivo. */
export async function trainAndEvaluate(
  ds: Dataset,
  opts: Partial<RunOptions> = {},
): Promise<{ evaluation: Evaluation; model: Mlp }> {
  const exOpts = opts.examples ?? DEFAULT_EXAMPLES;
  const { train: trainSegs, test, how } = splitTrainTest(ds.segments);
  const trainEx = examples(trainSegs, exOpts);
  if (trainEx.length === 0) throw new Error("No hay repeticiones grabadas para entrenar");
  const t0 = performance.now();
  let finalLoss = Number.NaN;
  const evalModel = await train(
    trainEx.map((e) => e.x),
    trainEx.map((e) => e.y),
    CLASSES.length,
    {
      ...opts.train,
      onEpoch: async (epoch, loss) => {
        finalLoss = loss;
        await opts.train?.onEpoch?.(epoch, loss);
      },
    },
  );
  const trainMs = performance.now() - t0;
  const result = evaluateModel(evalModel, test, opts.decoder, exOpts);
  const words = wordTest(evalModel, test, opts.decoder);

  // Para usar en vivo, se reentrena con todas las repeticiones (más datos = mejor modelo).
  const all = examples(ds.segments, exOpts);
  const model =
    test.length === 0
      ? evalModel
      : await train(
          all.map((e) => e.x),
          all.map((e) => e.y),
          CLASSES.length,
          opts.train,
        );

  return {
    model,
    evaluation: {
      how,
      trainSegments: trainSegs.length,
      testSegments: test.length,
      trainExamples: trainEx.length,
      trainMs,
      finalLoss,
      ...result,
      words,
    },
  };
}
