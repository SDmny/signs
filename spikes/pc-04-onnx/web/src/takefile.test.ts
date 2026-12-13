import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { gunzip } from "../../../pc-03-codec/codec.ts";
import { activeRange, isGzip, readLabeledTake } from "./takefile.ts";

const FILE = new URL("../../fixtures/model-sintetico/parity/sint-phr_urg_006-16.lsm.json.gz", import.meta.url);

test("lee la toma comprimida o ya descomprimida por el navegador", async () => {
  const gz = new Uint8Array(await readFile(FILE));
  assert.equal(isGzip(gz), true);
  const plain = await gunzip(gz);
  assert.equal(isGzip(plain), false);
  const a = await readLabeledTake(gz);
  const b = await readLabeledTake(plain);
  assert.equal(a.entryId, "phr_urg_006");
  assert.equal(a.raw.frameCount, b.raw.frameCount);
  const [s, e] = activeRange(a);
  assert.ok(s > 0 && e < a.raw.frameCount - 1);
  assert.deepEqual(activeRange({ ...a, segments: [] }), [0, a.raw.frameCount - 1]);
});
