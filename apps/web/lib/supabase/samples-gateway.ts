/** Tomas en Supabase: filas por funciones SQL y archivos en el bucket privado `samples/` (Historia 1.4). */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { SamplesGateway } from "../data/connected-source.ts";
import { createSampleArgs, sampleErrorMessage, toOwnRecords, toSampleEvents, trimSampleArgs, type AuditRow, type ConsentRow, type ProfileRow, type SampleRow } from "../data/sample-rows.ts";
import { readAll } from "./read-all.ts";

const BUCKET = "samples";
/** `file_path` empieza con el nombre del bucket; Storage lo pide aparte. */
const objectName = (path: string) => path.slice(BUCKET.length + 1);

const failure = (error: { code?: string; message?: string }) => ({ ok: false as const, error: sampleErrorMessage(error) });

export function createSamplesGateway(supabase: SupabaseClient): SamplesGateway {
  const storage = () => supabase.storage.from(BUCKET);
  /** El estado ya cambió: si falla el borrado solo sobra un archivo, no se deshace nada. */
  const removeFile = async (path: string) => {
    const { error } = await storage().remove([objectName(path)]);
    if (error) console.error("No se pudo borrar el archivo de Storage", error);
  };
  return {
    async load(userId) {
      try {
        const [profile, consents, samples, variants] = await Promise.all([
          supabase.from("profiles").select("signer_profile, region, dominant_hand, is_demo").eq("id", userId).single<ProfileRow>(),
          supabase.from("consents").select("id, text_version, scopes, signed_at, revoked_at").eq("user_id", userId).order("signed_at", { ascending: false }),
          readAll<SampleRow>((from, to) =>
            supabase
              .from("samples")
              .select("id, variant_id, consent_id, provenance, state, file_path, sha256, size_bytes, quality, created_at, derived_from")
              .eq("signer_id", userId)
              .order("created_at")
              .order("id")
              .range(from, to),
          ),
          readAll<{ id: string; entry_id: string }>((from, to) => supabase.from("variants").select("id, entry_id").order("id").range(from, to)),
        ]);
        const error = profile.error ?? consents.error;
        if (error) return failure(error);
        const entries = new Map(variants.map((v) => [v.id, v.entry_id]));
        return { ok: true, value: toOwnRecords(userId, profile.data as ProfileRow, consents.data as ConsentRow[], samples, (id) => entries.get(id) ?? id) };
      } catch (error) {
        return failure(error as { code?: string; message?: string });
      }
    },

    async create(take) {
      const { error } = await (take.sample.derivedFrom ? supabase.rpc("trim_sample", trimSampleArgs(take)) : supabase.rpc("create_sample", createSampleArgs(take)));
      return error ? failure(error) : { ok: true, value: null };
    },

    async submit(sample, bytes) {
      const name = objectName(sample.path);
      const upload = await storage().upload(name, new Blob([bytes as BlobPart], { type: "application/gzip" }), { contentType: "application/gzip" });
      // Si un intento anterior ya lo subió, es el mismo archivo: una toma no cambia (INV-E01-1).
      if (upload.error && !/exists|duplicate/i.test(upload.error.message)) {
        return { ok: false, error: "No se pudo subir la toma. Revisa tu conexión y vuelve a enviarla; sigue guardada en este equipo." };
      }
      const { data, error } = await supabase.rpc(sample.provenance === "beta" ? "author_validate_sample" : "submit_sample", { p_id: sample.id });
      if (!error) return { ok: true, value: data };
      // Con código, la base la rechazó y el borrador no debe ocupar Storage (AD-11). Sin código se perdió
      // la conexión y quizá sí la aceptó: el archivo se queda.
      if (error.code) await storage().remove([name]);
      return failure(error);
    },

    async discard(sample) {
      const { error } = await supabase.rpc("discard_sample", { p_id: sample.id });
      if (error) return failure(error);
      await removeFile(sample.path);
      return { ok: true, value: null };
    },

    async retire(sample) {
      const { data: removable, error } = await supabase.rpc("retire_sample", { p_id: sample.id });
      if (error) return failure(error);
      if (removable) await removeFile(sample.path);
      return { ok: true, value: null };
    },

    async history(sampleId) {
      const { data, error } = await supabase
        .from("audit_log")
        .select("id, action, detail, at")
        .eq("entity", "sample")
        .eq("entity_id", sampleId)
        .order("id")
        .overrideTypes<AuditRow[], { merge: false }>();
      return error ? failure(error) : { ok: true, value: toSampleEvents(data) };
    },

    async download(path) {
      const { data, error } = await storage().download(objectName(path));
      if (error) return { ok: false, error: "No se pudo descargar la toma. Revisa tu conexión y vuelve a intentarlo." };
      return { ok: true, value: new Uint8Array(await data.arrayBuffer()) };
    },
  };
}
