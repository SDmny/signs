/** Traducción entre las versiones publicadas en Supabase y los tipos de la app (Historia 1.6). */
import type { PackageVersion } from "../domain/types.ts";
import { catalogErrorMessage, packageIdOf } from "./catalog-rows.ts";

export interface PackageVersionRow {
  id: number;
  version: string;
  norm_version: string;
  notes: string | null;
  published_by: string | null;
  published_at: string;
  manifest_path: string;
  manifest_sha256: string;
  packages: { slug: string };
}

export interface VersionSampleRow {
  version_id: number;
  sample_id: string;
}

export function toPackageVersions(rows: readonly PackageVersionRow[], samples: readonly VersionSampleRow[]): PackageVersion[] {
  const ids = new Map<number, string[]>(rows.map((r) => [r.id, []]));
  for (const s of samples) ids.get(s.version_id)?.push(s.sample_id);
  return rows.map((r) => ({
    id: String(r.id),
    packageId: packageIdOf(r.packages.slug),
    version: r.version,
    normVersion: Number(r.norm_version.slice(1)), // "v1" → 1
    notes: r.notes ?? "",
    publishedBy: r.published_by ?? "",
    publishedAt: r.published_at,
    sampleIds: ids.get(r.id) ?? [],
    manifestSha256: r.manifest_sha256,
  }));
}

/** `publish_package_version` explica el problema en español con el código P0001 (o P0002 si falta algo). */
export function packageErrorMessage(error: { code?: string; message?: string }): string {
  if ((error.code === "P0001" || error.code === "P0002") && error.message) return error.message;
  if (error.code === "42501") return "Tu cuenta no tiene permiso para publicar paquetes.";
  return catalogErrorMessage(error);
}
