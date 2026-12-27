"use client";

import Link from "next/link";
import { useState } from "react";
import { NoAccess } from "@/components/layout/studio-nav";
import { Badge, Button, Card, EmptyState, Notice, PageHeader, SampleNote } from "@/components/ui/primitives";
import { ProvenanceBadge, StateBadge } from "@/components/ui/state-badge";
import { useAppState, useMe, useSource } from "@/lib/data/provider";
import { can } from "@/lib/domain/permissions.ts";
import { STATE_LABEL, trimOf } from "@/lib/domain/samples.ts";
import type { SampleState } from "@/lib/domain/types.ts";
import { formatDate, seconds } from "@/lib/format.ts";
import { countByState, samplesOf } from "@/lib/studio/selectors.ts";
import { ExtractionStatus } from "./take-queue";
import { RecordingGate } from "./recording-gate";

export function MySamples() {
  const { db, recording } = useAppState();
  const me = useMe();
  const source = useSource();
  const [filter, setFilter] = useState<SampleState | "todas">("borrador");
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [sending, setSending] = useState(false);
  if (!can(me.role, "sample.record")) return <NoAccess what="grabar tomas" />;
  if (recording.status !== "ready") return <RecordingGate status={recording} />;

  const mine = samplesOf(db, me.id);
  const counts = countByState(mine);
  const shown = filter === "todas" ? mine : mine.filter((s) => s.state === filter);
  // Una original con recorte no se envía junto con los demás: sería la misma seña dos veces.
  const drafts = mine.filter((s) => s.state === "borrador" && !trimOf(mine, s.id));
  const entryOf = (id: string) => db.entries.find((e) => e.id === id);

  const submitAll = async () => {
    setSending(true);
    let okCount = 0;
    const errors: string[] = [];
    for (const s of drafts) {
      const r = await source.submitSample(s.id);
      if (r.ok) okCount += 1;
      else errors.push(`${entryOf(s.entryId)?.spanish}: ${r.error}`);
    }
    setSending(false);
    setMessage(errors.length ? { kind: "error", text: `Se enviaron ${okCount}. No se pudieron enviar ${errors.length}: ${errors[0]}` } : { kind: "success", text: `Se enviaron ${okCount} tomas.` });
  };

  return (
    <>
      <PageHeader
        title="Mis tomas"
        description={
          me.isDemo
            ? "Tus tomas demo pasan por doble revisión: un intérprete y una persona sorda."
            : "Como autor de la beta, al enviar una toma tú mismo la validas (Validado por el autor)."
        }
        actions={drafts.length > 0 && <Button disabled={sending} onClick={submitAll}>{sending ? "Enviando…" : `Enviar ${drafts.length === 1 ? "1 borrador" : `${drafts.length} borradores`}`}</Button>}
      />
      {message && <Notice kind={message.kind} className="mb-4">{message.text}</Notice>}
      <ExtractionStatus />
      <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar por estado">
        {(["borrador", "en_revision", "arbitraje", "validado_autor", "validado", "rechazado", "retirado", "todas"] as const).map((k) => {
          const n = k === "todas" ? mine.length : counts[k];
          if (k !== "todas" && k !== "borrador" && n === 0) return null;
          return (
            <button
              key={k}
              type="button"
              aria-pressed={filter === k}
              onClick={() => setFilter(k)}
              className={`rounded-full px-3 py-1.5 font-semibold ring-1 ${filter === k ? "bg-teal-700 text-white ring-teal-700" : "bg-white ring-slate-300 hover:bg-slate-50"}`}
            >
              {k === "todas" ? "Todas" : STATE_LABEL[k]} <span className="tabular-nums">({n})</span>
            </button>
          );
        })}
        <span className="ml-auto">{mine.some((s) => !s.file) && <SampleNote />}</span>
      </div>
      {shown.length === 0 ? (
        <EmptyState title="No hay tomas en este estado">
          <p>Elige una frase en el <Link href="/studio" className="text-teal-800 underline">catálogo</Link> y graba.</p>
        </EmptyState>
      ) : (
        <Card className="p-0">
          <ul className="divide-y divide-slate-100">
            {shown.slice(0, 60).map((s) => {
              const entry = entryOf(s.entryId);
              return (
                <li key={s.id}>
                  <Link href={`/studio/tomas/${s.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 hover:bg-slate-50">
                    <span className="min-w-56 flex-1">
                      <span className="block font-semibold">{entry?.spanish}</span>
                      <span className="font-mono text-sm text-slate-600">{entry?.gloss}</span>
                    </span>
                    <span className="text-slate-700">{formatDate(s.createdAt)}</span>
                    <span className="tabular-nums text-slate-700">{seconds(s.quality.durationMs)}</span>
                    {trimOf(mine, s.id) && <Badge>Tiene recorte</Badge>}
                    {s.derivedFrom && <Badge tone="sky">Recorte</Badge>}
                    <ProvenanceBadge provenance={s.provenance} />
                    <StateBadge state={s.state} />
                  </Link>
                </li>
              );
            })}
          </ul>
          {shown.length > 60 && <p className="px-5 py-3 text-slate-600">Se muestran 60 de {shown.length}.</p>}
        </Card>
      )}
    </>
  );
}
