/**
 * PC-01 · Página de prueba: cámara → MediaPipe Holistic → dibujo, medición y toma.
 * Código desechable (INV-PC-1); la versión de la app será packages/capture.
 */
import { DrawingUtils, HolisticLandmarker, type NormalizedLandmark } from "@mediapipe/tasks-vision";
import { createEngine, type Engine } from "./engines.ts";
import { extractFromVideo, recordVideo } from "./offline.ts";
import {
  buildReport,
  browserName,
  MODE_LABEL,
  type Delegate,
  type Environment,
  type Light,
  type Mode,
  type Run,
  type TakeResult,
} from "./report.ts";
import { Meter } from "./stats.ts";
import { detections, saveTake, TakeRecorder, takeMeta, type HolisticLike } from "./take.ts";
import { MEDIAPIPE_VERSION } from "./version.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const video = $<HTMLVideoElement>("video");
const canvas = $<HTMLCanvasElement>("overlay");
const ctx = canvas.getContext("2d")!;
const draw = new DrawingUtils(ctx);
const ui = {
  mode: $<HTMLSelectElement>("mode"),
  delegate: $<HTMLSelectElement>("delegate"),
  resolution: $<HTMLSelectElement>("resolution"),
  drawToggle: $<HTMLInputElement>("draw"),
  start: $<HTMLButtonElement>("start"),
  status: $("status"),
  fps: $("fps"),
  camfps: $("camfps"),
  latency: $("latency"),
  points: $("points"),
  shapes: $("shapes"),
  detected: $("detected"),
  active: $("active"),
  realres: $("realres"),
  light: $<HTMLSelectElement>("light"),
  measure: $<HTMLButtonElement>("measure"),
  measureStatus: $("measureStatus"),
  hand: $<HTMLSelectElement>("hand"),
  duration: $<HTMLSelectElement>("duration"),
  source: $<HTMLSelectElement>("source"),
  record: $<HTMLButtonElement>("record"),
  takeStatus: $("takeStatus"),
  download: $<HTMLAnchorElement>("download"),
  countdown: $("countdown"),
  laptop: $<HTMLInputElement>("laptop"),
  copy: $<HTMLButtonElement>("copy"),
  clear: $<HTMLButtonElement>("clear"),
  report: $("report"),
};

const COLORS = { pose: "#22c55e", face: "#e5e7eb", left: "#3b82f6", right: "#f97316" };
const RUNS_KEY = "pc01-runs";
const TAKES_KEY = "pc01-takes";
const LAPTOP_KEY = "pc01-laptop";

let engine: Engine | null = null;
let paused = false; // sin análisis en vivo mientras se graba o se extrae un video
let stream: MediaStream | null = null;
let running = false;
let lastPresented = 0;
let liveMeter = new Meter();
let measuring: Meter | null = null;
let recorder: TakeRecorder | null = null;
let recordUntil = 0;

function setStatus(el: HTMLElement, text: string, kind: "" | "ok" | "bad" = "") {
  el.textContent = text;
  el.className = `status ${kind}`;
}

// ------------------------------------------------------------ equipo y reporte

function gpuName(): string {
  const gl = document.createElement("canvas").getContext("webgl2") ?? document.createElement("canvas").getContext("webgl");
  if (!gl) return "sin WebGL";
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  return String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
}

function environment(): Environment {
  const nav = navigator as Navigator & { deviceMemory?: number; userAgentData?: { platform?: string } };
  return {
    browser: browserName(navigator.userAgent),
    os: nav.userAgentData?.platform || navigator.platform,
    cpuThreads: navigator.hardwareConcurrency,
    memoryGb: nav.deviceMemory ?? null,
    gpu: gpuName(),
    mediapipe: MEDIAPIPE_VERSION,
  };
}

const env = environment();

function load<T>(key: string): T[] {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "[]") as T[];
  } catch {
    return [];
  }
}

function append<T>(key: string, item: T) {
  localStorage.setItem(key, JSON.stringify([...load<T>(key), item]));
}

function renderReport() {
  ui.report.textContent = buildReport(env, load<Run>(RUNS_KEY), ui.laptop.value.trim(), load<TakeResult>(TAKES_KEY));
}

