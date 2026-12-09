/**
 * PC-01 · Reporte en Markdown que SD copia y pega en el hilo:
 * datos del equipo + una fila por medición de 60 s.
 */
import type { Summary } from "./stats.ts";

export type Delegate = "GPU" | "CPU";
export type Light = "buena" | "baja";
export type Mode = "holistic" | "holistic-sin-blendshapes" | "separados";

export const MODE_LABEL: Record<Mode, string> = {
  holistic: "Holistic",
  "holistic-sin-blendshapes": "Holistic sin blendshapes",
  separados: "Separados (rostro c/3)",
};

export interface Environment {
  browser: string; // "Chrome 143", "Edge 143"
  os: string;
  cpuThreads: number;
  memoryGb: number | null;
  gpu: string; // renderer de WebGL
  mediapipe: string;
}

export interface Run {
  at: string; // ISO
  browser: string;
  mode?: Mode; // las mediciones anteriores a los modos eran Holistic
  delegate: Delegate; // el que se pidió
  activeDelegate: Delegate; // el que de verdad corrió (si GPU falla, CPU)
  light: Light;
  resolution: string; // "1280×720"
  summary: Summary;
}

/** Una toma grabada: en vivo o extrayendo los landmarks del video después. */
export interface TakeResult {
  at: string;
  browser: string;
  mode: Mode;
  delegate: Delegate;
  source: "en vivo" | "video";
  seconds: number; // duración de la toma
  frames: number; // cuadros con landmarks
  videoFrames: number; // cuadros que tenía el video (en vivo: los que dio la cámara)
  extractS: number; // segundos de extracción después de grabar (0 en vivo)
  sizeKb: number;
  maxError: number;
}

/** Nombre y versión del navegador a partir de userAgent (Edge se anuncia como Chrome + "Edg/"). */
export function browserName(userAgent: string): string {
  const pick = (re: RegExp) => re.exec(userAgent)?.[1]?.split(".")[0];
  const edge = pick(/Edg\/([\d.]+)/);
  if (edge) return `Edge ${edge}`;
  const opera = pick(/OPR\/([\d.]+)/);
  if (opera) return `Opera ${opera}`;
  const firefox = pick(/Firefox\/([\d.]+)/);
  if (firefox) return `Firefox ${firefox}`;
  const chrome = pick(/Chrome\/([\d.]+)/);
  if (chrome) return `Chrome ${chrome}`;
  const safari = pick(/Version\/([\d.]+).*Safari/);
  if (safari) return `Safari ${safari}`;
  return "Desconocido";
}

/** ¿Pasa la meta de AD-02 (20 fps de media)? */
export function meetsTarget(s: Summary, target = 20): boolean {
  return s.fpsMean >= target;
}

const f1 = (x: number) => x.toFixed(1);
const pct = (x: number) => `${Math.round(x * 100)} %`;

export function runRow(r: Run): string {
  const s = r.summary;
  const delegate = r.activeDelegate === r.delegate ? r.delegate : `${r.delegate}→${r.activeDelegate}`;
  return (
    `| ${r.browser} | ${MODE_LABEL[r.mode ?? "holistic"]} | ${delegate} | ${r.light} | ${r.resolution} | ${f1(s.durationS)} | ` +
    `**${f1(s.fpsMean)}** | ${f1(s.fpsP5)} | ${f1(s.cameraFps)} | ${f1(s.latencyMeanMs)} | ${f1(s.latencyP95Ms)} | ` +
    `${pct(s.poseRatio)} | ${pct(s.faceRatio)} | ${pct(s.leftHandRatio)} | ${pct(s.rightHandRatio)} | ` +
    `${s.maxPoints} | ${s.maxBlendshapes} | ${meetsTarget(s) ? "✅" : "❌"} |`
  );
}

export function takeRow(t: TakeResult): string {
  const fps = t.seconds > 0 ? t.frames / t.seconds : 0;
  return (
    `| ${t.browser} | ${MODE_LABEL[t.mode]} | ${t.delegate} | ${t.source} | ${f1(t.seconds)} | ${t.frames} de ${t.videoFrames} | ` +
    `**${f1(fps)}** | ${t.source === "video" ? f1(t.extractS) : "–"} | ${Math.round(t.sizeKb)} | ${t.maxError.toExponential(1)} |`
  );
}

export function buildReport(env: Environment, runs: readonly Run[], laptop = "", takes: readonly TakeResult[] = []): string {
  const lines = [
    "## PC-01 · Reporte de medición",
    "",
    `- Laptop: ${laptop || "(escribe aquí marca y modelo)"}`,
    `- Navegador: ${env.browser}`,
    `- Sistema: ${env.os}`,
    `- Hilos de CPU: ${env.cpuThreads}${env.memoryGb ? ` · Memoria aprox.: ${env.memoryGb} GB` : ""}`,
    `- GPU (WebGL): ${env.gpu}`,
    `- @mediapipe/tasks-vision: ${env.mediapipe}`,
    "",
  ];
  if (runs.length === 0) {
    lines.push("_Sin mediciones todavía._");
  } else {
    lines.push(
      "| Navegador | Modo | Delegado | Luz | Resolución | s | fps media | fps p5 | fps cámara | latencia ms | latencia p95 | pose | rostro | mano izq | mano der | puntos máx | blendshapes | ≥ 20 fps |",
      "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|",
      ...runs.map(runRow),
    );
  }
  if (takes.length > 0) {
    lines.push(
      "",
      "### Tomas",
      "",
      "| Navegador | Modo | Delegado | Origen | s | cuadros | fps de landmarks | extracción s | KB | error máx. |",
      "|---|---|---|---|---|---|---|---|---|---|",
      ...takes.map(takeRow),
    );
  }
  return lines.join("\n");
}
