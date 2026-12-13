/**
 * PC-06 · Reporte en Markdown para pegar en el hilo y en pc-06-resultado.md.
 */
import { counts, type Attempt, type Dataset } from "./dataset.ts";
import type { Evaluation, ModeResult, SequenceResult } from "./evaluate.ts";
import { parseNumber } from "./numbers.ts";
import { ENTRIES, spell } from "./vocab.ts";
import { describeVerification, type Verification } from "./verify.ts";

export interface Environment {
  browser: string;
  gpu: string;
  delegate: string;
  liveFps: number | null;
  inferenceMs: number | null;
}

const pct = (a: number, b: number) => (b === 0 ? "–" : `${Math.round((100 * a) / b)} %`);
const fmt = (x: number, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : "–");

/** ¿El intento es correcto? Deletreo: mismas letras. Número: mismo valor, se haya señado como se haya señado. */
export function attemptCorrect(a: Pick<Attempt, "mode" | "expected" | "recognized">): boolean {
  if (a.mode === "deletreo") return spell(a.recognized).join("") === spell(a.expected).join("");
  const parsed = parseNumber(a.recognized.split(/\s+/).filter(Boolean));
  return parsed.ok && parsed.value === Number(a.expected);
}

function datasetSection(ds: Dataset): string[] {
  const c = counts(ds);
  const kinds = { letra: [0, 0, 0], doble: [0, 0, 0], numero: [0, 0, 0] };
  for (const e of ENTRIES) {
    const [r1, r2] = c.get(e.id) ?? [0, 0];
    const k = kinds[e.kind];
    k[0] += r1;
    k[1] += r2;
    if (r1 + r2 > 0) k[2]++;
  }
  const missing = ENTRIES.filter((e) => !c.has(e.id)).map((e) => e.text);
  return [
    "### Datos",
    "",
    "| Tipo | Entradas grabadas | Repeticiones ronda 1 | Ronda 2 |",
    "|---|---|---|---|",
    `| Letras | ${kinds.letra[2]} de 27 | ${kinds.letra[0]} | ${kinds.letra[1]} |`,
    `| Letras dobles | ${kinds.doble[2]} de 8 | ${kinds.doble[0]} | ${kinds.doble[1]} |`,
    `| Números | ${kinds.numero[2]} de 28 | ${kinds.numero[0]} | ${kinds.numero[1]} |`,
    "",
    missing.length > 0 ? `Faltan: ${missing.join(", ")}.` : "Están todas las entradas.",
    "",
  ];
}

/** Matriz de confusión reducida a las clases que tienen algún error (la completa es de 27 × 27). */
export function compactMatrix(r: ModeResult): string[] {
  const { labels, counts: m } = r.matrix;
  const involved = labels.filter((l, i) => labels.some((_, j) => i !== j && (m[i][j] > 0 || m[j][i] > 0)));
  if (involved.length === 0) return ["Sin confusiones."];
  const idx = involved.map((l) => labels.indexOf(l));
  return [
    `| verdad \\ dijo | ${involved.join(" | ")} |`,
    `|---|${involved.map(() => "---").join("|")}|`,
    ...idx.map((i) => `| **${labels[i]}** | ${idx.map((j) => (m[i][j] === 0 ? "·" : String(m[i][j]))).join(" | ")} |`),
  ];
}

function modeSection(title: string, r: ModeResult | undefined): string[] {
  if (!r) return [];
  const perClass = Object.entries(r.perClass)
    .map(([label, v]) => `${label} ${v.correct}/${v.n}`)
    .join(" · ");
  return [
    `#### ${title}: ${pct(r.correct, r.segments)} (${r.correct} de ${r.segments} repeticiones)`,
    "",
    `Por clase: ${perClass}`,
    "",
    "Confusiones más frecuentes: " +
      (r.confusions.length === 0
        ? "ninguna."
        : r.confusions
            .slice(0, 8)
            .map((c) => `${c.truth} → ${c.predicted} (${c.count})`)
            .join(", ") + "."),
    "",
    ...compactMatrix(r),
    "",
  ];
}

function seqLine(name: string, s: SequenceResult): string {
  const errs = s.errors
    .slice(0, 6)
    .map((e) => `${e.entry} → "${e.got}"`)
    .join(", ");
  return `| ${name} | ${s.exact} de ${s.segments} (${pct(s.exact, s.segments)}) | ${errs || "–"} |`;
}

