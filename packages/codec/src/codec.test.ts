import assert from "node:assert/strict";
import { test } from "node:test";
import {
  INT16_MAX,
  base64ToBytes,
  bytesToBase64,
  decodeSample,
  encodeSample,
  gunzip,
  packBitset,
  packFloat32,
  packInt16,
  packUint32,
  packUint8Unit,
  readTakeFile,
  sha256Hex,
  sliceTake,
  unpackBitset,
  unpackFloat32,
  unpackInt16,
  unpackUint32,
  unpackUint8Unit,
  validate,
  writeTakeFile,
  type RawHandTake,
  type RawHolisticTake,
  type RawTake,
} from "./index.ts";
import { rng, syntheticHand, syntheticHolistic, syntheticMeta } from "./synthetic.ts";

const maxDiff = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let m = 0;
  for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i]));
  return m;
};

test("base64 ida y vuelta, también con más de 32 KB", () => {
  const bytes = new Uint8Array(70_000).map((_, i) => (i * 7) & 255);
  assert.deepEqual(base64ToBytes(bytesToBase64(bytes)), bytes);
});

test("int16: error de media escala, recorte fuera de rango y cuadros sin detección en 0", () => {
  const stats = { clamped: 0 };
  const values = [0.12345, -0.5, 4, -4, 0.3, 0.3];
  const out = unpackInt16(packInt16(values, 2, [true, true, false], stats));
  assert.ok(Math.abs(out[0] - 0.12345) <= 0.00005 + 1e-12);
  assert.equal(out[2], INT16_MAX * 0.0001);
  assert.equal(out[3], -32768 * 0.0001);
  assert.deepEqual([out[4], out[5]], [0, 0]);
  assert.equal(stats.clamped, 2);
});

test("uint8, uint32, float32 y bitset ida y vuelta", () => {
  assert.ok(maxDiff(unpackUint8Unit(packUint8Unit([0, 0.5, 1, 1.7, -1])), [0, 0.5, 1, 1, 0]) <= 1 / 510 + 1e-12);
  assert.deepEqual(Array.from(unpackUint32(packUint32([0, 33, 4_000_000_000]))), [0, 33, 4_000_000_000]);
  assert.deepEqual(Array.from(unpackFloat32(packFloat32([0.25, -1.5]))), [0.25, -1.5]);
  const flags = [true, false, true, true, false, false, false, true, true];
  assert.deepEqual(unpackBitset(packBitset(flags), flags.length), flags);
});

test("toma de frase: escribe, valida, lee y conserva los valores (error < 1e-4)", async () => {
  const raw = syntheticHolistic();
  const file = await writeTakeFile(raw, syntheticMeta("phrase", "s1", 20));
  assert.ok(file.bytes.length < 1_000_000, `pesa ${file.bytes.length} bytes`);
  assert.equal(file.sha256, await sha256Hex(file.bytes));
  const back = (await readTakeFile(file.bytes)).raw as RawHolisticTake;
  assert.equal(back.kind, "holistic");
  assert.ok(maxDiff(back.rightHand, raw.rightHand.map((v, i) => (raw.mask.right_hand[Math.floor(i / 63)] ? v : 0))) < 1e-4);
  assert.ok(maxDiff(back.pose, raw.pose) < 1e-4);
  assert.deepEqual(back.mask, raw.mask);
  assert.deepEqual(back.timestampsMs, raw.timestampsMs);
});

test("toma de deletreo: solo la mano dominante", async () => {
  const raw = syntheticHand();
  const file = await writeTakeFile(raw, syntheticMeta("fingerspelling", "s2", 15));
  assert.ok(!("face" in file.doc.landmarks));
  const back = (await readTakeFile(file.bytes)).raw as RawHandTake;
  assert.equal(back.kind, "hand");
  assert.deepEqual(back.mask.hand, raw.mask.hand);
  assert.ok(file.bytes.length < 10_000);
});

test("lee una toma que el navegador ya descomprimió (Content-Encoding: gzip)", async () => {
  const file = await writeTakeFile(syntheticHand(), syntheticMeta("fingerspelling", "s3", 15));
  const plain = await gunzip(file.bytes);
  assert.equal((await readTakeFile(plain)).doc.sample_id, "s3");
});

