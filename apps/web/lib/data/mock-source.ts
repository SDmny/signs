/**
 * Fuente de datos simulada. Guarda todo en memoria (y en localStorage del
 * navegador, si se le pasa) y aplica las mismas reglas que las funciones SQL.
 *
 * Concepto: las pantallas solo conocen la interfaz `DataSource`. Sin Supabase la
 * cumple este archivo; con Supabase, `connected-source.ts` lo envuelve y cambia la
 * parte que ya está conectada (el catálogo, Historia 1.2).
 */
import {
  arbitrateSample,
  consentIsValid,
  nextBetaVersion,
  provenanceFor,
  retireSample,
  reviewSample,
  samplesForPackage,
  samplesToRetire,
  submitSample,
  trimProblem,
  type Result,
} from "../domain/samples.ts";
import type {
  ConsentScopes,
  Decision,
  Entry,
  Profile,
  Review,
  RubricDimension,
  Sample,
} from "../domain/types.ts";
import { trimText } from "../format.ts";
import { validateEntry, videoProblem, type VideoFile } from "../domain/entry-rules.ts";
import { createMemoryTakes, type DeviceTake, type TakeFileInfo, type TakeStore } from "../capture/device-takes.ts";
import type { TrimRequest } from "../capture/trim.ts";
import type { StateCounts } from "../studio/selectors.ts";
import { createSeed, type Db } from "./seed.ts";

export interface Session {
  userId: string;
}

/** De dónde sale el catálogo y si ya se puede mostrar. */
export type CatalogStatus =
  | { origin: "ejemplo"; status: "ready" }
  | { origin: "supabase"; status: "loading" }
  | { origin: "supabase"; status: "error"; error: string }
  /** `counts`: tomas reales por entrada; las que no aparecen tienen 0. */
  | { origin: "supabase"; status: "ready"; counts: Record<string, StateCounts> };

/** Las tomas propias: de quién son en el archivo y si ya se puede grabar. */
export type RecordingStatus = { status: "ready"; signerId: string } | { status: "loading" } | { status: "error"; error: string };

/** Las versiones publicadas. `pending`: ya están en la base, pero falta subir sus archivos a Storage. */
export type PublishingStatus = { status: "ready"; pending: boolean } | { status: "loading" } | { status: "error"; error: string };

export interface State {
  db: Db;
  session: Session;
  catalog: CatalogStatus;
  recording: RecordingStatus;
  publishing: PublishingStatus;
}

/** Una toma recién extraída. El identificador ya va dentro del archivo. */
export interface NewSampleInput {
  id: string;
  entryId: string;
  consentId: string;
  sessionId: string;
  createdAt: string;
  file: TakeFileInfo;
  quality: Sample["quality"];
}

/** Un cambio en la vida de una toma, ya en texto. */
export interface SampleEvent {
  id: string;
  at: string;
  text: string;
}

