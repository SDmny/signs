import assert from "node:assert/strict";
import { test } from "node:test";
import type { Entry } from "../domain/types.ts";
import { catalogErrorMessage, packageIdOf, packageSlugOf, parseNonManual, saveEntryArgs, serializeNonManual, toCatalog, type CatalogTables } from "./catalog-rows.ts";
import { packageErrorMessage, toPackageVersions, type PackageVersionRow } from "./package-rows.ts";
import { createConnectedSource, type CatalogGateway, type PackagesGateway, type SamplesGateway } from "./connected-source.ts";
import { createMockSource, type DataSource, type NewSampleInput } from "./mock-source.ts";
import { createMemoryTakes } from "../capture/device-takes.ts";
import { syntheticTakeFile } from "../capture/test-take.ts";
import { createSampleArgs, sampleErrorMessage, toOwnRecords, toSampleEvents, trimSampleArgs, type SampleRow } from "./sample-rows.ts";

const tables: CatalogTables = {
  packages: [{ id: 7, slug: "urgencias-primer-contacto", name: "Urgencias", category: "Salud", description: "", student_profiles: ["paramedico"] }],
  entries: [
    { id: "ltr_a", kind: "fingerspelling", package_id: 7, gloss: "A", spanish: "a", category: null, notes: null, non_manual: [], answer_type: null, target_takes: 20 },
    {
      id: "phr_1",
      kind: "phrase",
      package_id: 7,
      gloss: "TÚ DOLOR DÓNDE",
      spanish: "¿Dónde te duele?",
      category: "Médicas",
      notes: "Nota",
      non_manual: [{ type: "pregunta_qu", scope: "phrase" }, { type: "mirada", scope: "segment", segment: 0, gloss: "TÚ" }],
      answer_type: "parte_cuerpo",
      target_takes: 30,
    },
  ],
  entrySigns: [
    { phrase_id: "phr_1", position: 1, sign_id: "s2" },
    { phrase_id: "phr_1", position: 0, sign_id: "s1" },
  ],
  variants: [{ id: "phr_1-v1", entry_id: "phr_1", region: "MX-BETA", master_video_path: null }],
  counts: [
    { entry_id: "phr_1", state: "borrador", total: 2 },
    { entry_id: "phr_1", state: "validado_autor", total: 3 },
  ],
};

test("filas de la base a tipos de la app y de regreso", () => {
  const c = toCatalog(tables);
  assert.deepEqual(c.entries.map((e) => [e.id, e.kind, e.category]), [["phr_1", "phrase", "Médicas"], ["ltr_a", "sign", "Sin categoría"]]);
  assert.deepEqual(c.entries[0].signIds, ["s1", "s2"]);
  assert.equal(c.entries[0].packageId, "pkg_urgencias");
  assert.equal(c.counts.phr_1.borrador + c.counts.phr_1.validado_autor, 5);
  assert.deepEqual(serializeNonManual(c.entries[0]), tables.entries[1].non_manual);
  const args = saveEntryArgs(c.entries[0], false);
  assert.deepEqual([args.p_package_slug, args.p_answer_type, args.p_create], ["urgencias-primer-contacto", "parte_cuerpo", false]);
  assert.equal(saveEntryArgs({ ...c.entries[0], answerType: undefined }, true).p_answer_type, null);
  assert.equal(saveEntryArgs({ ...c.entries[1], segmentTraits: undefined }, true).p_answer_type, null);
  assert.equal(packageIdOf("otro"), "otro");
  assert.equal(packageSlugOf("otro"), "otro");
});

test("orden del catálogo: frases como se crearon, señas por categoría y números en orden", () => {
  const row = (id: string, kind: "phrase" | "sign" | "fingerspelling", category: string | null) => ({ ...tables.entries[0], id, kind, category });
  const entries = [row("n_10", "fingerspelling", "Números"), row("p_b", "phrase", "Z"), row("n_2", "fingerspelling", "Números"), row("a_1", "sign", "Alfabeto"), row("x", "sign", null), row("p_a", "phrase", "A")];
  assert.deepEqual(toCatalog({ ...tables, entries }).entries.map((e) => e.id), ["p_b", "p_a", "x", "a_1", "n_2", "n_10"]);
});

