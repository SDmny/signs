/**
 * Fuente de datos con Supabase. La Historia 1.2 conecta el catálogo, la 1.4 las tomas propias y la
 * 1.6 los paquetes; lo demás (revisiones, tomas de otras personas) sigue en los datos de ejemplo
 * hasta que llegue su historia.
 *
 * Concepto: envuelve la fuente simulada y cambia solo su parte. Las pantallas siguen
 * leyendo `state.db` y no saben de dónde viene cada tabla.
 */
import { validateEntry, videoProblem } from "../domain/entry-rules.ts";
import { nextBetaVersion, provenanceFor, retireSample, submitSample, trimProblem, type Result } from "../domain/samples.ts";
import type { DeviceTake, TakeStore } from "../capture/device-takes.ts";
import { countByState } from "../studio/selectors.ts";
import type { Entry, PackageVersion, Sample, SampleState } from "../domain/types.ts";
import type { Catalog } from "./catalog-rows.ts";
import { deviceFailure, makeTrim, takePath, type CatalogStatus, type DataSource, type PublishingStatus, type RecordingStatus, type SampleEvent, type State } from "./mock-source.ts";
import type { OwnRecords } from "./sample-rows.ts";

/** Lo que la fuente necesita de Supabase; en las pruebas se cambia por uno falso. */
export interface CatalogGateway {
  load(): Promise<Result<Catalog>>;
  save(entry: Entry, create: boolean): Promise<Result<null>>;
  /** Sube el archivo, lo liga a la variante y borra el anterior. Devuelve la ruta nueva. */
  uploadMasterVideo(variantId: string, previousPath: string | null, file: File, onProgress: (fraction: number) => void): Promise<Result<string>>;
  signedUrl(path: string): Promise<Result<string>>;
}

export interface SamplesGateway {
  /** Perfil de señante, consentimientos y tomas de la cuenta. */
  load(userId: string): Promise<Result<OwnRecords>>;
  /** Registra el borrador, sea una toma nueva o un recorte. Se puede repetir con la misma toma. */
  create(take: DeviceTake): Promise<Result<null>>;
  /** Sube el archivo y cambia el estado. Devuelve el estado nuevo. */
  submit(sample: Sample, bytes: Uint8Array): Promise<Result<SampleState>>;
  /** Pasa el borrador a Rechazado y borra de Storage lo que haya dejado un envío a medias. */
  discard(sample: Sample): Promise<Result<null>>;
  /** Pasa la toma a Retirado y borra su archivo de Storage, salvo que ya esté en un paquete. */
  retire(sample: Sample): Promise<Result<null>>;
  history(sampleId: string): Promise<Result<SampleEvent[]>>;
  download(path: string): Promise<Result<Uint8Array>>;
}

export interface PackagesGateway {
  /** Versiones publicadas, y si falta subir alguno de sus archivos. */
  load(): Promise<Result<{ versions: PackageVersion[]; pending: boolean }>>;
  publish(packageId: string, version: string, notes: string): Promise<Result<null>>;
  /** Sube los manifiestos que falten y el catálogo. Se puede repetir. */
  upload(): Promise<Result<null>>;
  manifest(versionId: string): Promise<Result<string>>;
}

export const LOADING_RECORDING: RecordingStatus = { status: "loading" };
export const LOADING_CATALOG: CatalogStatus = { origin: "supabase", status: "loading" };

const fail = <T>(error: string): Result<T> => ({ ok: false, error });

