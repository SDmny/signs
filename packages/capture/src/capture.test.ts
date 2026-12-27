import assert from "node:assert/strict";
import { test } from "node:test";
import {
  EveryN,
  HAND_EDGES,
  LAYER_COLORS,
  MonotonicClock,
  POSE,
  POSE_EDGES,
  PrecheckWindow,
  assignHands,
  cameraFailure,
  combine,
  drawLiveFrame,
  faceCrop,
  framingIssue,
  fromCrop,
  openCamera,
  type LiveFrame,
  type Point,
} from "./index.ts";

const at = (x: number, y: number, visibility = 1): Point => ({ x, y, z: 0, visibility });
const hand = (x: number, y: number): Point[] => Array.from({ length: 21 }, () => at(x, y));

function person(changes: Record<number, Point> = {}): Point[] {
  const pose = Array.from({ length: 33 }, () => at(0.5, 0.5));
  pose[POSE.leftWrist] = at(0.8, 0.7);
  pose[POSE.rightWrist] = at(0.2, 0.7);
  for (const [i, p] of Object.entries(changes)) pose[Number(i)] = p;
  return pose;
}

const face = (forehead = at(0.5, 0.1)) => Array.from({ length: 478 }, (_, i) => (i === 10 ? forehead : at(0.5, 0.2)));
const complete = (changes: Partial<LiveFrame> = {}): LiveFrame => ({
  pose: person(),
  face: face(),
  leftHand: hand(0.8, 0.7),
  rightHand: hand(0.2, 0.7),
  blendshapes: [],
  ...changes,
});

/** Ventana con `ms` de cámara a `cameraFps` y detección a `detectionFps`. */
function simulate({ ms = 1500, cameraFps = 30, detectionFps = 8, frame = (_i: number) => complete() } = {}) {
  const w = new PrecheckWindow();
  for (let i = 0; i * (1000 / detectionFps) <= ms; i++) {
    const t = i * (1000 / detectionFps);
    w.addCameraFrame(t, Math.round((t * cameraFps) / 1000));
    w.addDetection(t, frame(i));
  }
  return w;
}

test("las manos se asignan por la muñeca más cercana de la pose, aunque la etiqueta diga otra cosa", () => {
  const l = { landmarks: hand(0.79, 0.7), label: "Right" };
  const r = { landmarks: hand(0.21, 0.7), label: "Left" };
  const expected = { left: l.landmarks, right: r.landmarks };
  assert.deepEqual(assignHands([l, r], person()), expected);
  assert.deepEqual(assignHands([r, l], person()), expected);
  assert.deepEqual(assignHands([l], person()), { left: l.landmarks, right: null });
  assert.deepEqual(assignHands([r], person()), { left: null, right: r.landmarks });
  assert.deepEqual(assignHands([], person()), { left: null, right: null });
});

test("sin pose, las manos se asignan por la etiqueta y nunca se pierde una repetida", () => {
  const a = { landmarks: hand(0.1, 0.1), label: "Right" };
  const b = { landmarks: hand(0.2, 0.2), label: "Right" };
  assert.deepEqual(assignHands([a], null), { left: null, right: a.landmarks });
  assert.deepEqual(assignHands([a, b], null), { left: b.landmarks, right: a.landmarks });
  assert.deepEqual(assignHands([{ ...a, label: "Left" }], null), { left: a.landmarks, right: null });
});

test("combine deja null las capas que no se detectaron", () => {
  assert.deepEqual(combine(null, [], null), { pose: null, face: null, leftHand: null, rightHand: null, blendshapes: [] });
  const f = { landmarks: face(), blendshapes: [0.5] };
  assert.equal(combine(null, [], f).face, f.landmarks);
  assert.deepEqual(combine(null, [], f).blendshapes, [0.5]);
});

test("EveryN corre uno de cada n cuadros y el reloj nunca retrocede", () => {
  let runs = 0;
  const every = new EveryN<number>(3);
  assert.deepEqual([0, 1, 2, 3].map(() => every.get(() => ++runs)), [1, 1, 1, 2]);
  const clock = new MonotonicClock();
  assert.deepEqual([10, 10, 5, 20].map((t) => clock.next(t)), [10, 11, 12, 20]);
});

