import assert from "node:assert/strict";
import { test } from "node:test";
import { argmax, Mlp, rng, softmax, train } from "./mlp.ts";

test("rng con la misma semilla repite la secuencia", () => {
  const a = rng(42);
  const b = rng(42);
  const xs = Array.from({ length: 5 }, () => a());
  assert.deepEqual(xs, Array.from({ length: 5 }, () => b()));
  assert.ok(xs.every((x) => x >= 0 && x < 1));
});

test("softmax suma 1 y apaga las clases no permitidas", () => {
  const p = softmax(Float32Array.from([1, 2, 3]));
  assert.ok(Math.abs(p.reduce((a, b) => a + b, 0) - 1) < 1e-6);
  assert.equal(argmax(p), 2);
  const masked = softmax(Float32Array.from([1, 2, 3]), [true, true, false]);
  assert.equal(masked[2], 0);
  assert.equal(argmax(masked), 1);
});

test("aprende tres nubes de puntos separadas y se guarda en JSON sin cambiar", async () => {
  const rand = rng(9);
  const centers = [
    [0, 0, 5],
    [5, 0, 0],
    [0, 5, 0],
  ];
  const xs: Float32Array[] = [];
  const ys: number[] = [];
  for (let i = 0; i < 150; i++) {
    const c = i % 3;
    xs.push(Float32Array.from(centers[c].map((v) => v + (rand() - 0.5))));
    ys.push(c);
  }
  const losses: number[] = [];
  const net = await train(xs, ys, 3, { hidden: 16, epochs: 15, batch: 8, lr: 0.01, onEpoch: (_e, loss) => void losses.push(loss) });
  assert.equal(losses.length, 15);
  assert.ok(losses.at(-1)! < losses[0]);
  const correct = xs.filter((x, i) => argmax(net.predict(x)) === ys[i]).length;
  assert.equal(correct, xs.length);
  const copy = Mlp.fromJSON(JSON.parse(JSON.stringify(net.toJSON())));
  assert.deepEqual([...copy.predict(xs[0])], [...net.predict(xs[0])]);
});

test("sin ejemplos no entrena", async () => {
  await assert.rejects(train([], [], 3), /No hay ejemplos/);
});
