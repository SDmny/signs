/**
 * PC-06 · Página de prueba: grabar ráfagas → entrenar → deletrear en vivo.
 * Pegamento con la cámara y el DOM; la lógica vive en los demás módulos (con pruebas).
 */
import { DrawingUtils, HandLandmarker, type NormalizedLandmark } from "@mediapipe/tasks-vision";
import { emptyDataset, readDataset, splitBurst, writeDataset, counts, type Attempt, type Dataset, type Segment } from "./dataset.ts";
import { Decoder } from "./decoder.ts";
import { createDetector, type Delegate, type Detector } from "./detector.ts";
import { classifier, trainAndEvaluate, type Evaluation } from "./evaluate.ts";
import { frameValues, pickHand, type HandFrame } from "./hand.ts";
import { Mlp, type MlpJson } from "./mlp.ts";
import { attemptCorrect, buildReport } from "./report.ts";
import { getItem, removeItem, setItem } from "./store.ts";
import { forEachFrame, recordVideo } from "./video.ts";
import { allowedClasses, ENTRIES, entryById, type Mode } from "./vocab.ts";
import { describeVerification, verifyFrames, type Verification } from "./verify.ts";
import { featureSize } from "./window.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const video = $<HTMLVideoElement>("video");
const canvas = $<HTMLCanvasElement>("overlay");
const ctx = canvas.getContext("2d")!;
const draw = new DrawingUtils(ctx);
const ui = {
  hand: $<HTMLSelectElement>("hand"),
  delegate: $<HTMLSelectElement>("delegate"),
  start: $<HTMLButtonElement>("start"),
  status: $("status"),
  fps: $("fps"),
  live: $("live"),
  liveStatus: $("liveStatus"),
  round: $<HTMLSelectElement>("round"),
  duration: $<HTMLSelectElement>("duration"),
  source: $<HTMLSelectElement>("source"),
  record: $<HTMLButtonElement>("record"),
  recordWhat: $("recordWhat"),
  entries: $("entries"),
  burstStatus: $("burstStatus"),
  burstActions: $("burstActions"),
  keep: $<HTMLButtonElement>("keep"),
  discard: $<HTMLButtonElement>("discard"),
  countdown: $("countdown"),
  train: $<HTMLButtonElement>("train"),
  trainStatus: $("trainStatus"),
  mode: $<HTMLSelectElement>("mode"),
  expected: $<HTMLInputElement>("expected"),
  attempt: $<HTMLButtonElement>("attempt"),
  stopAttempt: $<HTMLButtonElement>("stopAttempt"),
  attemptStatus: $("attemptStatus"),
  exportBtn: $<HTMLButtonElement>("export"),
  importInput: $<HTMLInputElement>("import"),
  clear: $<HTMLButtonElement>("clear"),
  dataStatus: $("dataStatus"),
  copy: $<HTMLButtonElement>("copy"),
  report: $("report"),
};

let ds: Dataset = emptyDataset();
let model: Mlp | null = null;
let evaluation: Evaluation | null = null;
let detector: Detector | null = null;
let stream: MediaStream | null = null;
let running = false;
let paused = false;
let selected = ENTRIES[0].id;
let pending: Segment[] = [];

function setStatus(el: HTMLElement, text: string, kind: "" | "ok" | "bad" = "") {
  el.textContent = text;
  el.className = `status ${kind}`;
}

const pause = () => new Promise((r) => setTimeout(r, 0));

// ------------------------------------------------------------ equipo y reporte

function browserName(ua: string): string {
  if (ua.includes("Edg/")) return "Edge";
  if (ua.includes("Chrome/")) return "Chrome";
  if (ua.includes("Firefox/")) return "Firefox";
  return ua.includes("Safari/") ? "Safari" : "otro";
}

function gpuName(): string {
  const gl = document.createElement("canvas").getContext("webgl");
  if (!gl) return "sin WebGL";
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  return String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
}

const gpu = gpuName();
const fpsWindow: number[] = [];
let inferenceMs: number | null = null;

function liveFps(): number | null {
  if (fpsWindow.length < 2) return null;
  return ((fpsWindow.length - 1) * 1000) / (fpsWindow.at(-1)! - fpsWindow[0]);
}

