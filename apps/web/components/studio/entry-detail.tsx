"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Badge, Button, Card, EmptyState, LinkButton, Notice, PageHeader, ProgressBar } from "@/components/ui/primitives";
import { ProvenanceBadge, StateBadge } from "@/components/ui/state-badge";
import { useCanEditCatalog } from "@/lib/auth/account-provider";
import { useAppState, useMe } from "@/lib/data/provider";
import { NON_MANUAL_LABEL, segmentsOf } from "@/lib/domain/non-manual.ts";
import { can } from "@/lib/domain/permissions.ts";
import { STATE_LABEL } from "@/lib/domain/samples.ts";
import type { Entry, SampleState } from "@/lib/domain/types.ts";
import { formatDate } from "@/lib/format.ts";
import { catalogRows } from "@/lib/studio/catalog.ts";
import { countByState, coverage } from "@/lib/studio/selectors.ts";
import { EntryStatusBadge } from "./catalog";
import { CatalogGate } from "./catalog-gate";
import { ANSWER_LABEL, EntryForm } from "./entry-form";
import { MasterVideo } from "./master-video";

export function EntryDetail({ id }: { id: string }) {
  return (
    <CatalogGate>
      <Detail id={id} />
    </CatalogGate>
  );
}

function Detail({ id }: { id: string }) {
  const { db, catalog } = useAppState();
  const me = useMe();
  const canEdit = useCanEditCatalog();
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const entry = db.entries.find((e) => e.id === id);
  if (!entry) return <EmptyState title="No encontramos esa entrada"><Link className="text-teal-800 underline" href="/studio">Volver al catálogo</Link></EmptyState>;

  const realCounts = catalog.status === "ready" && catalog.origin === "supabase" ? catalog.counts : undefined;
  const variants = db.variants.filter((v) => v.entryId === id);
  // Con Supabase todavía no hay lista de tomas (Historia 1.4): solo sus conteos.
  const visible = realCounts ? [] : db.samples.filter((s) => s.entryId === id && (can(me.role, "sample.view_others") || s.signerId === me.id));
  const counts = realCounts ? (realCounts[id] ?? countByState([])) : countByState(visible);
  const states = (Object.keys(counts) as SampleState[]).filter((k) => counts[k] > 0);
  const [row] = catalogRows(coverage({ ...db, entries: [entry] }, undefined, realCounts), variants);
  const pkg = db.packages.find((p) => p.id === entry.packageId);
  const parts = entry.signIds.map((sid) => db.entries.find((e) => e.id === sid)).filter((e) => !!e);
  const usedIn = db.entries.filter((e) => e.signIds.includes(id));

  return (
    <>
      <nav aria-label="Ruta" className="mb-2 text-sm text-slate-600">
        <Link href="/studio" className="underline">Catálogo</Link> / {pkg?.name} / {entry.category}
      </nav>
      <PageHeader
        title={entry.spanish}
        description={
          <span className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-lg text-slate-800">{entry.gloss}</span>
            <EntryStatusBadge status={row.status} />
          </span>
        }
        actions={
          !editing && (
            <>
              {canEdit && <Button variant="secondary" onClick={() => { setSaved(false); setEditing(true); }}>Editar ficha</Button>}
              {can(me.role, "sample.record") && <LinkButton href={`/studio/grabar/${id}`}>{realCounts ? "Probar la grabación" : "Grabar tomas"}</LinkButton>}
            </>
          )
        }
      />
      {saved && !editing && <Notice kind="success" className="mb-4">Cambios guardados.</Notice>}
      {editing ? (
        <EntryForm entry={entry} onCancel={() => setEditing(false)} onDone={() => { setEditing(false); setSaved(true); }} />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[3fr_2fr]">
          <MasterVideo entry={entry} path={variants[0]?.masterVideo ?? null} canEdit={canEdit} />
          <div className="flex flex-col gap-6">
            <Card>
              <h2 className="text-lg font-bold">Ficha</h2>
              <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-3">
                <Row term="Tipo">{entry.kind === "phrase" ? "Frase" : "Seña suelta"}</Row>
                {entry.kind === "phrase" && (
                  <>
                    <Row term="Rasgos no manuales"><Traits entry={entry} /></Row>
                    <Row term="Respuesta">{entry.answerType ? ANSWER_LABEL[entry.answerType] : "Sin definir"}</Row>
                  </>
                )}
                <Row term="Región">{variants.map((v) => v.region).join(", ")}</Row>
              </dl>
              {entry.notes && (
                <div className="mt-4 rounded-lg bg-slate-50 p-3">
                  <h3 className="text-sm font-semibold text-slate-600">Notas críticas</h3>
                  <p className="whitespace-pre-line text-slate-800">{entry.notes}</p>
                </div>
              )}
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
              <h2 className="text-lg font-bold">Tomas</h2>
              <p className="mt-1 mb-2 text-slate-700">
                <strong className="tabular-nums">{row.done}</strong> validadas de {row.target} que se piden
              </p>
              <ProgressBar value={row.progress} label={`Tomas validadas de ${entry.spanish}`} />
              {states.length > 0 ? (
                <ul className="mt-3 grid grid-cols-2 gap-2">
                  {states.map((k) => (
                    <li key={k} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                      <span>{STATE_LABEL[k]}</span>
                      <strong className="tabular-nums">{counts[k]}</strong>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-slate-600">0 tomas todavía.</p>
              )}
              {realCounts && <p className="mt-3 text-sm text-slate-600">La grabación todavía es una simulación: lo que grabes ahora no se suma aquí.</p>}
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

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-slate-600">{term}</dt>
      <dd>{children}</dd>
    </>
  );
}

function Traits({ entry }: { entry: Entry }) {
  const bySign = segmentsOf(entry.gloss)
    .map((sign, i) => ({ sign, i, traits: (entry.segmentTraits ?? []).filter((t) => t.segment === i) }))
    .filter((s) => s.traits.length > 0);
  if (entry.nonManual.length === 0 && bySign.length === 0) return "Ninguno";
  return (
    <div className="flex flex-col gap-2">
      {entry.nonManual.length > 0 && (
        <div className="flex flex-wrap gap-1">{entry.nonManual.map((n) => <Badge key={n} tone="violet">{NON_MANUAL_LABEL[n]}</Badge>)}</div>
      )}
      {bySign.map(({ sign, i, traits }) => (
        <div key={i} className="flex flex-wrap items-center gap-1">
          <span className="font-mono text-sm">En {sign}:</span>
          {traits.map((t) => <Badge key={t.type} tone="violet">{NON_MANUAL_LABEL[t.type]}</Badge>)}
        </div>
      ))}
    </div>
  );
}
