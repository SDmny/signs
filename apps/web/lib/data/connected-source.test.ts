import assert from "node:assert/strict";
import { test } from "node:test";
import type { Entry } from "../domain/types.ts";
import { catalogErrorMessage, packageIdOf, packageSlugOf, parseNonManual, saveEntryArgs, serializeNonManual, toCatalog, type CatalogTables } from "./catalog-rows.ts";
import { createConnectedSource, type CatalogGateway } from "./connected-source.ts";
import { createMockSource } from "./mock-source.ts";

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
const mp4 = new File(["x"], "a.mp4", { type: "video/mp4" });

test("carga el catálogo real y deja lo demás en los datos de ejemplo", async () => {
  const { base, gateway } = setup();
  const src = createConnectedSource(base, gateway);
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
  const src = createConnectedSource(base, gateway);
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
  const src = createConnectedSource(base, gateway);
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
  const src = createConnectedSource(base, gateway);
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