function renderReport() {
  ui.report.textContent = buildReport(
    { browser: browserName(navigator.userAgent), gpu, delegate: detector?.delegate ?? "–", liveFps: liveFps(), inferenceMs },
    ds,
    evaluation,
    model ? ds.attempts.map((a) => checkAttempt(model!, a)) : undefined,
  );
}

/** Verifica un intento contra lo esperado con el modelo actual (vacío = sin verificación). */
function checkAttempt(m: Mlp, a: Pick<Attempt, "mode" | "expected" | "frames">): Verification | null {
  if (!a.expected) return null;
  return verifyFrames(a.frames, classifier(m, a.mode), a.expected, a.mode, allowedClasses(a.mode));
}

ui.copy.addEventListener("click", async () => {
  renderReport();
  await navigator.clipboard.writeText(ui.report.textContent ?? "");
  ui.copy.textContent = "¡Copiado!";
  setTimeout(() => (ui.copy.textContent = "Copiar reporte"), 1500);
});

// ------------------------------------------------------------ datos guardados

async function saveDataset() {
  await setItem("dataset", await writeDataset(ds));
  renderEntries();
  renderReport();
}

async function loadSaved() {
  const bytes = await getItem<Uint8Array>("dataset");
  if (bytes) ds = await readDataset(bytes);
  const m = await getItem<MlpJson>("model");
  // Un modelo entrenado con otra ventana (versión anterior de la página) ya no sirve: hay que reentrenar.
  if (m && m.inputs === featureSize()) {
    model = Mlp.fromJSON(m);
    evaluation = (await getItem<Evaluation>("evaluation")) ?? null;
  } else if (m) {
    setStatus(ui.trainStatus, "Los ajustes cambiaron desde tu último entrenamiento: pulsa Entrenar y evaluar otra vez.", "bad");
  }
  ui.hand.value = ds.dominant;
  renderEntries();
  renderReport();
  ui.attempt.disabled = !model || !running;
}

// ------------------------------------------------------------ cuadrícula de entradas

function renderEntries() {
  const c = counts(ds);
  const groups: [string, string][] = [
    ["letra", "Letras"],
    ["doble", "Letras dobles"],
    ["numero", "Números"],
  ];
  ui.entries.replaceChildren(
    ...groups.flatMap(([kind, title]) => {
      const h = document.createElement("h3");
      h.className = "hint";
      h.textContent = title;
      const grid = document.createElement("div");
      grid.className = "grid";
      for (const e of ENTRIES.filter((x) => x.kind === kind)) {
        const [r1, r2] = c.get(e.id) ?? [0, 0];
        const b = document.createElement("button");
        b.type = "button";
        b.innerHTML = `${e.text}<small>${r1} · ${r2}</small>`;
        b.title = `Ronda 1: ${r1} repeticiones · Ronda 2: ${r2}`;
        const r = ui.round.value === "2" ? r2 : r1;
        b.className = [r >= 10 ? "done" : r > 0 ? "half" : "", e.id === selected ? "sel" : ""].join(" ");
        b.addEventListener("click", () => select(e.id));
        grid.append(b);
      }
      return [h, grid];
    }),
  );
}

function select(id: string) {
  selected = id;
  ui.recordWhat.textContent = entryById(id)?.text ?? id;
  renderEntries();
}

ui.round.addEventListener("change", renderEntries);

// ------------------------------------------------------------ cámara y bucle por cuadro

ui.start.addEventListener("click", async () => {
  ui.start.disabled = true;
  try {
    setStatus(ui.status, "Cargando el detector de manos...");
    detector?.close();
    detector = await createDetector(ui.delegate.value as Delegate);
    if (!stream) {
      setStatus(ui.status, "Pidiendo permiso para la cámara...");
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
      });
      video.srcObject = stream;
      await video.play();
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
    }
    if (!running) {
      running = true;
      schedule();
    }
    ds.dominant = ui.hand.value as "left" | "right";
    const d = detector.delegate;
    setStatus(ui.status, `Listo (${video.videoWidth} × ${video.videoHeight}, detector con ${d}${d === ui.delegate.value ? "" : ", la GPU falló"}).`, "ok");
    ui.record.disabled = false;
    ui.attempt.disabled = !model;
    ui.start.textContent = "Reiniciar detector";
  } catch (err) {
    setStatus(ui.status, `Error: ${(err as Error).message}`, "bad");
    console.error(err);
  } finally {
    ui.start.disabled = false;
  }
});

