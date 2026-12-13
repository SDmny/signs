"use client";

import Link from "next/link";
import { useState } from "react";
import { SkeletonPlayer } from "@/components/skeleton/skeleton-player";
import { Badge, Button, Card, EmptyState, LinkButton, Notice, PageHeader, SampleNote } from "@/components/ui/primitives";
import { ProvenanceBadge, StateBadge } from "@/components/ui/state-badge";
import { useAppState, useMe, useSource } from "@/lib/data/provider";
import { can } from "@/lib/domain/permissions.ts";
import { framesForEntry } from "@/lib/skeleton/for-entry.ts";
import { countByState } from "@/lib/studio/selectors.ts";
import { STATE_LABEL } from "@/lib/domain/samples.ts";
import type { SampleState } from "@/lib/domain/types.ts";
import { NON_MANUAL_LABEL } from "./catalog";
import { ANSWER_LABEL, EntryForm } from "./entry-form";
import { formatDate } from "@/lib/format.ts";

export function EntryDetail({ id }: { id: string }) {
  const { db } = useAppState();
  const me = useMe();
  const source = useSource();
  const [editing, setEditing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const entry = db.entries.find((e) => e.id === id);
  if (!entry) return <EmptyState title="No encontramos esa entrada"><Link className="text-teal-800 underline" href="/studio">Volver al catálogo</Link></EmptyState>;

  const variants = db.variants.filter((v) => v.entryId === id);
  const master = variants[0]?.masterVideo;
  const visible = db.samples.filter((s) => s.entryId === id && (can(me.role, "sample.view_others") || s.signerId === me.id));
  const counts = countByState(visible);
  const pkg = db.packages.find((p) => p.id === entry.packageId);
  const parts = entry.signIds.map((sid) => db.entries.find((e) => e.id === sid)).filter((e) => !!e);
  const usedIn = db.entries.filter((e) => e.signIds.includes(id));
  const canEdit = can(me.role, "catalog.edit");

  return (
    <>
      <nav aria-label="Ruta" className="mb-2 text-sm text-slate-600">
        <Link href="/studio" className="underline">Catálogo</Link> / {pkg?.name}
      </nav>
      <PageHeader
        title={entry.spanish}
        description={<span className="font-mono text-lg text-slate-800">{entry.gloss}</span>}
        actions={
          <>
            {canEdit && !editing && <Button variant="secondary" onClick={() => setEditing(true)}>Editar</Button>}
            {can(me.role, "sample.record") && <LinkButton href={`/studio/grabar/${id}`}>Grabar tomas</LinkButton>}
          </>
        }
      />
      {editing ? (
        <EntryForm entry={entry} onDone={() => setEditing(false)} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
          <Card>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-bold">Video maestro</h2>
              {master ? <SampleNote /> : <Badge tone="amber">Falta</Badge>}
            </div>
            {master ? (
              <>
                <SkeletonPlayer frames={framesForEntry(entry)} label={`Esqueleto del video maestro de ${entry.spanish}`} caption={entry.spanish} />
                <p className="mt-2 text-sm text-slate-600">
                  Mientras no esté el video real ({master}) se muestra un esqueleto sintético con los colores de cada capa.
                </p>
              </>
            ) : (
              <EmptyState title="Esta entrada aún no tiene video maestro">
                <p>Es la referencia que se ve al grabar y al revisar. Grábalo con buena luz, fondo liso y subtítulos.</p>
              </EmptyState>
            )}
            {canEdit && (
              <label className="mt-4 block text-sm font-semibold text-slate-700">
                {master ? "Reemplazar video maestro" : "Subir video maestro"}
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  className="mt-1 block w-full text-base file:mr-3 file:rounded-lg file:border-0 file:bg-teal-50 file:px-3 file:py-2 file:font-semibold file:text-teal-900"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const r = source.setMasterVideo(id, file.name);
                    setUploadError(r.ok ? null : r.error);
                  }}
                />
              </label>
            )}
            {uploadError && <Notice kind="error" className="mt-2">{uploadError}</Notice>}
          </Card>
          <div className="flex flex-col gap-6">
            <Card>
              <h2 className="text-lg font-bold">Ficha</h2>
              <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
                <dt className="text-slate-600">Tipo</dt>
                <dd>{entry.kind === "phrase" ? "Frase" : "Seña suelta"} · {entry.category}</dd>
                {entry.kind === "phrase" && (
                  <>
                    <dt className="text-slate-600">Rasgos no manuales</dt>
                    <dd className="flex flex-wrap gap-1">
                      {entry.nonManual.length ? entry.nonManual.map((n) => <Badge key={n} tone="violet">{NON_MANUAL_LABEL[n]}</Badge>) : "Ninguno"}
                    </dd>
                    <dt className="text-slate-600">Respuesta</dt>
                    <dd>{entry.answerType ? ANSWER_LABEL[entry.answerType] : "—"}</dd>
                  </>
                )}
                <dt className="text-slate-600">Variantes</dt>
                <dd>{variants.map((v) => v.region).join(", ")}</dd>
                <dt className="text-slate-600">Tomas pedidas</dt>
                <dd>{entry.targetTakes}</dd>
              </dl>
              {entry.notes && <p className="mt-3 rounded-lg bg-slate-50 p-3 text-slate-700">{entry.notes}</p>}
              {parts.length > 0 && (
                <div className="mt-4">
                  <h3 className="font-semibold">Señas sueltas que usa</h3>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {parts.map((p) => (
                      <Link key={p.id} href={`/studio/frases/${p.id}`} className="rounded-full bg-slate-100 px-3 py-1 font-mono text-sm hover:bg-slate-200">{p.gloss}</Link>
                    ))}
                  </div>
                </div>
              )}
              {usedIn.length > 0 && (
                <div className="mt-4">
                  <h3 className="font-semibold">Aparece en</h3>
                  <ul className="mt-1 list-disc pl-5">
                    {usedIn.map((p) => (
                      <li key={p.id}><Link href={`/studio/frases/${p.id}`} className="text-teal-800 underline">{p.spanish}</Link></li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
            <Card>
              <h2 className="text-lg font-bold">Tomas por estado</h2>
              <ul className="mt-3 grid grid-cols-2 gap-2">
                {(Object.keys(counts) as SampleState[]).filter((k) => counts[k] > 0).map((k) => (
                  <li key={k} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                    <span>{STATE_LABEL[k]}</span>
                    <strong className="tabular-nums">{counts[k]}</strong>
                  </li>
                ))}
              </ul>
              {visible.length === 0 && <p className="mt-2 text-slate-600">Sin tomas todavía.</p>}
            </Card>
          </div>
        </div>
      )}
      {visible.length > 0 && !editing && (
        <Card className="mt-6">
          <h2 className="mb-3 text-lg font-bold">Últimas tomas</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="text-sm text-slate-600">
                <tr>
                  <th className="py-2 pr-4 font-semibold">Toma</th>
                  <th className="py-2 pr-4 font-semibold">Señante</th>
                  <th className="py-2 pr-4 font-semibold">Fecha</th>
                  <th className="py-2 pr-4 font-semibold">Estado</th>
                </tr>
              </thead>
              <tbody>
                {visible.slice(-10).reverse().map((s) => (
                  <tr key={s.id} className="border-t border-slate-100">
                    <td className="py-2 pr-4 font-mono text-sm">{s.signerId === me.id ? <Link className="text-teal-800 underline" href={`/studio/tomas/${s.id}`}>{s.id}</Link> : s.id}</td>
                    <td className="py-2 pr-4">{db.profiles.find((p) => p.id === s.signerId)?.displayName} <ProvenanceBadge provenance={s.provenance} /></td>
                    <td className="py-2 pr-4">{formatDate(s.createdAt)}</td>
                    <td className="py-2 pr-4"><StateBadge state={s.state} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
