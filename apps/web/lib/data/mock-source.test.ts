import { test } from "node:test";
import assert from "node:assert/strict";
import { createMockSource, isEmail, STORAGE_KEY, type DataSource, type KeyValueStorage, type NewInvitation } from "./mock-source.ts";
import { createMemoryTakes } from "../capture/device-takes.ts";
import { syntheticTakeFile } from "../capture/test-take.ts";
import { createSeed, slug } from "./seed.ts";
import type { Sample } from "../domain/types.ts";
import { coverage, reviewInbox, totals, countByState, samplesOf, reviewsOf } from "../studio/selectors.ts";

const ana: NewInvitation = { displayName: "Ana", email: "ana@demo.local", role: "contributor", signerProfile: "sordo", institution: "Beta", isDemo: true };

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

const file = { bytes: new Uint8Array([31, 139, 8]), sha256: "a".repeat(64), frameCount: 120, extractor: "mediapipe-holistic-tasks-vision" };
let takes = 0;
/** Graba una toma con el consentimiento vigente de la cuenta actual. */
function record(src: DataSource, entryId: string) {
  const { db, session } = src.getState();
  const consentId = db.consents.find((c) => c.profileId === session.userId && c.revokedAt === null)?.id ?? "";
  return src.addSample({ id: `toma-${++takes}`, entryId, consentId, sessionId: "s1", createdAt: fixedNow().toISOString(), file, quality });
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

test("grabar, recortar, enviar y publicar como autor beta", async () => {
  const src = createMockSource(undefined, fixedNow);
  const added = await record(src, "phr_urg_005");
  assert.ok(added.ok);
  if (!added.ok) return;
  assert.equal(added.value.provenance, "beta");
  assert.deepEqual(await src.readTake(added.value.id), { ok: true, value: file.bytes });
  assert.equal((await src.trimSample(added.value.id, 200, 3800)).ok, false); // el archivo de esta prueba no es una toma de verdad
  const example = src.getState().db.samples.find((s) => s.state === "borrador" && !s.file) as Sample;
  const trimmed = await src.trimSample(example.id, 200, 1200);
  assert.ok(trimmed.ok);
  if (trimmed.ok) {
    assert.notEqual(trimmed.value.path, example.path);
    assert.equal(trimmed.value.quality.durationMs, 1000);
    assert.deepEqual([trimmed.value.derivedFrom, trimmed.value.state], [example.id, "borrador"]);
    assert.deepEqual(src.getState().db.samples.find((s) => s.id === example.id), example); // la original no cambia
    const history = await src.sampleHistory(trimmed.value.id);
    assert.ok(history.ok && history.value.length === 1);
    if (history.ok) assert.equal(history.value[0].text, "Recortada de otra toma, de 0.2 s a 1.2 s");
  }
  assert.equal((await src.trimSample(example.id, 0, 100)).ok, false);
  const sent = await src.submitSample(added.value.id);
  assert.ok(sent.ok && sent.value.state === "validado_autor");
  const pub = await src.publishVersion("pkg_urgencias", "minor", "Primera");
  assert.deepEqual(pub, { ok: true, value: "0.1.0-beta" });
  await src.loadVersions();
  assert.ok((await src.uploadVersions()).ok);
  const version = src.getState().db.packageVersions.at(-1);
  assert.ok(version);
  assert.ok(version.sampleIds.includes(added.value.id));
  const manifest = await src.versionManifest(version.id);
  assert.ok(manifest.ok && JSON.parse(manifest.value).package.version === "0.1.0-beta");
  assert.equal((await src.versionManifest("no-existe")).ok, false);
  const log = src.getState().db.audit.map((a) => a.action);
  assert.ok(log.includes("sample.trim") && log.includes("package.publish"));
});

test("doble revisión demo hasta arbitraje y decisión del Curador", async () => {
  const src = createMockSource(undefined, fixedNow);
  src.signInAs("u_contrib");
  const added = await record(src, "phr_urg_007");
  assert.ok(added.ok);
  if (!added.ok) return;
  assert.equal(added.value.provenance, "demo");
  assert.ok((await src.submitSample(added.value.id)).ok);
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
  assert.equal((await record(src, "phr_urg_001")).ok, false);
  assert.equal((await src.publishVersion("pkg_urgencias", "patch", "")).ok, false);
  assert.equal(src.invite(ana).ok, false);
  const entry = src.getState().db.entries[0];
  assert.equal((await src.saveEntry(entry)).ok, false);
  src.signInAs("nadie");
  assert.equal(src.getState().session.userId, "u_estudiante");
});

test("cuentas, roles y catálogo como Administrador", async () => {
  const src = createMockSource(undefined, fixedNow);
  assert.equal(src.invite({ ...ana, email: "malo" }).ok, false);
  assert.ok(src.invite(ana).ok);
  assert.equal(src.invite(ana).ok, false); // ya tiene una invitación pendiente
  const renewed = src.renewInvitation(ana.email);
  assert.ok(renewed.ok);
  if (!renewed.ok) return;
  assert.ok(src.acceptInvitation(renewed.value, "Ana López").ok);
  assert.equal(src.acceptInvitation(renewed.value, "Otra").ok, false); // el enlace es de un solo uso
  const account = src.getState().db.profiles.find((p) => p.email === ana.email);
  assert.deepEqual([account?.displayName, account?.role, account?.institution, account?.isDemo], ["Ana López", "contributor", "Beta", true]);
  assert.equal(src.getState().session.userId, account?.id); // entra al crear su cuenta
  const id = account?.id ?? "";
  assert.equal(src.updateAccount(id, "admin", "").ok, false); // un Contribuidor no se cambia el rol

  src.signInAs("u_autor");
  assert.equal(src.invite(ana).ok, false); // ya tiene cuenta
  assert.ok(src.updateAccount(id, "deaf_validator", " Otra ").ok);
  assert.equal(src.getState().db.profiles.find((p) => p.id === id)?.institution, "Otra");
  assert.equal(src.updateAccount("u_autor", "student", "Beta").ok, false);
  assert.ok(src.setActive(id, false).ok);
  assert.equal(src.setActive("u_autor", false).ok, false);
  src.signInAs(id);
  assert.equal(src.getState().session.userId, "u_autor"); // desactivada no entra
  assert.ok(src.invite({ ...ana, email: "luis@demo.local" }).ok);
  assert.ok(src.cancelInvitation("luis@demo.local").ok);
  assert.equal(src.cancelInvitation("luis@demo.local").ok, false);
  assert.equal(src.renewInvitation("luis@demo.local").ok, false);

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

test("consentimiento: firmar, revocar retira las tomas y bloquea grabar", async () => {
  const src = createMockSource(undefined, fixedNow);
  src.signInAs("u_contrib");
  const consentId = src.getState().db.consents.find((c) => c.profileId === "u_contrib")?.id as string;
  assert.equal(src.revokeConsent("con_autor").ok, false);
  const r = src.revokeConsent(consentId);
  assert.ok(r.ok && r.value > 0);
  assert.equal(src.revokeConsent(consentId).ok, false);
  assert.equal((await record(src, "phr_urg_001")).ok, false);
  assert.equal(src.signConsent({ entrenamiento: false, publicacion_abierta: false, uso_comercial: false, video: false }).ok, false);
  assert.ok(src.signConsent({ entrenamiento: true, publicacion_abierta: false, uso_comercial: false, video: false }).ok);
  assert.ok((await record(src, "phr_urg_001")).ok);
});

test("descartar y validaciones de toma", async () => {
  const src = createMockSource(undefined, fixedNow);
  assert.equal((await src.submitSample("nada")).ok, false);
  assert.equal((await src.discardSample("nada")).ok, false);
  assert.equal((await src.trimSample("nada", 0, 1000)).ok, false);
  assert.equal(src.review("nada", { configuracion: 1, movimiento: 1, ubicacion: 1, no_manual: 1, naturalidad: 1 }, "aprobar", "").ok, false);
  assert.equal(src.arbitrate("nada", "aprobar").ok, false);
  const added = await record(src, "phr_urg_001");
  if (!added.ok) return assert.fail();
  src.signInAs("u_curador");
  assert.equal((await src.discardSample(added.value.id)).ok, false);
  assert.equal((await src.submitSample(added.value.id)).ok, false);
  src.signInAs("u_autor");
  assert.ok((await src.discardSample(added.value.id)).ok);
  assert.equal((await src.readTake(added.value.id)).ok, false);
  const validated = src.getState().db.samples.find((s) => s.state === "validado_autor") as { id: string };
  assert.equal((await src.discardSample(validated.id)).ok, false);
  src.signInAs("u_curador");
  assert.equal((await src.trimSample(validated.id, 0, 1000)).ok, false);
  assert.equal((await src.retireSample(validated.id)).ok, false);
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

test("si el equipo no puede guardar el archivo, la toma no aparece", async () => {
  const broken = { ...createMemoryTakes(), put: () => Promise.reject(new Error("QuotaExceededError")), clear: () => Promise.reject(new Error("x")) };
  const src = createMockSource(undefined, fixedNow, broken);
  const before = src.getState().db.samples.length;
  assert.equal((await record(src, "phr_urg_001")).ok, false);
  assert.equal(src.getState().db.samples.length, before);
  src.reset();
  await src.loadSamples(null);
  assert.deepEqual(src.getState().recording, { status: "ready", signerId: "u_autor" });
});

test("recortar y retirar una toma grabada: archivo nuevo en el equipo y la original intacta", async () => {
  const store = createMemoryTakes();
  const src = createMockSource(undefined, fixedNow, store);
  const take = await syntheticTakeFile("grabada");
  const add = (id: string) =>
    src.addSample({ id, entryId: "phr_urg_005", consentId: "con_autor", sessionId: "s1", createdAt: fixedNow().toISOString(), file: take, quality: { ...quality, durationMs: take.durationMs } });
  assert.ok((await add("grabada")).ok);
  const trimmed = await src.trimSample("grabada", 500, 4000);
  assert.ok(trimmed.ok);
  if (!trimmed.ok) return;
  assert.notEqual(trimmed.value.sha256, take.sha256);
  assert.deepEqual(await src.readTake("grabada"), { ok: true, value: take.bytes });
  assert.equal((await store.get(trimmed.value.id))?.sample.derivedFrom, "grabada");

  assert.equal((await src.retireSample("nada")).ok, false);
  assert.equal((await src.retireSample("grabada")).ok, false); // sigue en borrador
  assert.ok((await src.submitSample("grabada")).ok);
  assert.ok((await src.retireSample("grabada")).ok);
  const retired = src.getState().db.samples.find((s) => s.id === "grabada");
  assert.deepEqual([retired?.state, retired?.file, await store.get("grabada")], ["retirado", "falta", undefined]);
  assert.equal((await src.trimSample("grabada", 500, 4000)).ok, false);

  await store.delete(trimmed.value.id);
  assert.match((await src.trimSample(trimmed.value.id, 0, 1000) as { error: string }).error, /no está en este equipo/);
  assert.ok((await add("llena")).ok);
  store.put = () => Promise.reject(new Error("disco lleno"));
  assert.match((await src.trimSample("llena", 500, 4000) as { error: string }).error, /espacio en el disco/);
});