test("el validador rechaza tomas sin los campos de 1.1.0", async () => {
  const { doc } = await writeTakeFile(syntheticHolistic(30), syntheticMeta("phrase", "s4", 20));
  const sinDevice = structuredClone(doc) as unknown as { capture: Record<string, unknown> };
  delete sinDevice.capture.device;
  assert.deepEqual(validate("sample", sinDevice).errors, ["/capture: falta device"]);

  const sinSesion = structuredClone(doc) as unknown as { capture: Record<string, unknown> };
  delete sinSesion.capture.session_id;
  assert.equal(validate("sample", sinSesion).valid, false);

  const corta = structuredClone(doc) as unknown as { capture: { frame_count: number } };
  corta.capture.frame_count = 4;
  assert.equal(validate("sample", corta).valid, false);
});

test("una toma de deletreo con el extractor de Holistic no pasa, ni una frase sin rostro", async () => {
  const hand = (await writeTakeFile(syntheticHand(), syntheticMeta("fingerspelling", "s5", 15))).doc;
  const mal = structuredClone(hand) as unknown as { capture: { extractor: { name: string } } };
  mal.capture.extractor.name = "mediapipe-holistic-tasks-vision";
  assert.equal(validate("sample", mal).valid, false);

  const frase = (await writeTakeFile(syntheticHolistic(30), syntheticMeta("phrase", "s6", 20))).doc;
  const sinRostro = structuredClone(frase) as unknown as { landmarks: Record<string, unknown> };
  delete sinRostro.landmarks.face;
  assert.deepEqual(validate("sample", sinRostro).errors, ["/landmarks: falta face"]);
});

test("readTakeFile da un error legible si el archivo no cumple el esquema", async () => {
  const bytes = new TextEncoder().encode(JSON.stringify({ schema: "lsm-studio/sample" }));
  await assert.rejects(readTakeFile(bytes), /No cumple el esquema sample 1\.1\.0/);
});

test("encodeSample no mezcla formas: mano con frase, o Holistic con deletreo", () => {
  assert.throws(() => encodeSample(syntheticHand(), syntheticMeta("phrase", "x", 15)), /fingerspelling/);
  assert.throws(() => encodeSample(syntheticHolistic(20), syntheticMeta("fingerspelling", "x", 20)), /mano dominante/);
});

test("decodeSample detecta arreglos del tamaño equivocado", async () => {
  const { doc } = await writeTakeFile(syntheticHolistic(30), syntheticMeta("phrase", "s7", 20));
  const roto = structuredClone(doc);
  roto.capture.frame_count = 31;
  assert.throws(() => decodeSample(roto), /timestamps_ms: 30 valores, se esperaban 31/);
});

test("los manifiestos de paquete y de modelo también se validan", () => {
  const manifest = {
    schema: "lsm-studio/package",
    schema_version: "1.1.0",
    package: { slug: "urgencias-primer-contacto", version: "0.1.0-beta" },
    norm_version: "v1",
    published_at: "2026-12-13T00:00:00Z",
    samples: [{ sample_id: "s1", path: "samples/u/s1.lsm.json.gz", sha256: "a".repeat(64), entry_id: "phr_urg_001", kind: "phrase", signer_id: "u", session_id: "x", provenance: "beta" }],
  };
  assert.equal(validate("package", manifest).valid, true);
  assert.equal(validate("package", { ...manifest, package: { slug: "x", version: "1.0" } }).valid, false);
  assert.equal(validate("model", { schema: "lsm-studio/model" }).valid, false);
});

test("el generador sintético es reproducible", () => {
  const a = rng(3);
  const b = rng(3);
  assert.equal(a(), b());
  assert.deepEqual(syntheticHand(10, 15, 1).hand, syntheticHand(10, 15, 1).hand);
});

test("un tramo copia los cuadros exactos, reinicia el tiempo y no toca la toma original", () => {
  for (const raw of [syntheticHolistic(40), syntheticHand(40)] as RawTake[]) {
    const before = structuredClone(raw);
    const cut = sliceTake(raw, 5, 35);
    assert.deepEqual(raw, before);
    assert.equal(cut.frameCount, 30);
    assert.deepEqual([cut.timestampsMs[0], cut.timestampsMs[29]], [0, raw.timestampsMs[34] - raw.timestampsMs[5]]);
    assert.deepEqual(cut.normPerFrame, raw.normPerFrame.slice(15, 105));
    if (cut.kind === "holistic" && raw.kind === "holistic") {
      assert.deepEqual(cut.face, raw.face.slice(5 * 478 * 3, 35 * 478 * 3));
      assert.deepEqual(cut.mask.right_hand, raw.mask.right_hand.slice(5, 35));
    }
    for (const [a, b] of [[-1, 10], [10, 10], [0, 41], [0.5, 10]]) assert.throws(() => sliceTake(raw, a, b), RangeError);
  }
});
