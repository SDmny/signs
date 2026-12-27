import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CALIBRATION_MS,
  CalibrationWindow,
  MIN_CALIBRATION_FACES,
  NEUTRAL_HOLD_MS,
  NeutralStop,
  POSE,
  browEye,
  handsUp,
  pickMimeType,
  type Point,
} from "./index.ts";
import { withGpu } from "./delegate.ts";
import { takeQuality } from "./quality.ts";
import { MAX_FRAMES, TakeRecorder, TakeTooLongError, TakeTooShortError, type HolisticFrame } from "./take-recorder.ts";

const DEVICE = { width: 1280, height: 720 };
const ASPECT = DEVICE.width / DEVICE.height;
const at = (x: number, y: number, visibility = 1): Point => ({ x, y, z: 0, visibility });
const points = (n: number, x: number, y: number) => Array.from({ length: n }, () => at(x, y));

/** Hombros a y = 0.3 y 0.2 de ancho; la muñeca derecha a la altura que se pida. */
function pose(wristY: number, visibility = 1): Point[] {
  const p = points(33, 0.5, 0.5);
  p[POSE.leftShoulder] = at(0.6, 0.3);
  p[POSE.rightShoulder] = at(0.4, 0.3);
  p[POSE.leftWrist] = at(0.6, 0.95);
  p[POSE.rightWrist] = at(0.4, wristY, visibility);
  return p;
}

const frame = (over: Partial<HolisticFrame> = {}): HolisticFrame => ({
  pose: pose(0.95),
  poseWorld: points(33, 0.1, 0.2),
  face: points(478, 0.5, 0.2),
  leftHand: null,
  rightHand: null,
  blendshapes: Array.from({ length: 52 }, () => 0.25),
  ...over,
});

test("manos arriba o abajo según los hombros", () => {
  assert.equal(handsUp(pose(0.4), ASPECT), true);
  assert.equal(handsUp(pose(0.95), ASPECT), false);
  assert.equal(handsUp(pose(0.4, 0.2), ASPECT), false); // la muñeca no se ve: MediaPipe la está adivinando
  assert.equal(handsUp(null, ASPECT), false);
  assert.equal(handsUp(points(33, 0.5, 0.5), ASPECT), false);
});

test("la toma termina 0.5 s después de bajar las manos, solo si hubo seña", () => {
  const stop = new NeutralStop();
  const run = (from: number, to: number, up: boolean) => {
    for (let t = from; t <= to; t += 100) if (stop.push(t, up)) return t;
    return null;
  };
  assert.equal(run(0, 1500, false), null); // todavía no empieza
  assert.equal(run(1600, 1800, true), null); // se acomodó, no es seña
  assert.equal(run(1900, 2900, false), null);
  assert.equal(run(3000, 4000, true), null);
  assert.equal(run(4100, 4300, false), null); // bajada corta a media seña
  assert.equal(run(4400, 4600, true), null);
  assert.equal(run(4700, 6000, false), 4700 + NEUTRAL_HOLD_MS);
});

function face(browLift: number, scale = 1): Point[] {
  const f = points(478, 0.5, 0.2);
  const put = (ids: number[], x: number, y: number) => ids.forEach((i) => (f[i] = at(0.5 + x * scale, 0.2 + y * scale)));
  put([33], -0.05, 0);
  put([133], -0.02, 0);
  put([362], 0.02, 0);
  put([263], 0.05, 0);
  put([70, 63, 105, 66, 107], -0.035, -0.03 - browLift);
  put([300, 293, 334, 296, 336], 0.035, -0.03 - browLift);
  return f;
}

test("la distancia ceja-ojo sube con las cejas y no cambia al acercarse a la cámara", () => {
  const neutral = browEye(face(0), 1);
  assert.ok(Math.abs(neutral - 0.3) < 1e-9);
  assert.ok(browEye(face(0.01), 1) > neutral * 1.2);
  assert.ok(Math.abs(browEye(face(0, 2), 1) - neutral) < 1e-9);
  assert.equal(browEye(points(478, 0.5, 0.5), 1), 0);
});

