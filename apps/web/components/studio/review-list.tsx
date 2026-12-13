"use client";

import { useAppState } from "@/lib/data/provider";
import type { Review, RubricDimension } from "@/lib/domain/types.ts";
import { formatDate } from "@/lib/format.ts";
import { Badge } from "@/components/ui/primitives";

export const RUBRIC: { key: RubricDimension; label: string; help: string }[] = [
  { key: "configuracion", label: "Configuración", help: "Forma de las manos." },
  { key: "movimiento", label: "Movimiento", help: "Dirección, velocidad y repetición." },
  { key: "ubicacion", label: "Ubicación", help: "Dónde se hace la seña respecto al cuerpo." },
  { key: "no_manual", label: "Rasgos no manuales", help: "Cejas, ojos, boca y cabeza." },
  { key: "naturalidad", label: "Naturalidad", help: "¿Así lo señaría una persona sorda?" },
];

export function ReviewList({ reviews }: { reviews: Review[] }) {
  const { db } = useAppState();
  if (reviews.length === 0) return <p className="text-slate-600">Sin revisiones todavía.</p>;
  return (
    <ul className="flex flex-col gap-3">
      {reviews.map((r) => (
        <li key={r.id} className="rounded-xl bg-slate-50 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <strong>{db.profiles.find((p) => p.id === r.reviewerId)?.displayName}</strong>
            <Badge tone={r.reviewerType === "sordo" ? "violet" : "sky"}>{r.reviewerType === "sordo" ? "Persona sorda" : "Intérprete"}</Badge>
            <Badge tone={r.decision === "aprobar" ? "emerald" : "rose"}>{r.decision === "aprobar" ? "Aprueba" : "Rechaza"}</Badge>
            <span className="ml-auto text-sm text-slate-600">{formatDate(r.createdAt)}</span>
          </div>
          <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {RUBRIC.map((d) => (
              <div key={d.key} className="flex gap-1">
                <dt className="text-slate-600">{d.label}</dt>
                <dd className="font-semibold tabular-nums">{r.scores[d.key]}/5</dd>
              </div>
            ))}
          </dl>
          {r.comment && <p className="mt-2 text-slate-800">“{r.comment}”</p>}
        </li>
      ))}
    </ul>
  );
}