ui.laptop.value = localStorage.getItem(LAPTOP_KEY) ?? "";
ui.laptop.addEventListener("input", () => {
  localStorage.setItem(LAPTOP_KEY, ui.laptop.value);
  renderReport();
});
ui.copy.addEventListener("click", async () => {
  renderReport();
  await navigator.clipboard.writeText(ui.report.textContent ?? "");
  ui.copy.textContent = "¡Copiado!";
  setTimeout(() => (ui.copy.textContent = "Copiar reporte"), 1500);
});
ui.clear.addEventListener("click", () => {
  localStorage.removeItem(RUNS_KEY);
  localStorage.removeItem(TAKES_KEY);
  renderReport();
});
renderReport();

// ------------------------------------------------------------ modelo

async function loadEngine(mode: Mode, wanted: Delegate): Promise<void> {
  engine?.close();
  engine = null;
  engine = await createEngine(mode, wanted);
  const d = engine.delegate;
  ui.active.textContent = `${MODE_LABEL[mode]} · ${d === wanted ? d : `${d} (la GPU falló)`}`;
}

// ------------------------------------------------------------ cámara

async function startCamera(): Promise<void> {
  const [width, height] = ui.resolution.value.split("x").map(Number);
  stream?.getTracks().forEach((t) => t.stop());
  stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { width: { ideal: width }, height: { ideal: height }, frameRate: { ideal: 30 } },
  });
  video.srcObject = stream;
  await video.play();
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const settings = stream.getVideoTracks()[0].getSettings();
  ui.realres.textContent = `${video.videoWidth} × ${video.videoHeight} a ${settings.frameRate ?? "?"} fps`;
}

ui.start.addEventListener("click", async () => {
  ui.start.disabled = true;
  running = false;
  try {
    setStatus(ui.status, "Cargando modelo (la primera vez tarda unos segundos)...");
    await loadEngine(ui.mode.value as Mode, ui.delegate.value as Delegate);
    setStatus(ui.status, "Pidiendo permiso para la cámara...");
    await startCamera();
    liveMeter = new Meter();
    lastPresented = 0;
    running = true;
    scheduleFrame();
    setStatus(ui.status, "Listo. Ponte de frente, con cabeza, hombros y manos a la vista.", "ok");
    ui.measure.disabled = false;
    ui.record.disabled = false;
    ui.start.textContent = "Reiniciar con estas opciones";
  } catch (err) {
    setStatus(ui.status, `Error: ${(err as Error).message}`, "bad");
    console.error(err);
  } finally {
    ui.start.disabled = false;
  }
});

// ------------------------------------------------------------ bucle por cuadro

const hasRvfc = "requestVideoFrameCallback" in HTMLVideoElement.prototype;

function scheduleFrame() {
  if (hasRvfc) video.requestVideoFrameCallback((now, meta) => onFrame(now, meta.presentedFrames));
  else requestAnimationFrame((now) => onFrame(now, 0));
}

let lastVideoTime = -1;

function onFrame(now: number, presentedFrames: number) {
  if (!running || !engine) return;
  if (paused) return scheduleFrame();
  // Sin requestVideoFrameCallback, se salta el cuadro si la cámara no trajo uno nuevo.
  if (!hasRvfc && video.currentTime === lastVideoTime) return scheduleFrame();
  lastVideoTime = video.currentTime;
  const camFrames = lastPresented === 0 || presentedFrames === 0 ? 1 : presentedFrames - lastPresented;
  lastPresented = presentedFrames;

  const t0 = performance.now();
  const result = engine.detect(video, now);
  const latency = performance.now() - t0;
  const det = detections(result);

  liveMeter.addFrame(now, latency, det, camFrames);
  if (measuring) {
    measuring.addFrame(now, latency, det, camFrames);
    updateMeasure();
  }
  if (recorder) updateRecording(result, now, camFrames);
  if (ui.drawToggle.checked) drawResult(result);
  else ctx.clearRect(0, 0, canvas.width, canvas.height);
  updateLive(det);
  scheduleFrame();
}

// Todos los motores devuelven landmarks de MediaPipe; HolisticLike solo los describe de forma mínima.
const lms = (points: HolisticLike["poseLandmarks"][number] | undefined) => points as NormalizedLandmark[] | undefined;