function schedule() {
  video.requestVideoFrameCallback((now) => onFrame(now));
}

const aspect = () => video.videoWidth / Math.max(1, video.videoHeight);

function toFrame(hands: ReturnType<Detector["detect"]>, t: number): HandFrame {
  const dominant = ui.hand.value as "left" | "right";
  const lm = pickHand(hands, dominant);
  return { t, lm: lm ? frameValues(lm, aspect(), dominant === "left") : null };
}

function onFrame(now: number) {
  if (!running || !detector) return;
  if (paused) return schedule();
  const hands = detector.detect(video, now);
  fpsWindow.push(now);
  while (fpsWindow.length > 2 && now - fpsWindow[0] > 3000) fpsWindow.shift();
  drawHands(hands);
  const frame = toFrame(hands, now);
  if (decoder) feedDecoder(frame);
  if (liveBurst) liveBurst.push(frame);
  updateFps();
  schedule();
}

let lastFpsUpdate = 0;
function updateFps() {
  const now = performance.now();
  if (now - lastFpsUpdate < 500) return;
  lastFpsUpdate = now;
  const fps = liveFps();
  ui.fps.textContent = `${fps === null ? "–" : fps.toFixed(1)} fps en vivo` + (inferenceMs === null ? "" : ` · clasificador ${inferenceMs.toFixed(2)} ms por cuadro`);
}

function drawHands(hands: ReturnType<Detector["detect"]>) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const dominant = ui.hand.value === "right" ? "Right" : "Left";
  for (const h of hands) {
    const color = h.label === dominant || hands.length === 1 ? "#f97316" : "#3b82f6";
    const points = h.landmarks as NormalizedLandmark[];
    draw.drawConnectors(points, HandLandmarker.HAND_CONNECTIONS, { color, lineWidth: 3 });
    draw.drawLandmarks(points, { color, radius: 3 });
  }
}

// ------------------------------------------------------------ ráfagas

async function countdown() {
  ui.countdown.hidden = false;
  for (const n of [3, 2, 1]) {
    ui.countdown.textContent = String(n);
    await new Promise((r) => setTimeout(r, 1000));
  }
  ui.countdown.textContent = "●";
}

ui.record.addEventListener("click", async () => {
  if (!stream || !detector) return;
  const det = detector;
  ui.record.disabled = true;
  ui.burstActions.hidden = true;
  const entry = entryById(selected)!;
  try {
    await countdown();
    const seconds = Number(ui.duration.value);
    const t0 = performance.now();
    const { frames, total, skipped } =
      ui.source.value === "video" ? await burstFromVideo(stream, det, seconds, entry.text) : await burstLive(seconds, entry.text);
    const how =
      ui.source.value === "video"
        ? `${skipped} saltados, extracción ${((performance.now() - t0) / 1000 - seconds).toFixed(0)} s. El video ya se descartó.`
        : `${(frames.length / seconds).toFixed(1)} fps.`;
    pending = splitBurst(frames).map((f) => ({ entry: entry.id, round: Number(ui.round.value), frames: f }));
    const durations = pending.map((p) => (p.frames.at(-1)!.t / 1000).toFixed(1)).join(", ");
    const seen = frames.filter((f) => f.lm).length;
    setStatus(
      ui.burstStatus,
      `${entry.text}: ${pending.length} repeticiones${durations ? ` (${durations} s)` : ""}. Mano vista en ${seen} de ${total} cuadros, ${how}`,
      pending.length >= 5 ? "ok" : "bad",
    );
    ui.burstActions.hidden = pending.length === 0;
  } catch (err) {
    setStatus(ui.burstStatus, `Error: ${(err as Error).message}`, "bad");
    console.error(err);
  } finally {
    ui.countdown.hidden = true;
    liveBurst = null;
    ui.record.disabled = false;
  }
});

interface Burst {
  frames: HandFrame[];
  total: number;
  skipped: number;
}

let liveBurst: HandFrame[] | null = null;

/** Graba la ráfaga analizando cada cuadro en vivo (a los fps que dé el equipo). */
async function burstLive(seconds: number, text: string): Promise<Burst> {
  liveBurst = [];
  const end = performance.now() + seconds * 1000;
  while (performance.now() < end) {
    ui.countdown.textContent = String(Math.ceil((end - performance.now()) / 1000));
    setStatus(ui.burstStatus, `Grabando ${text}... repite la seña y baja la mano entre una y otra.`);
    await new Promise((r) => setTimeout(r, 250));
  }
  const frames = liveBurst;
  liveBurst = null;
  ui.countdown.hidden = true;
  const t0 = frames[0]?.t ?? 0;
  return { frames: frames.map((f) => ({ t: f.t - t0, lm: f.lm })), total: frames.length, skipped: 0 };
}