test("rasgos desconocidos o mal formados se ignoran", () => {
  assert.deepEqual(parseNonManual(null), { nonManual: [], segmentTraits: [] });
  assert.deepEqual(parseNonManual([null, { type: "x", scope: "phrase" }, { type: "mirada", scope: "segment" }]), { nonManual: [], segmentTraits: [] });
});

test("errores de la base en español", () => {
  const cases: [object, RegExp][] = [
    [{ code: "23505" }, /Ya existe/],
    [{ code: "42501" }, /permiso/],
    [{ code: "23514" }, /rechazó/],
    [{ code: "P0002" }, /ya no existe/],
    [{ message: "JWT expired" }, /sesión/],
    [{ code: "PGRST202" }, /migraciones/],
    [{}, /conexión/],
  ];
  for (const [error, text] of cases) assert.match(catalogErrorMessage(error), text);
});

function setup(over: Partial<CatalogGateway> = {}) {
  const calls: unknown[] = [];
  const gateway: CatalogGateway = {
    load: async () => ({ ok: true, value: toCatalog(tables) }),
    save: async (entry, create) => (calls.push([entry.id, create]), { ok: true, value: null }),
    uploadMasterVideo: async (variantId, previous, _file, onProgress) => {
      onProgress(0.5);
      calls.push([variantId, previous]);
      return { ok: true, value: `${variantId}/nuevo.mp4` };
    },
    signedUrl: async (path) => ({ ok: true, value: `https://x/${path}` }),
    ...over,
  };
  return { calls, base: createMockSource(), gateway };
}
const connect = (base: DataSource, gateway: CatalogGateway, remote: SamplesGateway = remoteSamples().remote, takes = createMemoryTakes(), packages = remotePackages().packages) =>
  createConnectedSource(base, gateway, remote, takes, packages);
const mp4 = new File(["x"], "a.mp4", { type: "video/mp4" });

test("carga el catálogo real y deja lo demás en los datos de ejemplo", async () => {
  const { base, gateway } = setup();
  const src = connect(base, gateway);
  let changes = 0;
  const stop = src.subscribe(() => (changes += 1));
  assert.equal(src.getState().catalog.status, "loading");
  assert.equal(src.getState(), src.getState());
  await src.loadCatalog();
  const { db, catalog } = src.getState();
  assert.equal(db.entries.length, 2);
  assert.equal(db.samples, base.getState().db.samples);
  assert.ok(catalog.status === "ready" && catalog.origin === "supabase" && catalog.counts.phr_1.borrador === 2);
  src.signInAs("u_curador");
  assert.equal(src.getState().session.userId, "u_curador");
  assert.equal(src.getState().db.entries.length, 2);
  assert.equal(changes, 2);
  stop();
});

test("guardar crea o edita; un error de la base no cambia lo que se ve", async () => {
  const { base, gateway, calls } = setup();
  const src = connect(base, gateway);
  const entry: Entry = { ...base.getState().db.entries[0], id: "phr_2" };
  assert.equal((await src.saveEntry(entry)).ok, false);
  assert.equal((await src.setMasterVideo("phr_1", mp4)).ok, false);
  await src.loadCatalog();
  assert.ok((await src.saveEntry(entry)).ok);
  assert.ok((await src.saveEntry({ ...entry, notes: "x" })).ok);
  assert.deepEqual(calls, [["phr_2", true], ["phr_2", false]]);
  assert.equal(src.getState().db.entries.at(-1)?.notes, "x");
  assert.equal(src.getState().db.variants.at(-1)?.id, "phr_2-v1");
  assert.equal((await src.saveEntry({ ...entry, gloss: "" })).ok, false);
  gateway.save = async () => ({ ok: false, error: "no" });
  assert.deepEqual(await src.saveEntry({ ...entry, notes: "y" }), { ok: false, error: "no" });
  assert.equal(src.getState().db.entries.at(-1)?.notes, "x");
});

