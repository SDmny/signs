/** Versiones de paquetes en Supabase: las publica una función SQL y sus archivos van al bucket `packages/` (Historia 1.6). */
import type { SupabaseClient } from "@supabase/supabase-js";
import { packageSlugOf } from "../data/catalog-rows.ts";
import type { PackagesGateway } from "../data/connected-source.ts";
import { packageErrorMessage, toPackageVersions, type PackageVersionRow, type VersionSampleRow } from "../data/package-rows.ts";
import { readAll } from "./read-all.ts";

const BUCKET = "packages";
const CATALOG = "catalog.json";
/** `manifest_path` empieza con el nombre del bucket; Storage lo pide aparte. */
const objectName = (path: string) => path.slice(BUCKET.length + 1);

const failure = (error: { code?: string; message?: string }) => ({ ok: false as const, error: packageErrorMessage(error) });
const uploadFailed = { ok: false, error: "La versión está publicada, pero no se pudieron subir sus archivos. Revisa tu conexión y vuelve a subirlos." } as const;

export function createPackagesGateway(supabase: SupabaseClient): PackagesGateway {
  const storage = () => supabase.storage.from(BUCKET);
  const upload = (name: string, text: string, replace: boolean) =>
    storage().upload(name, new Blob([text], { type: "application/json" }), { contentType: "application/json", upsert: replace, cacheControl: replace ? "0" : "3600" });

  const readVersions = () =>
    readAll<PackageVersionRow>((from, to) =>
      supabase
        .from("package_versions")
        .select("id, version, norm_version, notes, published_by, published_at, manifest_path, manifest_sha256, packages(slug)")
        .order("id")
        .range(from, to),
    );

  /** Qué falta en Storage: manifiestos sin subir, y `catalog.json` si no es igual al que arma la base. */
  async function missingFiles(rows: readonly PackageVersionRow[]) {
    if (rows.length === 0) return { manifests: [], catalog: null };
    const slugs = [...new Set(rows.map((r) => r.packages.slug))];
    const folders = await Promise.all(slugs.map((slug) => storage().list(slug, { limit: 1000 })));
    const stored = new Set<string>();
    folders.forEach(({ data, error }, i) => {
      if (error) throw error;
      for (const file of data) stored.add(`${slugs[i]}/${file.name}`);
    });
    const expected = await supabase.rpc("package_catalog");
    if (expected.error) throw expected.error;
    const current = await storage().download(CATALOG);
    const same = !current.error && (await current.data.text()) === expected.data;
    return { manifests: rows.filter((r) => !stored.has(objectName(r.manifest_path))), catalog: same ? null : (expected.data as string) };
  }

  async function readManifest(id: string) {
    const { data, error } = await supabase.from("package_versions").select("manifest").eq("id", id).single<{ manifest: string }>();
    if (error) throw error;
    return data.manifest;
  }

  return {
    async load() {
      try {
        const [rows, samples] = await Promise.all([
          readVersions(),
          readAll<VersionSampleRow>((from, to) => supabase.from("package_version_samples").select("version_id, sample_id").order("version_id").order("sample_id").range(from, to)),
        ]);
        const missing = await missingFiles(rows);
        return { ok: true, value: { versions: toPackageVersions(rows, samples), pending: missing.manifests.length > 0 || missing.catalog !== null } };
      } catch (error) {
        return failure(error as { code?: string; message?: string });
      }
    },

    async publish(packageId, version, notes) {
      const { error } = await supabase.rpc("publish_package_version", { p_package_slug: packageSlugOf(packageId), p_version: version, p_notes: notes });
      return error ? failure(error) : { ok: true, value: null };
    },

    async upload() {
      try {
        const missing = await missingFiles(await readVersions());
        // Primero los manifiestos: el catálogo no debe apuntar a un archivo que todavía no existe.
        for (const row of missing.manifests) {
          const { error } = await upload(objectName(row.manifest_path), await readManifest(String(row.id)), false);
          if (error) return uploadFailed;
        }
        if (missing.catalog !== null && (await upload(CATALOG, missing.catalog, true)).error) return uploadFailed;
        return { ok: true, value: null };
      } catch (error) {
        console.error("No se pudieron subir los archivos del paquete", error);
        return uploadFailed;
      }
    },

    async manifest(versionId) {
      try {
        return { ok: true, value: await readManifest(versionId) };
      } catch (error) {
        return failure(error as { code?: string; message?: string });
      }
    },
  };
}
