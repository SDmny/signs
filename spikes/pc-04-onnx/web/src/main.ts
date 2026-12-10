/**
 * PC-04 · Página de la prueba: une la cámara (motores de PC-01), el grabador de tomas
 * (codec de PC-03) y el reconocimiento (rasgos f1 + ONNX Runtime Web + DTW).
 *
 * Es el "pegamento" con la cámara y el DOM; la lógica con pruebas vive en
 * features.ts, dtw.ts, segment.ts, model.ts y report.ts.
 */
import * as ort from "onnxruntime-web";
import { DrawingUtils, HolisticLandmarker, type NormalizedLandmark } from "@mediapipe/tasks-vision";
import { createEngine, type Engine } from "../../../pc-01-holistic/src/engines.ts";
import { extractFromVideo, recordVideo } from "../../../pc-01-holistic/src/offline.ts";
import type { Mode } from "../../../pc-01-holistic/src/report.ts";
import { TakeRecorder, saveTake, takeMeta, type HolisticLike } from "../../../pc-01-holistic/src/take.ts";
import { LAYER_NAMES } from "./dtw.ts";
import { GLOSSES, LABELS } from "./labels.ts";
import { loadModel, recognize, type Backend, type LoadedModel, type Recognition } from "./model.ts";
import {
  buildReport,
  summarize,
  tally,
  type Attempt,
  type Environment,
  type LatencyRun,
  type ModelInfo,
  type ParityRun,
} from "./report.ts";
import { Segmenter, handsUp, segmentTake } from "./segment.ts";
import { activeRange, readLabeledTake } from "./takefile.ts";

// Dónde busca ONNX Runtime Web su WebAssembly:
// - con `npm run dev`, Vite lo sirve desde node_modules (no deja importar .mjs de public/);
// - compilada, desde public/ort/: si no, los hilos de ORT cargarían todo el código de la página
//   dentro de un worker, donde no existe `document`.
if (!import.meta.env.DEV) ort.env.wasm.wasmPaths = "/ort/";


const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const video = byId<HTMLVideoElement>("video");
const canvas = byId<HTMLCanvasElement>("overlay");
const ctx = canvas.getContext("2d")!;
const drawing = new DrawingUtils(ctx);
const el = {
  backend: byId<HTMLSelectElement>("backend"),
  loadModel: byId<HTMLButtonElement>("loadModel"),
  modelStatus: byId<HTMLParagraphElement>("modelStatus"),
  entry: byId<HTMLSelectElement>("entry"),
  duration: byId<HTMLSelectElement>("duration"),
  hand: byId<HTMLSelectElement>("hand"),
  folder: byId<HTMLButtonElement>("folder"),
  record: byId<HTMLButtonElement>("record"),
  recordStatus: byId<HTMLParagraphElement>("recordStatus"),
  counts: byId<HTMLParagraphElement>("counts"),
  expected: byId<HTMLSelectElement>("expected"),
  drop: byId<HTMLInputElement>("drop"),
  practice: byId<HTMLButtonElement>("practice"),
  manual: byId<HTMLButtonElement>("manual"),
  practiceStatus: byId<HTMLParagraphElement>("practiceStatus"),
  fps: byId<HTMLElement>("fps"),
  state: byId<HTMLElement>("state"),
  score: byId<HTMLElement>("score"),
  parity: byId<HTMLButtonElement>("parity"),
  latency: byId<HTMLButtonElement>("latency"),
  parityStatus: byId<HTMLParagraphElement>("parityStatus"),
  copy: byId<HTMLButtonElement>("copy"),
  clear: byId<HTMLButtonElement>("clear"),
  report: byId<HTMLPreElement>("report"),
  countdown: byId<HTMLDivElement>("countdown"),
  signal: byId<HTMLDivElement>("signal"),
  result: byId<HTMLDivElement>("result"),
};

type Kind = "" | "ok" | "bad";
function say(target: HTMLElement, text: string, kind: Kind = "") {
  target.textContent = text;
  target.className = `status ${kind}`;
}

