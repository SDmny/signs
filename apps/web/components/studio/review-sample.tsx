"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { NoAccess } from "@/components/layout/studio-nav";
import { SkeletonPlayer } from "@/components/skeleton/skeleton-player";
import { TakePlayer } from "@/components/skeleton/take-player";
import { Badge, Button, Card, EmptyState, Notice, PageHeader } from "@/components/ui/primitives";
import { useAppState, useMe, useSource } from "@/lib/data/provider";
import { can } from "@/lib/domain/permissions.ts";
import type { Decision, RubricDimension } from "@/lib/domain/types.ts";
import { framesForEntry } from "@/lib/skeleton/for-entry.ts";
import { NON_MANUAL_LABEL } from "@/lib/domain/non-manual.ts";
import { RUBRIC } from "./review-list";

export function ReviewSample({ id }: { id: string }) {
  const { db } = useAppState();
  const me = useMe();
  const source = useSource();
  const router = useRouter();
  const sample = db.samples.find((s) => s.id === id);
  const [scores, setScores] = useState<Record<RubricDimension, number>>({ configuracion: 0, movimiento: 0, ubicacion: 0, no_manual: 0, naturalidad: 0 });
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (!can(me.role, "sample.review")) return <NoAccess what="revisar tomas" />;
  if (!sample) return <EmptyState title="Esa toma ya no existe" />;
  const entry = db.entries.find((e) => e.id === sample.entryId);
  if (!entry) return null;
  const complete = Object.values(scores).every((v) => v > 0);
  const average = Object.values(scores).reduce((a, b) => a + b, 0) / 5;

  const decide = (decision: Decision) => {
    const r = source.review(sample.id, scores, decision, comment);
    if (!r.ok) return setError(r.error);
    router.push("/studio/revision");
  };

  return (
    <>
      <nav aria-label="Ruta" className="mb-2 text-sm text-slate-600">
        <Link href="/studio/revision" className="underline">Bandeja de revisión</Link> / {entry.spanish}
      </nav>
      <PageHeader
        title={`Revisar: ${entry.spanish}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono">{entry.gloss}</span>
            {entry.nonManual.map((n) => <Badge key={n} tone="violet">{NON_MANUAL_LABEL[n]}</Badge>)}
          </span>
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="mb-2 font-bold">Toma a revisar</h2>
          <TakePlayer sample={sample} entry={entry} label="Toma del Contribuidor" />
        </Card>
        <Card>
          <h2 className="mb-2 font-bold">Video maestro</h2>
          <SkeletonPlayer frames={framesForEntry(entry)} label="Video maestro de referencia" caption={entry.spanish} />
        </Card>
      </div>
      <Card className="mt-6">
        <h2 className="text-lg font-bold">Rúbrica</h2>
        <p className="text-slate-600">Califica de 1 (mal) a 5 (excelente). Las cinco dimensiones son obligatorias.</p>
        <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {RUBRIC.map((d) => (
            <fieldset key={d.key}>
              <legend className="font-semibold">{d.label}</legend>
              <p className="text-sm text-slate-600">{d.help}</p>
              <div className="mt-2 flex gap-1">
                {[1, 2, 3, 4, 5].map((v) => (
                  <label key={v} className={`grid size-11 cursor-pointer place-items-center rounded-lg text-lg font-bold ring-1 ${scores[d.key] === v ? "bg-teal-700 text-white ring-teal-700" : "bg-white ring-slate-300 hover:bg-slate-50"}`}>
                    <input type="radio" name={d.key} value={v} checked={scores[d.key] === v} onChange={() => setScores({ ...scores, [d.key]: v })} className="sr-only" />
                    {v}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
        <label className="mt-4 block font-semibold">
          Comentario <span className="font-normal text-slate-600">(obligatorio si rechazas)</span>
          <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={3} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" placeholder="Qué corregir: forma de mano, cejas, velocidad…" />
        </label>
        {error && <Notice kind="error" className="mt-3">{error}</Notice>}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button disabled={!complete} onClick={() => decide("aprobar")}>Aprobar</Button>
          <Button variant="danger" disabled={!complete} onClick={() => decide("rechazar")}>Rechazar</Button>
          {complete && <span className="text-slate-700">Promedio {average.toFixed(1)} de 5</span>}
        </div>
      </Card>
    </>
  );
}
