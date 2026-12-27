"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Badge, Button, EmptyState, LinkButton, PageHeader, ProgressBar, SampleNote, type Tone } from "@/components/ui/primitives";
import { useCanEditCatalog } from "@/lib/auth/account-provider";
import { useAppState } from "@/lib/data/provider";
import { NON_MANUAL_LABEL } from "@/lib/domain/non-manual.ts";
import {
  ENTRY_STATUS_LABEL,
  ENTRY_STATUSES,
  catalogRows,
  countByStatus,
  filterCatalog,
  type CatalogFilter,
  type CatalogRow,
  type EntryStatus,
} from "@/lib/studio/catalog.ts";
import { coverage } from "@/lib/studio/selectors.ts";
import { CatalogGate } from "./catalog-gate";

const STATUS_TONE: Record<EntryStatus, Tone> = { falta_video: "amber", por_grabar: "sky", en_progreso: "slate", completa: "emerald" };
const FOCUS = "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-teal-600";
const EVERYTHING: CatalogFilter = { query: "", kind: "todo", status: "todo" };

/** Lo último que se veía, para volver de una ficha al mismo lugar (dura lo que dure la pestaña). */
let lastView: { packageId: string | null; filter: CatalogFilter } = { packageId: null, filter: EVERYTHING };

export function EntryStatusBadge({ status }: { status: EntryStatus }) {
  return <Badge tone={STATUS_TONE[status]}>{ENTRY_STATUS_LABEL[status]}</Badge>;
}

export function takesLabel(takes: number): string {
  return takes === 1 ? "1 toma" : `${takes} tomas`;
}

export function Catalog() {
  return (
    <CatalogGate>
      <CatalogList />
    </CatalogGate>
  );
}

function CatalogList() {
  const { db, catalog } = useAppState();
  const canEdit = useCanEditCatalog();
  const [chosenPackage, setChosenPackage] = useState(lastView.packageId);
  const [filter, setFilter] = useState(lastView.filter);
  const counts = catalog.status === "ready" && catalog.origin === "supabase" ? catalog.counts : undefined;
  const packageId = db.packages.find((p) => p.id === chosenPackage)?.id ?? db.packages[0]?.id;

  const rows = useMemo(() => catalogRows(coverage(db, packageId, counts), db.variants), [db, packageId, counts]);
  const visible = useMemo(() => filterCatalog(rows, filter), [rows, filter]);
  const byStatus = countByStatus(rows);

  useEffect(() => {
    lastView = { packageId: chosenPackage, filter };
  }, [chosenPackage, filter]);
  const changeFilter = (patch: Partial<CatalogFilter>) => setFilter({ ...filter, ...patch });

  const header = (
    <PageHeader
      title="Catálogo"
      description="Las frases y señas de cada paquete: qué les falta y cuántas tomas llevan."
      actions={canEdit && db.packages.length > 0 && <LinkButton href="/studio/frases/nueva">Nueva entrada</LinkButton>}
    />
  );
  if (!packageId) {
    return (
      <>
        {header}
        <EmptyState title="El catálogo está vacío">Todavía no hay paquetes en la base. Se cargan al aplicar las migraciones.</EmptyState>
      </>
    );
  }

  const categories = [...new Set(visible.map((r) => r.entry.category))];

  return (
    <>
      {header}
      <div role="group" aria-label="Paquete" className="mb-5 grid gap-2 sm:grid-cols-2">
        {db.packages.map((p) => {
          const active = p.id === packageId;
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={active}
              onClick={() => setChosenPackage(p.id)}
              className={`rounded-xl px-4 py-3 text-left ring-1 ${FOCUS} ${active ? "bg-teal-700 text-white ring-teal-700" : "bg-white ring-slate-300 hover:bg-slate-50"}`}
            >
              <span className="block font-bold">{p.name}</span>
              <span className={`text-sm ${active ? "text-teal-50" : "text-slate-600"}`}>
                {p.category} · {db.entries.filter((e) => e.packageId === p.id).length} entradas
              </span>
            </button>
          );
        })}
      </div>

      <div className="mb-3 flex flex-wrap items-end gap-3">
        <label className="flex min-w-0 flex-1 basis-60 flex-col text-sm font-semibold text-slate-700 sm:max-w-sm">
          Buscar
          <input
            type="search"
            value={filter.query}
            onChange={(e) => changeFilter({ query: e.target.value })}
            placeholder="Español, glosa o categoría"
            className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base font-normal"
          />
        </label>
        <label className="flex flex-col text-sm font-semibold text-slate-700">
          Tipo
          <select value={filter.kind} onChange={(e) => changeFilter({ kind: e.target.value as CatalogFilter["kind"] })} className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base font-normal">
            <option value="todo">Todo</option>
            <option value="phrase">Frases</option>
            <option value="sign">Señas sueltas</option>
          </select>
        </label>
        {catalog.origin === "ejemplo" && <span className="ml-auto"><SampleNote /></span>}
      </div>

      <div role="group" aria-label="Estado" className="mb-6 flex flex-wrap gap-2">
        {(["todo", ...ENTRY_STATUSES] as const).map((s) => {
          const active = filter.status === s;
          return (
            <button
              key={s}
              type="button"
              aria-pressed={active}
              onClick={() => changeFilter({ status: s })}
              className={`rounded-full px-3 py-1.5 font-medium ring-1 ${FOCUS} ${active ? "bg-slate-800 text-white ring-slate-800" : "bg-white text-slate-800 ring-slate-300 hover:bg-slate-50"}`}
            >
              {s === "todo" ? "Todas" : ENTRY_STATUS_LABEL[s]} <span className="tabular-nums">{s === "todo" ? rows.length : byStatus[s]}</span>
            </button>
          );
        })}
      </div>

      <p role="status" className="sr-only">{visible.length} entradas en la lista</p>
      {visible.length === 0 && (
        <EmptyState title="Ninguna entrada coincide">
          <Button variant="secondary" onClick={() => changeFilter(EVERYTHING)}>Quitar filtros</Button>
        </EmptyState>
      )}
      {categories.map((category) => {
        const group = visible.filter((r) => r.entry.category === category);
        const phrases = group.filter((r) => r.entry.kind === "phrase");
        const signs = group.filter((r) => r.entry.kind !== "phrase");
        return (
          <section key={category} aria-label={category} className="mb-8">
            <h2 className="mb-3 text-lg font-bold text-slate-800">{category}</h2>
            {phrases.length > 0 && (
              <ul className="grid gap-3 md:grid-cols-2">
                {phrases.map((r) => <li key={r.entry.id}><PhraseCard row={r} /></li>)}
              </ul>
            )}
            {signs.length > 0 && (
              <ul className={`grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4 ${phrases.length > 0 ? "mt-3" : ""}`}>
                {signs.map((r) => <li key={r.entry.id}><SignTile row={r} /></li>)}
              </ul>
            )}
          </section>
        );
      })}
    </>
  );
}

