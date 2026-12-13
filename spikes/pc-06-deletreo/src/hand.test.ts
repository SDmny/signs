import assert from "node:assert/strict";
import { test } from "node:test";
import { frameValues, HAND_VALUES, palmSize, pickHand, shape, shapeDistance, type Point } from "./hand.ts";

const hand = (dx = 0, scale = 1): Point[] =>
  Array.from({ length: 21 }, (_, i) => ({ x: 0.5 + dx + Math.cos(i) * 0.05 * scale, y: 0.5 + Math.sin(i) * 0.05 * scale, z: i * 0.001 }));

test("pickHand elige la mano dominante por etiqueta, o la única que se ve", () => {
  const a = hand();
  const b = hand(0.2);
  assert.equal(pickHand([{ landmarks: a, label: "Left" }, { landmarks: b, label: "Right" }], "right"), b);
  assert.equal(pickHand([{ landmarks: a, label: "Left" }, { landmarks: b, label: "Right" }], "left"), a);
  assert.equal(pickHand([{ landmarks: a, label: "Left" }], "right"), a);
  assert.equal(pickHand([], "right"), null);
  assert.equal(pickHand([{ landmarks: a, label: "Left" }, { landmarks: b, label: "Left" }], "right"), null);
});

test("frameValues corrige el aspecto 16:9 y refleja x para zurdos", () => {
  const v = frameValues(hand(), 16 / 9, false);
  assert.equal(v.length, HAND_VALUES);
  assert.ok(Math.abs(v[0] - (0.5 + 0.05) * (16 / 9)) < 1e-9);
  const m = frameValues(hand(), 1, true);
  assert.ok(Math.abs(m[0] - (1 - 0.55)) < 1e-9);
  assert.ok(Math.abs(m[5] + 0.001 * 1) < 1e-9);
});

test("la forma no cambia si la mano se mueve o se acerca a la cámara", () => {
  const a = shape(frameValues(hand(), 1, false));
  const b = shape(frameValues(hand(0.3, 2), 1, false));
  for (let i = 0; i < HAND_VALUES; i++) {
    if (i % 3 === 2) continue; // z no se escala con la imagen en este ejemplo
    assert.ok(Math.abs(a[i] - b[i]) < 1e-6);
  }
  assert.ok(shapeDistance(frameValues(hand(), 1, false), frameValues(hand(0.3), 1, false)) < 1e-9);
});

test("una palma de tamaño cero da una forma de ceros", () => {
  const flat = new Array(HAND_VALUES).fill(0.5);
  assert.equal(palmSize(flat), 0);
  assert.ok(shape(flat).every((v) => v === 0));
});
