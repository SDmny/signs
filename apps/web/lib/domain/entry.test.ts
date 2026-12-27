import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_VIDEO_BYTES, formatMegabytes, validateEntry, videoProblem } from "./entry-rules.ts";
import { hasBrowConflict, isNonManual, realignTraits, segmentsOf, toggleSegmentTrait } from "./non-manual.ts";

test("la ficha pide español, glosa, categoría y un número de tomas razonable", () => {
  assert.deepEqual(validateEntry({ gloss: "A", spanish: "a", category: "x", targetTakes: 30 }), {});
  assert.deepEqual(Object.keys(validateEntry({ gloss: " ", spanish: "", category: " ", targetTakes: 0 })).sort(), ["category", "gloss", "spanish", "targetTakes"]);
  for (const targetTakes of [Number.NaN, 1.5, 201]) assert.ok(validateEntry({ gloss: "A", spanish: "a", category: "x", targetTakes }).targetTakes);
});

test("video maestro: solo MP4 o WebM de hasta 50 MB", () => {
  const video = { name: "a.mp4", type: "video/mp4", size: 10 };
  assert.equal(videoProblem(video), null);
  assert.equal(videoProblem({ ...video, size: MAX_VIDEO_BYTES }), null);
  assert.match(videoProblem({ ...video, size: MAX_VIDEO_BYTES + 1024 * 1024 }) ?? "", /51 MB.*50 MB/);
  assert.match(videoProblem({ ...video, size: 0 }) ?? "", /vacío/);
  assert.match(videoProblem({ ...video, type: "text/plain" }) ?? "", /no es un video/);
  assert.match(videoProblem({ ...video, type: "video/x-matroska" }) ?? "", /no se acepta/);
  assert.match(videoProblem({ name: "IMG_1.MOV", type: "", size: 10 }) ?? "", /iPhone/);
  assert.equal(formatMegabytes(1.5 * 1024 * 1024), "1.5 MB");
});

test("rasgos por seña: marcar, desmarcar y seguir a la glosa", () => {
  assert.deepEqual(segmentsOf("  TÚ  DOLOR DÓNDE "), ["TÚ", "DOLOR", "DÓNDE"]);
  const one = toggleSegmentTrait([], 2, "DÓNDE", "pregunta_qu");
  assert.deepEqual(one, [{ segment: 2, gloss: "DÓNDE", type: "pregunta_qu" }]);
  assert.deepEqual(toggleSegmentTrait(one, 2, "DÓNDE", "pregunta_qu"), []);
  assert.deepEqual(realignTraits(one, "TÚ DOLOR DÓNDE", "TÚ DOLOR DÓNDE"), one);
  assert.equal(realignTraits(one, "TÚ DOLOR DÓNDE", "DÓNDE TÚ DOLOR")[0].segment, 0);
  assert.equal(realignTraits(one, "TÚ DOLOR DÓNDE", "TÚ DOLOR DONDE")[0].gloss, "DONDE");
  assert.deepEqual(realignTraits(one, "TÚ DOLOR DÓNDE", "TÚ DOLOR"), []);
});

test("lista fija y choque de cejas", () => {
  assert.ok(isNonManual("mirada"));
  assert.ok(!isNonManual("toString") && !isNonManual(3));
  assert.ok(hasBrowConflict(["pregunta_qu", "pregunta_si_no"]));
  assert.ok(!hasBrowConflict(["pregunta_qu", "negacion"]));
});