/** Graba video sin analizar y después lo recorre cuadro por cuadro (AD-02). */
async function burstFromVideo(stream: MediaStream, det: Detector, seconds: number, text: string): Promise<Burst> {
  paused = true; // sin análisis en vivo mientras se graba y se extrae
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  try {
    const blob = await recordVideo(stream, seconds * 1000, (left) => {
      ui.countdown.textContent = String(Math.ceil(left / 1000));
      setStatus(ui.burstStatus, `Grabando ${text}... repite la seña y baja la mano entre una y otra.`);
    });
    ui.countdown.hidden = true;
    const frames: HandFrame[] = [];
    const t0 = performance.now();
    const res = await forEachFrame(
      blob,
      (v, ms) => frames.push(toFrame(det.detect(v, t0 + ms), ms)),
      (s) => setStatus(ui.burstStatus, `Extrayendo la mano del video... ${s.toFixed(1)} de ${seconds} s (no cambies de pestaña)`),
    );
    return { frames, total: res.frames, skipped: res.skipped };
  } finally {
    paused = false;
  }
}

ui.keep.addEventListener("click", async () => {
  ds.segments.push(...pending);
  const kept = pending.length;
  pending = [];
  ui.burstActions.hidden = true;
  await saveDataset();
  // Siguiente entrada con menos de 10 repeticiones en esta ronda.
  const c = counts(ds);
  const r = ui.round.value === "2" ? 1 : 0;
  const next = ENTRIES.find((e) => (c.get(e.id)?.[r] ?? 0) < 10);
  if (next) select(next.id);
  setStatus(ui.burstStatus, `Guardadas ${kept} repeticiones.${next ? ` Sigue: ${next.text}.` : " ¡Ronda completa!"}`, "ok");
});

ui.discard.addEventListener("click", () => {
  pending = [];
  ui.burstActions.hidden = true;
  setStatus(ui.burstStatus, "Descartada.");
});

// ------------------------------------------------------------ entrenar

ui.train.addEventListener("click", async () => {
  ui.train.disabled = true;
  let phase = 1;
  let lastEpoch = 0;
  try {
    const result = await trainAndEvaluate(ds, {
      train: {
        onEpoch: async (epoch, loss) => {
          if (epoch < lastEpoch) phase = 2;
          lastEpoch = epoch;
          const what = phase === 1 ? "Entrenando para evaluar" : "Entrenando el modelo final con todo";
          setStatus(ui.trainStatus, `${what}: época ${epoch} · pérdida ${loss.toFixed(3)} (deja la pestaña abierta)`);
          await pause();
        },
      },
    });
    model = result.model;
    evaluation = result.evaluation;
    await setItem("model", model.toJSON());
    await setItem("evaluation", evaluation);
    const l = evaluation.byMode.deletreo;
    const n = evaluation.byMode.numero;
    setStatus(
      ui.trainStatus,
      `Listo. Letras ${l ? Math.round((100 * l.correct) / l.segments) : "–"} %, números ${n ? Math.round((100 * n.correct) / n.segments) : "–"} % (repeticiones no vistas). Detalle en el reporte.`,
      "ok",
    );
    ui.attempt.disabled = !running;
    renderReport();
  } catch (err) {
    setStatus(ui.trainStatus, `Error: ${(err as Error).message}`, "bad");
    console.error(err);
  } finally {
    ui.train.disabled = false;
  }
});

// ------------------------------------------------------------ intentos en vivo

let decoder: Decoder | null = null;
let attemptFrames: HandFrame[] = [];
let attemptStart = 0;
let lastHandAt = 0;
const END_AFTER_MS = 1500;

function attemptText(d: Decoder, mode: Mode): string {
  return mode === "numero" ? d.labels().join(" ") : d.text();
}