test("video maestro: valida, sube, reemplaza y firma la URL", async () => {
  const { base, gateway, calls } = setup();
  const src = connect(base, gateway);
  await src.loadCatalog();
  assert.equal((await src.setMasterVideo("phr_1", new File(["x"], "a.txt", { type: "text/plain" }))).ok, false);
  assert.equal((await src.setMasterVideo("no_existe", mp4)).ok, false);
  const progress: number[] = [];
  assert.ok((await src.setMasterVideo("phr_1", mp4, (f) => progress.push(f))).ok);
  assert.ok((await src.setMasterVideo("phr_1", mp4)).ok);
  assert.deepEqual(progress, [0.5]);
  assert.deepEqual(calls, [["phr_1-v1", null], ["phr_1-v1", "phr_1-v1/nuevo.mp4"]]);
  assert.deepEqual(await src.masterVideoUrl("p"), { ok: true, value: "https://x/p" });
  gateway.uploadMasterVideo = async () => ({ ok: false, error: "corte" });
  assert.equal((await src.setMasterVideo("phr_1", mp4)).ok, false);
});

test("si falla la carga se puede reintentar; al recargar se conserva lo que ya se veía", async () => {
  const { base, gateway } = setup({ load: async () => ({ ok: false, error: "sin red" }) });
  const src = connect(base, gateway);
  await src.loadCatalog();
  assert.deepEqual(src.getState().catalog, { origin: "supabase", status: "error", error: "sin red" });
  const good = setup().gateway.load;
  const bad = gateway.load;
  gateway.load = good;
  const retry = src.loadCatalog();
  assert.equal(src.getState().catalog.status, "loading");
  await retry;
  assert.equal(src.getState().catalog.status, "ready");
  gateway.load = bad;
  await src.loadCatalog();
  assert.equal(src.getState().catalog.status, "ready");
});

const USER = "0f0e";
const CONSENT = "c1";
const row = (id: string, state: SampleRow["state"]): SampleRow => ({
  id,
  variant_id: "phr_1-v1",
  consent_id: CONSENT,
  provenance: "beta",
  state,
  file_path: `samples/${USER}/${id}.lsm.json.gz`,
  sha256: "b".repeat(64),
  size_bytes: 2048,
  quality: { fps: 25, duration_ms: 4000, face_detected_ratio: 1, right_hand_detected_ratio: 0.9, hands_up_at_end: 1, raro: "x" },
  created_at: "2026-12-27T00:00:00Z",
  derived_from: null,
});

/** Supabase falso para las tomas: anota las llamadas. */
function remoteSamples(rows: SampleRow[] = [], over: Partial<SamplesGateway> = {}) {
  const calls: string[] = [];
  const done = { ok: true, value: null } as const;
  const consents = [
    {
      id: CONSENT,
      text_version: "autor",
      scopes: { training: true, open_publication: false, commercial: false, video: false },
      signed_at: "2026-12-13T00:00:00Z",
      revoked_at: null,
    },
  ];
  const profile = { signer_profile: "autor_beta", region: "MX-BETA", dominant_hand: "right", is_demo: false } as const;
  const remote: SamplesGateway = {
    load: async (userId) => ({ ok: true, value: toOwnRecords(userId, profile, consents, rows, (v) => v.replace("-v1", "")) }),
    create: async (take) => (calls.push(`create ${take.id}`), done),
    submit: async (sample) => (calls.push(`submit ${sample.id}`), { ok: true, value: "validado_autor" }),
    discard: async ({ id }) => (calls.push(`discard ${id}`), done),
    retire: async ({ id }) => (calls.push(`retire ${id}`), done),
    history: async (id) => ({ ok: true, value: [{ id: "1", at: "2026-12-27T00:00:00Z", text: id }] }),
    download: async (path) => ({ ok: true, value: new TextEncoder().encode(path) }),
    ...over,
  };
  return { remote, calls };
}

const versionRow = (id: number, version: string): PackageVersionRow => ({
  id,
  version,
  norm_version: "v1",
  notes: null,
  published_by: null,
  published_at: "2026-12-27T00:00:00Z",
  manifest_path: `packages/urgencias-primer-contacto/${version}.json`,
  manifest_sha256: "c".repeat(64),
  packages: { slug: "urgencias-primer-contacto" },
});