test("encuadre de cabeza a cadera: dice qué parte falta", () => {
  assert.equal(framingIssue(complete()), null);
  assert.equal(framingIssue(complete({ pose: null })), "sin-cuerpo");
  assert.equal(framingIssue(complete({ pose: person({ [POSE.nose]: at(0.5, -0.1) }) })), "cabeza");
  assert.equal(framingIssue(complete({ face: face(at(0.5, -0.02)) })), "cabeza", "frente cortada");
  assert.equal(framingIssue(complete({ pose: person({ [POSE.leftShoulder]: at(1.1, 0.4) }) })), "hombros");
  assert.equal(framingIssue(complete({ pose: person({ [POSE.rightHip]: at(0.4, 0.9, 0.2) }) })), "caderas", "MediaPipe la adivina, pero no se ve");
  assert.equal(framingIssue(complete({ face: null })), null, "el rostro tiene su propio indicador");
});

test("persona encuadrada y cámara fluida: los cinco indicadores en verde", () => {
  const r = simulate().evaluate(1500);
  assert.deepEqual(r.checks, { framing: true, leftHand: true, rightHand: true, face: true, camera: true });
  assert.equal(r.ready, true);
  assert.equal(r.framingIssue, null);
  assert.ok(Math.abs((r.cameraFps ?? 0) - 30) < 1.5);
  assert.ok(Math.abs((r.detectionFps ?? 0) - 8) <= 1);
});

test("mano derecha fuera de cuadro: solo ese indicador en rojo y no se puede grabar", () => {
  const r = simulate({ frame: () => complete({ rightHand: null }) }).evaluate(1500);
  assert.deepEqual(r.checks, { framing: true, leftHand: true, rightHand: false, face: true, camera: true });
  assert.equal(r.ready, false);
});

test("perder una capa un instante no cambia el indicador; perderla seguido sí", () => {
  assert.equal(simulate({ frame: (i) => complete({ leftHand: i % 8 === 0 ? null : hand(0.8, 0.7) }) }).evaluate(1500).checks.leftHand, true);
  assert.equal(simulate({ frame: (i) => complete({ leftHand: i % 2 === 0 ? null : hand(0.8, 0.7) }) }).evaluate(1500).checks.leftHand, false);
});

test("si el encuadre falla, se reporta el problema más frecuente", () => {
  const r = simulate({
    frame: (i) => complete({ pose: i % 4 === 0 ? null : person({ [POSE.leftHip]: at(0.5, 1.2) }) }),
  }).evaluate(1500);
  assert.equal(r.checks.framing, false);
  assert.equal(r.framingIssue, "caderas");
});

test("la cámara lenta bloquea; la detección lenta solo se informa", () => {
  const slowCamera = simulate({ cameraFps: 15 }).evaluate(1500);
  assert.equal(slowCamera.checks.camera, false);
  assert.equal(slowCamera.ready, false);
  const slowDetection = simulate({ detectionFps: 4 }).evaluate(1500);
  assert.equal(slowDetection.ready, true);
  assert.ok((slowDetection.detectionFps ?? 9) < 6);
});

test("con una detección por segundo los indicadores igual se deciden, pero no con detecciones viejas", () => {
  const w = simulate({ detectionFps: 1 }); // de 0 a 1 s
  assert.equal(w.evaluate(1900).ready, true);
  assert.equal(w.evaluate(1900).detectionFps, 1);
  assert.equal(w.evaluate(3500).checks.face, null);
});

test("sin datos los indicadores están pendientes, y si la cámara se congela se ponen en rojo", () => {
  const w = new PrecheckWindow();
  const empty = w.evaluate(0);
  assert.deepEqual(empty.checks, { framing: null, leftHand: null, rightHand: null, face: null, camera: null });
  assert.equal(empty.ready, false);
  w.addCameraFrame(0, 1);
  assert.equal(w.evaluate(100).cameraFps, null);
  const frozen = simulate().evaluate(4000);
  assert.equal(frozen.cameraFps, 0);
  assert.equal(frozen.checks.camera, false);
  assert.equal(frozen.ready, false);
});

test("el recorte del rostro sigue a la cabeza, pero no tiembla con ella", () => {
  const body = (x: number) =>
    person({ [POSE.nose]: at(x, 0.2), [POSE.leftShoulder]: at(x + 0.1, 0.4), [POSE.rightShoulder]: at(x - 0.1, 0.4) });
  const first = faceCrop(body(0.5), 1000, 500, null);
  assert.ok(Math.abs(first.size - 320) < 1e-6, "1.6 veces los 200 pixeles entre hombros");
  assert.ok(Math.abs(first.x + first.size / 2 - 500) < 1e-6 && Math.abs(first.y + first.size / 2 - 100) < 1e-6);
  assert.equal(faceCrop(body(0.52), 1000, 500, first), first);
  assert.notEqual(faceCrop(body(0.7), 1000, 500, first), first);
  assert.equal(faceCrop(person(), 1000, 500, null).size, 64, "nunca un recorte vacío");
});

