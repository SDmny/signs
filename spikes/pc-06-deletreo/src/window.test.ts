import assert from "node:assert/strict";
import { test } from "node:test";
import type { HandFrame } from "./hand.ts";
import { synthFrames } from "./synthetic.ts";
import { DEFAULT_WINDOW, featureSize, STEP_VALUES, windowFeatures } from "./window.ts";

test("la ventana tiene 4 instantes × 65 valores", () => {
  assert.equal(featureSize(), 260);
  assert.equal(featureSize({ windowMs: 600, steps: 6 }), 390);
  const frames = synthFrames([{ label: "A", holdMs: 900 }], 1).filter((f) => f.lm);
  const x = windowFeatures(frames, 30)!;
  assert.equal(x.length, 260);
  // El último instante es el cuadro final: su muñeca está en (0, 0) respecto a sí misma.
  assert.equal(x[3 * STEP_VALUES + 63], 0);
  assert.equal(x[3 * STEP_VALUES + 64], 0);
});

test("sin mano en el cuadro final, o con mano en menos de la mitad de la ventana, no hay rasgos", () => {
  const frames: HandFrame[] = synthFrames([{ label: "A", holdMs: 900 }], 1);
  const lastNull = frames.findIndex((f) => !f.lm);
  assert.equal(windowFeatures(frames, lastNull), null);
  const sparse: HandFrame[] = frames.filter((f) => f.lm).slice(0, 20).map((f, i) => (i % 3 === 0 ? f : { t: f.t, lm: null }));
  assert.equal(windowFeatures(sparse, 18), null);
});

test("los rasgos casi no cambian si la cámara va a 12 fps en vez de 30", () => {
  const full = synthFrames([{ label: "J", holdMs: 900 }], 2).filter((f) => f.lm);
  const end = 25;
  const slow = full.slice(0, end + 1).filter((_, i) => (end - i) % 3 === 0 || (end - i) % 5 === 0);
  const a = windowFeatures(full, end, DEFAULT_WINDOW)!;
  const b = windowFeatures(slow, slow.length - 1, DEFAULT_WINDOW)!;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff = Math.max(diff, Math.abs(a[i] - b[i]));
  // En pleno trazo de la J, 12 fps interpolan la curva con error de ~0.4 palmas; quieta, casi 0.
  assert.ok(diff < 0.5, `diferencia máxima ${diff}`);
});

test("una letra con movimiento deja trayectoria de la muñeca y una quieta no", () => {
  const still = synthFrames([{ label: "A", holdMs: 900 }], 3).filter((f) => f.lm);
  const moving = synthFrames([{ label: "J", holdMs: 900 }], 3).filter((f) => f.lm);
  const travel = (x: Float32Array) => Math.abs(x[63]) + Math.abs(x[64]);
  assert.ok(travel(windowFeatures(still, 30)!) < 0.2);
  assert.ok(travel(windowFeatures(moving, 30)!) > 0.2);
});