/** Supabase falso para los paquetes: publicar agrega una versión y subir quita el pendiente. */
function remotePackages(rows: PackageVersionRow[] = [], over: Partial<PackagesGateway> = {}) {
  let pending = false;
  const packages: PackagesGateway = {
    load: async () => ({ ok: true, value: { versions: toPackageVersions(rows, rows.map((r) => ({ version_id: r.id, sample_id: "r1" }))), pending } }),
    publish: async (_packageId, version) => {
      rows.push(versionRow(rows.length + 1, version));
      pending = true;
      return { ok: true, value: null };
    },
    upload: async () => {
      pending = false;
      return { ok: true, value: null };
    },
    manifest: async (id) => ({ ok: true, value: `manifiesto ${id}` }),
    ...over,
  };
  return { packages, rows };
}

const newTake = (id: string, fps = 25): NewSampleInput => ({
  id,
  entryId: "phr_1",
  consentId: CONSENT,
  sessionId: "s1",
  createdAt: "2026-12-27T01:00:00Z",
  file: { bytes: new Uint8Array(10), sha256: "a".repeat(64), frameCount: 100, extractor: "mediapipe-holistic-tasks-vision" },
  quality: { fps, leftHand: 0.2, rightHand: 0.9, face: 1, durationMs: 4000, sizeKb: 1 },
});
const mine = (src: DataSource) => {
  const { db, session } = src.getState();
  return db.samples.filter((s) => s.signerId === session.userId);
};
const drafts = (src: DataSource) => {
  const { catalog } = src.getState();
  return catalog.status === "ready" && catalog.origin === "supabase" ? catalog.counts.phr_1.borrador : null;
};

test("tomas reales: reemplazan solo a las de ejemplo de la cuenta; sin cuenta de autor siguen las de ejemplo", async () => {
  const { base, gateway } = setup();
  const { remote } = remoteSamples([row("r1", "validado_autor"), row("r2", "borrador")]);
  const src = connect(base, gateway, remote);
  assert.equal(src.getState().recording.status, "loading");
  await src.loadSamples(null);
  assert.deepEqual(src.getState().recording, { status: "ready", signerId: "u_autor" });
  assert.equal(src.getState().db.samples, base.getState().db.samples);
  await src.loadSamples(USER);
  await src.loadSamples(USER); // ya cargadas
  assert.deepEqual(src.getState().recording, { status: "ready", signerId: USER });
  assert.deepEqual(mine(src).map((s) => [s.id, s.entryId, s.file, s.quality.sizeKb]), [["r1", "phr_1", "nube", 2], ["r2", "phr_1", "falta", 2]]);
  assert.equal(mine(src)[0].quality.endsHandsUp, true);
  assert.ok(src.getState().db.samples.length > 2);
  assert.equal(src.getState().db.consents.find((c) => c.profileId === "u_autor")?.id, CONSENT);
  assert.deepEqual(await src.readTake("r1"), { ok: true, value: new TextEncoder().encode(`samples/${USER}/r1.lsm.json.gz`) });
  assert.match(String((await src.submitSample("r2") as { error: string }).error), /equipo donde la grabaste/);
  for (const r of [src.signConsent({ entrenamiento: true, publicacion_abierta: false, uso_comercial: false, video: false }), src.revokeConsent(CONSENT)])
    assert.match((r as { error: string }).error, /Historia/);
});

test("volver a elegir la misma cuenta no avisa: si avisara, AccountProvider entraría en un ciclo sin fin", async () => {
  const { base, gateway } = setup();
  const src = connect(base, gateway);
  await src.loadSamples(USER);
  let changes = 0;
  src.subscribe(() => changes++);
  src.signInAs(src.getState().session.userId);
  assert.equal(changes, 0);
  src.signInAs("u_curador");
  assert.equal(changes, 1);
});

