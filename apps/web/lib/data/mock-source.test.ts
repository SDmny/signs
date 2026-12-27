import { test } from "node:test";
import assert from "node:assert/strict";
import { createMockSource, isEmail, STORAGE_KEY, type KeyValueStorage } from "./mock-source.ts";
import { createSeed, slug } from "./seed.ts";
import { coverage, reviewInbox, totals, countByState, samplesOf, reviewsOf } from "../studio/selectors.ts";

const fixedNow = () => new Date("2026-12-12T12:00:00.000Z");

function memoryStorage(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

const quality = { fps: 30, leftHand: 0.95, rightHand: 0.97, face: 0.99, durationMs: 4200, sizeKb: 130 };

test("catálogo de la semilla: 10 frases, 111 entradas de vocabulario y deletreo", () => {
  const db = createSeed();
  assert.equal(db.entries.filter((e) => e.kind === "phrase").length, 10);
  assert.equal(db.entries.filter((e) => e.kind === "sign").length, 37 + 27 + 8 + 28 + 1);
  assert.equal(new Set(db.entries.map((e) => e.id)).size, db.entries.length);
  assert.equal(slug("Ñ"), "nn");
  assert.equal(db.entries.find((e) => e.id === "phr_urg_001")?.gloss, "TU NOMBRE ¿CUÁL?");
});

test("grabar, recortar, enviar y publicar como autor beta", () => {
  const src = createMockSource(undefined, fixedNow);
  const added = src.addSample({ entryId: "phr_urg_005", quality });
  assert.ok(added.ok);
  if (!added.ok) return;
  assert.equal(added.value.provenance, "beta");
  const trimmed = src.trimSample(added.value.id, 200, 3800);
  assert.ok(trimmed.ok);
  if (trimmed.ok) {
    assert.notEqual(trimmed.value.path, added.value.path);
    assert.equal(trimmed.value.quality.durationMs, 3600);
  }
  assert.equal(src.trimSample(added.value.id, 0, 100).ok, false);
  const sent = src.submitSample(added.value.id);
  assert.ok(sent.ok && sent.value.state === "validado_autor");
  const pub = src.publishVersion("pkg_urgencias", "minor", "Primera");
  assert.deepEqual(pub, { ok: true, value: "0.1.0-beta" });
  const log = src.getState().db.audit.map((a) => a.action);
  assert.ok(log.includes("sample.trim") && log.includes("package.publish"));
});

test("doble revisión demo hasta arbitraje y decisión del Curador", () => {
  const src = createMockSource(undefined, fixedNow);
  src.signInAs("u_contrib");
  const added = src.addSample({ entryId: "phr_urg_007", quality });
  assert.ok(added.ok);
  if (!added.ok) return;
  assert.equal(added.value.provenance, "demo");
  assert.ok(src.submitSample(added.value.id).ok);
  const scores = { configuracion: 4, movimiento: 4, ubicacion: 4, no_manual: 2, naturalidad: 4 };
  src.signInAs("u_interprete");
  assert.ok(reviewInbox(src.getState().db, src.getState().db.profiles[2]).some((s) => s.id === added.value.id));
  assert.ok(src.review(added.value.id, scores, "aprobar", "").ok);
  src.signInAs("u_sordo");
  assert.equal(src.review(added.value.id, scores, "rechazar", " ").ok, false);
  const r = src.review(added.value.id, scores, "rechazar", "Faltan las cejas");
  assert.ok(r.ok && r.value.state === "arbitraje");
  assert.equal(reviewsOf(src.getState().db, added.value.id).length, 2);
  assert.equal(src.arbitrate(added.value.id, "aprobar").ok, false);
  src.signInAs("u_curador");
  const a = src.arbitrate(added.value.id, "aprobar");
  assert.ok(a.ok && a.value.state === "validado");
});

test("permisos de la fuente simulada", async () => {
  const src = createMockSource(undefined, fixedNow);
  src.signInAs("u_estudiante");
  assert.equal(src.addSample({ entryId: "phr_urg_001", quality }).ok, false);
  assert.equal(src.publishVersion("pkg_urgencias", "patch", "").ok, false);
  assert.equal(src.invite({ displayName: "X", email: "x@y.z", role: "student", signerProfile: "aprendiz" }).ok, false);
  const entry = src.getState().db.entries[0];
  assert.equal((await src.saveEntry(entry)).ok, false);
  src.signInAs("nadie");
  assert.equal(src.getState().session.userId, "u_estudiante");
});

test("cuentas, roles y catálogo como Administrador", async () => {
  const src = createMockSource(undefined, fixedNow);
  assert.equal(src.invite({ displayName: "", email: "malo", role: "student", signerProfile: "aprendiz" }).ok, false);
  const inv = src.invite({ displayName: "Ana", email: "ana@demo.local", role: "contributor", signerProfile: "sordo" });
  assert.ok(inv.ok);
  if (!inv.ok) return;
  assert.equal(src.invite({ displayName: "Ana", email: "ana@demo.local", role: "student", signerProfile: "aprendiz" }).ok, false);
  assert.ok(src.setRole(inv.value.id, "deaf_validator").ok);
  assert.equal(src.setRole("u_autor", "student").ok, false);
  assert.ok(src.setActive(inv.value.id, false).ok);
  assert.equal(src.setActive("u_autor", false).ok, false);
  src.signInAs(inv.value.id);
  assert.equal(src.getState().session.userId, "u_autor");

  const entry = { ...src.getState().db.entries[0], id: "phr_nueva", spanish: "¿Te duele al respirar?", gloss: "TÚ RESPIRAR DOLOR" };
  assert.ok((await src.saveEntry(entry)).ok);
  assert.ok(src.getState().db.variants.some((v) => v.entryId === "phr_nueva"));
  assert.ok((await src.saveEntry({ ...entry, notes: "editada" })).ok);
  assert.equal((await src.saveEntry({ ...entry, gloss: " " })).ok, false);
  assert.equal((await src.setMasterVideo("phr_nueva", new File(["x"], "video.txt", { type: "text/plain" }))).ok, false);
  assert.deepEqual(await src.setMasterVideo("phr_nueva", new File(["x"], "Maestro.MP4", { type: "video/mp4" })), { ok: true, value: "master/phr_nueva.mp4" });
  src.signInAs("u_contrib");
  assert.equal((await src.setMasterVideo("phr_nueva", new File(["x"], "a.mp4", { type: "video/mp4" }))).ok, false);
  assert.equal((await src.masterVideoUrl("master/phr_nueva.mp4")).ok, false);
  await src.loadCatalog();
  assert.deepEqual(src.getState().catalog, { origin: "ejemplo", status: "ready" });
});

test("consentimiento: firmar, revocar retira las tomas y bloquea grabar", () => {
  const src = createMockSource(undefined, fixedNow);
  src.signInAs("u_contrib");
  const consentId = src.getState().db.consents.find((c) => c.profileId === "u_contrib")?.id as string;
  assert.equal(src.revokeConsent("con_autor").ok, false);
  const r = src.revokeConsent(consentId);
  assert.ok(r.ok && r.value > 0);
  assert.equal(src.revokeConsent(consentId).ok, false);
  assert.equal(src.addSample({ entryId: "phr_urg_001", quality }).ok, false);
  assert.equal(src.signConsent({ entrenamiento: false, publicacion_abierta: false, uso_comercial: false, video: false }).ok, false);
  assert.ok(src.signConsent({ entrenamiento: true, publicacion_abierta: false, uso_comercial: false, video: false }).ok);
  assert.ok(src.addSample({ entryId: "phr_urg_001", quality }).ok);
});

test("descartar y validaciones de toma", () => {
  const src = createMockSource(undefined, fixedNow);
  assert.equal(src.submitSample("nada").ok, false);
  assert.equal(src.discardSample("nada").ok, false);
  assert.equal(src.trimSample("nada", 0, 1000).ok, false);
  assert.equal(src.review("nada", { configuracion: 1, movimiento: 1, ubicacion: 1, no_manual: 1, naturalidad: 1 }, "aprobar", "").ok, false);
  assert.equal(src.arbitrate("nada", "aprobar").ok, false);
  const added = src.addSample({ entryId: "phr_urg_001", quality });
  if (!added.ok) return assert.fail();
  src.signInAs("u_curador");
  assert.equal(src.discardSample(added.value.id).ok, false);
  assert.equal(src.submitSample(added.value.id).ok, false);
  src.signInAs("u_autor");
  assert.ok(src.discardSample(added.value.id).ok);
  const validated = src.getState().db.samples.find((s) => s.state === "validado_autor") as { id: string };
  assert.equal(src.discardSample(validated.id).ok, false);
  assert.equal(src.trimSample(validated.id, 0, 1000).ok, false);
});

test("persistencia en el almacenamiento y reinicio", () => {
  const storage = memoryStorage();
  const a = createMockSource(storage, fixedNow);
  let calls = 0;
  const off = a.subscribe(() => (calls += 1));
  a.signInAs("u_curador");
  assert.equal(calls, 1);
  off();
  const b = createMockSource(storage, fixedNow);
  assert.equal(b.getState().session.userId, "u_curador");
  b.reset();
  assert.equal(b.getState().session.userId, "u_autor");
  storage.setItem(STORAGE_KEY, "{roto");
  assert.equal(createMockSource(storage, fixedNow).getState().session.userId, "u_autor");
});

test("un guion guardado por una versión anterior se reemplaza sin perder lo demás", () => {
  const storage = memoryStorage();
  createMockSource(storage, fixedNow).signInAs("u_curador");
  const old = JSON.parse(storage.data.get(STORAGE_KEY)!);
  old.db.dialogs = [{ ...old.db.dialogs[0], turns: [] }];
  storage.setItem(STORAGE_KEY, JSON.stringify(old));
  const state = createMockSource(storage, fixedNow).getState();
  assert.deepEqual(state.db.dialogs, createSeed().dialogs);
  assert.equal(state.session.userId, "u_curador");
});

test("tablero de cobertura sin tomas demo", () => {
  const db = createSeed();
  const rows = coverage(db, "pkg_urgencias");
  const p3 = rows.find((r) => r.entry.id === "phr_urg_003");
  assert.equal(p3?.done, 28);
  const t = totals(rows);
  assert.ok(t.progress > 0 && t.progress < 1);
  assert.equal(totals([]).progress, 0);
  assert.equal(countByState(db.samples.filter((s) => s.provenance === "demo")).arbitraje, 1);
  assert.ok(samplesOf(db, "u_autor").length > 100);
  assert.equal(reviewInbox(db, db.profiles[0]).length, 0);
});

test("validación de correo sin expresión regular costosa", () => {
  assert.equal(isEmail("ana@demo.local"), true);
  for (const bad of ["", "ana", "@demo.local", "ana@demo", "ana@.local", "ana@demo.", "a b@demo.local", "a@b@c.d"]) assert.equal(isEmail(bad), false, bad);
});