// ------------------------------------------------------------ estado guardado

const ATTEMPTS_KEY = "pc04-attempts";
const PARITY_KEY = "pc04-parity";
const LATENCY_KEY = "pc04-latency";

function stored<T>(key: string): T[] {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "[]") as T[];
  } catch {
    return [];
  }
}

function store<T>(key: string, list: T[]) {
  localStorage.setItem(key, JSON.stringify(list));
}

function upsertByBackend<T extends { backend: Backend }>(key: string, item: T) {
  store(key, [...stored<T>(key).filter((x) => x.backend !== item.backend), item]);
}

function rendererName(): string {
  const gl = document.createElement("canvas").getContext("webgl");
  const ext = gl?.getExtension("WEBGL_debug_renderer_info");
  return gl && ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "desconocida";
}

function browserName(ua: string): string {
  const edge = /Edg\/(\d+)/.exec(ua);
  if (edge) return `Edge ${edge[1]}`;
  return `Chrome ${/Chrome\/(\d+)/.exec(ua)?.[1] ?? "?"}`;
}

const env: Environment = {
  browser: browserName(navigator.userAgent),
  gpu: rendererName(),
  threads: navigator.hardwareConcurrency,
  isolated: globalThis.crossOriginIsolated === true,
};

// ------------------------------------------------------------ modelo

let model: LoadedModel | null = null;
let modelBase = "";
let modelInfo: ModelInfo | null = null;

const gloss = (label: string | null) => (label ? model?.manifest.glosses[label] ?? GLOSSES[label] ?? label : "libre");

function glosses(): Record<string, string> {
  return model?.manifest.glosses ?? GLOSSES;
}

/** ¿Existe el JSON? (Vite responde index.html a rutas que no existen, así que se mira el tipo). */
async function jsonExists(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: "HEAD" });
    return res.ok && (res.headers.get("content-type") ?? "").includes("json");
  } catch {
    return false;
  }
}

/** Usa tu modelo (public/model/) si existe; si no, el sintético de la CI. */
async function pickBase(): Promise<string> {
  return (await jsonExists("/model/manifest.json")) ? "/model/" : "/model-sintetico/";
}

const fetchBytes = (base: string) => async (path: string) => {
  const res = await fetch(base + path);
  if (!res.ok) throw new Error(`No se pudo leer ${base + path} (HTTP ${res.status})`);
  return new Uint8Array(await res.arrayBuffer());
};

async function ensureModel(backend: Backend): Promise<LoadedModel> {
  if (model?.backend === backend) return model;
  say(el.modelStatus, `Cargando modelo con ${backend}...`);
  modelBase ||= await pickBase();
  const old = model;
  model = null;
  if (old) await old.session.release();
  model = await loadModel(fetchBytes(modelBase), backend);
  const m = model.manifest;
  modelInfo = {
    source: modelBase === "/model/" ? "tuyo" : "sintético",
    version: m.version,
    takes: m.trained_on.takes,
    accuracyVal: m.metrics.accuracy_val_live,
  };
  say(
    el.modelStatus,
    `Modelo ${modelInfo.source} ${m.version} con ${backend}: ${m.trained_on.takes} tomas, ` +
      `exactitud de validación ${Number(m.metrics.accuracy_val_live).toFixed(2)}.` +
      (modelInfo.source === "sintético" ? " Es el de prueba: entrena el tuyo para practicar de verdad." : ""),
    "ok",
  );
  renderReport();
  return model;
}

function fillSelects(labels: readonly string[]) {
  for (const label of labels) {
    el.entry.add(new Option(`${gloss(label)} (${label})`, label));
    el.expected.add(new Option(gloss(label), label));
  }
  el.expected.add(new Option("Libre (que adivine)", ""), 0);
  el.expected.value = labels[0];
}

fillSelects(LABELS);

