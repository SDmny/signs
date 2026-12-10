/** PC-04 · Cuentas y reporte en Markdown para pegar en `pc-04-resultado.md`. */
import type { Grade, LayerName } from "./dtw.ts";
import type { Backend, Timings } from "./model.ts";

export interface Attempt {
  at: string;
  backend: Backend;
  expected: string | null;
  predicted: string;
  prob: number;
  accepted: boolean;
  grades: Record<LayerName, Grade> | null;
  browsOk: boolean | null;
  messages: string[];
  timings: Timings;
  frames: number;
  durationMs: number;
  fps: number;
}

export interface ParityRun {
  backend: Backend;
  takes: number;
  maxProbDiff: number;
  maxDistDiff: number;
  agree: number; // tomas donde la clase ganadora coincide con PyTorch
}

export interface LatencyRun {
  backend: Backend;
  runs: number;
  stats: Record<keyof Timings, { p50: number; p95: number }>;
}

export interface Environment {
  browser: string;
  gpu: string;
  threads: number;
  isolated: boolean;
}

export interface ModelInfo {
  source: "tuyo" | "sintético";
  version: string;
  takes: number;
  accuracyVal: number | string;
}

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export function summarize(list: Timings[]): LatencyRun["stats"] {
  const keys: Array<keyof Timings> = ["features", "inference", "dtw", "total"];
  const out = {} as LatencyRun["stats"];
  for (const k of keys) {
    const v = list.map((t) => t[k]);
    out[k] = { p50: percentile(v, 50), p95: percentile(v, 95) };
  }
  return out;
}

export function tally(attempts: Attempt[]): { total: number; recognized: number; byEntry: Record<string, { total: number; recognized: number }> } {
  const byEntry: Record<string, { total: number; recognized: number }> = {};
  let recognized = 0;
  for (const a of attempts) {
    const key = a.expected ?? "libre";
    byEntry[key] ??= { total: 0, recognized: 0 };
    byEntry[key].total++;
    if (a.accepted) {
      byEntry[key].recognized++;
      recognized++;
    }
  }
  return { total: attempts.length, recognized, byEntry };
}

const ms = (x: number) => (Number.isFinite(x) ? `${x.toFixed(1)} ms` : "–");
const sci = (x: number) => (Number.isFinite(x) ? x.toExponential(1) : "–");
const GRADE_ICON: Record<Grade, string> = { verde: "🟢", amarillo: "🟡", rojo: "🔴" };

export function gradesText(g: Attempt["grades"]): string {
  if (!g) return "–";
  return (Object.entries(g) as Array<[LayerName, Grade]>).map(([k, v]) => `${k} ${GRADE_ICON[v]}`).join(" · ");
}

export function buildReport(
  env: Environment,
  model: ModelInfo | null,
  parity: ParityRun[],
  latency: LatencyRun[],
  attempts: Attempt[],
  glosses: Record<string, string>,
): string {
  const lines: string[] = ["## Reporte de PC-04", ""];
  lines.push(`- Navegador: ${env.browser} · GPU: ${env.gpu} · ${env.threads} hilos · aislado (hilos WASM): ${env.isolated ? "sí" : "no"}`);
  if (model) {
    lines.push(`- Modelo: ${model.source} (${model.version}), ${model.takes} tomas, exactitud de validación ${model.accuracyVal}`);
  }
  lines.push("", "### Paridad", "", "| Backend | Tomas | Máx. Δ probabilidad | Máx. Δ distancia DTW | Misma clase |", "|---|---|---|---|---|");
  for (const p of parity) {
    lines.push(`| ${p.backend} | ${p.takes} | ${sci(p.maxProbDiff)} | ${sci(p.maxDistDiff)} | ${p.agree}/${p.takes} |`);
  }
  lines.push("", "### Latencia (rasgos + clasificación + DTW, sin contar los 0.5 s de pose neutra)", "");
  lines.push("| Backend | Corridas | Rasgos p50 | ONNX p50 | DTW p50 | Total p50 | Total p95 |", "|---|---|---|---|---|---|---|");
  for (const l of latency) {
    const s = l.stats;
    lines.push(`| ${l.backend} | ${l.runs} | ${ms(s.features.p50)} | ${ms(s.inference.p50)} | ${ms(s.dtw.p50)} | ${ms(s.total.p50)} | ${ms(s.total.p95)} |`);
  }
  const t = tally(attempts);
  lines.push("", `### Intentos en vivo: ${t.recognized} de ${t.total} reconocidos`, "");
  for (const [k, v] of Object.entries(t.byEntry)) lines.push(`- ${glosses[k] ?? k}: ${v.recognized} de ${v.total}`);
  if (attempts.length > 0) {
    lines.push("", "| # | Esperada | Reconocida | Prob. | OK | Capas | Cejas | Total | fps |", "|---|---|---|---|---|---|---|---|---|");
    attempts.forEach((a, i) => {
      const brows = a.browsOk === null ? "–" : a.browsOk ? "bien" : "faltan";
      lines.push(
        `| ${i + 1} | ${a.expected ? glosses[a.expected] ?? a.expected : "libre"} | ${glosses[a.predicted] ?? a.predicted} | ${a.prob.toFixed(2)} | ${a.accepted ? "sí" : "no"} | ${gradesText(a.grades)} | ${brows} | ${ms(a.timings.total)} | ${a.fps.toFixed(1)} |`,
      );
    });
  }
  return lines.join("\n");
}
