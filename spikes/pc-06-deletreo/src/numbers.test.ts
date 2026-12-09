import assert from "node:assert/strict";
import { test } from "node:test";
import { parseNumber, waysToSign } from "./numbers.ts";

test("TREINTA UNO y TRES UNO dan 31", () => {
  assert.deepEqual(parseNumber(["30", "1"]), { ok: true, value: 31, form: "decena + unidad" });
  assert.deepEqual(parseNumber(["3", "1"]), { ok: true, value: 31, form: "dígitos seguidos" });
});

test("del 0 al 19 y las decenas son una sola seña", () => {
  assert.deepEqual(parseNumber(["15"]), { ok: true, value: 15, form: "una seña" });
  assert.deepEqual(parseNumber([40]), { ok: true, value: 40, form: "una seña" });
  assert.deepEqual(parseNumber(["0"]), { ok: true, value: 0, form: "una seña" });
});

test("dígitos seguidos sirven para tres cifras", () => {
  assert.deepEqual(parseNumber(["1", "0", "5"]), { ok: true, value: 105, form: "dígitos seguidos" });
});

test("formas que no existen se rechazan con un motivo", () => {
  for (const bad of [[], ["30", "0"], ["30", "15"], ["15", "3"], ["30", "40"], ["25"], ["x"]]) {
    const r = parseNumber(bad);
    assert.equal(r.ok, false, `${bad.join(" ")} debería fallar`);
    if (!r.ok) assert.ok(r.reason.length > 0);
  }
});

test("waysToSign da las dos formas de 20 a 99", () => {
  assert.deepEqual(waysToSign(31), [["30", "1"], ["3", "1"]]);
  assert.deepEqual(waysToSign(40), [["40"], ["4", "0"]]);
  assert.deepEqual(waysToSign(12), [["12"]]);
  assert.deepEqual(waysToSign(105), [["1", "0", "5"]]);
  for (const ways of [waysToSign(31), waysToSign(77)]) {
    const values = ways.map((w) => parseNumber(w));
    assert.ok(values.every((v) => v.ok));
  }
});
