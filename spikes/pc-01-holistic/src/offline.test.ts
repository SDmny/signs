import assert from "node:assert/strict";
import { test } from "node:test";
import { MIN_RATE, pickMimeType, slowerRate } from "./offline.ts";

test("pickMimeType prefiere VP9, luego VP8", () => {
  assert.equal(pickMimeType(() => true), "video/webm;codecs=vp9");
  assert.equal(pickMimeType((t) => !t.includes("vp9")), "video/webm;codecs=vp8");
  assert.equal(pickMimeType(() => false), "");
});

test("slowerRate baja 30 % sin pasar del mínimo", () => {
  assert.ok(Math.abs(slowerRate(0.2) - 0.14) < 1e-12);
  assert.equal(slowerRate(MIN_RATE), MIN_RATE);
});
