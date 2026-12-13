import assert from "node:assert/strict";
import { test } from "node:test";
import { Segmenter, handsUp, segmentTake } from "./segment.ts";

/** Toma con hombros a y = 0.5 (ancho 0.3 × 4/3) y la muñeca derecha en `wristY(t)`. */
function take(frames: number, fps: number, wristY: (ms: number) => number) {
  const pose = new Float64Array(frames * 99);
  const vis = new Float64Array(frames * 33).fill(0.9);
  const ts = Uint32Array.from({ length: frames }, (_, i) => Math.round((i * 1000) / fps));
  for (let f = 0; f < frames; f++) {
    pose.set([0.6, 0.5, 0], f * 99 + 33);
    pose.set([0.3, 0.5, 0], f * 99 + 36);
    pose.set([0.6, 1.1, 0], f * 99 + 15 * 3); // izquierda abajo
    pose.set([0.35, wristY(ts[f]), 0], f * 99 + 16 * 3);
  }
  return { frameCount: frames, timestampsMs: ts, pose, poseVisibility: vis };
}

const up = (from: number, to: number) => (ms: number) => (ms >= from && ms <= to ? 0.6 : 1.1);

test("mano arriba o abajo según los hombros", () => {
  const t = take(1, 10, () => 0.6);
  assert.equal(handsUp(t.pose, t.poseVisibility, 0, 0), true);
  const down = take(1, 10, () => 1.1);
  assert.equal(handsUp(down.pose, down.poseVisibility, 0, 0), false);
  down.poseVisibility[16] = 0.1;
  const hidden = take(1, 10, () => 0.6);
  hidden.poseVisibility[16] = 0.1;
  assert.equal(handsUp(hidden.pose, hidden.poseVisibility, 0, 0), false);
  assert.equal(handsUp(new Float64Array(99), new Float64Array(33), 0, 0), false); // sin pose
});

test("una seña de 1.5 s se encuentra con su inicio y fin", () => {
  const t = take(40, 10, up(1000, 2500));
  const s = segmentTake(t);
  assert.ok(s);
  assert.equal(s.start, 10);
  assert.equal(s.end, 25);
});

test("un movimiento de menos de 0.4 s se ignora", () => {
  assert.equal(segmentTake(take(40, 10, up(1000, 1200))), null);
});

test("termina solo tras 0.5 s abajo; una bajada corta no corta la seña", () => {
  const seg = new Segmenter();
  const wrist = (ms: number) => (ms >= 500 && ms <= 3000 && !(ms >= 1500 && ms <= 1700) ? 0.6 : 1.1);
  const t = take(50, 10, wrist);
  let got = null;
  for (let f = 0; f < t.frameCount && !got; f++) {
    got = seg.push(f, t.timestampsMs[f], handsUp(t.pose, t.poseVisibility, f * 99, f * 33));
  }
  assert.ok(got);
  assert.equal(got.start, 5);
  assert.equal(got.end, 30);
});

test("se corta al llegar al máximo y el botón manual cierra la seña", () => {
  const seg = new Segmenter({ maxMs: 1000 });
  let got = null;
  for (let f = 0; f < 30 && !got; f++) got = seg.push(f, f * 100, true);
  assert.ok(got);
  assert.equal(got.endMs - got.startMs, 1000);
  const manual = new Segmenter();
  for (let f = 0; f < 8; f++) manual.push(f, f * 100, true);
  assert.equal(manual.signing, true);
  const s = manual.finish();
  assert.ok(s);
  assert.equal(manual.signing, false);
  assert.equal(manual.finish(), null);
});

test("un solo cuadro arriba no arranca la seña", () => {
  const seg = new Segmenter();
  seg.push(0, 0, true);
  assert.equal(seg.signing, false);
  seg.push(1, 100, false);
  seg.push(2, 200, true);
  assert.equal(seg.signing, false);
});
