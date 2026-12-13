import assert from "node:assert/strict";
import { test } from "node:test";
import { syntheticHolistic } from "@signs/codec/synthetic";
import { FEATURES, FRAMES, MASK_LEFT, MASK_RIGHT, RANGES, aspectOf, bodyFrame, featuresF1, frameFeatures, resample } from "./index.ts";

const VGA = { width: 640, height: 480 };

test("la relación de aspecto sale de capture.device", () => {
  assert.equal(aspectOf(VGA), 4 / 3);
  assert.equal(aspectOf({ width: 1280, height: 720 }), 16 / 9);
  assert.throws(() => aspectOf({ width: 0, height: 480 }), /width y height/);
});

test("hombros a la misma distancia miden lo mismo en cualquier resolución", () => {
  // Hombros separados 0.3 del ancho en 640 × 480 y lo equivalente en 1280 × 720.
  const pose = (dx: number) => {
    const p = new Float64Array(99);
    p.set([0.5 - dx / 2, 0.5, 0, 0.5 + dx / 2, 0.5, 0], 33);
    return p;
  };
  const vga = bodyFrame(pose(0.3), 4 / 3, 0, 1).scale[0];
  const hd = bodyFrame(pose(0.3 * (4 / 3) / (16 / 9)), 16 / 9, 0, 1).scale[0];
  assert.ok(Math.abs(vga - hd) < 1e-12);
});

test("cuadros sin pose toman el último válido, y sin ninguna pose la escala es 1", () => {
  const p = new Float64Array(3 * 99);
  p.set([0.4, 0.5, 0, 0.6, 0.5, 0], 99 + 33); // solo el cuadro 1 tiene hombros
  const { scale } = bodyFrame(p, 1, 0, 3);
  assert.deepEqual(Array.from(scale).map((v) => +v.toFixed(6)), [0.2, 0.2, 0.2]);
  assert.deepEqual(Array.from(bodyFrame(new Float64Array(99), 1, 0, 1).scale), [1]);
});

test("rasgos f1: 381 por cuadro, máscaras y ceros donde no hay detección", () => {
  const take = syntheticHolistic(40);
  const feats = frameFeatures(take, VGA);
  assert.equal(feats.length, 40 * FEATURES);
  for (let f = 0; f < 40; f++) {
    assert.equal(feats[f * FEATURES + MASK_LEFT], take.mask.left_hand[f] ? 1 : 0);
    assert.equal(feats[f * FEATURES + MASK_RIGHT], take.mask.right_hand[f] ? 1 : 0);
    if (!take.mask.face[f]) assert.equal(feats[f * FEATURES + RANGES.blend[0]], 0);
  }
  const f0 = feats.subarray(0, FEATURES);
  assert.equal(f0[RANGES.leftBody[0]], 0, "cuadro 0 sin mano izquierda");
});

test("remuestreo: extremos exactos, interpolación lineal y casos de 0 y 1 cuadro", () => {
  const feats = Float64Array.from([0, 10, 20]);
  const out = resample(feats, [0, 100, 200], 5, 1);
  assert.deepEqual(Array.from(out), [0, 5, 10, 15, 20]);
  assert.deepEqual(Array.from(resample(new Float64Array(0), [], 3, 1)), [0, 0, 0]);
  assert.deepEqual(Array.from(resample(Float64Array.from([7]), [0], 2, 1)), [7, 7]);
});

test("entrada del modelo: 64 × 381 en float32, solo del tramo pedido", () => {
  const take = syntheticHolistic(100);
  const x = featuresF1(take, VGA, 10, 89);
  assert.equal(x.length, FRAMES * FEATURES);
  assert.ok(x instanceof Float32Array);
});
