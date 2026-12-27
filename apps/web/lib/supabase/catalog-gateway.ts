/** Consultas del catálogo a Supabase. Los permisos los aplican las políticas RLS de la base. */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CatalogGateway } from "../data/connected-source.ts";
import { catalogErrorMessage, saveEntryArgs, toCatalog, type CountRow, type EntryRow, type EntrySignRow, type PackageRow, type VariantRow } from "../data/catalog-rows.ts";

const BUCKET = "reference";
/** Diez minutos (arquitectura, "Seguridad y privacidad"). */
const URL_SECONDS = 600;
/** La API entrega como máximo 1000 filas por consulta. */
const PAGE = 1000;

type Failure = { ok: false; error: string };
const failure = (error: { code?: string; message?: string }): Failure => ({ ok: false, error: catalogErrorMessage(error) });

export function createCatalogGateway(supabase: SupabaseClient): CatalogGateway {
  async function readAll<T>(table: string, columns: string, order: string[]): Promise<T[]> {
    const rows: T[] = [];
    for (;;) {
      let query = supabase.from(table).select(columns);
      for (const column of order) query = query.order(column);
      const { data, error } = await query.range(rows.length, rows.length + PAGE - 1);
      if (error) throw error;
      rows.push(...(data as T[]));
      if (data.length < PAGE) return rows;
    }
  }

  return {
    async load() {
      try {
        const [packages, entries, entrySigns, variants, counts] = await Promise.all([
          readAll<PackageRow>("packages", "id, slug, name, category, description, student_profiles", ["id"]),
          readAll<EntryRow>("entries", "id, kind, package_id, gloss, spanish, category, notes, non_manual, answer_type, target_takes", ["created_at", "id"]),
          readAll<EntrySignRow>("entry_signs", "phrase_id, position, sign_id", ["phrase_id", "position"]),
          readAll<VariantRow>("variants", "id, entry_id, region, master_video_path", ["created_at", "id"]),
          supabase.rpc("catalog_sample_counts"),
        ]);
        if (counts.error) throw counts.error;
        return { ok: true, value: toCatalog({ packages, entries, entrySigns, variants, counts: counts.data as CountRow[] }) };
      } catch (error) {
        return failure(error as { code?: string; message?: string });
      }
    },

    async save(entry, create) {
      const { error } = await supabase.rpc("save_entry", saveEntryArgs(entry, create));
      return error ? failure(error) : { ok: true, value: null };
    },

    async uploadMasterVideo(variantId, previousPath, file, onProgress) {
      const path = `${variantId}/${crypto.randomUUID()}.${file.type === "video/webm" ? "webm" : "mp4"}`;
      const storage = supabase.storage.from(BUCKET);
      const signed = await storage.createSignedUploadUrl(path);
      if (signed.error) return { ok: false, error: "No se pudo preparar la subida. Revisa tu conexión y que tu cuenta edite el catálogo." };
      if (!(await put(signed.data.signedUrl, file, onProgress))) return { ok: false, error: "La subida se interrumpió. Revisa tu conexión y vuelve a elegir el video." };

      // Con RLS, un UPDATE sin permiso no falla: cambia 0 filas. Por eso se pide la fila de vuelta.
      const { data, error } = await supabase.from("variants").update({ master_video_path: path }).eq("id", variantId).select("id");
      if (error || data.length === 0) {
        await storage.remove([path]);
        return failure(error ?? { code: "42501" });
      }
      // Si borrar el anterior falla queda un archivo huérfano, pero la ficha ya muestra el nuevo.
      if (previousPath) await storage.remove([previousPath]);
      return { ok: true, value: path };
    },

    async signedUrl(path) {
      const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, URL_SECONDS);
      return error ? { ok: false, error: "No se pudo abrir el video maestro. Vuelve a intentarlo." } : { ok: true, value: data.signedUrl };
    },
  };
}

/** XMLHttpRequest y no fetch: es la única forma de saber cuánto lleva la subida. */
function put(url: string, file: File, onProgress: (fraction: number) => void): Promise<boolean> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", file.type);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
    xhr.onerror = () => resolve(false);
    xhr.onabort = () => resolve(false);
    xhr.send(file);
  });
}