test("los puntos del recorte vuelven a coordenadas de la imagen completa", () => {
  const [p] = fromCrop([{ x: 0.5, y: 1, z: 0.1 }], { x: 200, y: 100, size: 100 }, 1000, 500);
  assert.deepEqual(p, { x: 0.25, y: 0.4, z: 0.01 });
});

test("un cuadro lento de MediaPipe no se confunde con una cámara lenta", () => {
  const w = new PrecheckWindow();
  w.addCameraFrame(0, 1);
  w.addCameraFrame(1200, 37); // el hilo estuvo ocupado 1.2 s, pero la cámara siguió a 30 fps
  assert.equal(Math.round(w.evaluate(1300).cameraFps ?? 0), 30);
});

test("al reabrir la cámara, el contador que vuelve a empezar no da fps negativos", () => {
  const w = new PrecheckWindow();
  w.addCameraFrame(0, 500);
  w.addCameraFrame(500, 3);
  assert.equal(w.evaluate(600).cameraFps, null);
  w.addCameraFrame(1000, 18);
  assert.equal(w.evaluate(1000).cameraFps, 30);
});

const named = (name: string) => Object.assign(new Error(name), { name });

function fakeMedia(...answers: (Error | string)[]) {
  const asked: MediaTrackConstraints[] = [];
  return {
    asked,
    getUserMedia: async (c?: MediaStreamConstraints) => {
      asked.push(c?.video as MediaTrackConstraints);
      const answer = answers[asked.length - 1];
      if (answer instanceof Error) throw answer;
      return answer as unknown as MediaStream;
    },
  };
}

test("la cámara pide 1280 × 720 y cae a 640 × 480 solo si el equipo no lo da", async () => {
  const hd = fakeMedia("hd");
  assert.equal(await openCamera(hd), "hd");
  assert.deepEqual(hd.asked[0].width, { exact: 1280 });

  const vga = fakeMedia(named("OverconstrainedError"), "vga");
  assert.equal(await openCamera(vga), "vga");
  assert.deepEqual(vga.asked[1].width, { ideal: 640 });

  const direct = fakeMedia("vga");
  await openCamera(direct, "vga");
  assert.deepEqual(direct.asked[0].width, { ideal: 640 });

  const denied = fakeMedia(named("NotAllowedError"));
  await assert.rejects(openCamera(denied), /NotAllowedError/);
  assert.equal(denied.asked.length, 1, "si la persona dijo que no, no se vuelve a preguntar");
});

test("cada falla de cámara tiene su causa", () => {
  assert.equal(cameraFailure(named("NotAllowedError")), "denied");
  assert.equal(cameraFailure(named("NotReadableError")), "busy");
  assert.equal(cameraFailure(named("NotFoundError")), "unavailable");
  assert.equal(cameraFailure("raro"), "unavailable");
});

test("el dibujo usa un color fijo por capa y con null solo limpia", () => {
  const colors: string[] = [];
  let segments = 0;
  let squares = 0;
  let cleared = 0;
  const ctx = {
    clearRect: () => void cleared++,
    beginPath: () => undefined,
    moveTo: () => undefined,
    lineTo: () => void segments++,
    stroke: () => undefined,
    fillRect: () => void squares++,
    lineWidth: 0,
    lineCap: "butt" as CanvasLineCap,
    fillStyle: "",
    set strokeStyle(c: string) {
      colors.push(c);
    },
  };
  drawLiveFrame(ctx, complete(), 640, 480);
  assert.deepEqual(colors, [LAYER_COLORS.cuerpo, LAYER_COLORS.manos, LAYER_COLORS.manos]);
  assert.equal(segments, POSE_EDGES.length + 2 * HAND_EDGES.length);
  assert.equal(squares, 478 + 42);
  drawLiveFrame(ctx, null, 640, 480);
  drawLiveFrame(ctx, { pose: null, face: null, leftHand: null, rightHand: null, blendshapes: [] }, 640, 480);
  assert.equal(cleared, 3);
  assert.equal(squares, 478 + 42);
});
