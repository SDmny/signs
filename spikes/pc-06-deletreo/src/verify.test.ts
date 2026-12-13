import assert from "node:assert/strict";
import { test } from "node:test";
import { CLASSES, NONE } from "./vocab.ts";
import { align, unitsOf } from "./verify.ts";

const onehot = (label: string) => {
  const p = new Float32Array(CLASSES.length).fill(0.001);
  p[CLASSES.indexOf(label)] = 1;
  return p;
};

test("unidades: dos letras iguales seguidas son una doble; números en sus dos formas", () => {
  assert.deepEqual(unitsOf("Llanos", "deletreo")[0].map((u) => (u.double ? `doble:${u.label}` : u.label)), ["doble:L", "A", "N", "O", "S"]);
  assert.deepEqual(unitsOf("31", "numero").map((w) => w.map((u) => u.label)), [["30", "1"], ["3", "1"]]);
  assert.deepEqual(unitsOf("12", "numero").map((w) => w.map((u) => u.label)), [["12"]]);
  assert.deepEqual(unitsOf("x", "numero"), []);
  assert.deepEqual(unitsOf("123", "deletreo"), []);
});

test("la alineación reparte los cuadros entre las letras en orden", () => {
  const probs = [null, onehot(NONE), onehot("T"), onehot("T"), onehot("U"), onehot("N"), onehot("N"), onehot("A"), null];
  const { owner, score } = align(probs, unitsOf("TUNA", "deletreo")[0]);
  assert.deepEqual([...owner], [-1, -1, 0, 0, 1, 2, 2, 3, -1]);
  assert.ok(Number.isFinite(score));
  assert.equal(align([], unitsOf("A", "deletreo")[0]).score, -Infinity);
});

test("entre dos letras iguales la alineación exige pasar por nada", () => {
  const probs = [onehot("A"), onehot("A"), onehot(NONE), onehot("A")];
  const units = [{ label: "A", double: false }, { label: "A", double: false }];
  assert.deepEqual([...align(probs, units).owner], [0, 0, -1, 1]);
});
