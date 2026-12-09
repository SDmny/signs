import assert from "node:assert/strict";
import { test } from "node:test";
import { Meter, mean, percentile, type FrameDetections } from "./stats.ts";

const all: FrameDetections = { pose: true, face: true, leftHand: true, rightHand: false, points: 532, blendshapes: 52 };
const none: FrameDetections = { pose: false, face: false, leftHand: false, rightHand: false, points: 0, blendshapes: 0 };

test("mean y percentile", () => {
  assert.equal(mean([]), 0);
  assert.equal(mean([1, 2, 3]), 2);
  assert.equal(percentile([], 5), 0);
  assert.equal(percentile([30, 10, 20], 50), 20);
  assert.equal(percentile([5, 1, 4, 2, 3], 0), 1);
  assert.equal(percentile([5, 1, 4, 2, 3], 100), 5);
  const twenty = Array.from({ length: 20 }, (_, i) => i + 1);
  assert.equal(percentile(twenty, 5), 1); // el peor segundo de 20
});

test("Meter vacío", () => {
  const m = new Meter();
  assert.equal(m.liveFps(), 0);
  assert.equal(m.elapsedMs, 0);
  const s = m.summary();
  assert.equal(s.frames, 0);
  assert.equal(s.fpsMean, 0);
  assert.equal(s.cameraFps, 0);
  assert.equal(s.poseRatio, 0);
});

test("Meter a 30 fps constantes", () => {
  const m = new Meter();
  for (let i = 0; i <= 90; i++) m.addFrame(1000 + (i * 1000) / 30, 12, all);
  const s = m.summary();
  assert.equal(s.frames, 91);
  assert.ok(Math.abs(s.durationS - 3) < 1e-9);
  assert.equal(s.fpsMean, 30);
  assert.equal(s.fpsP5, 30);
  assert.ok(Math.abs(m.liveFps() - 30) < 1e-9);
  assert.ok(Math.abs(s.cameraFps - 91 / 3) < 1e-9);
  assert.equal(s.latencyMeanMs, 12);
  assert.equal(s.latencyP95Ms, 12);
  assert.equal(s.leftHandRatio, 1);
  assert.equal(s.rightHandRatio, 0);
  assert.equal(s.maxPoints, 532);
  assert.equal(s.maxBlendshapes, 52);
});

test("Meter detecta un segundo lento y cuenta cuadros de cámara perdidos", () => {
  const m = new Meter();
  // 2 s a 30 fps, 1 s a 10 fps (la cámara entrega 3 por cada uno procesado), 1 s a 30 fps y un cuadro final
  for (let i = 0; i < 60; i++) m.addFrame((i * 1000) / 30, 40, all);
  for (let i = 0; i < 10; i++) m.addFrame(2000 + i * 100, 90, none, 3);
  for (let i = 0; i < 30; i++) m.addFrame(3000 + (i * 1000) / 30, 40, all);
  m.addFrame(4000, 40, all);
  const s = m.summary();
  assert.equal(s.fpsMean, (30 + 30 + 10 + 30) / 4);
  assert.equal(s.fpsP5, 10);
  assert.equal(s.latencyP95Ms, 90);
  assert.ok(s.cameraFps > s.fpsMean);
  assert.equal(s.faceRatio, 91 / 101);
});

test("liveFps usa solo la ventana reciente", () => {
  const m = new Meter(1000);
  for (let i = 0; i < 10; i++) m.addFrame(i * 100, 5, all); // 10 fps
  for (let i = 1; i <= 30; i++) m.addFrame(900 + (i * 1000) / 30, 5, all); // luego 30 fps
  assert.ok(Math.abs(m.liveFps() - 30) < 1e-9);
  assert.equal(m.recentLatency(3), 5);
});
