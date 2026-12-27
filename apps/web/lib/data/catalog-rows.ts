/** Traducción entre las filas de Supabase y los tipos de la app (Historia 1.2). */
import { isNonManual } from "../domain/non-manual.ts";
import type { AnswerType, Entry, Package, SampleState, SegmentTrait, StudentProfile, Variant } from "../domain/types.ts";
import { countByState, type StateCounts } from "../studio/selectors.ts";

export interface PackageRow {
  id: number;
  slug: string;
  name: string;
  category: string;
  description: string;
  student_profiles: string[];
}

export interface EntryRow {
  id: string;
  kind: "phrase" | "sign" | "fingerspelling";
  package_id: number;
  gloss: string;
  spanish: string;
  category: string | null;
  notes: string | null;
  non_manual: unknown;
  answer_type: string | null;
  target_takes: number;
}

export interface EntrySignRow {
  phrase_id: string;
  position: number;
  sign_id: string;
}

export interface VariantRow {
  id: string;
  entry_id: string;
  region: string;
  master_video_path: string | null;
}

export interface CountRow {
  entry_id: string;
  state: SampleState;
  total: number;
}

export interface CatalogTables {
  packages: PackageRow[];
  entries: EntryRow[];
  entrySigns: EntrySignRow[];
  variants: VariantRow[];
  counts: CountRow[];
}

export interface Catalog {
  packages: Package[];
  entries: Entry[];
  variants: Variant[];
  counts: Record<string, StateCounts>;
}

/**
 * Los datos de ejemplo de las pantallas que aún no se conectan (simulador, vocabulario,
 * paquetes) usan estos identificadores; la base usa el slug.
 */
const PACKAGE_ID: Record<string, string> = {
  "urgencias-primer-contacto": "pkg_urgencias",
  "deletreo-y-numeros": "pkg_deletreo",
};

export function packageIdOf(slug: string): string {
  return PACKAGE_ID[slug] ?? slug;
}

export function packageSlugOf(id: string): string {
  return Object.keys(PACKAGE_ID).find((slug) => PACKAGE_ID[slug] === id) ?? id;
}

/** Rasgos guardados en `entries.non_manual`; ignora lo que no conoce en vez de fallar. */
export function parseNonManual(value: unknown): Pick<Entry, "nonManual" | "segmentTraits"> {
  const nonManual: Entry["nonManual"] = [];
  const segmentTraits: SegmentTrait[] = [];
  for (const item of Array.isArray(value) ? (value as Record<string, unknown>[]) : []) {
    if (!isNonManual(item?.type)) continue;
    if (item.scope === "phrase") nonManual.push(item.type);
    else if (typeof item.segment === "number" && typeof item.gloss === "string") segmentTraits.push({ segment: item.segment, gloss: item.gloss, type: item.type });
  }
  return { nonManual, segmentTraits };
}

export function serializeNonManual(entry: Pick<Entry, "nonManual" | "segmentTraits">) {
  return [
    ...entry.nonManual.map((type) => ({ type, scope: "phrase" as const })),
    ...(entry.segmentTraits ?? []).map(({ type, segment, gloss }) => ({ type, scope: "segment" as const, segment, gloss })),
  ];
}

const collator = new Intl.Collator("es", { numeric: true });

/** Primero las frases, en el orden en que se crearon; luego las señas por categoría, con 2 antes que 10. */
function compareEntries(a: EntryRow, b: EntryRow): number {
  if (a.kind === "phrase" || b.kind === "phrase") return Number(b.kind === "phrase") - Number(a.kind === "phrase");
  return collator.compare(a.category ?? "", b.category ?? "") || collator.compare(a.id, b.id);
}

export function toCatalog(tables: CatalogTables): Catalog {
  const packageIds = new Map(tables.packages.map((p) => [p.id, packageIdOf(p.slug)]));
  const signs = new Map<string, string[]>();
  for (const s of [...tables.entrySigns].sort((a, b) => a.position - b.position)) signs.set(s.phrase_id, [...(signs.get(s.phrase_id) ?? []), s.sign_id]);

  const counts: Catalog["counts"] = {};
  for (const c of tables.counts) {
    counts[c.entry_id] ??= countByState([]);
    counts[c.entry_id][c.state] += c.total;
  }

  return {
    packages: tables.packages.map((p) => ({
      id: packageIdOf(p.slug),
      name: p.name,
      category: p.category,
      description: p.description,
      studentProfiles: p.student_profiles as StudentProfile[],
    })),
    entries: [...tables.entries]
      .sort(compareEntries)
      .map((e) => ({
        id: e.id,
        // En las pantallas una letra o un número se trata como seña suelta de su paquete.
        kind: e.kind === "phrase" ? "phrase" : "sign",
        packageId: packageIds.get(e.package_id) ?? String(e.package_id),
        gloss: e.gloss,
        spanish: e.spanish,
        category: e.category?.trim() || "Sin categoría",
        ...parseNonManual(e.non_manual),
        answerType: (e.answer_type as AnswerType | null) ?? undefined,
        notes: e.notes ?? "",
        signIds: signs.get(e.id) ?? [],
        targetTakes: e.target_takes,
      })),
    variants: tables.variants.map((v) => ({ id: v.id, entryId: v.entry_id, region: v.region, masterVideo: v.master_video_path })),
    counts,
  };
}

/** Argumentos de la función SQL `save_entry`. */
export function saveEntryArgs(entry: Entry, create: boolean) {
  return {
    p_id: entry.id,
    p_create: create,
    p_kind: entry.kind,
    p_package_slug: packageSlugOf(entry.packageId),
    p_gloss: entry.gloss,
    p_spanish: entry.spanish,
    p_category: entry.category.trim(),
    p_notes: entry.notes,
    p_non_manual: serializeNonManual(entry),
    p_answer_type: entry.kind === "phrase" ? (entry.answerType ?? null) : null,
    p_target_takes: entry.targetTakes,
    p_sign_ids: entry.signIds,
  };
}

/** Errores de la base en español, con qué hacer. */
export function catalogErrorMessage(error: { code?: string; message?: string }): string {
  if (error.code === "23505") return "Ya existe una entrada con esa glosa.";
  if (error.code === "42501") return "Tu cuenta no tiene permiso para editar el catálogo.";
  if (error.code === "23514") return "La base rechazó un dato de la ficha. Revisa la glosa, el español y el número de tomas.";
  if (error.code === "P0002") return "Esa entrada ya no existe. Vuelve al catálogo y recárgalo.";
  if (error.code === "PGRST301" || /jwt/i.test(error.message ?? "")) return "Tu sesión venció. Vuelve a iniciar sesión.";
  if (error.code === "PGRST202" || error.code === "PGRST205" || error.code === "42703") return "A la base le falta la actualización de esta versión. Aplica las migraciones y recarga.";
  return "No se pudo hablar con la base. Revisa tu conexión y vuelve a intentarlo.";
}
