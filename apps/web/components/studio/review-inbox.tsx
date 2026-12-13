"use client";

import Link from "next/link";
import { NoAccess } from "@/components/layout/studio-nav";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { useAppState, useMe } from "@/lib/data/provider";
import { can } from "@/lib/domain/permissions.ts";
import { reviewerTypeFor } from "@/lib/domain/samples.ts";
import { formatDate, seconds } from "@/lib/format.ts";
import { reviewInbox, reviewsOf } from "@/lib/studio/selectors.ts";

export function ReviewInbox() {
  const { db } = useAppState();
  const me = useMe();
  if (!can(me.role, "sample.review")) return <NoAccess what="revisar tomas" />;
  const inbox = reviewInbox(db, me);
  const type = reviewerTypeFor(me.role);

  return (
    <>
      <PageHeader
        title="Bandeja de revisión"
        description={`Revisas como ${type === "sordo" ? "persona sorda" : "intérprete"}. Cada toma necesita una aprobación de cada tipo; si no coinciden, decide el Curador.`}
      />
      {inbox.length === 0 ? (
        <EmptyState title="No tienes tomas pendientes">
          <p>Cuando un Contribuidor envíe tomas aparecerán aquí. Prueba grabando como «Contribuidor demo».</p>
        </EmptyState>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {inbox.map((s) => {
            const entry = db.entries.find((e) => e.id === s.entryId);
            const others = reviewsOf(db, s.id);
            return (
              <li key={s.id}>
                <Link href={`/studio/revision/${s.id}`} className="block rounded-2xl focus-visible:outline-3 focus-visible:outline-teal-600">
                  <Card className="h-full p-4 hover:shadow-md">
                    <p className="text-lg font-bold">{entry?.spanish}</p>
                    <p className="font-mono text-sm text-slate-600">{entry?.gloss}</p>
                    <p className="mt-2 text-slate-700">
                      {db.profiles.find((p) => p.id === s.signerId)?.displayName} · {formatDate(s.createdAt)} · {seconds(s.quality.durationMs)}
                    </p>
                    <div className="mt-2 flex gap-2">
                      <Badge tone="violet">Demo</Badge>
                      {others.length > 0 ? <Badge tone="sky">Ya tiene 1 de 2 revisiones</Badge> : <Badge>Sin revisiones</Badge>}
                    </div>
                  </Card>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
