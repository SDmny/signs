import assert from "node:assert/strict";
import { test } from "node:test";
import { readTakeFile, writeTakeFile } from "@signs/codec";
import { syntheticHand, syntheticHolistic } from "@signs/codec/synthetic";
import { createSeed } from "../data/seed.ts";
import { provenanceFor, qualityWarnings } from "../domain/samples.ts";
import { framesFromTake } from "../skeleton/from-take.ts";
import { ExtractionQueue } from "./queue.ts";
import { createSessionStore } from "./session.ts";
import { isFingerspelling, parseQuality, serializeQuality, takeMeta, type TakeContext } from "./take-meta.ts";

const storage = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
};
const calibration = { brow_eye: 0.29, frames: 5 };
const quality = { fps: 24.98765, durationMs: 4000, face: 1, leftHand: 0.33333, rightHand: 0.9, startsHandsUp: true, endsHandsUp: false };
const tick = () => new Promise((r) => setTimeout(r, 0));

function context(over: Partial<TakeContext> = {}): TakeContext {
  const { entries, profiles } = createSeed();
  return {
    sampleId: "toma-1",
    entry: entries[0],
    variantId: "phr_urg_001-v1",
    signerId: "persona-1",
    profile: profiles[0],
    consentId: "c1",
    session: { id: "sesion-1", calibration },
    capturedAt: "2026-12-27T17:00:00.000Z",
    ...over,
  };
}

test("dos tomas de la misma sesión: archivos que pasan el validador, con el mismo session_id y su calibración", async () => {
  const raw = syntheticHolistic(120, 24);
  const device = { width: 1280, height: 720 };
  const extractor = { name: "mediapipe-holistic-tasks-vision", version: "1.3.0", fps: 24 } as const;
  const write = (sampleId: string) => writeTakeFile(raw, takeMeta(context({ sampleId }), device, extractor, serializeQuality(quality)));
  const [a, b] = [await write("toma-1"), await write("toma-2")];
  assert.equal(a.doc.capture.session_id, b.doc.capture.session_id);
  assert.deepEqual(a.doc.capture.calibration, calibration);
  assert.notEqual(a.sha256, b.sha256);
  assert.ok(a.bytes.length < 1024 * 1024);
  assert.deepEqual([a.doc.provenance, a.doc.signer.dominant_hand, a.doc.signer.region], ["beta", "right", "MX-BETA"]);

  const { doc, raw: decoded } = await readTakeFile(a.bytes);
  const take = framesFromTake(doc, decoded);
  assert.deepEqual([take.frames.length, take.fps, take.aspect], [120, 24, 1280 / 720]);
  assert.equal(take.frames[0].rightHand, null); // manos abajo
  assert.equal(take.frames[60].rightHand?.length, 21);
  assert.equal(take.frames[5].face, null); // rostro perdido en ese cuadro
  assert.equal(take.frames[60].face?.leftBrow.length, 5);
  assert.throws(() => framesFromTake(doc, syntheticHand()), /deletreo/);
});

test("un señante zurdo y un cuadro sin pose", () => {
  const { profiles } = createSeed();
  const zurdo = { ...profiles[0], dominantHand: "izquierda" as const };
  const extractor = { name: "mediapipe-holistic-tasks-vision", version: "1.3.0", fps: 24 } as const;
  const meta = takeMeta(context({ profile: zurdo }), { width: 640, height: 480 }, extractor, {});
  assert.equal(meta.signer.dominant_hand, "left");
  const raw = syntheticHolistic(5);
  raw.pose.fill(0);
  const doc = { capture: { device: { width: 4, height: 3 }, extractor } } as Parameters<typeof framesFromTake>[0];
  assert.equal(framesFromTake(doc, raw).frames[0].pose, null);
});

test("métricas: van y vienen de la base; avisos de manos arriba", () => {
  const row = serializeQuality(quality);
  assert.deepEqual(row, {
    fps: 24.988, duration_ms: 4000, face_detected_ratio: 1, left_hand_detected_ratio: 0.333, right_hand_detected_ratio: 0.9,
    hands_up_at_start: 1, hands_up_at_end: 0,
  });
  const back = parseQuality(row, 300 * 1024);
  assert.deepEqual([back.fps, back.startsHandsUp, back.endsHandsUp, back.sizeKb], [24.988, true, false, 300]);
  assert.equal(parseQuality({}, 0).fps, 0);
  assert.equal(qualityWarnings(back).length, 1);
  assert.match(qualityWarnings({ ...back, startsHandsUp: false, endsHandsUp: true })[0], /terminó con las manos arriba/);
  assert.match(qualityWarnings({ ...back, endsHandsUp: true })[0], /empezó y terminó/);
  assert.deepEqual(qualityWarnings({ ...back, startsHandsUp: false }), []);
});

test("procedencia según la cuenta y qué se graba como deletreo", () => {
  assert.equal(provenanceFor({ isDemo: true, signerProfile: "autor_beta" }), "demo");
  assert.equal(provenanceFor({ isDemo: false, signerProfile: "autor_beta" }), "beta");
  assert.equal(provenanceFor({ isDemo: false, signerProfile: "sordo" }), "real");
  const { entries } = createSeed();
  assert.equal(entries.filter(isFingerspelling).length, 64);
});

test("sesión de grabación: por persona, sobrevive a recargar y termina cuando se pide", () => {
  const data = storage();
  let n = 0;
  const store = createSessionStore(data, () => `s${++n}`);
  let changes = 0;
  const stop = store.subscribe(() => changes++);
  assert.equal(store.get("ana"), null);
  store.start("ana", calibration);
  assert.deepEqual(store.get("ana"), { id: "s1", calibration });
  assert.equal(store.get("ana"), store.get("ana")); // mismo objeto: lo pide useSyncExternalStore
  assert.equal(store.get("beto"), null);
  assert.equal(createSessionStore(data).get("ana")?.id, "s1");
  store.end();
  assert.equal(store.get("ana"), null);
  assert.equal(changes, 2);
  stop();
  data.setItem("signs-sesion-de-grabacion", "{roto");
  assert.equal(createSessionStore(data).get("ana"), null);
});

test("cola: una a la vez, se detiene mientras se graba, suelta el video y sigue tras un error", async () => {
  const log: string[] = [];
  const queue = new ExtractionQueue<{ video: string }>(async ({ video }, gate, onProgress) => {
    log.push(`empieza ${video}`);
    onProgress(0.5);
    await gate();
    if (video === "b") throw new Error("video dañado");
    log.push(`termina ${video}`);
  });
  let changes = 0;
  const stop = queue.subscribe(() => changes++);
  queue.hold(true);
  queue.add("1", "Toma 1", { video: "a" });
  queue.add("2", "Toma 2", { video: "b" });
  queue.add("3", "Toma 3", { video: "c" });
  await tick();
  assert.deepEqual(log, []);
  assert.equal(queue.busy, true);
  assert.deepEqual(queue.getJobs().map((j) => j.status), ["extrayendo", "espera", "espera"]);
  queue.remove("1"); // la que está en marcha no se quita
  queue.remove("3");
  queue.hold(false);
  await tick();
  assert.deepEqual(log, ["empieza a", "termina a", "empieza b"]);
  assert.deepEqual(queue.getJobs().map((j) => [j.status, j.input, j.error]), [["lista", null, undefined], ["error", null, "video dañado"]]);
  assert.equal(queue.busy, false);
  queue.remove("2");
  assert.equal(queue.getJobs().length, 1);
  assert.ok(changes > 5);
  stop();
});