function PhraseCard({ row }: { row: CatalogRow }) {
  const { entry, status, takes, done, target, progress } = row;
  const traits = [...new Set([...entry.nonManual, ...(entry.segmentTraits ?? []).map((t) => t.type)])];
  return (
    <Link href={`/studio/frases/${entry.id}`} className={`flex h-full flex-col rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 transition hover:shadow-md hover:ring-slate-300 ${FOCUS}`}>
      <span className="text-lg font-bold text-slate-900">{entry.spanish}</span>
      <span className="font-mono text-sm text-slate-600">{entry.gloss}</span>
      <span className="mt-2 mb-3 flex flex-wrap gap-1">
        <EntryStatusBadge status={status} />
        {traits.map((t) => <Badge key={t} tone="violet">{NON_MANUAL_LABEL[t]}</Badge>)}
      </span>
      <span className="mt-auto block">
        <span className="mb-1 flex justify-between text-sm text-slate-700">
          <span>{takesLabel(takes)}</span>
          <span className="tabular-nums">{done} de {target} validadas</span>
        </span>
        <ProgressBar value={progress} label={`Tomas validadas de ${entry.spanish}`} />
      </span>
    </Link>
  );
}

function SignTile({ row }: { row: CatalogRow }) {
  const { entry, status, takes, target } = row;
  return (
    <Link href={`/studio/frases/${entry.id}`} className={`flex h-full flex-col rounded-xl bg-white p-3 ring-1 ring-slate-200 transition hover:ring-slate-400 ${FOCUS}`}>
      <span className="font-mono text-lg font-bold break-words text-slate-900">{entry.gloss}</span>
      <span className="text-sm text-slate-600">{entry.spanish}</span>
      <span className="mt-auto pt-2 text-sm text-slate-700">
        <span className="tabular-nums">{takesLabel(takes)} de {target}</span>
        <span className={`block font-medium ${status === "falta_video" ? "text-amber-800" : status === "completa" ? "text-emerald-800" : "text-sky-800"}`}>{ENTRY_STATUS_LABEL[status]}</span>
      </span>
    </Link>
  );
}
