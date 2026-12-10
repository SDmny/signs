import assert from "node:assert/strict";
import { test } from "node:test";
import { buildReport, gradesText, percentile, summarize, tally, type Attempt } from "./report.ts";

const T = (total: number) => ({ features: 1, inference: 2, dtw: 3, total });

const attempt = (expected: string | null, accepted: boolean): Attempt => ({
  at: "2026-12-09T00:00:00Z",
  backend: "wasm",
  expected,
  predicted: expected ?? "other",
  prob: 0.9,
  accepted,
  grades: accepted ? { manos: "verde", trayectoria: "amarillo", rostro: "rojo" } : null,
  browsOk: accepted ? false : null,
  messages: [],
  timings: T(10),
  frames: 20,
  durationMs: 2000,
  fps: 9.6,
});

test("percentiles", () => {
  assert.equal(percentile([5, 1, 3, 2, 4], 50), 3);
  assert.equal(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95), 10);
  assert.ok(Number.isNaN(percentile([], 50)));
});

test("resumen de tiempos por etapa", () => {
  const s = summarize([T(10), T(20), T(30)]);
  assert.equal(s.total.p50, 20);
  assert.equal(s.features.p95, 1);
});

test("conteo de intentos reconocidos por frase", () => {
  const t = tally([attempt("a", true), attempt("a", false), attempt(null, true)]);
  assert.equal(t.total, 3);
  assert.equal(t.recognized, 2);
  assert.deepEqual(t.byEntry.a, { total: 2, recognized: 1 });
  assert.deepEqual(t.byEntry.libre, { total: 1, recognized: 1 });
});

test("el reporte incluye paridad, latencia e intentos", () => {
  const md = buildReport(
    { browser: "Chrome 158", gpu: "Intel UHD", threads: 8, isolated: true },
    { source: "tuyo", version: "0.0.1", takes: 80, accuracyVal: 0.9 },
    [{ backend: "wasm", takes: 10, maxProbDiff: 2e-7, maxDistDiff: 1e-9, agree: 10 }],
    [{ backend: "webgpu", runs: 30, stats: summarize([T(12), T(14)]) }],
    [attempt("a", true), attempt(null, false)],
    { a: "TU NOMBRE CUÁL" },
  );
  assert.match(md, /Intel UHD/);
  assert.match(md, /\| wasm \| 10 \| 2\.0e-7/);
  assert.match(md, /\| webgpu \| 30 \|/);
  assert.match(md, /1 de 2 reconocidos/);
  assert.match(md, /TU NOMBRE CUÁL: 1 de 1/);
  assert.match(md, /faltan/);
  assert.match(md, /libre/);
});

test("capas como semáforo", () => {
  assert.equal(gradesText(null), "–");
  assert.equal(gradesText({ manos: "verde", trayectoria: "amarillo", rostro: "rojo" }), "manos 🟢 · trayectoria 🟡 · rostro 🔴");
});
