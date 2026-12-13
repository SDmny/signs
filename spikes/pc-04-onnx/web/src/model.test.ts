import assert from "node:assert/strict";
import { test } from "node:test";
import { checkManifest, decide, type Manifest } from "./model.ts";

const LABELS = ["a", "b", "c", "other"];

test("se acepta solo si gana la frase esperada con probabilidad ≥ 0.6", () => {
  assert.deepEqual(decide(LABELS, [0.7, 0.1, 0.1, 0.1], "a", 0.6), { predicted: "a", prob: 0.7, accepted: true });
  assert.equal(decide(LABELS, [0.5, 0.2, 0.2, 0.1], "a", 0.6).accepted, false);
  assert.equal(decide(LABELS, [0.1, 0.8, 0.05, 0.05], "a", 0.6).accepted, false);
  assert.equal(decide(LABELS, [0.1, 0.1, 0.1, 0.7], null, 0.6).accepted, false); // gana "otra cosa"
  assert.equal(decide(LABELS, [0.1, 0.1, 0.75, 0.05], null, 0.6).predicted, "c");
});

const base = {
  schema: "lsm-studio/model",
  norm_version: "v1",
  feature_version: "f1",
  input: { name: "x", shape: [1, 64, 381] },
} as Manifest;

test("el manifiesto debe declarar v1/f1 y entrada [1, 64, 381]", () => {
  assert.doesNotThrow(() => checkManifest(base));
  assert.throws(() => checkManifest({ ...base, feature_version: "f2" }), /f2/);
  assert.throws(() => checkManifest({ ...base, input: { name: "x", shape: [1, 32, 381] } }), /Entrada/);
  assert.throws(() => checkManifest({ ...base, schema: "otro" } as unknown as Manifest), /manifiesto/);
});
