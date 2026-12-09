/**
 * PC-01 · Página de prueba: cámara → MediaPipe Holistic → dibujo, medición y toma.
 * Código desechable (INV-PC-1); la versión de la app será packages/capture.
 */
import {
  DrawingUtils,
  FilesetResolver,
  HolisticLandmarker,
  type HolisticLandmarkerResult,
} from "@mediapipe/tasks-vision";
import { buildReport, browserName, type Delegate, type Environment, type Light, type Run } from "./report.ts";
import { Meter } from "./stats.ts";
import { detections, saveTake, TakeRecorder, takeMeta, type HolisticLike } from "./take.ts";
import { MEDIAPIPE_VERSION } from "./version.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const video = $<HTMLVideoElement>("video");
const canvas = $<HTMLCanvasElement>("overlay");
const ctx = canvas.getContext("2d")!;
const draw = new DrawingUtils(ctx);
const ui = {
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
const LAPTOP_KEY = "pc01-laptop";

let landmarker: HolisticLandmarker | null = null;
let activeDelegate: Delegate = "GPU";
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

function loadRuns(): Run[] {
  try {
    return JSON.parse(localStorage.getItem(RUNS_KEY) ?? "[]") as Run[];
  } catch {
    return [];
  }
}

function renderReport() {
  ui.report.textContent = buildReport(env, loadRuns(), ui.laptop.value.trim());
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
  renderReport();
});
renderReport();

// ------------------------------------------------------------ modelo

async function createLandmarker(wanted: Delegate): Promise<void> {
  landmarker?.close();
  landmarker = null;
  const fileset = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
  const options = (delegate: Delegate) => ({
    baseOptions: { modelAssetPath: "/mediapipe/holistic_landmarker.task", delegate },
    runningMode: "VIDEO" as const,
    outputFaceBlendshapes: true,
  });
  try {
    landmarker = await HolisticLandmarker.createFromOptions(fileset, options(wanted));
    activeDelegate = wanted;
  } catch (err) {
    if (wanted === "CPU") throw err;
    console.warn("GPU no disponible, se usa CPU", err);
    landmarker = await HolisticLandmarker.createFromOptions(fileset, options("CPU"));
    activeDelegate = "CPU";
  }
  ui.active.textContent = activeDelegate === wanted ? activeDelegate : `${activeDelegate} (la GPU falló)`;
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
    await createLandmarker(ui.delegate.value as Delegate);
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
  if (!running || !landmarker) return;
  // Sin requestVideoFrameCallback, se salta el cuadro si la cámara no trajo uno nuevo.
  if (!hasRvfc && video.currentTime === lastVideoTime) return scheduleFrame();
  lastVideoTime = video.currentTime;
  const camFrames = lastPresented === 0 || presentedFrames === 0 ? 1 : presentedFrames - lastPresented;
  lastPresented = presentedFrames;

  const t0 = performance.now();
  const result = landmarker.detectForVideo(video, now);
  const latency = performance.now() - t0;
  const det = detections(result);

  liveMeter.addFrame(now, latency, det, camFrames);
  if (measuring) {
    measuring.addFrame(now, latency, det, camFrames);
    updateMeasure();
  }
  if (recorder) updateRecording(result, now);
  if (ui.drawToggle.checked) drawResult(result);
  else ctx.clearRect(0, 0, canvas.width, canvas.height);
  updateLive(det);
  scheduleFrame();
}

function drawResult(r: HolisticLandmarkerResult) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const face = r.faceLandmarks[0];
  if (face) draw.drawConnectors(face, HolisticLandmarker.FACE_LANDMARKS_CONTOURS, { color: COLORS.face, lineWidth: 1 });
  const pose = r.poseLandmarks[0];
  if (pose) {
    draw.drawConnectors(pose, HolisticLandmarker.POSE_CONNECTIONS, { color: COLORS.pose, lineWidth: 3 });
    draw.drawLandmarks(pose, { color: COLORS.pose, radius: 3 });
  }
  for (const [hand, color] of [
    [r.leftHandLandmarks[0], COLORS.left],
    [r.rightHandLandmarks[0], COLORS.right],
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
    delegate: ui.delegate.value as Delegate,
    activeDelegate,
    light: ui.light.value as Light,
    resolution: `${video.videoWidth}×${video.videoHeight}`,
    summary,
  };
  localStorage.setItem(RUNS_KEY, JSON.stringify([...loadRuns(), run]));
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
  recorder = new TakeRecorder();
  recordUntil = performance.now() + Number(ui.duration.value) * 1000;
  setStatus(ui.takeStatus, "Grabando...");
});

function updateRecording(r: HolisticLike, now: number) {
  if (!recorder) return;
  if (now < recordUntil && recorder.push(r, now)) return;
  const rec = recorder;
  recorder = null;
  ui.countdown.hidden = true;
  void finishTake(rec);
}

async function finishTake(rec: TakeRecorder) {
  setStatus(ui.takeStatus, "Codificando...");
  try {
    const raw = rec.toRawTake();
    const ts = raw.timestampsMs;
    const fps = raw.frameCount > 1 ? ((raw.frameCount - 1) * 1000) / ts[raw.frameCount - 1] : 0;
    const capturedAt = new Date().toISOString();
    const sampleId = `pc01-${capturedAt.replaceAll(/[:.]/g, "-")}`;
    const meta = takeMeta(raw, { sampleId, capturedAt, fps, dominantHand: ui.hand.value as "left" | "right" });
    const saved = await saveTake(raw, meta);
    const blob = new Blob([saved.bytes as BlobPart], { type: "application/gzip" });
    if (ui.download.href) URL.revokeObjectURL(ui.download.href);
    ui.download.href = URL.createObjectURL(blob);
    ui.download.download = `${sampleId}.lsm.json.gz`;
    ui.download.textContent = `Descargar ${sampleId}.lsm.json.gz`;
    ui.download.hidden = false;
    const q = meta.quality;
    setStatus(
      ui.takeStatus,
      `${raw.frameCount} cuadros (${fps.toFixed(1)} fps) · ${saved.sizeKb.toFixed(0)} KB · error máx. ${saved.maxCoordError.toExponential(1)} · ` +
        `codificada en ${saved.encodeMs.toFixed(0)} ms · rostro ${pct(q.face_detected_ratio)}, mano izq ${pct(q.left_hand_detected_ratio)}, mano der ${pct(q.right_hand_detected_ratio)}`,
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
