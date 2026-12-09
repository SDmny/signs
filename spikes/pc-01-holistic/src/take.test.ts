import assert from "node:assert/strict";
import { test } from "node:test";
import { readTakeFile } from "../../pc-03-codec/codec.ts";
import { MAX_FRAMES, NORM_VERSION, TakeRecorder, detections, saveTake, shoulderFrame, takeMeta, type HolisticLike, type Point } from "./take.ts";

const pts = (n: number, seed: number, vis = false): Point[] =>
  Array.from({ length: n }, (_, i) => ({
    x: 0.3 + ((i * 7 + seed) % 40) / 100,
    y: 0.2 + ((i * 3 + seed) % 50) / 100,
    z: -0.05 + (i % 10) / 100,
    ...(vis ? { visibility: 0.9 } : {}),
  }));

function fakeResult(f: number, opts: { face?: boolean; left?: boolean; right?: boolean; pose?: boolean } = {}): HolisticLike {
  const { face = true, left = true, right = false, pose = true } = opts;
  return {
    poseLandmarks: pose ? [pts(33, f, true)] : [],
    poseWorldLandmarks: pose ? [pts(33, f + 1).map((p) => ({ ...p, x: p.x - 0.5 }))] : [],
    faceLandmarks: face ? [pts(478, f)] : [],
    faceBlendshapes: face ? [{ categories: Array.from({ length: 52 }, (_, i) => ({ score: (i % 11) / 10 })) }] : [],
    leftHandLandmarks: left ? [pts(21, f + 2)] : [],
    rightHandLandmarks: right ? [pts(21, f + 3)] : [],
  };
}

test("detections cuenta puntos y blendshapes", () => {
  const d = detections(fakeResult(0, { right: true }));
  assert.deepEqual(d, { pose: true, face: true, leftHand: true, rightHand: true, points: 553, blendshapes: 52 });
  const empty = detections(fakeResult(0, { face: false, left: false, pose: false }));
  assert.deepEqual(empty, { pose: false, face: false, leftHand: false, rightHand: false, points: 0, blendshapes: 0 });
});

test("shoulderFrame: centro y ancho de hombros", () => {
  assert.deepEqual(shoulderFrame(null), [0, 0, 0]);
  assert.deepEqual(shoulderFrame(pts(5, 0)), [0, 0, 0]);
  const pose = pts(33, 0);
  pose[11] = { x: 0.6, y: 0.5, z: 0 };
  pose[12] = { x: 0.4, y: 0.5, z: 0 };
  const [cx, cy, scale] = shoulderFrame(pose);
  assert.ok(Math.abs(cx - 0.5) < 1e-12);
  assert.equal(cy, 0.5);
  assert.ok(Math.abs(scale - 0.2) < 1e-12);
});

test("TakeRecorder copia cuadros con máscara y timestamps relativos", () => {
  const rec = new TakeRecorder();
  assert.equal(rec.frameCount, 0);
  rec.push(fakeResult(0), 5000.4);
  rec.push(fakeResult(1, { face: false, left: false, right: true }), 5033.6);
  const raw = rec.toRawTake();
  assert.equal(raw.frameCount, 2);
  assert.deepEqual(Array.from(raw.timestampsMs), [0, 33]);
  assert.deepEqual(raw.mask.face, [true, false]);
  assert.deepEqual(raw.mask.left_hand, [true, false]);
  assert.deepEqual(raw.mask.right_hand, [false, true]);
  assert.equal(raw.face.length, 2 * 478 * 3);
  assert.equal(raw.face[478 * 3], 0); // cuadro 1 sin rostro: ceros
  assert.equal(raw.faceBlendshapes[52 + 5], 0);
  assert.equal(raw.faceBlendshapes[5], 0.5);
  assert.equal(raw.poseVisibility[0], 0.9);
  assert.ok(raw.normPerFrame[2] > 0);
  rec.reset();
  assert.equal(rec.frameCount, 0);
});

test("TakeRecorder se detiene en 600 cuadros", () => {
  const rec = new TakeRecorder();
  const r = fakeResult(0);
  for (let i = 0; i < MAX_FRAMES; i++) assert.equal(rec.push(r, i * 33), true);
  assert.equal(rec.full, true);
  assert.equal(rec.push(r, 99_999), false);
  assert.equal(rec.frameCount, MAX_FRAMES);
});

test("una toma grabada se guarda en .lsm.json.gz y se vuelve a leer", async () => {
  const rec = new TakeRecorder();
  for (let f = 0; f < 150; f++) rec.push(fakeResult(f, { right: f % 3 === 0 }), 1000 + f * 33.3);
  const raw = rec.toRawTake();
  const meta = takeMeta(raw, { sampleId: "pc01-test", capturedAt: "2026-12-09T00:00:00Z", fps: 30.03, dominantHand: "right" });
  assert.equal(meta.extractor.fps, 30);
  assert.equal(meta.norm_version, NORM_VERSION);
  assert.equal(meta.signer.region, "MX-BETA");
  assert.equal(meta.quality.left_hand_detected_ratio, 1);
  assert.equal(meta.quality.right_hand_detected_ratio, 0.333);
  assert.equal(meta.quality.mean_pose_visibility, 0.9);

  const saved = await saveTake(raw, meta);
  assert.ok(saved.maxCoordError < 1e-4, `error ${saved.maxCoordError}`);
  assert.equal(saved.clamped, 0);
  assert.match(saved.sha256, /^[0-9a-f]{64}$/);
  assert.ok(saved.sizeKb > 10 && saved.sizeKb < 1024);
  const back = await readTakeFile(saved.bytes);
  assert.equal(back.frameCount, 150);
  assert.deepEqual(back.mask.right_hand, raw.mask.right_hand);
});

test("takeMeta con toma vacía no divide entre cero", () => {
  const raw = new TakeRecorder().toRawTake();
  const meta = takeMeta(raw, { sampleId: "x", capturedAt: "t", fps: 0, dominantHand: "left" });
  assert.equal(meta.quality.face_detected_ratio, 0);
  assert.equal(meta.extractor.name, "mediapipe-holistic-tasks-vision");
  const sep = takeMeta(raw, { sampleId: "x", capturedAt: "t", fps: 0, dominantHand: "left", extractor: "mediapipe-separados-tasks-vision" });
  assert.equal(sep.extractor.name, "mediapipe-separados-tasks-vision");
  assert.equal(meta.quality.mean_pose_visibility, 0);
});