function drawResult(r: HolisticLike) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const face = lms(r.faceLandmarks[0]);
  if (face) draw.drawConnectors(face, HolisticLandmarker.FACE_LANDMARKS_CONTOURS, { color: COLORS.face, lineWidth: 1 });
  const pose = lms(r.poseLandmarks[0]);
  if (pose) {
    draw.drawConnectors(pose, HolisticLandmarker.POSE_CONNECTIONS, { color: COLORS.pose, lineWidth: 3 });
    draw.drawLandmarks(pose, { color: COLORS.pose, radius: 3 });
  }
  for (const [hand, color] of [
    [lms(r.leftHandLandmarks[0]), COLORS.left],
    [lms(r.rightHandLandmarks[0]), COLORS.right],
  ] as const) {
    if (!hand) continue;
    draw.drawConnectors(hand, HolisticLandmarker.HAND_CONNECTIONS, { color, lineWidth: 3 });
    draw.drawLandmarks(hand, { color, radius: 3 });
  }
}

let lastUiUpdate = 0;

function updateLive(det: ReturnType<typeof detections>) {
  const now = performance.now();
  if (now - lastUiUpdate < 250) return; // 4 veces por segundo basta y no estorba
  lastUiUpdate = now;
  const s = liveMeter.summary();
  const fps = liveMeter.liveFps();
  ui.fps.textContent = fps.toFixed(1);
  ui.fps.style.color = fps >= 20 ? "#16a34a" : "#dc2626";
  ui.camfps.textContent = s.cameraFps.toFixed(1);
  ui.latency.textContent = `${liveMeter.recentLatency().toFixed(1)} ms`;
  ui.points.textContent = `${det.points} de 553`;
  ui.shapes.textContent = `${det.blendshapes} de 52`;
  const mark = (on: boolean, name: string) => `${on ? "✅" : "⬜"} ${name}`;
  ui.detected.textContent = [
    mark(det.pose, "cuerpo"),
    mark(det.face, "rostro"),
    mark(det.leftHand, "mano izq"),
    mark(det.rightHand, "mano der"),
  ].join("  ");
}

// ------------------------------------------------------------ medición de 60 s

const MEASURE_MS = 60_000;

ui.measure.addEventListener("click", () => {
  measuring = new Meter();
  ui.measure.disabled = true;
  ui.record.disabled = true;
  setStatus(ui.measureStatus, "Midiendo... muévete con naturalidad, como si señaras.");
});

let lastSecondsLeft = 0;

function updateMeasure() {
  if (!measuring) return;
  const left = Math.ceil((MEASURE_MS - measuring.elapsedMs) / 1000);
  if (left > 0) {
    if (left !== lastSecondsLeft) setStatus(ui.measureStatus, `Midiendo... faltan ${left} s`);
    lastSecondsLeft = left;
    return;
  }
  const summary = measuring.summary();
  measuring = null;
  const run: Run = {
    at: new Date().toISOString(),
    browser: env.browser,
    mode: engine?.mode ?? "holistic",
    delegate: ui.delegate.value as Delegate,
    activeDelegate: engine?.delegate ?? "CPU",
    light: ui.light.value as Light,
    resolution: `${video.videoWidth}×${video.videoHeight}`,
    summary,
  };
  append(RUNS_KEY, run);
  renderReport();
  const ok = summary.fpsMean >= 20;
  setStatus(
    ui.measureStatus,
    `Listo: ${summary.fpsMean.toFixed(1)} fps de media (peor 5 %: ${summary.fpsP5.toFixed(1)}). ${ok ? "Pasa la meta de 20 fps." : "No llega a 20 fps."} Se agregó al reporte.`,
    ok ? "ok" : "bad",
  );
  ui.measure.disabled = false;
  ui.record.disabled = false;
}

// ------------------------------------------------------------ toma

ui.record.addEventListener("click", async () => {
  ui.record.disabled = true;
  ui.measure.disabled = true;
  ui.download.hidden = true;
  ui.countdown.hidden = false;
  for (const n of [3, 2, 1]) {
    ui.countdown.textContent = String(n);
    await new Promise((r) => setTimeout(r, 1000));
  }
  ui.countdown.textContent = "●";
  const seconds = Number(ui.duration.value);
  if (ui.source.value === "video") {
    void recordThenExtract(seconds);
    return;
  }
  recorder = new TakeRecorder();
  liveCameraFrames = 0;
  recordUntil = performance.now() + seconds * 1000;
  setStatus(ui.takeStatus, "Grabando y analizando en vivo...");
});

let liveCameraFrames = 0;

