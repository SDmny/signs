// Paridad de punta a punta: la toma → rasgos en TypeScript → ONNX Runtime Web (WASM) da
// las mismas probabilidades que PyTorch con los rasgos de Python, y el DTW las mismas distancias.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { featuresF1 } from "./features.ts";
import { loadModel, recognize } from "./model.ts";
import { activeRange, readLabeledTake } from "./takefile.ts";

const DIR = new URL("../../fixtures/model-sintetico/", import.meta.url);
const read = async (path: string) => new Uint8Array(await readFile(new URL(path, DIR)));

interface ParityRow {
  file: string;
  label: string;
  probs: number[];
  template: string;
  distances: Record<string, number>;
  feature_sum: number;
  feature_frame_0: number[];
  feature_frame_40: number[];
}

const parity = JSON.parse(new TextDecoder().decode(await read("parity.json"))) as { takes: ParityRow[] };

test("hay 10 tomas de paridad", () => {
  assert.equal(parity.takes.length, 10);
});

test("rasgos f1 en TypeScript = Python (tolerancia 1e-5)", async () => {
  let worst = 0;
  for (const row of parity.takes) {
    const take = await readLabeledTake(await read(`parity/${row.file}`));
    const [s, e] = activeRange(take);
    const x = featuresF1(take.raw, s, e);
    const frame = (f: number) => Array.from(x.subarray(f * 381, (f + 1) * 381));
    for (const [got, want] of [
      [frame(0), row.feature_frame_0],
      [frame(40), row.feature_frame_40],
    ]) {
      for (let i = 0; i < 381; i++) worst = Math.max(worst, Math.abs(got[i] - want[i]));
    }
    const sum = x.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(sum - row.feature_sum) < 1e-3, `${row.file}: suma ${sum} vs ${row.feature_sum}`);
  }
  assert.ok(worst < 1e-5, `diferencia máxima ${worst}`);
});

test("ONNX Runtime Web = PyTorch (< 1e-4) y DTW = Python, en menos de 500 ms", async () => {
  const model = await loadModel(read, "wasm");
  let worstP = 0;
  let worstD = 0;
  for (const row of parity.takes) {
    const take = await readLabeledTake(await read(`parity/${row.file}`));
    const [s, e] = activeRange(take);
    const r = await recognize(model, take.raw, s, e, row.template);
    r.probs.forEach((p, i) => (worstP = Math.max(worstP, Math.abs(p - row.probs[i]))));
    for (const [layer, d] of Object.entries(row.distances)) {
      worstD = Math.max(worstD, Math.abs(r.feedback!.distances[layer as keyof typeof r.feedback.distances] - d));
    }
    assert.ok(r.timings.total < 500, `${row.file}: ${r.timings.total} ms`);
  }
  assert.ok(worstP < 1e-4, `probabilidades: diferencia máxima ${worstP}`);
  assert.ok(worstD < 1e-4, `distancias DTW: diferencia máxima ${worstD}`);
});

test("el modelo sintético reconoce sus tomas de paridad", async () => {
  const model = await loadModel(read, "wasm");
  let ok = 0;
  for (const row of parity.takes) {
    const take = await readLabeledTake(await read(`parity/${row.file}`));
    const [s, e] = activeRange(take);
    const r = await recognize(model, take.raw, s, e, null);
    if (r.predicted === row.label) ok++;
  }
  assert.ok(ok >= 8, `${ok} de 10`);
});

test("DTW explica la omisión de cejas y una mano mal formada (toma sintética de ¿Tienes fiebre?)", async () => {
  const model = await loadModel(read, "wasm");
  const row = parity.takes.find((r) => r.label === "phr_urg_006")!;
  const take = await readLabeledTake(await read(`parity/${row.file}`));
  const [s, e] = activeRange(take);
  const good = await recognize(model, take.raw, s, e, "phr_urg_006");
  assert.equal(good.feedback!.brows.ok, true);

  const noBrows = structuredClone(take.raw);
  for (let f = 0; f < noBrows.frameCount; f++) for (const k of [3, 4, 5]) noBrows.faceBlendshapes[f * 52 + k] = 0.05;
  const r1 = await recognize(model, noBrows, s, e, "phr_urg_006");
  assert.equal(r1.feedback!.brows.ok, false);
  assert.match(r1.feedback!.messages[0], /Sube las cejas/);
  assert.equal(r1.feedback!.grades.manos, good.feedback!.grades.manos);

  const flatHand = structuredClone(take.raw);
  for (let f = s; f <= e; f++) {
    const wx = flatHand.rightHand[f * 63];
    const wy = flatHand.rightHand[f * 63 + 1];
    for (let p = 1; p < 21; p++) {
      flatHand.rightHand[f * 63 + p * 3] = wx + 0.01 * p; // dedos en línea horizontal
      flatHand.rightHand[f * 63 + p * 3 + 1] = wy;
    }
  }
  const r2 = await recognize(model, flatHand, s, e, "phr_urg_006");
  assert.equal(r2.feedback!.grades.manos, "rojo");
  assert.ok(r2.feedback!.messages.some((m) => m.includes("forma de la mano")));
});
