// PC-03 · Mide tamaño, error y tiempos del archivo de toma.
// Uso: node spikes/pc-03-codec/measure.mjs            (solo medir)
//      node spikes/pc-03-codec/measure.mjs --golden   (además, reescribir la toma dorada)
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readTakeFile } from "./codec.ts";
import { expectedOutput, measure } from "./metrics.ts";
import { syntheticMeta, syntheticTake } from "./synthetic.ts";

const here = dirname(fileURLToPath(import.meta.url));
const LIMIT_BYTES = 1024 * 1024;
const LIMIT_ERROR = 0.0001;

const cases = [
  { name: "5 s realista (150 cuadros)", frames: 150, mode: "realista" },
  { name: "5 s ruido, peor caso (150 cuadros)", frames: 150, mode: "ruido" },
  { name: "20 s realista, máximo del esquema (600 cuadros)", frames: 600, mode: "realista" },
];

const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
const rows = [];
let ok = true;
let golden;

for (const c of cases) {
  const raw = syntheticTake(c.frames, 30, c.mode);
  const m = await measure(raw, syntheticMeta());
  const pass = m.gzipBytes < LIMIT_BYTES && m.maxCoordError < LIMIT_ERROR;
  if (c.frames === 150) ok &&= pass;
  if (c.frames === 150 && c.mode === "realista") golden = { raw, m };
  rows.push({
    caso: c.name,
    "JSON sin gzip": kb(m.jsonBytes),
    ".lsm.json.gz": kb(m.gzipBytes),
    "error máx. coord.": m.maxCoordError.toExponential(2),
    "error máx. uint8": m.maxUnitError.toExponential(2),
    recortados: m.clamped,
    "codificar+gzip ms": m.encodeMs.toFixed(1),
    "sha256 ms": m.sha256Ms.toFixed(1),
    "leer ms": m.decodeMs.toFixed(1),
    "cumple": pass ? "sí" : "no",
  });
}

console.table(rows);
console.log(`Límite: archivo < ${kb(LIMIT_BYTES)} y error de coordenada < ${LIMIT_ERROR}`);
console.log(`Node ${process.version} · ${process.platform} ${process.arch}`);

if (process.argv.includes("--golden")) {
  const dir = join(here, "golden");
  await mkdir(dir, { recursive: true });
  const decoded = await readTakeFile(golden.m.file);
  await writeFile(join(dir, "pc03-golden-0001.lsm.json.gz"), golden.m.file);
  await writeFile(join(dir, "expected.json"), JSON.stringify(expectedOutput(decoded, golden.m.sha256), null, 1) + "\n");
  console.log(`Toma dorada escrita en ${dir} (sha256 ${golden.m.sha256})`);
}

process.exitCode = ok ? 0 : 1;