export interface DataSource {
  getState(): State;
  subscribe(listener: () => void): () => void;
  signInAs(userId: string): void;
  reset(): void;
  /** Carga (o vuelve a cargar) el catálogo. Con datos de ejemplo no hace nada. */
  loadCatalog(): Promise<void>;
  saveEntry(entry: Entry): Promise<Result<Entry>>;
  setMasterVideo(entryId: string, file: File, onProgress?: (fraction: number) => void): Promise<Result<string>>;
  /** URL temporal para reproducir un video maestro. */
  masterVideoUrl(path: string): Promise<Result<string>>;
  /**
   * Conecta las tomas de la cuenta con sesión, o las de ejemplo con `null`.
   * Sin Supabase no hace nada.
   */
  loadSamples(userId: string | null): Promise<void>;
  /** Guarda la toma como borrador en este equipo y la registra. */
  addSample(input: NewSampleInput): Promise<Result<Sample>>;
  /** Archivo `.lsm.json.gz` de una toma grabada. */
  readTake(sampleId: string): Promise<Result<Uint8Array>>;
  submitSample(sampleId: string): Promise<Result<Sample>>;
  /** Crea otra toma con ese tramo, en borrador; la original no cambia. Devuelve la nueva. */
  trimSample(sampleId: string, startMs: number, endMs: number): Promise<Result<Sample>>;
  /** Saca de los próximos paquetes una toma que el autor ya había validado. */
  retireSample(sampleId: string): Promise<Result<null>>;
  /** Cambios de la toma, del más viejo al más nuevo. */
  sampleHistory(sampleId: string): Promise<Result<SampleEvent[]>>;
  discardSample(sampleId: string): Promise<Result<null>>;
  review(sampleId: string, scores: Record<RubricDimension, number>, decision: Decision, comment: string): Result<Sample>;
  arbitrate(sampleId: string, decision: Decision): Result<Sample>;
  /** Vuelve a leer las versiones publicadas. Con datos de ejemplo no hace nada. */
  loadVersions(): Promise<void>;
  /** Congela las tomas validadas en una versión nueva y devuelve su número. */
  publishVersion(packageId: string, bump: "minor" | "patch", notes: string): Promise<Result<string>>;
  /** Sube a Storage los archivos que falten de las versiones publicadas. Se puede repetir. */
  uploadVersions(): Promise<Result<null>>;
  /** Texto del manifiesto de una versión, igual al publicado. */
  versionManifest(versionId: string): Promise<Result<string>>;
  invite(input: Pick<Profile, "displayName" | "email" | "role" | "signerProfile">): Result<Profile>;
  setRole(userId: string, role: Profile["role"]): Result<Profile>;
  setActive(userId: string, active: boolean): Result<Profile>;
  signConsent(scopes: ConsentScopes): Result<string>;
  revokeConsent(consentId: string): Result<number>;
}

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Sube este número cuando cambie la forma de los datos para tirar lo guardado. */
export const STORAGE_KEY = "lsm-beta-demo-v1";

export const takePath = (signerId: string, sampleId: string) => `samples/${signerId}/${sampleId}.lsm.json.gz`;

/** IndexedDB no pudo guardar: casi siempre es falta de espacio. */
export function deviceFailure(err: unknown): Result<never> {
  console.error("No se pudo guardar la toma", err);
  return { ok: false, error: "No se pudo guardar la toma en este equipo. Revisa que haya espacio en el disco y vuelve a intentarlo." };
}

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = <T>(error: string): Result<T> => ({ ok: false, error });

const withStatus = (db: Db, session: Session): State => ({
  db,
  session,
  catalog: { origin: "ejemplo", status: "ready" },
  recording: { status: "ready", signerId: session.userId },
  publishing: { status: "ready", pending: false },
});

const fresh = () => withStatus(createSeed(), { userId: "u_autor" });

function load(storage: KeyValueStorage | undefined): State {
  if (!storage) return fresh();
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as State;
      // Los guiones no se editan en la app: siempre los de esta versión, sin tirar las tomas guardadas.
      return withStatus({ ...saved.db, dialogs: createSeed().dialogs }, saved.session);
    }
  } catch {
    storage.removeItem(STORAGE_KEY);
  }
  return fresh();
}

/** Corta el archivo y guarda el recorte en este equipo. */
export async function makeTrim(sample: Sample, bytes: Uint8Array, request: TrimRequest, takes: TakeStore): Promise<Result<DeviceTake>> {
  let take: DeviceTake;
  try {
    const { trimTake } = await import("../capture/trim.ts");
    take = await trimTake(sample, bytes, request);
  } catch (err) {
    console.error("No se pudo recortar la toma", err);
    return { ok: false, error: "No se pudo recortar la toma. Prueba con un tramo un poco más largo." };
  }
  try {
    await takes.put(take);
  } catch (err) {
    return deviceFailure(err);
  }
  return { ok: true, value: take };
}