test("grabar, enviar y descartar con Supabase; el borrador se queda en el equipo hasta enviarlo (AD-11)", async () => {
  const { base, gateway } = setup();
  const { remote, calls } = remoteSamples();
  const takes = createMemoryTakes();
  const src = connect(base, gateway, remote, takes);
  await src.loadSamples(USER);
  assert.equal((await src.addSample(newTake("t0"))).ok, false); // el catálogo no ha cargado
  await src.loadCatalog();
  const added = await src.addSample(newTake("t1"));
  assert.ok(added.ok);
  if (added.ok) assert.deepEqual([added.value.variantId, added.value.path, added.value.provenance], ["phr_1-v1", `samples/${USER}/t1.lsm.json.gz`, "beta"]);
  assert.deepEqual(calls, ["create t1"]);
  assert.equal(drafts(src), 3);
  assert.equal((await src.readTake("t1")).ok, false); // base usa otro almacén en esta prueba
  assert.ok((await src.submitSample("t1")).ok);
  assert.deepEqual([mine(src)[0].state, mine(src)[0].file, drafts(src), await takes.get("t1")], ["validado_autor", "nube", 2, undefined]);
  assert.equal((await src.discardSample("t1")).ok, false);

  await src.addSample(newTake("t2", 15));
  assert.match((await src.submitSample("t2") as { error: string }).error, /cuadros por segundo/);
  assert.ok((await src.discardSample("t2")).ok);
  assert.equal(mine(src).find((s) => s.id === "t2")?.state, "rechazado");
  assert.deepEqual(calls, ["create t1", "submit t1", "create t2", "discard t2"]);
});

test("sin conexión la toma se guarda en el equipo y se registra después", async () => {
  const { base, gateway } = setup();
  const offline = { ok: false, error: "sin red" } as const;
  const { remote, calls } = remoteSamples();
  const { create, submit, discard } = remote;
  const takes = createMemoryTakes();
  const src = connect(base, gateway, remote, takes);
  await src.loadCatalog();
  await src.loadSamples(USER);
  remote.create = async () => offline;
  for (const id of ["t1", "t2", "t3"]) assert.ok((await src.addSample(newTake(id))).ok);
  assert.ok(mine(src).every((s) => s.unregistered));
  assert.equal(drafts(src), 2); // la base todavía no las cuenta
  assert.deepEqual(await src.submitSample("t1"), offline);
  assert.ok((await src.discardSample("t3")).ok); // nunca llegó a la base: se borra y ya
  assert.deepEqual(mine(src).map((s) => s.id), ["t1", "t2"]);

  remote.create = create;
  remote.submit = async () => offline;
  assert.deepEqual(await src.submitSample("t1"), offline);
  remote.submit = submit;
  assert.ok((await src.submitSample("t1")).ok);

  const reopened = connect(base, gateway, remote, takes);
  await reopened.loadSamples(USER);
  assert.deepEqual(mine(reopened).map((s) => [s.id, s.unregistered]), [["t2", false]]);
  assert.equal(calls.at(-1), "create t2");
  remote.discard = async () => offline;
  assert.deepEqual(await reopened.discardSample("t2"), offline);
  remote.discard = discard;
});

test("errores de las tomas: al cargar, al guardar en el equipo y los mensajes de la base", async () => {
  const { base, gateway } = setup();
  const { remote } = remoteSamples([], { load: async () => ({ ok: false, error: "sin red" }) });
  const good = remoteSamples([row("r1", "borrador")]).remote;
  const broken = { ...createMemoryTakes(), put: () => Promise.reject(new Error("lleno")), delete: () => Promise.reject(new Error("x")), list: () => Promise.reject(new Error("x")) };
  const src = connect(base, gateway, remote, broken);
  await src.loadCatalog();
  await src.loadSamples(USER);
  assert.deepEqual(src.getState().recording, { status: "error", error: "sin red" });
  remote.load = good.load;
  await src.loadSamples(USER);
  assert.equal(src.getState().recording.status, "ready");
  assert.equal((await src.addSample(newTake("t1"))).ok, false);
  assert.ok((await src.discardSample("r1")).ok);
  assert.equal(sampleErrorMessage({ code: "P0001", message: "Falta subir el archivo de la toma." }), "Falta subir el archivo de la toma.");
  assert.match(sampleErrorMessage({ code: "42501" }), /permiso/);
  assert.match(sampleErrorMessage({}), /conexión/);
  const args = createSampleArgs({ id: "t", signerId: USER, sessionId: "s", file: newTake("t").file, sample: { ...mine(src)[0], quality: { ...newTake("t").quality, startsHandsUp: true } } });
  assert.deepEqual([args.p_size_bytes, args.p_frame_count, args.p_quality.hands_up_at_start, args.p_quality.left_hand_detected_ratio], [10, 100, 1, 0.2]);
});

