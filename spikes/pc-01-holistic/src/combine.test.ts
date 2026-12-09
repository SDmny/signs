import assert from "node:assert/strict";
import { test } from "node:test";
import { EveryN, LEFT_WRIST, MonotonicClock, RIGHT_WRIST, assignHands, combine } from "./combine.ts";
import type { Point } from "./take.ts";

const P = (x: number, y = 0.5): Point => ({ x, y, z: 0 });
const hand = (x: number) => Array.from({ length: 21 }, () => P(x, 0.6));
const poseWith = (lx: number, rx: number) => {
  const pose = Array.from({ length: 33 }, () => P(0.5));
  pose[LEFT_WRIST] = P(lx, 0.6);
  pose[RIGHT_WRIST] = P(rx, 0.6);
  return pose;
};

test("assignHands sin manos", () => {
  assert.deepEqual(assignHands([], null), { left: null, right: null });
});

test("assignHands usa la cercanía a las muñecas de la pose", () => {
  const pose = poseWith(0.7, 0.3); // sin espejo: la mano izquierda de la persona queda a la derecha de la imagen
  const a = hand(0.31);
  const b = hand(0.69);
  assert.deepEqual(assignHands([{ landmarks: a, label: "Right" }, { landmarks: b, label: "Left" }], pose), { left: b, right: a });
  assert.deepEqual(assignHands([{ landmarks: b, label: "x" }, { landmarks: a, label: "x" }], pose), { left: b, right: a });
  assert.deepEqual(assignHands([{ landmarks: a, label: "Left" }], pose), { left: null, right: a });
  assert.deepEqual(assignHands([{ landmarks: b, label: "Right" }], pose), { left: b, right: null });
});

test("assignHands sin pose usa la etiqueta de HandLandmarker", () => {
  const a = hand(0.3);
  const b = hand(0.7);
  assert.deepEqual(assignHands([{ landmarks: a, label: "Left" }, { landmarks: b, label: "Right" }], null), { left: a, right: b });
  assert.deepEqual(assignHands([{ landmarks: a, label: "Right" }, { landmarks: b, label: "Right" }], null), { left: b, right: a });
  assert.deepEqual(assignHands([{ landmarks: a, label: "Left" }, { landmarks: b, label: "Left" }], null), { left: a, right: b });
});

test("combine arma la forma de Holistic", () => {
  const pose = poseWith(0.7, 0.3);
  const r = combine(
    { landmarks: pose, world: pose },
    [{ landmarks: hand(0.3), label: "Left" }],
    { landmarks: Array.from({ length: 478 }, () => P(0.5)), blendshapes: [{ score: 0.5 }] },
  );
  assert.equal(r.poseLandmarks[0].length, 33);
  assert.equal(r.faceLandmarks[0].length, 478);
  assert.equal(r.faceBlendshapes[0].categories[0].score, 0.5);
  assert.equal(r.leftHandLandmarks.length, 0);
  assert.equal(r.rightHandLandmarks[0].length, 21);
  const empty = combine(null, [], { landmarks: [P(0)], blendshapes: [] });
  assert.deepEqual(empty.poseLandmarks, []);
  assert.deepEqual(empty.faceBlendshapes, []);
  assert.deepEqual(combine(null, [], null).faceLandmarks, []);
});

test("EveryN corre cada N y reutiliza", () => {
  const every = new EveryN<number>(3);
  let calls = 0;
  const got = Array.from({ length: 7 }, () => every.get(() => ++calls));
  assert.deepEqual(got, [1, 1, 1, 2, 2, 2, 3]);
  assert.equal(new EveryN<number>(0).get(() => 9), 9);
});

test("MonotonicClock nunca repite ni retrocede", () => {
  const c = new MonotonicClock();
  assert.equal(c.next(10), 10);
  assert.equal(c.next(10), 11);
  assert.equal(c.next(5), 12);
  assert.equal(c.next(100), 100);
});
