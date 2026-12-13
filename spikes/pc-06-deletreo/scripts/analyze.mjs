// PC-06 · Analiza un archivo exportado desde la página (.pc06.json.gz) sin navegador:
// entrena, evalúa con la ronda 2, vuelve a decodificar los intentos en vivo y
// imprime el reporte. Sirve para probar otros ajustes sin volver a grabar.
//
// Uso (el archivo va en spikes/pc-06-deletreo/data/, que no se sube a git):
//   npm run analyze -- pc06-2026-12-10.pc06.json.gz --ventana=600 --instantes=6 --sostener=300 --umbral-doble=1.2
import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_EXAMPLES, readDataset } from "../src/dataset.ts";
import { DEFAULT_DECODER } from "../src/decoder.ts";
import { classifier, trainAndEvaluate } from "../src/evaluate.ts";
import { decodeFrames } from "../src/decoder.ts";
import { attemptCorrect, buildReport } from "../src/report.ts";
import { verifyFrames } from "../src/verify.ts";
import { allowedClasses } from "../src/vocab.ts";

const dataDir = fileURLToPath(new URL("../data/", import.meta.url));
const args = process.argv.slice(2);
const name = args.find((a) => !a.startsWith("--"));
if (!name) {
  console.error("Uso: npm run analyze -- <archivo en data/> [--ventana=300] [--instantes=3] [--sostener=150] [--umbral-doble=0.8] [--epocas=25]");
  process.exit(1);
}
const flag = (key, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${key}=`));
  return hit ? Number(hit.split("=")[1]) : fallback;
};
const d = DEFAULT_DECODER;
const window = { windowMs: flag("ventana", d.window.windowMs), steps: flag("instantes", d.window.steps) };
const decoder = { ...d, window, holdMs: flag("sostener", d.holdMs), doubleThreshold: flag("umbral-doble", d.doubleThreshold) };

// Solo el nombre del archivo: siempre se lee dentro de data/.
const ds = await readDataset(new Uint8Array(await readFile(join(dataDir, basename(name)))));
const { evaluation, model } = await trainAndEvaluate(ds, {
  train: { epochs: flag("epocas", 25), onEpoch: (e) => process.stdout.write(e % 10 === 0 ? `época ${e}\n` : "") },
  examples: { ...DEFAULT_EXAMPLES, window },
  decoder,
});

// Volver a decodificar los intentos en vivo con el modelo y los ajustes de esta corrida.
const redecoded = ds.attempts.map((a) => {
  const d = decodeFrames(a.frames, classifier(model, a.mode), decoder);
  const recognized = a.mode === "numero" ? d.labels().join(" ") : d.text();
  return { ...a, recognized, letterLatencyMs: d.tokens.map((t) => t.latencyMs) };
});
const checks = ds.attempts.map((a) =>
  a.expected ? verifyFrames(a.frames, classifier(model, a.mode), a.expected, a.mode, allowedClasses(a.mode), { window }) : null,
);
console.log(buildReport({ browser: "node", gpu: "–", delegate: "–", liveFps: null, inferenceMs: null }, { ...ds, attempts: redecoded }, evaluation, checks));
const before = ds.attempts.filter(attemptCorrect).length;
const after = redecoded.filter(attemptCorrect).length;
console.log(`\nIntentos correctos: ${before} de ${ds.attempts.length} en vivo; ${after} de ${redecoded.length} con estos ajustes; ${checks.filter((v) => v?.ok).length} verificados contra lo esperado.`);