export function createConnectedSource(base: DataSource, gateway: CatalogGateway, remote: SamplesGateway, takes: TakeStore, packages: PackagesGateway): DataSource {
  let catalog: Catalog | null = null;
  let status = LOADING_CATALOG;
  /** Cuenta con tomas reales; `null` mientras se usan las de ejemplo. */
  let signerId: string | null = null;
  let own: OwnRecords | null = null;
  let recording: RecordingStatus | null = LOADING_RECORDING;
  let versions: PackageVersion[] = [];
  let publishing: PublishingStatus = { status: "loading" };
  const listeners = new Set<() => void>();

  const merge = (): State => {
    const state = base.getState();
    const db = catalog ? { ...state.db, packages: catalog.packages, entries: catalog.entries, variants: catalog.variants } : state.db;
    const current = { ...state, catalog: status, recording: recording ?? state.recording };
    if (!own) return { ...current, db };
    // Las pantallas ven a la cuenta de ejemplo del mismo rol (AccountProvider): lo real se le asigna a ella.
    const me = state.session.userId;
    const { profile } = own;
    return {
      ...current,
      publishing,
      db: {
        ...db,
        packageVersions: versions,
        profiles: db.profiles.map((p) => (p.id === me ? { ...p, ...profile } : p)),
        consents: [...db.consents.filter((c) => c.profileId !== me), ...own.consents.map((c) => ({ ...c, profileId: me }))],
        samples: [...db.samples.filter((s) => s.signerId !== me), ...own.samples.map((s) => ({ ...s, signerId: me }))],
      },
    };
  };
  // useSyncExternalStore pide el mismo objeto mientras nada cambie: se arma solo al cambiar algo.
  let state = merge();
  const refresh = () => {
    state = merge();
    for (const l of listeners) l();
  };
  base.subscribe(refresh);

  const setCatalog = (next: Catalog) => {
    catalog = next;
    status = { origin: "supabase", status: "ready", counts: next.counts };
    refresh();
  };

  const loadCatalog = async () => {
    // Al recargar se conserva lo que ya se ve; solo la primera carga muestra el esqueleto.
    if (!catalog && status.status !== "loading") {
      status = LOADING_CATALOG;
      refresh();
    }
    const result = await gateway.load();
    if (result.ok) setCatalog(result.value);
    else if (!catalog) {
      status = { origin: "supabase", status: "error", error: result.error };
      refresh();
    }
  };

  const findOwn = (sampleId: string) => own?.samples.find((s) => s.id === sampleId);

  /** Cambia una toma propia (o la agrega, o la quita con `null`) y ajusta el conteo del catálogo. */
  const setOwn = (sampleId: string, next: Sample | null) => {
    if (!own) return;
    const before = findOwn(sampleId);
    const others = own.samples.filter((s) => s.id !== sampleId);
    own = { ...own, samples: next ? [...others, next] : others };
    const entryId = (next ?? before)?.entryId;
    if (catalog && entryId) {
      const counts = { ...(catalog.counts[entryId] ?? countByState([])) };
      if (before && !before.unregistered) counts[before.state] -= 1;
      if (next && !next.unregistered) counts[next.state] += 1;
      setCatalog({ ...catalog, counts: { ...catalog.counts, [entryId]: counts } });
    } else refresh();
  };

  const loadOwn = async (userId: string) => {
    const [result, local] = await Promise.all([remote.load(userId), takes.list(userId).catch((): DeviceTake[] => [])]);
    if (signerId !== userId) return; // cambió la cuenta mientras cargaba
    if (!result.ok) {
      recording = { status: "error", error: result.error };
      return refresh();
    }
    const onDevice = new Set(local.map((t) => t.id));
    const known = new Set(result.value.samples.map((s) => s.id));
    // Borradores que se extrajeron sin conexión: se registran ahora.
    const pending = await Promise.all(
      local.filter((t) => !known.has(t.id)).map(async (t): Promise<Sample> => ({ ...t.sample, unregistered: !(await remote.create(t)).ok })),
    );
    if (signerId !== userId) return;
    own = { ...result.value, samples: [...result.value.samples.map((s) => (onDevice.has(s.id) ? { ...s, file: "equipo" as const } : s)), ...pending] };
    recording = { status: "ready", signerId: userId };
    refresh();
  };

  const loadVersions = async () => {
    const userId = signerId;
    if (publishing.status === "error") {
      publishing = { status: "loading" };
      refresh();
    }
    const result = await packages.load();
    if (signerId !== userId) return; // cambió la cuenta mientras cargaba
    if (result.ok) {
      versions = result.value.versions;
      publishing = { status: "ready", pending: result.value.pending };
    } else publishing = { status: "error", error: result.error };
    refresh();
  };

  return {
    ...base,
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    loadCatalog,

    async saveEntry(entry) {
      if (!catalog) return fail("El catálogo todavía no carga.");
      const problem = Object.values(validateEntry(entry))[0];
      if (problem) return fail(problem);
      const create = !catalog.entries.some((e) => e.id === entry.id);
      const result = await gateway.save(entry, create);
      if (!result.ok) return result;
      const entries = create ? [...catalog.entries, entry] : catalog.entries.map((e) => (e.id === entry.id ? entry : e));
      const variants = create ? [...catalog.variants, { id: `${entry.id}-v1`, entryId: entry.id, region: "MX-BETA", masterVideo: null }] : catalog.variants;
      setCatalog({ ...catalog, entries, variants });
      return { ok: true, value: entry };
    },

    async setMasterVideo(entryId, file, onProgress = () => {}) {
      const problem = videoProblem(file);
      if (problem) return fail(problem);
      const variant = catalog?.variants.find((v) => v.entryId === entryId);
      if (!variant) return fail("Esa entrada no tiene variante. Recarga el catálogo.");
      const result = await gateway.uploadMasterVideo(variant.id, variant.masterVideo, file, onProgress);
      if (!result.ok || !catalog) return result;
      setCatalog({ ...catalog, variants: catalog.variants.map((v) => (v.id === variant.id ? { ...v, masterVideo: result.value } : v)) });
      return result;
    },

    masterVideoUrl: (path) => gateway.signedUrl(path),

    async loadSamples(userId) {
      if (userId !== null && userId === signerId && recording?.status !== "error") return;
      signerId = userId;
      own = null;
      recording = userId === null ? null : LOADING_RECORDING;
      versions = [];
      publishing = { status: "loading" };
      refresh();
      if (userId !== null) await Promise.all([loadOwn(userId), loadVersions()]);
    },

    async addSample(input) {
      if (!own || !signerId) return base.addSample(input);
      const variant = catalog?.variants.find((v) => v.entryId === input.entryId);
      if (!variant) return fail("Esa entrada no tiene variante. Recarga el catálogo.");
      const sample: Sample = {
        id: input.id,
        entryId: input.entryId,
        variantId: variant.id,
        signerId,
        consentId: input.consentId,
        provenance: provenanceFor(own.profile),
        state: "borrador",
        createdAt: input.createdAt,
        quality: input.quality,
        path: takePath(signerId, input.id),
        sha256: input.file.sha256,
        trim: null,
        file: "equipo",
      };
      const take: DeviceTake = { id: input.id, signerId, sessionId: input.sessionId, file: input.file, sample };
      try {
        await takes.put(take); // primero en el equipo: sin conexión la toma no se pierde
      } catch (err) {
        return deviceFailure(err);
      }
      const saved = { ...sample, unregistered: !(await remote.create(take)).ok };
      setOwn(sample.id, saved);
      return { ok: true, value: saved };
    },

    async readTake(sampleId) {
      const sample = findOwn(sampleId);
      return sample?.file === "nube" ? remote.download(sample.path) : base.readTake(sampleId);
    },

    async submitSample(sampleId) {
      const sample = findOwn(sampleId);
      if (!sample || !own) return base.submitSample(sampleId);
      const check = submitSample(sample, own.consents.find((c) => c.id === sample.consentId), own.profile.dominantHand);
      if (!check.ok) return check;
      const take = await takes.get(sampleId).catch(() => undefined);
      if (!take) return fail("El archivo de esta toma está en el equipo donde la grabaste. Envíala desde ahí.");
      if (sample.unregistered) {
        const created = await remote.create(take);
        if (!created.ok) return created;
      }
      const sent = await remote.submit(sample, take.file.bytes);
      if (!sent.ok) return sent;
      const next: Sample = { ...sample, state: sent.value, file: "nube", unregistered: false };
      setOwn(sampleId, next);
      await takes.delete(sampleId).catch((err: unknown) => console.error("No se pudo borrar la copia de este equipo", err));
      return { ok: true, value: next };
    },

    async trimSample(sampleId, startMs, endMs) {
      const sample = findOwn(sampleId);
      if (!sample || !signerId) return base.trimSample(sampleId, startMs, endMs);
      const problem = trimProblem(sample, startMs, endMs);
      if (problem) return fail(problem);
      const local = sample.file === "equipo" ? await takes.get(sampleId).catch(() => undefined) : undefined;
      if (sample.file === "equipo" && !local) return fail("El archivo de esta toma no está en este equipo.");
      // La base liga el recorte con su original: tiene que conocerla antes.
      if (sample.unregistered && local) {
        const created = await remote.create(local);
        if (!created.ok) return created;
        setOwn(sampleId, { ...sample, unregistered: false });
      }
      const file: Result<Uint8Array> = local ? { ok: true, value: local.file.bytes } : await remote.download(sample.path);
      if (!file.ok) return file;
      const id = crypto.randomUUID();
      const trimmed = await makeTrim(sample, file.value, { id, path: takePath(signerId, id), createdAt: new Date().toISOString(), startMs, endMs }, takes);
      if (!trimmed.ok) return trimmed;
      const saved = { ...trimmed.value.sample, unregistered: !(await remote.create(trimmed.value)).ok };
      setOwn(id, saved);
      return { ok: true, value: saved };
    },

    async retireSample(sampleId) {
      const sample = findOwn(sampleId);
      if (!sample) return base.retireSample(sampleId);
      const check = retireSample(sample);
      if (!check.ok) return check;
      const retired = await remote.retire(sample);
      if (retired.ok) setOwn(sampleId, { ...sample, state: check.value, file: "falta" });
      return retired;
    },

    async sampleHistory(sampleId) {
      const sample = findOwn(sampleId);
      if (!sample) return base.sampleHistory(sampleId);
      return sample.unregistered ? { ok: true, value: [] } : remote.history(sampleId);
    },

    async discardSample(sampleId) {
      const sample = findOwn(sampleId);
      if (!sample) return base.discardSample(sampleId);
      if (sample.state !== "borrador") return fail("Solo se descartan borradores.");
      if (!sample.unregistered) {
        const discarded = await remote.discard(sample);
        if (!discarded.ok) return discarded;
      }
      await takes.delete(sampleId).catch((err: unknown) => console.error("No se pudo borrar la toma de este equipo", err));
      setOwn(sampleId, sample.unregistered ? null : { ...sample, state: "rechazado", file: "falta" });
      return { ok: true, value: null };
    },

    signConsent: (scopes) => (own ? fail("Cambiar tu consentimiento llega con la Historia 1.9.") : base.signConsent(scopes)),
    revokeConsent: (id) => (own ? fail("Revocar tu consentimiento llega con la Historia 1.9.") : base.revokeConsent(id)),

    async loadVersions() {
      if (own) await loadVersions();
    },

    async publishVersion(packageId, bump, notes) {
      if (!own) return base.publishVersion(packageId, bump, notes);
      if (publishing.status !== "ready") return fail("Las versiones publicadas todavía no cargan.");
      const version = nextBetaVersion(versions.filter((v) => v.packageId === packageId).map((v) => v.version), bump);
      const published = await packages.publish(packageId, version, notes);
      if (!published.ok) return published;
      // La versión ya existe aunque la subida falle: al recargar queda como pendiente y se repite.
      await packages.upload();
      await loadVersions();
      return { ok: true, value: version };
    },

    async uploadVersions() {
      if (!own) return base.uploadVersions();
      const uploaded = await packages.upload();
      await loadVersions();
      return uploaded;
    },

    versionManifest: (versionId) => (own ? packages.manifest(versionId) : base.versionManifest(versionId)),
  };
}
