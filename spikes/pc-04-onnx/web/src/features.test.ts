import assert from "node:assert/strict";
import { test } from "node:test";
import { ASPECT, FEATURES, bodyFrame, featuresF1, frameFeatures, resample, type FrameSource } from "./features.ts";

function source(frames: number, opts: { pose?: boolean; left?: boolean; right?: boolean; face?: boolean } = {}): FrameSource {
  const { pose = true, left = false, right = true, face = true } = opts;
  const s: FrameSource = {
    frameCount: frames,
    timestampsMs: Uint32Array.from({ length: frames }, (_, i) => i * 100),
    pose: new Float64Array(frames * 99),
    leftHand: new Float64Array(frames * 63),
    rightHand: new Float64Array(frames * 63),
    faceBlendshapes: new Float64Array(frames * 52).fill(0.25),
    mask: { face: Array(frames).fill(face), left_hand: Array(frames).fill(left), right_hand: Array(frames).fill(right) },
  };
  for (let f = 0; f < frames; f++) {
    if (pose) {
      s.pose.set([0.6, 0.5, 0], f * 99 + 33); // hombro 11
      s.pose.set([0.3, 0.5, 0], f * 99 + 36); // hombro 12
      s.pose.set([0.45, 0.3, -0.2], f * 99); // nariz
    }
    for (let p = 0; p < 21; p++) s.rightHand.set([0.3 + 0.01 * p, 0.6 - 0.01 * p, 0], f * 63 + p * 3);
  }
  return s;
}

test("marco del cuerpo: centro entre hombros y escala = ancho de hombros con x × 4/3", () => {
  const s = source(2);
  const { center, scale } = bodyFrame(s.pose, 0, 2);
  assert.ok(Math.abs(center[0] - 0.45 * ASPECT) < 1e-12);
  assert.ok(Math.abs(center[1] - 0.5) < 1e-12);
  assert.ok(Math.abs(scale[0] - 0.3 * ASPECT) < 1e-12);
});

test("cuadros sin pose toman el último válido (o el primero si aún no hay)", () => {
  const s = source(4);
  s.pose.fill(0, 0, 99); // cuadro 0 sin pose
  s.pose.fill(0, 2 * 99, 3 * 99); // cuadro 2 sin pose
  const { scale } = bodyFrame(s.pose, 0, 4);
  assert.deepEqual(Array.from(scale), Array(4).fill(0.3 * ASPECT));
  const none = bodyFrame(new Float64Array(99 * 2), 0, 2);
  assert.deepEqual(Array.from(none.scale), [1, 1]);
});

test("381 rasgos: nariz en marco del cuerpo, manos y máscaras", () => {
  const s = source(1, { left: false });
  const f = frameFeatures(s);
  assert.equal(f.length, FEATURES);
  const sc = 0.3 * ASPECT;
  assert.ok(Math.abs(f[1] - (0.3 - 0.5) / sc) < 1e-12); // y de la nariz
  assert.equal(f[379], 0); // mano izquierda no vista
  assert.equal(f[380], 1);
  assert.equal(f[75], 0); // mano izquierda en cero
  assert.ok(Math.abs(f[264]) < 1e-12); // muñeca derecha en su marco local = origen
  // nudillo medio (punto 9) a distancia 1 de la muñeca en el marco local
  const d = Math.hypot(f[264 + 27], f[264 + 28], f[264 + 29]);
  assert.ok(Math.abs(d - 1) < 1e-12);
  assert.equal(f[327], 0.25);
});

test("sin rostro los blendshapes valen 0 y sin pose la pose vale 0", () => {
  const f = frameFeatures(source(1, { face: false, pose: false }));
  for (let i = 327; i < 379; i++) assert.equal(f[i], 0);
  for (let i = 0; i < 75; i++) assert.equal(f[i], 0);
});

test("remuestreo lineal en el tiempo", () => {
  const feats = Float64Array.from([0, 10, 20]);
  const out = resample(feats, [0, 100, 300], 4, 1);
  assert.deepEqual(Array.from(out), [0, 10, 15, 20]);
  assert.deepEqual(Array.from(resample(Float64Array.from([7]), [0], 3, 1)), [7, 7, 7]);
  assert.deepEqual(Array.from(resample(new Float64Array(0), [], 2, 1)), [0, 0]);
  assert.deepEqual(Array.from(resample(Float64Array.from([1, 2]), [5, 5], 2, 1)), [1, 1]);
});

test("featuresF1 da 64 × 381 en float32", () => {
  const x = featuresF1(source(30), 5, 20);
  assert.equal(x.length, 64 * 381);
  assert.ok(x instanceof Float32Array);
});
