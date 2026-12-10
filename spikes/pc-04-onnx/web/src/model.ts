/**
 * PC-04 · Carga el modelo (manifiesto, ONNX, plantillas y umbrales) y reconoce una seña:
 * rasgos f1 → ONNX Runtime Web → DTW contra la plantilla → mensajes.
 *
 * Funciona igual en el navegador y en Node (las pruebas usan el mismo código).
 */
import * as ort from "onnxruntime-web";
import { sha256Hex } from "../../../pc-03-codec/codec.ts";
import { decodeF16, feedback, type EntryThresholds, type Feedback } from "./dtw.ts";
import { FEATURE_VERSION, FEATURES, FRAMES, NORM_VERSION, featuresF1, type FrameSource } from "./features.ts";

export type Backend = "wasm" | "webgpu";

export interface Manifest {
  schema: "lsm-studio/model";
  model_id: string;
  version: string;
  norm_version: string;
  feature_version: string;
  input: { name: string; shape: number[] };
  output: { name: string };
  labels: string[];
  glosses: Record<string, string>;
  templates_order: string[];
  accept: { min_prob: number };
  files: Record<"onnx" | "templates" | "thresholds", { path: string; sha256: string }>;
  metrics: Record<string, number | string>;
  trained_on: { signers: number; provenance: string[]; takes: number };
}

export interface LoadedModel {
  manifest: Manifest;
  backend: Backend;
  session: ort.InferenceSession;
  templates: Record<string, Float64Array>;
  thresholds: Record<string, EntryThresholds>;
}

export type Reader = (path: string) => Promise<Uint8Array>;

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

async function verified(read: Reader, file: { path: string; sha256: string }): Promise<Uint8Array> {
  const bytes = await read(file.path);
  const got = await sha256Hex(bytes);
  if (got !== file.sha256) throw new Error(`${file.path}: el sha256 no coincide con el manifiesto`);
  return bytes;
}

/** Valida el manifiesto: el cliente se niega a combinar versiones incompatibles (arquitectura, versionado). */
export function checkManifest(m: Manifest): void {
  if (m.schema !== "lsm-studio/model") throw new Error("No es un manifiesto de modelo");
  if (m.norm_version !== NORM_VERSION || m.feature_version !== FEATURE_VERSION) {
    throw new Error(`El modelo usa ${m.norm_version}/${m.feature_version} y la página ${NORM_VERSION}/${FEATURE_VERSION}`);
  }
  const [b, t, f] = m.input.shape;
  if (b !== 1 || t !== FRAMES || f !== FEATURES) throw new Error(`Entrada inesperada: [${m.input.shape.join(", ")}]`);
}

export async function loadModel(read: Reader, backend: Backend): Promise<LoadedModel> {
  const manifest = JSON.parse(text(await read("manifest.json"))) as Manifest;
  checkManifest(manifest);
  const [onnx, tplBytes, thBytes] = await Promise.all([
    verified(read, manifest.files.onnx),
    verified(read, manifest.files.templates),
    verified(read, manifest.files.thresholds),
  ]);
  const session = await ort.InferenceSession.create(onnx, {
    executionProviders: [backend],
    graphOptimizationLevel: "all",
  });
  const all = decodeF16(tplBytes);
  const size = FRAMES * FEATURES;
  const templates: Record<string, Float64Array> = {};
  manifest.templates_order.forEach((label, i) => {
    templates[label] = all.slice(i * size, (i + 1) * size);
  });
  return { manifest, backend, session, templates, thresholds: JSON.parse(text(thBytes)) };
}

export async function classify(model: LoadedModel, x: Float32Array): Promise<Float32Array> {
  const input = new ort.Tensor("float32", x, [1, FRAMES, FEATURES]);
  const out = await model.session.run({ [model.manifest.input.name]: input });
  return out[model.manifest.output.name].data as Float32Array;
}

export interface Timings {
  features: number;
  inference: number;
  dtw: number;
  total: number;
}

export interface Recognition {
  probs: number[];
  predicted: string;
  prob: number;
  expected: string | null;
  accepted: boolean;
  feedback: Feedback | null;
  timings: Timings;
}

/** Decide si se acepta: la clase esperada gana y pasa el umbral; "otra cosa" nunca se acepta. */
export function decide(labels: string[], probs: ArrayLike<number>, expected: string | null, minProb: number) {
  let best = 0;
  for (let i = 1; i < labels.length; i++) if (probs[i] > probs[best]) best = i;
  const predicted = labels[best];
  const prob = probs[best];
  const target = expected ?? predicted;
  const accepted = predicted !== "other" && predicted === target && prob >= minProb;
  return { predicted, prob, accepted };
}

/** Reconoce los cuadros [start, end] de `src`. Si hay frase esperada, la retroalimentación es contra ella. */
export async function recognize(
  model: LoadedModel,
  src: FrameSource,
  start: number,
  end: number,
  expected: string | null,
): Promise<Recognition> {
  const t0 = performance.now();
  const x = featuresF1(src, start, end);
  const t1 = performance.now();
  const probs = await classify(model, x);
  const t2 = performance.now();
  const { predicted, prob, accepted } = decide(model.manifest.labels, probs, expected, model.manifest.accept.min_prob);
  const target = expected ?? (predicted === "other" ? null : predicted);
  const tpl = target ? model.templates[target] : undefined;
  const fb = tpl ? feedback(tpl, Float64Array.from(x), model.thresholds[target!]) : null;
  const t3 = performance.now();
  return {
    probs: Array.from(probs),
    predicted,
    prob,
    expected,
    accepted,
    feedback: fb,
    timings: { features: t1 - t0, inference: t2 - t1, dtw: t3 - t2, total: t3 - t0 },
  };
}
