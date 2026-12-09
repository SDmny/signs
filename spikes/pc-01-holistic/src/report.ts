/**
 * PC-01 · Reporte en Markdown que SD copia y pega en el hilo:
 * datos del equipo + una fila por medición de 60 s.
 */
import type { Summary } from "./stats.ts";

export type Delegate = "GPU" | "CPU";
export type Light = "buena" | "baja";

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
  delegate: Delegate; // el que se pidió
  activeDelegate: Delegate; // el que de verdad corrió (si GPU falla, CPU)
  light: Light;
  resolution: string; // "1280×720"
  summary: Summary;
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
    `| ${r.browser} | ${delegate} | ${r.light} | ${r.resolution} | ${f1(s.durationS)} | ` +
    `**${f1(s.fpsMean)}** | ${f1(s.fpsP5)} | ${f1(s.cameraFps)} | ${f1(s.latencyMeanMs)} | ${f1(s.latencyP95Ms)} | ` +
    `${pct(s.poseRatio)} | ${pct(s.faceRatio)} | ${pct(s.leftHandRatio)} | ${pct(s.rightHandRatio)} | ` +
    `${s.maxPoints} | ${s.maxBlendshapes} | ${meetsTarget(s) ? "✅" : "❌"} |`
  );
}

export function buildReport(env: Environment, runs: readonly Run[], laptop = ""): string {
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
    return lines.join("\n");
  }
  lines.push(
    "| Navegador | Delegado | Luz | Resolución | s | fps media | fps p5 | fps cámara | latencia ms | latencia p95 | pose | rostro | mano izq | mano der | puntos máx | blendshapes | ≥ 20 fps |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|",
    ...runs.map(runRow),
  );
  return lines.join("\n");
}