el.loadModel.addEventListener("click", async () => {
  el.loadModel.disabled = true;
  try {
    await ensureModel(el.backend.value as Backend);
  } catch (err) {
    say(el.modelStatus, `Error: ${(err as Error).message}`, "bad");
    console.error(err);
  } finally {
    el.loadModel.disabled = false;
  }
});

// ------------------------------------------------------------ cámara y motor de MediaPipe

let stream: MediaStream | null = null;
let engine: Engine | null = null;
let running = false;
let paused = false;
let onDetections: ((r: HolisticLike, now: number) => void) | null = null;

async function ensureCamera(): Promise<void> {
  if (stream) return;
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("El navegador no deja usar la cámara aquí. Abre la página en http://localhost:5174 (no con la IP de la red).");
  }
  // La normalización v1 de esta prueba supone 640 × 480 (ASPECT = 4/3 en features.ts).
  stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
  });
  video.srcObject = stream;
  await video.play();
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  if (video.videoWidth * 3 !== video.videoHeight * 4) {
    console.warn(`La cámara dio ${video.videoWidth} × ${video.videoHeight}; los rasgos suponen 4:3.`);
  }
}

async function useEngine(mode: Mode): Promise<void> {
  if (engine?.mode === mode) return;
  engine?.close();
  engine = null;
  engine = await createEngine(mode, "GPU");
}

let lastTime = -1;
function loop() {
  if (!running) return;
  video.requestVideoFrameCallback((now) => {
    if (engine && !paused && video.currentTime !== lastTime) {
      lastTime = video.currentTime;
      const r = engine.detect(video, now);
      drawResult(r);
      onDetections?.(r, now);
    }
    loop();
  });
}

function startLoop() {
  if (running) return;
  running = true;
  loop();
}

const lms = (p: HolisticLike["poseLandmarks"][number] | undefined) => p as NormalizedLandmark[] | undefined;

function drawResult(r: HolisticLike) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const pose = lms(r.poseLandmarks[0]);
  if (pose) drawing.drawConnectors(pose, HolisticLandmarker.POSE_CONNECTIONS, { color: "#22c55e", lineWidth: 3 });
  for (const [hand, color] of [
    [lms(r.leftHandLandmarks[0]), "#3b82f6"],
    [lms(r.rightHandLandmarks[0]), "#f97316"],
  ] as const) {
    if (hand) {
      drawing.drawConnectors(hand, HolisticLandmarker.HAND_CONNECTIONS, { color, lineWidth: 3 });
      drawing.drawLandmarks(hand, { color, radius: 2 });
    }
  }
}

// ------------------------------------------------------------ 1 · grabar tomas (Studio: video y extracción después)

interface DirHandle {
  name: string;
  values(): AsyncIterable<{ kind: string; name: string }>;
  getFileHandle(name: string, o: { create: boolean }): Promise<{ createWritable(): Promise<{ write(d: BlobPart): Promise<void>; close(): Promise<void> }> }>;
}
type DirPicker = (o?: { mode?: string; id?: string }) => Promise<DirHandle>;

let folder: DirHandle | null = null;

async function refreshCounts() {
  if (!folder) return;
  const counts: Record<string, number> = {};
  for await (const f of folder.values()) {
    const label = LABELS.find((l) => f.name.startsWith(`pc04-${l}-`));
    if (label && f.name.endsWith(".lsm.json.gz")) counts[label] = (counts[label] ?? 0) + 1;
  }
  el.counts.textContent =
    `Carpeta "${folder.name}": ` + LABELS.map((l) => `${gloss(l)} ${counts[l] ?? 0}/20`).join(" · ");
}