test("recortar con Supabase: otra toma ligada a la original, también si la original ya se envió", async () => {
  const { base, gateway } = setup();
  const file = await syntheticTakeFile("t1");
  const { remote, calls } = remoteSamples([row("r1", "validado_autor"), { ...row("r2", "borrador"), derived_from: "r1" }], {
    download: async (path) => (path.includes("/r1.") ? { ok: true, value: file.bytes } : { ok: false, error: "corte" }),
  });
  const takes = createMemoryTakes();
  const src = connect(base, gateway, remote, takes);
  await src.loadCatalog();
  await src.loadSamples(USER);
  assert.equal(mine(src).find((s) => s.id === "r2")?.derivedFrom, "r1");
  assert.equal((await src.trimSample("r2", 0, 2000)).ok, false); // su archivo está en otro equipo
  assert.equal((await src.trimSample("no-es-mia", 0, 2000)).ok, false);

  const trimmed = await src.trimSample("r1", 500, 3500);
  assert.ok(trimmed.ok);
  if (!trimmed.ok) return;
  const { id, path, state, derivedFrom, signerId, variantId } = trimmed.value;
  assert.deepEqual([path, state, derivedFrom, signerId, variantId], [`samples/${USER}/${id}.lsm.json.gz`, "borrador", "r1", USER, "phr_1-v1"]);
  assert.equal(mine(src).find((s) => s.id === "r1")?.state, "validado_autor");
  assert.deepEqual(calls, [`create ${id}`]);
  assert.equal(drafts(src), 3);

  const saved = await takes.get(id);
  assert.ok(saved);
  const args = trimSampleArgs(saved);
  assert.deepEqual([args.p_source_id, args.p_start_ms, args.p_end_ms, args.p_sha256], ["r1", 500, 3500, trimmed.value.sha256]);

  assert.ok((await src.submitSample(id)).ok);
  assert.ok((await src.retireSample("r1")).ok);
  assert.equal((await src.retireSample("r1")).ok, false);
  assert.deepEqual([mine(src).find((s) => s.id === "r1")?.state, mine(src).find((s) => s.id === "r1")?.file], ["retirado", "falta"]);
  assert.deepEqual(calls.slice(1), [`submit ${id}`, "retire r1"]);
  assert.equal((await src.retireSample("no-es-mia")).ok, false);
});

test("recortar sin conexión: primero se registra la original; el recorte se registra después", async () => {
  const { base, gateway } = setup();
  const file = await syntheticTakeFile("t1");
  const { remote, calls } = remoteSamples([row("r1", "validado_autor")], { download: async () => ({ ok: false, error: "corte" }) });
  const { create } = remote;
  const takes = createMemoryTakes();
  const src = connect(base, gateway, remote, takes);
  await src.loadCatalog();
  await src.loadSamples(USER);
  assert.deepEqual(await src.trimSample("r1", 0, 2000), { ok: false, error: "corte" });
  remote.create = async () => ({ ok: false, error: "sin red" });
  await src.addSample({ ...newTake("t1"), file });
  assert.deepEqual(await src.sampleHistory("t1"), { ok: true, value: [] });
  assert.deepEqual(await src.trimSample("t1", 500, 3500), { ok: false, error: "sin red" });
  assert.equal((await takes.list(USER)).length, 1);

  let online = true;
  remote.create = async (take) => {
    if (!online) return { ok: false, error: "sin red" };
    online = false; // se corta justo después de registrar la original
    return create(take);
  };
  const trimmed = await src.trimSample("t1", 500, 3500);
  assert.ok(trimmed.ok && trimmed.value.unregistered);
  assert.deepEqual(calls, ["create t1"]);
  assert.equal(mine(src).find((s) => s.id === "t1")?.unregistered, false);
  const history = await src.sampleHistory("t1");
  assert.ok(history.ok && history.value[0].text === "t1");
  assert.ok((await src.sampleHistory("no-es-mia")).ok);
  await takes.delete("t1");
  assert.match((await src.trimSample("t1", 500, 3500) as { error: string }).error, /no está en este equipo/);
});

