import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  INT16_MAX,
  base64ToBytes,
  bytesToBase64,
  decodeTake,
  encodeTake,
  packBitset,
  packFloat32,
  packInt16,
  packUint32,
  packUint8Unit,
  readTakeFile,
  sha256Hex,
  unpackBitset,
  unpackFloat32,
  unpackInt16,
  unpackUint32,
  unpackUint8Unit,
  writeTakeFile,
} from "./codec.ts";
import { GOLDEN_FRAMES, expectedOutput, maxCoordError, measure } from "./metrics.ts";
import { rng, syntheticMeta, syntheticTake } from "./synthetic.ts";

const golden = new URL("./golden/", import.meta.url);

test("base64 ida y vuelta, también con más de 32 KB", () => {
  const bytes = new Uint8Array(70_000).map((_, i) => (i * 7) & 255);
  assert.deepEqual(base64ToBytes(bytesToBase64(bytes)), bytes);
});

test("int16: error máximo de media escala, cuadros sin detección en 0 y recorte fuera de rango", () => {
  const stats = { clamped: 0 };
  const values = [0.12345, -0.98765, 4, -4, 0.5, 0.5];
  const out = unpackInt16(packInt16(values, 2, [true, true, false], stats));
  assert.ok(Math.abs(out[0] - 0.12345) <= 0.00005 + 1e-12);
  assert.ok(Math.abs(out[1] + 0.98765) <= 0.00005 + 1e-12);
  assert.equal(out[2], INT16_MAX * 0.0001);
  assert.equal(out[3], -32768 * 0.0001);
  assert.deepEqual([out[4], out[5]], [0, 0]);
  assert.equal(stats.clamped, 2);
});

test("uint8, uint32, float32 y bitset ida y vuelta", () => {
  assert.deepEqual(Array.from(unpackUint8Unit(packUint8Unit([0, 1, 2, -1]))), [0, 1, 1, 0]);
  assert.deepEqual(Array.from(unpackUint32(packUint32([0, 33, 4_000_000_000]))), [0, 33, 4_000_000_000]);
  assert.deepEqual(Array.from(unpackFloat32(packFloat32([0.5, -2.25]))), [0.5, -2.25]);
  const flags = [true, false, true, true, false, false, false, false, true];
  assert.equal(packBitset(flags).length, 2);
  assert.deepEqual(unpackBitset(packBitset(flags), flags.length), flags);
});

test("una toma de 5 s cabe en menos de 1 MB con error menor a 0.0001 (PC-REQ-03 y 04)", async () => {
  for (const mode of ["realista", "ruido"] as const) {
    const m = await measure(syntheticTake(150, 30, mode), syntheticMeta());
    assert.ok(m.gzipBytes < 1024 * 1024, `${mode}: ${m.gzipBytes} bytes`);
    assert.ok(m.maxCoordError < 0.0001, `${mode}: error ${m.maxCoordError}`);
    assert.equal(m.clamped, 0);
  }
});

test("el archivo conserva metadatos y se lee igual que se escribió", async () => {
  const raw = syntheticTake(20, 30, "realista", 7);
  const file = await writeTakeFile(raw, syntheticMeta("t-1"));
  const back = await readTakeFile(file);
  assert.equal(back.frameCount, 20);
  assert.deepEqual(back.mask, raw.mask);
  assert.deepEqual(back.timestampsMs, raw.timestampsMs);
  assert.ok(maxCoordError(raw, back) <= 0.00005 + 1e-12);
  const doc = encodeTake(raw, syntheticMeta("t-1"));
  assert.equal(doc.sample_id, "t-1");
  assert.equal(doc.signer.region, "MX-BETA");
});

test("decodeTake rechaza esquemas ajenos y arreglos incompletos", () => {
  const doc = encodeTake(syntheticTake(15), syntheticMeta());
  assert.throws(() => decodeTake({ ...doc, schema: "otra-cosa" } as never), /schema inesperado/);
  assert.throws(() => decodeTake({ ...doc, schema_version: "2.0.0" }), /no soportada/);
  const cut = { ...doc, landmarks: { ...doc.landmarks, face: bytesToBase64(new Uint8Array(4)) } };
  assert.throws(() => decodeTake(cut), /face: 2 valores/);
});

test("el generador sintético es reproducible", () => {
  const a = rng(1);
  const b = rng(1);
  assert.equal(a(), b());
  assert.deepEqual(syntheticTake(15).face, syntheticTake(15).face);
});

test("la toma dorada se decodifica igual que expected.json (contrato con Python)", async () => {
  const file = new Uint8Array(await readFile(new URL("pc03-golden-0001.lsm.json.gz", golden)));
  const expected = JSON.parse(await readFile(new URL("expected.json", golden), "utf8"));
  const sha = await sha256Hex(file);
  assert.equal(sha, expected.file_sha256);
  const actual = expectedOutput(await readTakeFile(file), sha) as Record<string, any>;
  assert.deepEqual(actual.frames, GOLDEN_FRAMES);
  assert.deepEqual(actual.mask, expected.mask);
  assert.deepEqual(actual.timestamps_ms, expected.timestamps_ms);
  for (const name of ["pose", "pose_world", "face", "left_hand", "right_hand", "face_blendshapes", "pose_visibility", "normalization_per_frame"]) {
    assert.equal(actual[name].length, expected[name].length, name);
    assert.ok(Math.abs(actual[name].sum - expected[name].sum) < 1e-5 * actual[name].length, name);
    for (const f of GOLDEN_FRAMES) {
      const got: number[] = actual[name].frames[f];
      got.forEach((v, i) => assert.ok(Math.abs(v - expected[name].frames[f][i]) < 1e-5, `${name}[${f}][${i}]`));
    }
  }
});
