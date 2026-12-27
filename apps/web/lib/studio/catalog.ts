/** Lo que muestra el catálogo: estado de cada entrada, búsqueda y filtros. Sin React. */
import type { Entry, Variant } from "../domain/types.ts";
import type { CoverageRow, StateCounts } from "./selectors.ts";

export type EntryStatus = "falta_video" | "por_grabar" | "en_progreso" | "completa";

export const ENTRY_STATUS_LABEL: Record<EntryStatus, string> = {
  falta_video: "Falta video maestro",
  por_grabar: "Lista para grabar",
  en_progreso: "Grabando",
  completa: "Completa",
};

export const ENTRY_STATUSES = Object.keys(ENTRY_STATUS_LABEL) as EntryStatus[];

export interface CatalogRow extends CoverageRow {
  status: EntryStatus;
  /** Tomas que existen, sin contar rechazadas ni retiradas. */
  takes: number;
}

export function totalTakes(counts: StateCounts): number {
  return counts.borrador + counts.en_revision + counts.arbitraje + counts.validado + counts.validado_autor;
}

/** El siguiente paso de una entrada. Sin video maestro no hay referencia para grabar, así que va primero. */
export function entryStatus(row: Pick<CoverageRow, "counts" | "done" | "target">, hasVideo: boolean): EntryStatus {
  if (!hasVideo) return "falta_video";
  if (row.done >= row.target) return "completa";
  return totalTakes(row.counts) > 0 ? "en_progreso" : "por_grabar";
}

export function catalogRows(rows: readonly CoverageRow[], variants: readonly Variant[]): CatalogRow[] {
  const withVideo = new Set(variants.filter((v) => v.masterVideo).map((v) => v.entryId));
  return rows.map((r) => ({ ...r, status: entryStatus(r, withVideo.has(r.entry.id)), takes: totalTakes(r.counts) }));
}

/** Sin acentos ni mayúsculas: «estomago» encuentra «ESTÓMAGO». */
export function normalizeText(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export interface CatalogFilter {
  query: string;
  kind: "todo" | Entry["kind"];
  status: "todo" | EntryStatus;
}

export function filterCatalog(rows: readonly CatalogRow[], { query, kind, status }: CatalogFilter): CatalogRow[] {
  const words = normalizeText(query).split(/\s+/).filter(Boolean);
  return rows.filter((r) => {
    if (kind !== "todo" && r.entry.kind !== kind) return false;
    if (status !== "todo" && r.status !== status) return false;
    const text = normalizeText(`${r.entry.spanish} ${r.entry.gloss} ${r.entry.category}`);
    return words.every((w) => text.includes(w));
  });
}

export function countByStatus(rows: readonly CatalogRow[]): Record<EntryStatus, number> {
  const counts: Record<EntryStatus, number> = { falta_video: 0, por_grabar: 0, en_progreso: 0, completa: 0 };
  for (const r of rows) counts[r.status] += 1;
  return counts;
}