test("bitácora de una toma en español", () => {
  const event = (action: string, detail = {}) => toSampleEvents([{ id: 1, action, detail, at: "2026-12-27T00:00:00Z" }])[0].text;
  assert.equal(event("sample.trim", { derived_from: "x", start_ms: 400, end_ms: 3100 }), "Recortada de otra toma, de 0.4 s a 3.1 s");
  assert.deepEqual(["create", "submit", "author_validate", "discard", "retire"].map((a) => event(`sample.${a}`)), [
    "Registrada en la base", "Enviada a revisión", "Validada por el autor", "Descartada", "Retirada por su autor",
  ]);
  assert.equal(event("sample.otra"), "sample.otra");
});

const OFFLINE = { ok: false, error: "sin red" } as const;

test("publicar con Supabase: sigue la numeración real y, si la subida falla, queda pendiente para repetirla", async () => {
  const { base, gateway } = setup();
  const { packages } = remotePackages([versionRow(1, "0.0.9-beta")]);
  const { upload } = packages;
  const src = connect(base, gateway, remoteSamples().remote, undefined, packages);
  assert.equal(src.getState().db.packageVersions, base.getState().db.packageVersions); // sin cuenta de autor, las de ejemplo
  await src.loadVersions();
  assert.ok((await src.versionManifest("pv_1")).ok);
  assert.ok((await src.uploadVersions()).ok);
  await src.loadSamples(USER);
  assert.deepEqual(src.getState().db.packageVersions.map((v) => [v.packageId, v.version, v.normVersion, v.sampleIds]), [["pkg_urgencias", "0.0.9-beta", 1, ["r1"]]]);

  assert.deepEqual(await src.publishVersion("pkg_urgencias", "patch", ""), { ok: true, value: "0.0.10-beta" });
  assert.deepEqual(src.getState().publishing, { status: "ready", pending: false });
  packages.upload = async () => OFFLINE;
  assert.deepEqual(await src.publishVersion("pkg_urgencias", "minor", ""), { ok: true, value: "0.1.0-beta" });
  assert.deepEqual(src.getState().publishing, { status: "ready", pending: true });
  assert.deepEqual(await src.uploadVersions(), OFFLINE);
  packages.upload = upload;
  assert.ok((await src.uploadVersions()).ok);
  assert.deepEqual(src.getState().publishing, { status: "ready", pending: false });
  assert.deepEqual(await src.versionManifest("2"), { ok: true, value: "manifiesto 2" });
  packages.publish = async () => OFFLINE;
  assert.deepEqual(await src.publishVersion("pkg_urgencias", "patch", ""), OFFLINE);
  assert.equal(src.getState().db.packageVersions.length, 3);
});

test("si no cargan las versiones no se publica, y se puede reintentar", async () => {
  const { base, gateway } = setup();
  const { packages } = remotePackages();
  const { load } = packages;
  packages.load = async () => OFFLINE;
  const src = connect(base, gateway, remoteSamples().remote, undefined, packages);
  await src.loadSamples(USER);
  assert.deepEqual(src.getState().publishing, { status: "error", error: "sin red" });
  assert.match((await src.publishVersion("pkg_urgencias", "patch", "") as { error: string }).error, /no cargan/);
  packages.load = load;
  const retry = src.loadVersions();
  assert.equal(src.getState().publishing.status, "loading");
  await src.loadSamples(null); // cierra sesión mientras carga: el resultado ya no aplica
  await retry;
  assert.deepEqual(src.getState().db.packageVersions, base.getState().db.packageVersions);
});

test("errores al publicar en español", () => {
  assert.equal(packageErrorMessage({ code: "P0001", message: "No hay tomas validadas para publicar." }), "No hay tomas validadas para publicar.");
  assert.match(packageErrorMessage({ code: "42501" }), /publicar paquetes/);
  assert.match(packageErrorMessage({}), /conexión/);
});
