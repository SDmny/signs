import assert from "node:assert/strict";
import { test } from "node:test";
import type { Precheck } from "@signs/capture";
import { connectSources } from "../connect-sources.ts";
import { indicators, isSlow } from "./precheck.ts";

const green: Precheck = {
  checks: { framing: true, leftHand: true, rightHand: true, face: true, camera: true },
  framingIssue: null,
  cameraFps: 29.6,
  detectionFps: 8,
  ready: true,
};

test("sin datos, los cinco indicadores dicen que se está midiendo", () => {
  const list = indicators(null);
  assert.equal(list.length, 5);
  assert.ok(list.every((i) => i.state === "midiendo" && i.detail === "Midiendo…"));
});

test("en verde, la cámara muestra sus fps", () => {
  const list = indicators(green);
  assert.ok(list.every((i) => i.state === "ok"));
  assert.equal(list.find((i) => i.id === "camera")?.detail, "30 fps");
});

test("cada falla explica qué hacer", () => {
  const list = indicators({
    ...green,
    checks: { framing: false, leftHand: true, rightHand: false, face: true, camera: false },
    framingIssue: "caderas",
    cameraFps: 12,
  });
  const text = Object.fromEntries(list.map((i) => [i.id, i.detail]));
  assert.match(text.framing, /caderas/);
  assert.match(text.rightHand, /súbela/);
  assert.equal(text.leftHand, "Bien");
  assert.equal(text.camera, "12 fps. Se necesitan 20 fps o más.");
  const unknown = indicators({ ...green, checks: { ...green.checks, framing: false } });
  assert.match(unknown[0].detail, /No te vemos/);
});

test("se sugiere la corriente si la cámara o la detección van lentas", () => {
  assert.equal(isSlow(null), false);
  assert.equal(isSlow(green), false);
  assert.equal(isSlow({ ...green, detectionFps: null }), false);
  assert.equal(isSlow({ ...green, detectionFps: 5 }), true);
  assert.equal(isSlow({ ...green, checks: { ...green.checks, camera: false } }), true);
});

test("el navegador solo puede conectarse a la app y a Supabase", () => {
  assert.equal(connectSources(undefined), "'self' blob: data:");
  assert.equal(connectSources("https://abc.supabase.co/rest"), "'self' blob: data: https://abc.supabase.co wss://abc.supabase.co");
  assert.equal(connectSources("http://127.0.0.1:54321"), "'self' blob: data: http://127.0.0.1:54321 ws://127.0.0.1:54321");
});
