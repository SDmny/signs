/**
 * Genera las tomas doradas de `fixtures/golden/` y la salida esperada de la
 * normalización v1 (contrato TypeScript ⇄ Python, INV-9).
 *
 * Solo se corre a propósito (`pnpm golden`) cuando cambia el esquema o la
 * normalización; en ese caso cambia la versión (v2, f2) y se revisa el diff.
 * Las pruebas de TS y de Python comparan contra estos archivos.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { writeTakeFile } from "@signs/codec";
import { syntheticHand, syntheticHolistic, syntheticMeta } from "@signs/codec/synthetic";
import { FEATURES, featuresF1, frameFeatures, handLocal } from "@signs/norm";

const out = new URL("../fixtures/golden/", import.meta.url);
await mkdir(out, { recursive: true });

// Frase a 1280 × 720 (16:9) para que el contrato cubra la corrección de aspecto.
const phraseMeta = syntheticMeta("phrase", "golden-phrase-0001", 20);
phraseMeta.capture.device = { width: 1280, height: 720, label: "sintética 16:9" };
const phrase = await writeTakeFile(syntheticHolistic(100, 20, 42), phraseMeta);
const handMeta = syntheticMeta("fingerspelling", "golden-hand-0001", 15);
const hand = await writeTakeFile(syntheticHand(18, 15, 7), handMeta);

await writeFile(new URL("phrase-0001.lsm.json.gz", out), phrase.bytes);
await writeFile(new URL("hand-0001.lsm.json.gz", out), hand.bytes);

// Se guardan solo algunos cuadros para que el archivo sea pequeño; cubren manos
// presentes y ausentes y el rostro perdido (cuadro 5).
const { readTakeFile } = await import("@signs/codec");
const p = (await readTakeFile(phrase.bytes)).raw;
const h = (await readTakeFile(hand.bytes)).raw;
if (p.kind !== "holistic" || h.kind !== "hand") throw new Error("forma inesperada");

const FRAME_ROWS = [0, 5, 10, 14, 50, 99];
const MODEL_ROWS = [0, 31, 63];
const device = phraseMeta.capture.device;
const frames = frameFeatures(p, device);
const model = featuresF1(p, device, 10, 89);
const handRows = [0, 1, 9, 16];
const local = new Float64Array(h.frameCount * 63);
for (let f = 0; f < h.frameCount; f++) if (h.mask.hand[f]) handLocal(h.hand, f, 640 / 480, local, f * 63);

const round = (v: number) => Number(v.toPrecision(10));
const rows = (data: ArrayLike<number>, width: number, idx: number[]) =>
  Object.fromEntries(idx.map((r) => [r, Array.from({ length: width }, (_, d) => round(data[r * width + d]))]));

const expected = {
  description: "Salida esperada de la normalización v1 sobre las tomas doradas. Tolerancia 1e-5 (INV-9).",
  norm_version: "v1",
  feature_version: "f1",
  files: {
    "phrase-0001.lsm.json.gz": { sha256: phrase.sha256, bytes: phrase.bytes.length },
    "hand-0001.lsm.json.gz": { sha256: hand.sha256, bytes: hand.bytes.length },
  },
  phrase: {
    frame_count: p.frameCount,
    device,
    frame_features: rows(frames, FEATURES, FRAME_ROWS),
    model_input: { start: 10, end: 89, rows: rows(model, FEATURES, MODEL_ROWS) },
  },
  hand: { frame_count: h.frameCount, aspect: 640 / 480, hand_local: rows(local, 63, handRows) },
};
await writeFile(new URL("expected.json", out), JSON.stringify(expected) + "\n");
console.log(`Tomas doradas: frase ${phrase.bytes.length} B, mano ${hand.bytes.length} B; expected.json escrito.`);
