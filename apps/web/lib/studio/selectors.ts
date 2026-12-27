/**
 * Consultas de lectura del Studio sobre la base en memoria. Con Supabase serán
 * vistas o consultas con RLS; la forma del resultado se mantiene.
 */
import { reviewerTypeFor } from "../domain/samples.ts";
import type { Entry, Profile, Review, Sample, SampleState } from "../domain/types.ts";
import type { Db } from "../data/seed.ts";

export type StateCounts = Record<SampleState, number>;

const EMPTY: StateCounts = {
  borrador: 0,
  en_revision: 0,
  arbitraje: 0,
  validado: 0,
  validado_autor: 0,
  rechazado: 0,
  retirado: 0,
};

export function countByState(samples: readonly Sample[]): StateCounts {
  const counts = { ...EMPTY };
  for (const s of samples) counts[s.state] += 1;
  return counts;
}

export interface CoverageRow {
  entry: Entry;
  counts: StateCounts;
  /** Tomas que ya cuentan para un paquete (validadas). */
  done: number;
  target: number;
  /** De 0 a 1. */
  progress: number;
}

/**
 * Cobertura por entrada. Las tomas demo no cuentan: nunca entran a un paquete.
 * `real`: conteos que ya hizo la base; sin ellos se cuentan las tomas de ejemplo.
 */
export function coverage(db: Db, packageId?: string, real?: Record<string, StateCounts>): CoverageRow[] {
  const bySample = new Map<string, Sample[]>();
  for (const s of db.samples) {
    if (s.provenance === "demo") continue;
    const list = bySample.get(s.entryId) ?? [];
    list.push(s);
    bySample.set(s.entryId, list);
  }
  return db.entries
    .filter((e) => !packageId || e.packageId === packageId)
    .map((entry) => {
      const counts = real ? (real[entry.id] ?? countByState([])) : countByState(bySample.get(entry.id) ?? []);
      const done = counts.validado + counts.validado_autor;
      return { entry, counts, done, target: entry.targetTakes, progress: Math.min(1, done / entry.targetTakes) };
    });
}

export function totals(rows: readonly CoverageRow[]) {
  const done = rows.reduce((a, r) => a + Math.min(r.done, r.target), 0);
  const target = rows.reduce((a, r) => a + r.target, 0);
  return { done, target, progress: target ? done / target : 0, complete: rows.filter((r) => r.done >= r.target).length };
}

/** Bandeja de un revisor: tomas en revisión, ajenas, que aún necesitan su tipo de revisión. */
export function reviewInbox(db: Db, user: Profile): Sample[] {
  const type = reviewerTypeFor(user.role);
  if (!type) return [];
  return db.samples.filter((s) => {
    if (s.state !== "en_revision" || s.signerId === user.id) return false;
    const reviews = db.reviews.filter((r) => r.sampleId === s.id);
    return !reviews.some((r) => r.reviewerId === user.id || r.reviewerType === type);
  });
}

export function reviewsOf(db: Db, sampleId: string): Review[] {
  return db.reviews.filter((r) => r.sampleId === sampleId);
}

export function samplesOf(db: Db, userId: string): Sample[] {
  return db.samples.filter((s) => s.signerId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
