"use client";

import { useState } from "react";
import { NoAccess } from "@/components/layout/studio-nav";
import { SkeletonPlayer } from "@/components/skeleton/skeleton-player";
import { Button, Card, EmptyState, Notice, PageHeader } from "@/components/ui/primitives";
import { useAppState, useMe, useSource } from "@/lib/data/provider";
import { can } from "@/lib/domain/permissions.ts";
import { framesForEntry } from "@/lib/skeleton/for-entry.ts";
import { reviewsOf } from "@/lib/studio/selectors.ts";
import { ReviewList } from "./review-list";

export function Arbitration() {
  const { db } = useAppState();
  const me = useMe();
  const source = useSource();
  const [message, setMessage] = useState<string | null>(null);
  if (!can(me.role, "sample.arbitrate")) return <NoAccess what="arbitrar" />;
  const disputed = db.samples.filter((s) => s.state === "arbitraje");

  return (
    <>
      <PageHeader title="Arbitraje" description="Tomas donde el intérprete y la persona sorda no coincidieron. Lee las dos revisiones y decide." />
      {message && <Notice kind="success" className="mb-4">{message}</Notice>}
      {disputed.length === 0 ? (
        <EmptyState title="No hay desacuerdos pendientes" />
      ) : (
        <div className="flex flex-col gap-6">
          {disputed.map((s) => {
            const entry = db.entries.find((e) => e.id === s.entryId);
            if (!entry) return null;
            return (
              <Card key={s.id}>
                <h2 className="text-xl font-bold">{entry.spanish}</h2>
                <p className="font-mono text-slate-600">{entry.gloss}</p>
                <div className="mt-4 grid gap-6 lg:grid-cols-[2fr_3fr]">
                  <SkeletonPlayer frames={framesForEntry(entry, s.id)} label={`Toma en arbitraje de ${entry.spanish}`} />
                  <div>
                    <ReviewList reviews={reviewsOf(db, s.id)} />
                    <p className="mt-3 text-slate-700">Si la validas entra a paquetes reales; si la rechazas se borra de Storage.</p>
                    <div className="mt-3 flex gap-2">
                      <Button onClick={() => { const r = source.arbitrate(s.id, "aprobar"); setMessage(r.ok ? `Validaste la toma de ${entry.spanish}.` : r.error); }}>Validar</Button>
                      <Button variant="danger" onClick={() => { const r = source.arbitrate(s.id, "rechazar"); setMessage(r.ok ? `Rechazaste la toma de ${entry.spanish}.` : r.error); }}>Rechazar</Button>
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
