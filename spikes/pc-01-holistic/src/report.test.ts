import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { browserName, buildReport, meetsTarget, runRow, takeRow, type Environment, type Run, type TakeResult } from "./report.ts";
import type { Summary } from "./stats.ts";
import { MEDIAPIPE_VERSION } from "./version.ts";

const summary: Summary = {
  durationS: 60,
  frames: 1500,
  fpsMean: 25,
  fpsP5: 21.5,
  latencyMeanMs: 28.24,
  latencyP95Ms: 35,
  cameraFps: 30,
  poseRatio: 1,
  faceRatio: 0.98,
  leftHandRatio: 0.5,
  rightHandRatio: 0.904,
  maxPoints: 553,
  maxBlendshapes: 52,
};
const env: Environment = {
  browser: "Chrome 143",
  os: "Windows",
  cpuThreads: 8,
  memoryGb: 8,
  gpu: "ANGLE (Intel UHD)",
  mediapipe: "1.3.0",
};
const run: Run = {
  at: "2026-12-09T00:00:00Z",
  browser: "Chrome 143",
  delegate: "GPU",
  activeDelegate: "GPU",
  light: "buena",
  resolution: "1280×720",
  summary,
};

test("browserName reconoce los navegadores", () => {
  const chrome = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
  assert.equal(browserName(chrome), "Chrome 143");
  assert.equal(browserName(`${chrome} Edg/143.0.3650.66`), "Edge 143");
  assert.equal(browserName(`${chrome} OPR/120.0.0.0`), "Opera 120");
  assert.equal(browserName("Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0"), "Firefox 146");
  assert.equal(browserName("Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15"), "Safari 26");
  assert.equal(browserName("curl/8"), "Desconocido");
});

test("meetsTarget usa la media de 20 fps", () => {
  assert.equal(meetsTarget(summary), true);
  assert.equal(meetsTarget({ ...summary, fpsMean: 19.9 }), false);
});

test("runRow marca el respaldo a CPU y el resultado", () => {
  const row = runRow(run);
  assert.match(row, /\| Chrome 143 \| Holistic \| GPU \| buena \| 1280×720 \| 60\.0 \| \*\*25\.0\*\* \| 21\.5 \|/);
  assert.match(row, /\| 90 % \| 553 \| 52 \| ✅ \|$/);
  const fallback = runRow({ ...run, activeDelegate: "CPU", summary: { ...summary, fpsMean: 12 } });
  assert.match(fallback, /\| GPU→CPU \|/);
  assert.match(fallback, /❌ \|$/);
});

test("buildReport con y sin mediciones", () => {
  const empty = buildReport({ ...env, memoryGb: null }, []);
  assert.match(empty, /escribe aquí marca y modelo/);
  assert.match(empty, /Sin mediciones/);
  assert.doesNotMatch(empty, /Memoria/);
  const full = buildReport(env, [run, run], "Lenovo IdeaPad 3");
  assert.match(full, /Laptop: Lenovo IdeaPad 3/);
  assert.match(full, /Memoria aprox\.: 8 GB/);
  assert.equal(full.split("\n").filter((l) => l.startsWith("| Chrome")).length, 2);
});

test("la versión de MediaPipe coincide con package.json", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(pkg.dependencies["@mediapipe/tasks-vision"], MEDIAPIPE_VERSION);
});

const take: TakeResult = {
  at: "2026-12-09T00:00:00Z",
  browser: "Chrome 143",
  mode: "separados",
  delegate: "CPU",
  source: "video",
  seconds: 5,
  frames: 148,
  videoFrames: 150,
  extractS: 18.24,
  sizeKb: 456.7,
  maxError: 5e-5,
};

test("takeRow y la sección de tomas", () => {
  assert.equal(takeRow(take), "| Chrome 143 | Separados (rostro c/3) | CPU | video | 5.0 | 148 de 150 | **29.6** | 18.2 | 457 | 5.0e-5 |");
  const live = takeRow({ ...take, source: "en vivo", mode: "holistic-sin-blendshapes", seconds: 0 });
  assert.match(live, /Holistic sin blendshapes \| CPU \| en vivo \| 0\.0 \| 148 de 150 \| \*\*0\.0\*\* \| – \|/);
  const report = buildReport(env, [], "", [take]);
  assert.match(report, /Sin mediciones/);
  assert.match(report, /### Tomas/);
  assert.match(buildReport(env, [{ ...run, mode: "separados" }]), /\| Separados \(rostro c\/3\) \| GPU \|/);
});
