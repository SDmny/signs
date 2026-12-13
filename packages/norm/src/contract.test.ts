/**
 * Contrato TypeScript ⇄ Python (INV-9): las tomas doradas pasan el validador y la
 * normalización v1 da lo mismo que `fixtures/golden/expected.json`, que también
 * compara `ml/tests/test_contract.py`.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { readTakeFile, sha256Hex } from "@signs/codec";
import { FEATURES, featuresF1, frameFeatures, handLocal } from "./index.ts";

const golden = new URL("../../../fixtures/golden/", import.meta.url);
const TOL = 1e-5;

interface Expected {
  files: Record<string, { sha256: string }>;
  phrase: {
    device: { width: number; height: number };
    frame_features: Record<string, number[]>;
    model_input: { start: number; end: number; rows: Record<string, number[]> };
  };
  hand: { aspect: number; hand_local: Record<string, number[]> };
}

const expected = JSON.parse(await readFile(new URL("expected.json", golden), "utf8")) as Expected;
const load = async (name: string) => {
  const bytes = new Uint8Array(await readFile(new URL(name, golden)));
  assert.equal(await sha256Hex(bytes), expected.files[name].sha256, `${name} cambió (¿finales de línea? revisa .gitattributes)`);
  return readTakeFile(bytes);
};

function assertClose(got: ArrayLike<number>, want: number[], label: string) {
  assert.equal(got.length, want.length, label);
  for (let i = 0; i < want.length; i++) {
    assert.ok(Math.abs(got[i] - want[i]) <= TOL, `${label}[${i}]: ${got[i]} contra ${want[i]}`);
  }
}

test("la toma dorada de frase pasa el validador y sus rasgos f1 coinciden", async () => {
  const { raw, doc } = await load("phrase-0001.lsm.json.gz");
  assert.equal(raw.kind, "holistic");
  if (raw.kind !== "holistic") return;
  assert.deepEqual(doc.capture.device, { ...expected.phrase.device, label: "sintética 16:9" });
  const frames = frameFeatures(raw, doc.capture.device);
  for (const [row, want] of Object.entries(expected.phrase.frame_features)) {
    assertClose(frames.subarray(+row * FEATURES, (+row + 1) * FEATURES), want, `cuadro ${row}`);
  }
  const { start, end, rows } = expected.phrase.model_input;
  const x = featuresF1(raw, doc.capture.device, start, end);
  for (const [row, want] of Object.entries(rows)) {
    assertClose(x.subarray(+row * FEATURES, (+row + 1) * FEATURES), want, `entrada ${row}`);
  }
});

test("la toma dorada de mano pasa el validador y su marco local coincide", async () => {
  const { raw } = await load("hand-0001.lsm.json.gz");
  assert.equal(raw.kind, "hand");
  if (raw.kind !== "hand") return;
  const local = new Float64Array(raw.frameCount * 63);
  for (let f = 0; f < raw.frameCount; f++) if (raw.mask.hand[f]) handLocal(raw.hand, f, expected.hand.aspect, local, f * 63);
  for (const [row, want] of Object.entries(expected.hand.hand_local)) {
    assertClose(local.subarray(+row * 63, (+row + 1) * 63), want, `mano ${row}`);
  }
});
