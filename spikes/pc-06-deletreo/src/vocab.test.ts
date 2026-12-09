import assert from "node:assert/strict";
import { test } from "node:test";
import { allowedClasses, CLASSES, ENTRIES, LETTERS, modeOf, NUMBERS, spell, entryById, isLetter } from "./vocab.ts";

test("el alfabeto tiene 27 letras (con Ñ) y hay 28 números (0-19 y decenas)", () => {
  assert.equal(LETTERS.length, 27);
  assert.ok(LETTERS.includes("Ñ"));
  assert.equal(NUMBERS.length, 28);
  assert.deepEqual(NUMBERS.slice(18), ["18", "19", "20", "30", "40", "50", "60", "70", "80", "90"]);
  assert.equal(CLASSES.length, 27 + 28 + 1);
});

test("se graban 63 entradas: 27 letras, 8 dobles y 28 números; las dobles entrenan como su letra", () => {
  assert.equal(ENTRIES.length, 63);
  const ll = entryById("doble:L");
  assert.deepEqual(ll, { id: "doble:L", label: "L", kind: "doble", text: "LL" });
  assert.equal(entryById("no-existe"), undefined);
});

test("cada modo solo deja pasar sus clases y la clase nada", () => {
  const letras = allowedClasses("deletreo");
  const numeros = allowedClasses("numero");
  assert.equal(letras.filter(Boolean).length, 28);
  assert.equal(numeros.filter(Boolean).length, 29);
  assert.equal(modeOf("Ñ"), "deletreo");
  assert.equal(modeOf("30"), "numero");
  assert.equal(modeOf("_"), null);
});

test("spell separa un texto en letras del alfabeto, con Ñ y sin acentos ni espacios", () => {
  assert.deepEqual(spell("Llanos"), ["L", "L", "A", "N", "O", "S"]);
  assert.deepEqual(spell("Peña Gil"), ["P", "E", "Ñ", "A", "G", "I", "L"]);
  assert.equal(isLetter("É"), false);
});
