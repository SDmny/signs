import assert from "node:assert/strict";
import { test } from "node:test";
import { readTakeFile, writeTakeFile } from "@signs/codec";
import { syntheticHand, syntheticMeta } from "@signs/codec/synthetic";
import type { Sample } from "../domain/types.ts";
import { syntheticTakeFile } from "./test-take.ts";
import { trimTake } from "./trim.ts";

const source: Sample = {
  id: "original",
  entryId: "phr_urg_001",
  variantId: "phr_urg_001-v1",
  signerId: "autor",
  consentId: "c1",
  provenance: "beta",
  state: "validado_autor",
  createdAt: "2026-12-27T00:00:00Z",
  quality: { fps: 25, leftHand: 1, rightHand: 1, face: 1, durationMs: 4960, sizeKb: 300 },
  path: "samples/autor/original.lsm.json.gz",
  sha256: "a".repeat(64),
  trim: null,
  file: "nube",
};
const request = (startMs: number, endMs: number) => ({ id: "recorte", path: "samples/autor/recorte.lsm.json.gz", createdAt: "2026-12-27T01:00:00Z", startMs, endMs });

test("recortar 10 cuadros: archivo nuevo que pasa el validador, con los mismos puntos y la original intacta", async () => {
  const file = await syntheticTakeFile("original");
  const before = file.bytes.slice();
  const { doc, raw } = await readTakeFile(file.bytes);
  const at = (frame: number) => raw.timestampsMs[frame];
  const take = await trimTake(source, file.bytes, request(at(10), at(124)));
  assert.deepEqual(file.bytes, before);
  assert.equal(take.file.frameCount, 115);
  assert.notEqual(take.file.sha256, file.sha256);

  const cut = await readTakeFile(take.file.bytes);
  assert.ok(cut.raw.kind === "holistic" && raw.kind === "holistic");
  assert.equal(cut.doc.sample_id, "recorte");
  assert.deepEqual([cut.doc.signer, cut.doc.provenance, cut.doc.capture.session_id, cut.doc.capture.captured_at, cut.doc.capture.calibration], [
    doc.signer, doc.provenance, doc.capture.session_id, doc.capture.captured_at, doc.capture.calibration,
  ]);
  assert.deepEqual(cut.raw.rightHand, raw.rightHand.slice(10 * 63)); // cortar no vuelve a redondear
  assert.deepEqual(cut.raw.poseVisibility, raw.poseVisibility.slice(10 * 33));
  assert.equal(cut.raw.timestampsMs[0], 0);
  assert.equal(cut.doc.quality.duration_ms, at(124) - at(10));

  assert.deepEqual([take.sessionId, take.signerId], ["sesion-sintetica-1", "autor"]);
  const { state, derivedFrom, trim, file: where, quality, consentId } = take.sample;
  assert.deepEqual([state, derivedFrom, trim, where, consentId], ["borrador", "original", { startMs: at(10), endMs: at(124) }, "equipo", "c1"]);
  assert.equal(quality.durationMs, at(124) - at(10));
});

test("las señas marcadas dentro de la frase se recorren con el recorte", async () => {
  const { raw } = await readTakeFile((await syntheticTakeFile("original")).bytes);
  const meta = syntheticMeta("phrase", "original", 25);
  const segments = [
    { gloss: "TU", start_frame: 0, end_frame: 20 },
    { gloss: "NOMBRE", start_frame: 25, end_frame: 60 },
    { gloss: "CUÁL", start_frame: 61, end_frame: 110 },
  ];
  const { bytes } = await writeTakeFile(raw, { ...meta, entry: { ...meta.entry, segments } });
  const take = await trimTake(source, bytes, request(raw.timestampsMs[30], raw.timestampsMs[100]));
  const { doc } = await readTakeFile(take.file.bytes);
  assert.deepEqual(doc.entry.segments, [
    { gloss: "NOMBRE", start_frame: 0, end_frame: 30 },
    { gloss: "CUÁL", start_frame: 31, end_frame: 70 },
  ]);
  const plain = await writeTakeFile(raw, { ...meta, entry: { entry_id: "e", variant_id: "v", kind: "phrase", gloss: "X" }, capture: { ...meta.capture, calibration: undefined } });
  const { doc: bare } = await readTakeFile((await trimTake(source, plain.bytes, request(0, 2000))).file.bytes);
  assert.deepEqual([bare.entry.segments, bare.capture.calibration], [undefined, undefined]);
});

test("no se recortan letras ni tramos de menos de 5 cuadros", async () => {
  const letter = await writeTakeFile(syntheticHand(), syntheticMeta("fingerspelling", "letra", 15));
  await assert.rejects(trimTake(source, letter.bytes, request(0, 600)), /letras/);
  const { bytes } = await syntheticTakeFile("original");
  await assert.rejects(trimTake(source, bytes, request(0, 100)));
  await assert.rejects(trimTake(source, bytes, request(9000, 9900)));
});