function evaluationSection(e: Evaluation): string[] {
  const l = e.lateral;
  const p = (v: number[], q: number) => (v.length === 0 ? "–" : fmt([...v].sort((a, b) => a - b)[Math.round((q / 100) * (v.length - 1))], 2));
  return [
    "### Exactitud con repeticiones que el modelo no vio",
    "",
    `Cómo: ${e.how}. Entrenó con ${e.trainSegments} repeticiones (${e.trainExamples} ventanas) en ${fmt(e.trainMs / 1000)} s; pérdida final ${fmt(e.finalLoss, 3)}. Evaluó con ${e.testSegments}.`,
    "",
    ...modeSection("Letras", e.byMode.deletreo),
    ...modeSection("Números", e.byMode.numero),
    "#### De punta a punta (el decodificador en vivo sobre la repetición completa)",
    "",
    "| Qué | Exactas | Errores (entrada → escribió) |",
    "|---|---|---|",
    seqLine("Letras", e.sequence.letras),
    seqLine("Letras dobles", e.sequence.dobles),
    seqLine("Números", e.sequence.numeros),
    "",
    ...(e.words
      ? [
          `Palabras armadas con repeticiones de prueba (${e.words.words}, nombres como SANDRA o XIMENA): ${e.words.exact} exactas (${pct(e.words.exact, e.words.words)}), ${pct(e.words.lettersOk, e.words.letters)} de las letras bien. ` +
            (e.words.examples.length > 0 ? `Errores: ${e.words.examples.map((x) => `${x.expected} → "${x.got}"`).join(", ")}.` : ""),
          "",
          `Verificando contra la palabra esperada (alineación forzada): ${e.words.verified} de ${e.words.words} palabras con todas las letras bien (${pct(e.words.verified, e.words.words)}), ${pct(e.words.unitsOk, e.words.letters)} de las letras bien. ` +
            `Si se esperaba otra letra (cambiada al azar), la dio por buena ${e.words.swappedAccepted} de ${e.words.swapped} veces.`,
          "",
        ]
      : []),
    `Arrastre lateral (palmas): letras sencillas p50 ${p(l.singles, 50)}, p95 ${p(l.singles, 95)}; dobles p5 ${p(l.doubles, 5)}, p50 ${p(l.doubles, 50)}. Umbral sugerido: ${l.suggested === null ? "–" : fmt(l.suggested, 2)}.`,
    "",
  ];
}

function attemptsSection(attempts: Attempt[], checks?: (Verification | null)[]): string[] {
  if (attempts.length === 0) return ["### Intentos en vivo", "", "Todavía no hay intentos.", ""];
  const rows = attempts.map((a, i) => {
    const lat = a.letterLatencyMs.length === 0 ? Number.NaN : a.letterLatencyMs.reduce((x, y) => x + y, 0) / a.letterLatencyMs.length;
    const v = checks ? ` ${describeVerification(checks[i] ?? null)} |` : "";
    return `| ${i + 1} | ${a.mode} | ${a.expected} | ${a.recognized || "(nada)"} | ${attemptCorrect(a) ? "✅" : "❌"} |${v} ${fmt(a.fps)} | ${fmt(lat, 0)} |`;
  });
  const summary = (["deletreo", "numero"] as const).map((m) => {
    const list = attempts.filter((a) => a.mode === m);
    const verified = checks ? `, verificados ${list.filter((a) => checks[attempts.indexOf(a)]?.ok).length}` : "";
    return `${m === "deletreo" ? "Deletreo" : "Números"}: ${list.filter(attemptCorrect).length} de ${list.length}${verified}`;
  });
  return [
    `### Intentos en vivo (${summary.join(" · ")}; meta: 8 de 10)`,
    "",
    checks
      ? "| # | Modo | Esperado | Reconocido | ¿Bien? | Verificación | fps | Latencia media por letra (ms) |"
      : "| # | Modo | Esperado | Reconocido | ¿Bien? | fps | Latencia media por letra (ms) |",
    checks ? "|---|---|---|---|---|---|---|---|" : "|---|---|---|---|---|---|---|",
    ...rows,
    "",
    ...(checks ? ["Verificación: compara cada intento contra lo esperado con el modelo actual (alineación forzada), letra por letra.", ""] : []),
  ];
}

/** `checks`: verificación de cada intento contra lo esperado (verify.ts), si hay modelo. */
export function buildReport(env: Environment, ds: Dataset, evaluation: Evaluation | null, checks?: (Verification | null)[]): string {
  return [
    "## PC-06 · Reporte",
    "",
    `Navegador: ${env.browser} · GPU: ${env.gpu} · Detector de manos: ${env.delegate}` +
      (env.liveFps === null ? "" : ` · ${fmt(env.liveFps)} fps en vivo`) +
      (env.inferenceMs === null ? "" : ` · clasificador ${fmt(env.inferenceMs, 2)} ms por cuadro`),
    "",
    ...datasetSection(ds),
    ...(evaluation ? evaluationSection(evaluation) : ["### Exactitud", "", "Todavía no se entrena el modelo.", ""]),
    ...attemptsSection(ds.attempts, checks),
  ].join("\n");
}