function updateRecording(r: HolisticLike, now: number, camFrames: number) {
  if (!recorder) return;
  if (now < recordUntil && recorder.push(r, now)) {
    liveCameraFrames += camFrames;
    return;
  }
  const rec = recorder;
  recorder = null;
  ui.countdown.hidden = true;
  void finishTake(rec, { source: "en vivo", seconds: Number(ui.duration.value), videoFrames: liveCameraFrames, extractS: 0 });
}

async function recordThenExtract(seconds: number) {
  if (!stream || !engine) return;
  paused = true;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  try {
    setStatus(ui.takeStatus, "Grabando video (sin analizar todavía)...");
    const blob = await recordVideo(stream, seconds * 1000);
    ui.countdown.hidden = true;
    setStatus(ui.takeStatus, "Extrayendo landmarks del video... (no cambies de pestaña)");
    const ex = await extractFromVideo(blob, engine, (s) =>
      setStatus(ui.takeStatus, `Extrayendo landmarks del video... ${s.toFixed(1)} de ${seconds} s (no cambies de pestaña)`),
    );
    await finishTake(ex.recorder, {
      source: "video",
      seconds,
      videoFrames: ex.videoFrames,
      extractS: ex.extractMs / 1000,
      dropped: ex.dropped,
    });
  } catch (err) {
    setStatus(ui.takeStatus, `Error: ${(err as Error).message}`, "bad");
    console.error(err);
    ui.record.disabled = false;
    ui.measure.disabled = false;
  } finally {
    ui.countdown.hidden = true;
    paused = false;
  }
}

interface TakeInfo {
  source: TakeResult["source"];
  seconds: number;
  videoFrames: number;
  extractS: number;
  dropped?: number;
}

async function finishTake(rec: TakeRecorder, info: TakeInfo) {
  setStatus(ui.takeStatus, "Codificando...");
  try {
    const raw = rec.toRawTake();
    const ts = raw.timestampsMs;
    const fps = raw.frameCount > 1 ? ((raw.frameCount - 1) * 1000) / ts[raw.frameCount - 1] : 0;
    const capturedAt = new Date().toISOString();
    const sampleId = `pc01-${capturedAt.replaceAll(/[:.]/g, "-")}`;
    const extractor = `mediapipe-${engine?.mode ?? "holistic"}-tasks-vision`;
    const meta = takeMeta(raw, { sampleId, capturedAt, fps, dominantHand: ui.hand.value as "left" | "right", extractor });
    const saved = await saveTake(raw, meta);
    const blob = new Blob([saved.bytes as BlobPart], { type: "application/gzip" });
    if (ui.download.href) URL.revokeObjectURL(ui.download.href);
    ui.download.href = URL.createObjectURL(blob);
    ui.download.download = `${sampleId}.lsm.json.gz`;
    ui.download.textContent = `Descargar ${sampleId}.lsm.json.gz`;
    ui.download.hidden = false;
    append<TakeResult>(TAKES_KEY, {
      at: capturedAt,
      browser: env.browser,
      mode: engine?.mode ?? "holistic",
      delegate: engine?.delegate ?? "CPU",
      source: info.source,
      seconds: info.seconds,
      frames: raw.frameCount,
      videoFrames: info.videoFrames,
      extractS: info.extractS,
      sizeKb: saved.sizeKb,
      maxError: saved.maxCoordError,
    });
    renderReport();
    const q = meta.quality;
    const extra = info.source === "video" ? ` · extracción ${info.extractS.toFixed(1)} s (${info.dropped ?? 0} cuadros saltados)` : "";
    setStatus(
      ui.takeStatus,
      `${raw.frameCount} cuadros (${fps.toFixed(1)} fps de landmarks)${extra} · ${saved.sizeKb.toFixed(0)} KB · error máx. ${saved.maxCoordError.toExponential(1)} · ` +
        `rostro ${pct(q.face_detected_ratio)}, mano izq ${pct(q.left_hand_detected_ratio)}, mano der ${pct(q.right_hand_detected_ratio)}`,
      saved.maxCoordError < 1e-4 ? "ok" : "bad",
    );
  } catch (err) {
    setStatus(ui.takeStatus, `Error al guardar: ${(err as Error).message}`, "bad");
    console.error(err);
  } finally {
    ui.record.disabled = false;
    ui.measure.disabled = false;
  }
}

const pct = (x: number) => `${Math.round(x * 100)} %`;