el.folder.addEventListener("click", async () => {
  const picker = (window as unknown as { showDirectoryPicker?: DirPicker }).showDirectoryPicker;
  if (!picker) {
    say(el.recordStatus, "Este navegador no deja elegir carpeta; cada toma se descargará a Descargas.", "bad");
    el.record.disabled = false;
    return;
  }
  try {
    folder = await picker({ mode: "readwrite", id: "pc04-tomas" });
  } catch (err) {
    if ((err as Error).name !== "AbortError") say(el.recordStatus, `No se pudo abrir la carpeta: ${(err as Error).message}`, "bad");
    return;
  }
  el.record.disabled = false;
  say(el.recordStatus, `Carpeta lista: ${folder.name}. Ya puedes grabar.`, "ok");
  await refreshCounts().catch((err) => console.error(err));
});

async function countdown(seconds: number) {
  el.countdown.hidden = false;
  for (let s = seconds; s > 0; s--) {
    el.countdown.textContent = String(s);
    await new Promise((r) => setTimeout(r, 1000));
  }
  el.countdown.hidden = true;
}

function stamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

async function saveFile(name: string, bytes: Uint8Array) {
  if (folder) {
    const handle = await folder.getFileHandle(name, { create: true });
    const w = await handle.createWritable();
    await w.write(bytes as BlobPart);
    await w.close();
    return;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/gzip" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

el.record.addEventListener("click", async () => {
  el.record.disabled = true;
  stopPractice();
  try {
    await ensureCamera();
    say(el.recordStatus, "Cargando Holistic (el motor del Studio)...");
    await useEngine("holistic");
    onDetections = null;
    startLoop();
    const label = el.entry.value;
    const seconds = Number(el.duration.value);
    await countdown(3);
    el.signal.hidden = false;
    el.signal.textContent = `● Grabando: ${gloss(label)}`;
    const blob = await recordVideo(stream!, seconds * 1000);
    el.signal.hidden = true;
    paused = true;
    say(el.recordStatus, "Sacando los landmarks del video...");
    const ex = await extractFromVideo(blob, engine!, (s) => say(el.recordStatus, `Sacando landmarks: ${s.toFixed(1)} s de ${seconds} s`));
    const raw = ex.recorder.toRawTake();
    const seg = segmentTake(raw, { drop: Number(el.drop.value) });
    if (!seg) {
      say(el.recordStatus, "No encontré la frase: empieza y termina con las manos abajo, y vuelve a grabar.", "bad");
      return;
    }
    const now = new Date();
    const sampleId = `pc04-${label}-${stamp(now)}`;
    const durationS = raw.frameCount > 1 ? (raw.timestampsMs[raw.frameCount - 1] - raw.timestampsMs[0]) / 1000 : 1;
    const base = takeMeta(raw, {
      sampleId,
      capturedAt: now.toISOString(),
      fps: raw.frameCount / durationS,
      dominantHand: el.hand.value as "left" | "right",
      extractor: "mediapipe-holistic-tasks-vision",
    });
    const meta = {
      ...base,
      entry: {
        entry_id: label,
        variant_id: "v1",
        kind: "phrase" as const,
        gloss: gloss(label),
        segments: [{ gloss: gloss(label), start_frame: seg.start, end_frame: seg.end }],
      },
    };
    const saved = await saveTake(raw, meta);
    await saveFile(`${sampleId}.lsm.json.gz`, saved.bytes);
    say(
      el.recordStatus,
      `Guardada ${sampleId}: ${raw.frameCount} cuadros, frase del ${seg.start} al ${seg.end} ` +
        `(${((seg.endMs - seg.startMs) / 1000).toFixed(1)} s), ${saved.sizeKb.toFixed(0)} KB.`,
      "ok",
    );
    await refreshCounts();
  } catch (err) {
    say(el.recordStatus, `Error: ${(err as Error).message}`, "bad");
    console.error(err);
  } finally {
    paused = false;
    el.signal.hidden = true;
    el.record.disabled = false;
  }
});

// ------------------------------------------------------------ 2 · practicar en vivo (Simulador: modelos separados)

let practicing = false;
let segmenter = new Segmenter();
const liveTake = new TakeRecorder();
const pose = new Float64Array(99);
const vis = new Float64Array(33);
const frameTimes: number[] = [];
let busy = false;

function liveFps(now: number): number {
  frameTimes.push(now);
  while (frameTimes.length > 0 && now - frameTimes[0] > 3000) frameTimes.shift();
  return frameTimes.length > 1 ? ((frameTimes.length - 1) * 1000) / (now - frameTimes[0]) : 0;
}

function poseArrays(r: HolisticLike) {
  pose.fill(0);
  vis.fill(0);
  const p = r.poseLandmarks[0];
  if (!p) return;
  for (let i = 0; i < 33 && i < p.length; i++) {
    pose[i * 3] = p[i].x;
    pose[i * 3 + 1] = p[i].y;
    pose[i * 3 + 2] = p[i].z;
    vis[i] = p[i].visibility ?? 0;
  }
}

function onPracticeFrame(r: HolisticLike, now: number) {
  const fps = liveFps(now);
  el.fps.textContent = fps.toFixed(1);
  if (busy) return;
  liveTake.push(r, now);
  const index = liveTake.frameCount - 1;
  poseArrays(r);
  const seg = segmenter.push(index, now, handsUp(pose, vis, 0, 0, segmenter.opt));
  el.state.textContent = segmenter.signing ? "señando..." : "esperando (manos abajo)";
  el.signal.hidden = !segmenter.signing;
  el.signal.textContent = "● Seña";
  if (seg) {
    void finishAttempt(seg.start, seg.end, fps);
  } else if (!segmenter.signing && liveTake.frameCount > 40) {
    liveTake.reset();
    segmenter.reset();
  }
}

async function finishAttempt(start: number, end: number, fps: number) {
  busy = true;
  el.signal.hidden = true;
  try {
    const m = await ensureModel(el.backend.value as Backend);
    const raw = liveTake.toRawTake();
    const expected = el.expected.value || null;
    const r = await recognize(m, raw, start, end, expected);
    const attempt: Attempt = {
      at: new Date().toISOString(),
      backend: m.backend,
      expected,
      predicted: r.predicted,
      prob: r.prob,
      accepted: r.accepted,
      grades: r.feedback?.grades ?? null,
      browsOk: r.feedback?.brows.ok ?? null,
      messages: r.feedback?.messages ?? [],
      timings: r.timings,
      frames: end - start + 1,
      durationMs: raw.timestampsMs[end] - raw.timestampsMs[start],
      fps,
    };
    store(ATTEMPTS_KEY, [...stored<Attempt>(ATTEMPTS_KEY), attempt]);
    showResult(r, m);
    renderReport();
  } catch (err) {
    say(el.practiceStatus, `Error: ${(err as Error).message}`, "bad");
    console.error(err);
  } finally {
    liveTake.reset();
    segmenter.reset();
    busy = false;
  }
}

function showResult(r: Recognition, m: LoadedModel) {
  const box = el.result;
  box.hidden = false;
  box.className = `result ${r.accepted ? "ok" : "no"}`;
  box.replaceChildren();
  const h = document.createElement("h3");
  const target = r.expected ? `"${gloss(r.expected)}"` : "una frase";
  const fix = r.feedback && !r.feedback.brows.ok ? ", con corrección" : "";
  h.textContent = r.accepted ? `✓ Reconocida${fix}: ${gloss(r.predicted)}` : `✗ No reconocí ${target}: parece ${gloss(r.predicted)}`;
  box.append(h);

  const bars = document.createElement("div");
  bars.className = "bars";
  m.manifest.labels.forEach((label, i) => {
    const bar = document.createElement("div");
    bar.className = "bar";
    bar.style.width = `${Math.round(r.probs[i] * 100)}%`;
    const name = document.createElement("span");
    name.textContent = gloss(label);
    const pct = document.createElement("span");
    pct.textContent = `${Math.round(r.probs[i] * 100)} %`;
    const holder = document.createElement("div");
    holder.append(bar);
    bars.append(name, holder, pct);
  });
  box.append(bars);

  if (r.feedback) {
    const layers = document.createElement("div");
    layers.className = "layers";
    for (const name of LAYER_NAMES) {
      const chip = document.createElement("span");
      chip.className = `layer ${r.feedback.grades[name]}`;
      chip.textContent = `${name}: ${r.feedback.distances[name].toFixed(2)}`;
      layers.append(chip);
    }
    const brow = document.createElement("span");
    brow.className = `layer ${r.feedback.brows.ok ? "verde" : "rojo"}`;
    brow.textContent = `cejas ${r.feedback.brows.kind}: ${r.feedback.brows.score.toFixed(2)} (plantilla ${r.feedback.brows.template.toFixed(2)})`;
    layers.append(brow);
    box.append(layers);
    if (r.feedback.messages.length > 0) {
      const ul = document.createElement("ul");
      ul.className = "messages";
      for (const msg of r.feedback.messages) {
        const li = document.createElement("li");
        li.textContent = msg;
        ul.append(li);
      }
      box.append(ul);
    }
  }
  const t = r.timings;
  const timing = document.createElement("p");
  timing.className = "timing";
  timing.textContent =
    `Rasgos ${t.features.toFixed(1)} ms · ONNX (${m.backend}) ${t.inference.toFixed(1)} ms · ` +
    `DTW ${t.dtw.toFixed(1)} ms · total ${t.total.toFixed(1)} ms (más los 0.5 s de manos abajo que marcan el fin).`;
  box.append(timing);
}

function stopPractice() {
  practicing = false;
  onDetections = null;
  el.manual.disabled = true;
  el.practice.textContent = "Empezar a practicar";
  el.signal.hidden = true;
}

el.practice.addEventListener("click", async () => {
  if (practicing) {
    stopPractice();
    return;
  }
  el.practice.disabled = true;
  try {
    say(el.practiceStatus, "Abriendo la cámara y los modelos separados (cuerpo + manos, rostro cada 3)...");
    await ensureCamera();
    await useEngine("separados");
    await ensureModel(el.backend.value as Backend);
    segmenter = new Segmenter({ drop: Number(el.drop.value) });
    liveTake.reset();
    onDetections = onPracticeFrame;
    startLoop();
    practicing = true;
    el.manual.disabled = false;
    el.practice.textContent = "Detener";
    say(el.practiceStatus, `Listo (${engine!.delegate}). Baja las manos, luego seña "${gloss(el.expected.value || null)}" y vuelve a bajarlas.`, "ok");
  } catch (err) {
    say(el.practiceStatus, `Error: ${(err as Error).message}`, "bad");
    console.error(err);
  } finally {
    el.practice.disabled = false;
  }
});

el.drop.addEventListener("input", () => {
  segmenter = new Segmenter({ drop: Number(el.drop.value) });
});
el.expected.addEventListener("change", () => {
  el.result.hidden = true;
});

function manualEnd() {
  if (!practicing || busy) return;
  const seg = segmenter.finish();
  if (seg) void finishAttempt(seg.start, seg.end, liveFps(performance.now()));
}
el.manual.addEventListener("click", manualEnd);
window.addEventListener("keydown", (e) => {
  if (e.code === "Space" && practicing) {
    e.preventDefault();
    manualEnd();
  }
});

// ------------------------------------------------------------ 3 · paridad y latencia

interface ParityRow {
  file: string;
  label: string;
  probs: number[];
  template: string;
  distances: Record<string, number>;
}

async function parityTakes() {
  const read = fetchBytes(modelBase || (await pickBase()));
  const doc = JSON.parse(new TextDecoder().decode(await read("parity.json"))) as { takes: ParityRow[] };
  return Promise.all(doc.takes.map(async (row) => ({ row, take: await readLabeledTake(await read(`parity/${row.file}`)) })));
}

/** WASM siempre; WebGPU solo si el navegador da un adaptador de GPU. */
async function backendsToTry(): Promise<{ ok: Backend[]; skipped: string[] }> {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  const adapter = gpu ? await gpu.requestAdapter().catch(() => null) : null;
  return adapter ? { ok: ["wasm", "webgpu"], skipped: [] } : { ok: ["wasm"], skipped: ["webgpu: este navegador no da GPU"] };
}

el.parity.addEventListener("click", async () => {
  el.parity.disabled = true;
  try {
    const takes = await parityTakes();
    const { ok, skipped } = await backendsToTry();
    const lines: string[] = [...skipped];
    for (const backend of ok) {
      say(el.parityStatus, `Paridad con ${backend}...`);
      const m = await ensureModel(backend);
      let maxProbDiff = 0;
      let maxDistDiff = 0;
      let agree = 0;
      for (const { row, take } of takes) {
        const [s, e] = activeRange(take);
        const r = await recognize(m, take.raw, s, e, row.template);
        for (let i = 0; i < r.probs.length; i++) maxProbDiff = Math.max(maxProbDiff, Math.abs(r.probs[i] - row.probs[i]));
        for (const layer of LAYER_NAMES) {
          maxDistDiff = Math.max(maxDistDiff, Math.abs(r.feedback!.distances[layer] - row.distances[layer]));
        }
        const torchBest = row.probs.indexOf(Math.max(...row.probs));
        if (m.manifest.labels[torchBest] === r.predicted) agree++;
      }
      const run: ParityRun = { backend, takes: takes.length, maxProbDiff, maxDistDiff, agree };
      upsertByBackend(PARITY_KEY, run);
      lines.push(`${backend}: Δp máx ${maxProbDiff.toExponential(1)}, ${agree}/${takes.length} misma clase`);
    }
    say(el.parityStatus, `Paridad lista. ${lines.join(" · ")}`, "ok");
    renderReport();
  } catch (err) {
    say(el.parityStatus, `Error: ${(err as Error).message}`, "bad");
    console.error(err);
  } finally {
    el.parity.disabled = false;
  }
});

el.latency.addEventListener("click", async () => {
  el.latency.disabled = true;
  try {
    const takes = await parityTakes();
    for (const backend of (await backendsToTry()).ok) {
      const m = await ensureModel(backend);
      const { row, take } = takes[0];
      const [s0, e0] = activeRange(take);
      await recognize(m, take.raw, s0, e0, row.template); // calentamiento
      const timings = [];
      for (let k = 0; k < 30; k++) {
        say(el.parityStatus, `Latencia con ${backend}: ${k + 1} de 30`);
        const { row: rr, take: tt } = takes[k % takes.length];
        const [s, e] = activeRange(tt);
        timings.push((await recognize(m, tt.raw, s, e, rr.template)).timings);
      }
      const run: LatencyRun = { backend, runs: timings.length, stats: summarize(timings) };
      upsertByBackend(LATENCY_KEY, run);
    }
    say(el.parityStatus, "Latencia medida. Mira la tabla en el reporte.", "ok");
    renderReport();
  } catch (err) {
    say(el.parityStatus, `Error: ${(err as Error).message}`, "bad");
    console.error(err);
  } finally {
    el.latency.disabled = false;
  }
});

// ------------------------------------------------------------ reporte

function renderReport() {
  const attempts = stored<Attempt>(ATTEMPTS_KEY);
  const t = tally(attempts);
  el.score.textContent = `${t.recognized} de ${t.total}`;
  el.report.textContent = buildReport(env, modelInfo, stored(PARITY_KEY), stored(LATENCY_KEY), attempts, glosses());
}

el.copy.addEventListener("click", async () => {
  renderReport();
  await navigator.clipboard.writeText(el.report.textContent ?? "");
  el.copy.textContent = "¡Copiado!";
  setTimeout(() => (el.copy.textContent = "Copiar reporte"), 1500);
});
el.clear.addEventListener("click", () => {
  store(ATTEMPTS_KEY, []);
  renderReport();
});

renderReport();
