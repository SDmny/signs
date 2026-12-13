import assert from "node:assert/strict";
import { test } from "node:test";
import { align, browScore, decodeF16, feedback, grade, halfToFloat, layerDistances, type EntryThresholds } from "./dtw.ts";

const W = 381;

function seq(n: number, fn: (t: number, d: number) => number): Float64Array {
  const out = new Float64Array(n * W);
  for (let i = 0; i < n; i++) for (let d = 0; d < W; d++) out[i * W + d] = fn(i / (n - 1), d);
  return out;
}

const wave = (t: number, d: number) => Math.sin(2 * Math.PI * t + d * 0.01);

test("una secuencia contra sí misma: camino diagonal y distancia 0", () => {
  const a = seq(64, wave);
  const { path, cost } = align(a, a);
  assert.equal(path.length, 64);
  assert.ok(path.every(([i, j]) => i === j));
  assert.equal(cost, 0);
  const d = layerDistances(a, a);
  assert.deepEqual(d, { manos: 0, trayectoria: 0, rostro: 0 });
});

test("DTW perdona la velocidad pero no la forma", () => {
  const a = seq(64, wave);
  const slow = seq(64, (t, d) => wave(t ** 1.6, d)); // misma seña, ritmo distinto
  const other = seq(64, (t, d) => Math.cos(3 * Math.PI * t + d * 0.02));
  const dSlow = layerDistances(a, slow);
  const dOther = layerDistances(a, other);
  assert.ok(dSlow.trayectoria < dOther.trayectoria / 3, `${dSlow.trayectoria} vs ${dOther.trayectoria}`);
});

test("las capas se miden por separado: cambiar solo el rostro solo mueve 'rostro'", () => {
  const a = seq(64, wave);
  const b = Float64Array.from(a);
  for (let i = 0; i < 64; i++) for (let d = 328; d < 379; d++) b[i * W + d] += 0.5;
  const dist = layerDistances(a, b);
  assert.equal(dist.manos, 0);
  assert.equal(dist.trayectoria, 0);
  assert.ok(Math.abs(dist.rostro - 0.5) < 1e-9);
});

test("float16: valores conocidos", () => {
  assert.equal(halfToFloat(0x3c00), 1);
  assert.equal(halfToFloat(0xc000), -2);
  assert.equal(halfToFloat(0x0000), 0);
  assert.equal(halfToFloat(0x7c00), Infinity);
  assert.ok(Number.isNaN(halfToFloat(0x7e00)));
  assert.equal(halfToFloat(0x0001), 2 ** -24);
  assert.deepEqual(Array.from(decodeF16(Uint8Array.from([0x00, 0x3c, 0x00, 0x38]))), [1, 0.5]);
});

const TH: EntryThresholds = {
  layers: {
    manos: { mean: 0.1, std: 0.1, green: 0.2, yellow: 0.35 },
    trayectoria: { mean: 0.1, std: 0.1, green: 0.2, yellow: 0.35 },
    rostro: { mean: 0.1, std: 0.1, green: 0.2, yellow: 0.35 },
  },
  brows: { kind: "arriba", template: 0.6, message: "Sube las cejas" },
};

test("semáforo por capa", () => {
  assert.equal(grade(0.1, TH.layers.manos), "verde");
  assert.equal(grade(0.3, TH.layers.manos), "amarillo");
  assert.equal(grade(0.5, TH.layers.manos), "rojo");
});

test("regla de cejas: sin cejas arriba aparece el mensaje", () => {
  const tpl = seq(64, () => 0);
  for (let i = 0; i < 64; i++) for (const k of [3, 4, 5]) tpl[i * W + 327 + k] = 0.6;
  assert.ok(Math.abs(browScore(tpl, "arriba") - 0.6) < 1e-12);
  const flat = seq(64, () => 0);
  const fb = feedback(tpl, flat, TH);
  assert.equal(fb.brows.ok, false);
  assert.equal(fb.messages[0], "Sube las cejas");
  const good = feedback(tpl, tpl, TH);
  assert.equal(good.brows.ok, true);
  assert.deepEqual(good.messages, []);
  assert.equal(good.grades.manos, "verde");
});

test("una capa en rojo agrega su mensaje", () => {
  const tpl = seq(64, wave);
  const bad = Float64Array.from(tpl);
  for (let i = 0; i < 64; i++) for (let d = 201; d < 327; d++) bad[i * W + d] += 2;
  const fb = feedback(tpl, bad, { ...TH, brows: { ...TH.brows, template: 0 } });
  assert.equal(fb.grades.manos, "rojo");
  assert.ok(fb.messages.some((m) => m.includes("forma de la mano")));
});