ui.attempt.addEventListener("click", () => {
  if (!model) return;
  const mode = ui.mode.value as Mode;
  const classify = classifier(model, mode);
  const times: number[] = [];
  decoder = new Decoder((x) => {
    const t0 = performance.now();
    const p = classify(x);
    times.push(performance.now() - t0);
    if (times.length > 60) times.shift();
    inferenceMs = times.reduce((a, b) => a + b, 0) / times.length;
    return p;
  });
  attemptFrames = [];
  attemptStart = performance.now();
  lastHandAt = attemptStart;
  ui.live.textContent = "";
  ui.attempt.disabled = true;
  ui.stopAttempt.disabled = false;
  setStatus(ui.attemptStatus, "Adelante: deletrea o seña el número. Baja la mano 1.5 s para terminar.");
});

ui.stopAttempt.addEventListener("click", () => void finishAttempt());

function feedDecoder(frame: HandFrame) {
  if (!decoder) return;
  attemptFrames.push({ t: frame.t - attemptStart, lm: frame.lm });
  decoder.push({ t: frame.t - attemptStart, lm: frame.lm });
  const mode = ui.mode.value as Mode;
  ui.live.textContent = attemptText(decoder, mode);
  if (frame.lm) lastHandAt = frame.t;
  else if (decoder.tokens.length > 0 && frame.t - lastHandAt > END_AFTER_MS) void finishAttempt();
}

async function finishAttempt() {
  const d = decoder;
  if (!d) return;
  decoder = null;
  ui.attempt.disabled = false;
  ui.stopAttempt.disabled = true;
  const mode = ui.mode.value as Mode;
  const frames = attemptFrames;
  const seen = frames.length;
  const dur = seen > 1 ? (frames.at(-1)!.t - frames[0].t) / 1000 : 0;
  const attempt = {
    at: new Date().toISOString(),
    mode,
    expected: ui.expected.value.trim(),
    recognized: attemptText(d, mode),
    fps: dur > 0 ? (seen - 1) / dur : 0,
    letterLatencyMs: d.tokens.map((t) => t.latencyMs),
    frames,
  };
  ds.attempts.push(attempt);
  await saveDataset();
  const ok = attemptCorrect(attempt);
  const extra = mode === "numero" ? (() => {
    const n = d.number();
    return n.ok ? ` = ${n.value} (${n.form})` : ` (${n.reason})`;
  })() : "";
  const v = model ? checkAttempt(model, attempt) : null;
  const check = v ? ` Verificación contra lo esperado: ${describeVerification(v)}.` : "";
  setStatus(
    ui.attemptStatus,
    `Reconocido: "${attempt.recognized}"${extra}. ${attempt.expected ? (ok ? "✅ Correcto." : `❌ Se esperaba "${attempt.expected}".`) : ""}${check}`,
    ok || v?.ok ? "ok" : "bad",
  );
}

// ------------------------------------------------------------ exportar, importar, borrar

ui.exportBtn.addEventListener("click", async () => {
  const bytes = await writeDataset(ds);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/gzip" }));
  a.download = `pc06-${new Date().toISOString().slice(0, 10)}.pc06.json.gz`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  setStatus(ui.dataStatus, `Exportado: ${(bytes.byteLength / 1024).toFixed(0)} KB (solo puntos de la mano, sin imagen).`, "ok");
});

ui.importInput.addEventListener("change", async () => {
  const file = ui.importInput.files?.[0];
  if (!file) return;
  try {
    ds = await readDataset(new Uint8Array(await file.arrayBuffer()));
    ui.hand.value = ds.dominant;
    await saveDataset();
    setStatus(ui.dataStatus, `Importado: ${ds.segments.length} repeticiones y ${ds.attempts.length} intentos.`, "ok");
  } catch (err) {
    setStatus(ui.dataStatus, `Error: ${(err as Error).message}`, "bad");
  }
});

let clearArmed = false;
ui.clear.addEventListener("click", async () => {
  if (!clearArmed) {
    clearArmed = true;
    ui.clear.textContent = "¿Seguro? Pulsa otra vez";
    setTimeout(() => {
      clearArmed = false;
      ui.clear.textContent = "Borrar todo";
    }, 4000);
    return;
  }
  ds = emptyDataset(ui.hand.value as "left" | "right");
  model = null;
  evaluation = null;
  await Promise.all([removeItem("dataset"), removeItem("model"), removeItem("evaluation")]);
  await saveDataset();
  setStatus(ui.dataStatus, "Se borraron los datos y el modelo de este navegador.");
});

select(selected);
void loadSaved();