/** Identificador corto y legible; no necesita ser criptográfico. */
function newId(prefix: string, taken: { id: string }[]): string {
  let n = taken.length + 1;
  const ids = new Set(taken.map((t) => t.id));
  while (ids.has(`${prefix}_${n}`)) n += 1;
  return `${prefix}_${n}`;
}

/** Correo con forma nombre@dominio.algo, sin espacios. Sin expresión regular para evitar retrocesos costosos. */
export function isEmail(text: string): boolean {
  if (/\s/.test(text)) return false;
  const parts = text.split("@");
  if (parts.length !== 2 || !parts[0]) return false;
  const domain = parts[1];
  const dot = domain.lastIndexOf(".");
  return dot > 0 && dot < domain.length - 1;
}

function fakeSha(seed: string): string {
  let h = 2166136261;
  let out = "";
  for (let round = 0; out.length < 64; round++) {
    for (const ch of seed + round) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
    out += h.toString(16).padStart(8, "0");
  }
  return out.slice(0, 64);
}

export function createMockSource(storage?: KeyValueStorage, now: () => Date = () => new Date(), takes: TakeStore = createMemoryTakes()): DataSource {
  let state = load(storage);
  const listeners = new Set<() => void>();

  const commit = (next: State) => {
    state = next;
    storage?.setItem(STORAGE_KEY, JSON.stringify(state));
    for (const l of listeners) l();
  };

  const me = () => state.db.profiles.find((p) => p.id === state.session.userId) as Profile;

  /** Copia la base, aplica el cambio y escribe la bitácora en el mismo paso (como una transacción). */
  const mutate = (change: (db: Db) => void, action: string, entity: string, detail: string) => {
    const db: Db = structuredClone(state.db);
    change(db);
    db.audit.push({ id: newId("a", db.audit), actorId: state.session.userId, action, entity, detail, at: now().toISOString() });
    commit({ ...state, db });
  };

  const findSample = (id: string) => state.db.samples.find((s) => s.id === id);
  const entryName = (entryId: string) => state.db.entries.find((e) => e.id === entryId)?.spanish ?? entryId;

  const setSample = (id: string, patch: Partial<Sample>) => (db: Db) => {
    const i = db.samples.findIndex((s) => s.id === id);
    db.samples[i] = { ...db.samples[i], ...patch };
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    signInAs(userId) {
      if (userId === state.session.userId) return; // sin cambios no se avisa: AccountProvider lo llama cada vez que cambian los perfiles
      if (!state.db.profiles.some((p) => p.id === userId && p.active)) return;
      commit(withStatus(state.db, { userId }));
    },
    reset() {
      storage?.removeItem(STORAGE_KEY);
      takes.clear().catch((err: unknown) => console.error("No se pudieron borrar las tomas de este equipo", err));
      commit(fresh());
    },

    async loadCatalog() {},
    async loadSamples() {},
    async loadVersions() {},

    async saveEntry(entry) {
      const user = me();
      if (user.role !== "admin" && user.role !== "curator") return fail("Solo Administrador y Curador editan el catálogo.");
      const problem = Object.values(validateEntry(entry))[0];
      if (problem) return fail(problem);
      const exists = state.db.entries.some((e) => e.id === entry.id);
      mutate(
        (db) => {
          if (exists) db.entries = db.entries.map((e) => (e.id === entry.id ? entry : e));
          else {
            db.entries.push(entry);
            db.variants.push({ id: `var_${entry.id}`, entryId: entry.id, region: me().region, masterVideo: null });
          }
        },
        exists ? "entry.update" : "entry.create",
        entry.id,
        `${exists ? "Editó" : "Creó"} ${entry.spanish}`,
      );
      return ok(entry);
    },

    async setMasterVideo(entryId, file: VideoFile) {
      const user = me();
      if (user.role !== "admin" && user.role !== "curator") return fail("Solo Administrador y Curador suben videos maestros.");
      const problem = videoProblem(file);
      if (problem) return fail(problem);
      const path = `master/${entryId}.${file.type === "video/webm" ? "webm" : "mp4"}`;
      mutate(
        (db) => (db.variants = db.variants.map((v) => (v.entryId === entryId ? { ...v, masterVideo: path } : v))),
        "variant.master_video",
        entryId,
        `Subió el video maestro de ${entryName(entryId)}`,
      );
      return ok(path);
    },

    async masterVideoUrl() {
      return fail("En modo demostración el video no se guarda; se muestra un esqueleto.");
    },

    async addSample({ id, entryId, consentId, sessionId, createdAt, file, quality }) {
      const user = me();
      if (user.role === "student") return fail("El estudiante no graba tomas.");
      const consent = state.db.consents.find((c) => c.id === consentId);
      if (consent?.profileId !== user.id || !consentIsValid(consent)) return fail("Firma tu consentimiento antes de grabar.");
      const sample: Sample = {
        id,
        entryId,
        variantId: state.db.variants.find((v) => v.entryId === entryId)?.id ?? "",
        signerId: user.id,
        consentId,
        provenance: provenanceFor(user),
        state: "borrador",
        createdAt,
        quality,
        path: takePath(user.id, id),
        sha256: file.sha256,
        trim: null,
        file: "equipo",
      };
      try {
        await takes.put({ id, signerId: user.id, sessionId, file, sample });
      } catch (err) {
        return deviceFailure(err);
      }
      mutate((db) => db.samples.push(sample), "sample.create", id, `Grabó una toma de ${entryName(entryId)}`);
      return ok(sample);
    },

    async readTake(sampleId) {
      const take = await takes.get(sampleId).catch(() => undefined);
      return take ? ok(take.file.bytes) : fail("El archivo de esta toma no está en este equipo.");
    },

    async submitSample(sampleId) {
      const sample = findSample(sampleId);
      if (!sample) return fail("No existe la toma.");
      if (sample.signerId !== state.session.userId) return fail("Solo quien grabó la toma puede enviarla.");
      const consent = state.db.consents.find((c) => c.id === sample.consentId);
      const result = submitSample(sample, consent, me().dominantHand);
      if (!result.ok) return result;
      mutate(setSample(sampleId, { state: result.value }), "sample.submit", sampleId, `Envió una toma de ${entryName(sample.entryId)}`);
      return ok(findSample(sampleId) as Sample);
    },

    async trimSample(sampleId, startMs, endMs) {
      const sample = findSample(sampleId);
      if (!sample) return fail("No existe la toma.");
      if (sample.signerId !== state.session.userId) return fail("Solo quien grabó la toma puede recortarla.");
      const problem = trimProblem(sample, startMs, endMs);
      if (problem) return fail(problem);
      const id = crypto.randomUUID();
      const path = takePath(sample.signerId, id);
      const createdAt = now().toISOString();
      let trimmed: Sample;
      if (sample.file) {
        const take = await takes.get(sampleId).catch(() => undefined);
        if (!take) return fail("El archivo de esta toma no está en este equipo.");
        const result = await makeTrim(sample, take.file.bytes, { id, path, createdAt, startMs, endMs }, takes);
        if (!result.ok) return result;
        trimmed = result.value.sample;
      } else {
        // Toma de ejemplo: no hay archivo que cortar, solo su ficha.
        trimmed = {
          ...sample,
          id,
          path,
          createdAt,
          state: "borrador",
          sha256: fakeSha(path),
          quality: { ...sample.quality, durationMs: endMs - startMs },
          trim: { startMs, endMs },
          derivedFrom: sampleId,
        };
      }
      mutate((db) => db.samples.push(trimmed), "sample.trim", id, trimText(startMs, endMs));
      return ok(trimmed);
    },

    async retireSample(sampleId) {
      const sample = findSample(sampleId);
      if (!sample) return fail("No existe la toma.");
      if (sample.signerId !== state.session.userId) return fail("Solo quien grabó la toma puede retirarla.");
      const result = retireSample(sample);
      if (!result.ok) return result;
      if (sample.file) await takes.delete(sampleId).catch((err: unknown) => console.error("No se pudo borrar la toma de este equipo", err));
      mutate(setSample(sampleId, { state: result.value, ...(sample.file && { file: "falta" }) }), "sample.retire", sampleId, `Retiró una toma de ${entryName(sample.entryId)}`);
      return ok(null);
    },

    async sampleHistory(sampleId) {
      return ok(state.db.audit.filter((a) => a.entity === sampleId).map(({ id, at, detail }) => ({ id, at, text: detail })));
    },

    async discardSample(sampleId) {
      const sample = findSample(sampleId);
      if (!sample) return fail("No existe la toma.");
      if (sample.state !== "borrador") return fail("Solo se descartan borradores.");
      if (sample.signerId !== state.session.userId) return fail("Solo quien grabó la toma puede descartarla.");
      if (sample.file) await takes.delete(sampleId).catch((err: unknown) => console.error("No se pudo borrar la toma de este equipo", err));
      mutate((db) => (db.samples = db.samples.filter((s) => s.id !== sampleId)), "sample.discard", sampleId, `Descartó una toma de ${entryName(sample.entryId)}`);
      return ok(null);
    },

    review(sampleId, scores, decision, comment) {
      const sample = findSample(sampleId);
      if (!sample) return fail("No existe la toma.");
      const user = me();
      const check = reviewSample(sample, state.db.reviews, user.id, user.role);
      if (!check.ok) return check;
      if (decision === "rechazar" && !comment.trim()) return fail("Escribe por qué la rechazas.");
      const next = check.value.nextState(decision);
      const review: Review = {
        id: newId("rev", state.db.reviews),
        sampleId,
        reviewerId: user.id,
        reviewerType: check.value.reviewerType,
        scores,
        decision,
        comment: comment.trim(),
        createdAt: now().toISOString(),
      };
      mutate(
        (db) => {
          db.reviews.push(review);
          setSample(sampleId, { state: next })(db);
        },
        "sample.review",
        sampleId,
        `${decision === "aprobar" ? "Aprobó" : "Rechazó"} una toma de ${entryName(sample.entryId)}`,
      );
      return ok(findSample(sampleId) as Sample);
    },

    arbitrate(sampleId, decision) {
      const sample = findSample(sampleId);
      if (!sample) return fail("No existe la toma.");
      const result = arbitrateSample(sample, me().role, decision);
      if (!result.ok) return result;
      mutate(setSample(sampleId, { state: result.value }), "sample.arbitrate", sampleId, `Arbitró: ${decision === "aprobar" ? "valida" : "rechaza"} una toma de ${entryName(sample.entryId)}`);
      return ok(findSample(sampleId) as Sample);
    },

    async publishVersion(packageId, bump, notes) {
      const user = me();
      if (user.role !== "admin" && user.role !== "curator") return fail("Solo Curador o Administrador publican.");
      const entryIds = new Set(state.db.entries.filter((e) => e.packageId === packageId).map((e) => e.id));
      const sampleIds = samplesForPackage(state.db.samples, state.db.consents, entryIds).map((s) => s.id);
      if (sampleIds.length === 0) return fail("No hay tomas validadas para publicar.");
      const existing = state.db.packageVersions.filter((v) => v.packageId === packageId).map((v) => v.version);
      const version = nextBetaVersion(existing, bump);
      mutate(
        (db) =>
          db.packageVersions.push({
            id: newId("pv", db.packageVersions),
            packageId,
            version,
            normVersion: 1,
            notes: notes.trim(),
            publishedBy: user.id,
            publishedAt: now().toISOString(),
            sampleIds,
            manifestSha256: fakeSha(packageId + version),
          }),
        "package.publish",
        packageId,
        `Publicó ${state.db.packages.find((p) => p.id === packageId)?.name} ${version} con ${sampleIds.length} tomas`,
      );
      return ok(version);
    },

    async uploadVersions() {
      return ok(null);
    },

    async versionManifest(versionId) {
      const v = state.db.packageVersions.find((p) => p.id === versionId);
      if (!v) return fail("No existe esa versión.");
      const manifest = {
        package: { slug: v.packageId, version: v.version, notes: v.notes },
        norm_version: `v${v.normVersion}`,
        published_at: v.publishedAt,
        sample_ids: v.sampleIds,
        note: "Manifiesto de ejemplo de la demo; el real incluye la ruta y el sha256 de cada toma.",
      };
      return ok(JSON.stringify(manifest, null, 2));
    },

    invite({ displayName, email, role, signerProfile }) {
      if (me().role !== "admin") return fail("Solo el Administrador invita cuentas.");
      if (!isEmail(email)) return fail("El correo no es válido.");
      if (state.db.profiles.some((p) => p.email === email)) return fail("Ese correo ya tiene cuenta.");
      const profile: Profile = {
        id: newId("u_inv", state.db.profiles),
        displayName: displayName.trim() || email,
        role,
        signerProfile,
        region: me().region,
        dominantHand: "derecha",
        isDemo: true,
        email,
        active: true,
      };
      mutate((db) => db.profiles.push(profile), "account.invite", profile.id, `Invitó a ${profile.displayName}`);
      return ok(profile);
    },

    setRole(userId, role) {
      if (me().role !== "admin") return fail("Solo el Administrador cambia roles.");
      if (userId === me().id) return fail("No puedes quitarte el rol de Administrador a ti mismo.");
      mutate(
        (db) => (db.profiles = db.profiles.map((p) => (p.id === userId ? { ...p, role } : p))),
        "account.role",
        userId,
        `Cambió el rol de ${state.db.profiles.find((p) => p.id === userId)?.displayName}`,
      );
      return ok(state.db.profiles.find((p) => p.id === userId) as Profile);
    },

    setActive(userId, active) {
      if (me().role !== "admin") return fail("Solo el Administrador desactiva cuentas.");
      if (userId === me().id) return fail("No puedes desactivar tu propia cuenta.");
      mutate(
        (db) => (db.profiles = db.profiles.map((p) => (p.id === userId ? { ...p, active } : p))),
        active ? "account.enable" : "account.disable",
        userId,
        `${active ? "Reactivó" : "Desactivó"} a ${state.db.profiles.find((p) => p.id === userId)?.displayName}`,
      );
      return ok(state.db.profiles.find((p) => p.id === userId) as Profile);
    },

    signConsent(scopes) {
      const user = me();
      if (!scopes.entrenamiento) return fail("Para grabar hace falta al menos el alcance de entrenamiento.");
      const id = newId("con", state.db.consents);
      mutate(
        (db) => {
          db.consents = db.consents.map((c) => (c.profileId === user.id && c.revokedAt === null ? { ...c, revokedAt: now().toISOString() } : c));
          db.consents.push({ id, profileId: user.id, textVersion: "1.0-beta", scopes, signedAt: now().toISOString(), revokedAt: null });
        },
        "consent.sign",
        id,
        "Firmó el consentimiento 1.0-beta",
      );
      return ok(id);
    },

    revokeConsent(consentId) {
      const consent = state.db.consents.find((c) => c.id === consentId);
      if (consent?.profileId !== state.session.userId) return fail("Solo puedes revocar tu propio consentimiento.");
      if (consent.revokedAt) return fail("Ese consentimiento ya está revocado.");
      const retire = new Set(samplesToRetire(state.db.samples, consentId));
      mutate(
        (db) => {
          db.consents = db.consents.map((c) => (c.id === consentId ? { ...c, revokedAt: now().toISOString() } : c));
          db.samples = db.samples.map((s) => (retire.has(s.id) ? { ...s, state: "retirado" } : s));
        },
        "consent.revoke",
        consentId,
        `Revocó su consentimiento; ${retire.size} tomas pasan a Retirado`,
      );
      return ok(retire.size);
    },
  };
}