test("la calibración pide 2 s y varios rostros distintos", () => {
  const w = new CalibrationWindow();
  assert.equal(w.progress(0), 0);
  w.add(0, null, 1);
  const same = face(0);
  w.add(100, same, 1);
  w.add(200, same, 1); // el motor repite el rostro entre análisis
  w.add(300, points(478, 0.5, 0.5), 1); // rostro sin tamaño: no cuenta
  assert.equal(w.result(100 + CALIBRATION_MS), null);
  for (let i = 1; i < MIN_CALIBRATION_FACES; i++) w.add(400 * i, face(0), 1);
  assert.equal(w.result(1500), null);
  assert.deepEqual(w.result(100 + CALIBRATION_MS), { brow_eye: 0.3, frames: MIN_CALIBRATION_FACES });
});

test("el grabador junta los cuadros con sus máscaras, tiempos y marco del cuerpo", () => {
  const recorder = new TakeRecorder();
  recorder.push(frame({ rightHand: points(21, 0.4, 0.4) }), 40);
  recorder.push(frame({ face: null, pose: null, poseWorld: null }), 80.4);
  recorder.push(frame({ blendshapes: [] }), 120);
  recorder.push(frame(), 160);
  assert.throws(() => recorder.finish(DEVICE), TakeTooShortError);
  recorder.push(frame(), 200);
  const take = recorder.finish(DEVICE);
  assert.deepEqual([...take.timestampsMs], [0, 40, 80, 120, 160]);
  assert.deepEqual(take.mask.right_hand, [true, false, false, false, false]);
  assert.deepEqual(take.mask.face, [true, false, true, true, true]);
  assert.equal(take.face.length, 5 * 478 * 3);
  assert.deepEqual([take.faceBlendshapes[0], take.faceBlendshapes[52], take.faceBlendshapes[104]], [0.25, 0, 0]);
  assert.equal(take.poseVisibility[33], 0);
  const [cx, cy, scale] = take.normPerFrame.subarray(3, 6); // sin pose usa el cuadro anterior
  assert.ok(Math.abs(cx - 0.5 * ASPECT) < 1e-6 && Math.abs(cy - 0.3) < 1e-6 && Math.abs(scale - 0.2 * ASPECT) < 1e-6);
});

test("una toma de más de 600 cuadros se detiene con un aviso", () => {
  const recorder = new TakeRecorder();
  const empty = frame({ pose: null, poseWorld: null, face: null });
  for (let i = 0; i < MAX_FRAMES; i++) recorder.push(empty, i * 33);
  assert.throws(() => recorder.push(empty, 1e5), TakeTooLongError);
});

test("calidad: fps reales, manos contadas mientras se seña y aviso de manos arriba en los extremos", () => {
  const record = (ups: boolean[], hand: (i: number) => boolean) => {
    const recorder = new TakeRecorder();
    ups.forEach((up, i) => recorder.push(frame({ pose: pose(up ? 0.4 : 0.95), rightHand: hand(i) ? points(21, 0.4, 0.4) : null, face: i === 0 ? null : frame().face }), i * 50));
    return takeQuality(recorder.finish(DEVICE), DEVICE);
  };
  const up = Array.from({ length: 20 }, (_, i) => i >= 5 && i < 15);
  const good = record(up, (i) => i >= 6 && i < 15);
  assert.ok(Math.abs(good.fps - 20) < 1e-9);
  assert.equal(good.durationMs, 950);
  assert.deepEqual([good.rightHand, good.leftHand, good.face], [0.9, 0, 0.95]);
  assert.deepEqual([good.startsHandsUp, good.endsHandsUp], [false, false]);
  const cut = record(up.map((_, i) => i < 15), () => true);
  assert.deepEqual([cut.startsHandsUp, cut.endsHandsUp], [true, false]);
  assert.equal(record(up.map(() => false), (i) => i < 10).rightHand, 0.5); // sin seña: sobre toda la toma
});

test("formato de video y respaldo a CPU", async () => {
  assert.equal(pickMimeType(() => true), "video/webm;codecs=vp9");
  assert.equal(pickMimeType((t) => t === "video/mp4"), "video/mp4");
  assert.equal(pickMimeType(() => false), "");
  assert.equal(await withGpu(async (d) => d), "GPU");
  assert.equal(await withGpu(async (d) => (d === "GPU" ? Promise.reject(new Error("sin GPU")) : d)), "CPU");
});
