import assert from "node:assert/strict";
import { test } from "node:test";
import { createSeed } from "../data/seed.ts";
import { catalogRows, countByStatus, filterCatalog } from "./catalog.ts";
import { countByState, coverage } from "./selectors.ts";

const db = createSeed();
const rows = catalogRows(coverage(db, "pkg_urgencias"), db.variants);
const statusOf = (id: string) => rows.find((r) => r.entry.id === id)?.status;

test("el estado de una entrada dice qué sigue", () => {
  assert.equal(statusOf("phr_urg_004"), "falta_video");
  assert.equal(statusOf("phr_urg_001"), "en_progreso");
  const [ready] = catalogRows(coverage(db, "pkg_urgencias", {}), db.variants);
  assert.deepEqual([ready.entry.id, ready.status, ready.takes], ["phr_urg_001", "por_grabar", 0]);
  const full = { ...countByState([]), validado_autor: 30, rechazado: 4 };
  const [done] = catalogRows(coverage(db, "pkg_urgencias", { phr_urg_001: full }), db.variants);
  assert.deepEqual([done.status, done.takes], ["completa", 30]);
  assert.equal(Object.values(countByStatus(rows)).reduce((a, b) => a + b, 0), rows.length);
});

test("buscar sin acentos, por varias palabras, tipo y estado", () => {
  const find = (query: string) => filterCatalog(rows, { query, kind: "todo", status: "todo" }).map((r) => r.entry.id);
  assert.deepEqual(find("estomago"), ["sgn_cue_estomago"]);
  assert.deepEqual(find("DUELE donde"), ["phr_urg_004"]);
  assert.equal(find("  ").length, rows.length);
  assert.equal(filterCatalog(rows, { query: "", kind: "phrase", status: "todo" }).length, 10);
  assert.ok(filterCatalog(rows, { query: "", kind: "todo", status: "falta_video" }).every((r) => r.status === "falta_video"));
});
