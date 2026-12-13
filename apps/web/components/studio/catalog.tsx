"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Badge, Card, LinkButton, PageHeader, ProgressBar, SampleNote } from "@/components/ui/primitives";
import { useAppState, useMe } from "@/lib/data/provider";
import { can } from "@/lib/domain/permissions.ts";
import { coverage } from "@/lib/studio/selectors.ts";

const NON_MANUAL_LABEL = { pregunta_qu: "Pregunta qu", pregunta_si_no: "Pregunta sí/no", negacion: "Negación", intensidad: "Intensidad" } as const;

export { NON_MANUAL_LABEL };

export function Catalog() {
  const { db } = useAppState();
  const me = useMe();
  const [packageId, setPackageId] = useState(db.packages[0].id);
  const [kind, setKind] = useState<"todo" | "phrase" | "sign">("todo");
  const [query, setQuery] = useState("");

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return coverage(db, packageId).filter(
      (r) => (kind === "todo" || r.entry.kind === kind) && (!q || r.entry.spanish.toLowerCase().includes(q) || r.entry.gloss.toLowerCase().includes(q)),
    );
  }, [db, packageId, kind, query]);

  const categories = [...new Set(rows.map((r) => r.entry.category))];
  const variantOf = (entryId: string) => db.variants.find((v) => v.entryId === entryId);

  return (
    <>
      <PageHeader
        title="Catálogo"
        description="Frases y señas sueltas de cada paquete, con cuántas tomas validadas llevan de las que se piden."
        actions={can(me.role, "catalog.edit") && <LinkButton href="/studio/frases/nueva">Nueva entrada</LinkButton>}
      />
      <div role="tablist" aria-label="Paquetes" className="mb-4 flex flex-wrap gap-2">
        {db.packages.map((p) => (
          <button
            key={p.id}
            role="tab"
            type="button"
            aria-selected={p.id === packageId}
            onClick={() => setPackageId(p.id)}
            className={`rounded-xl px-4 py-2 text-left ring-1 ${p.id === packageId ? "bg-teal-700 text-white ring-teal-700" : "bg-white ring-slate-300 hover:bg-slate-50"}`}
          >
            <span className="block font-bold">{p.name}</span>
            <span className={`text-sm ${p.id === packageId ? "text-teal-50" : "text-slate-600"}`}>{p.category}</span>
          </button>
        ))}
      </div>
      <div className="mb-6 flex flex-wrap items-end gap-3">
        <label className="flex flex-col text-sm font-semibold text-slate-700">
          Buscar
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Glosa o español"
            className="mt-1 w-64 rounded-lg border border-slate-300 px-3 py-2 text-base font-normal"
          />
        </label>
        <label className="flex flex-col text-sm font-semibold text-slate-700">
          Tipo
          <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className="mt-1 rounded-lg border border-slate-300 px-3 py-2 text-base font-normal">
            <option value="todo">Todo</option>
            <option value="phrase">Frases</option>
            <option value="sign">Señas sueltas</option>
          </select>
        </label>
        <span className="ml-auto"><SampleNote /></span>
      </div>

      {categories.map((cat) => (
        <section key={cat} className="mb-8">
          <h2 className="mb-3 text-lg font-bold text-slate-800">{cat}</h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {rows
              .filter((r) => r.entry.category === cat)
              .map(({ entry, done, target, progress, counts }) => (
                <li key={entry.id}>
                  <Link href={`/studio/frases/${entry.id}`} className="block rounded-2xl focus-visible:outline-3 focus-visible:outline-teal-600">
                    <Card className="h-full p-4 transition hover:shadow-md">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-slate-900">{entry.spanish}</p>
                          <p className="font-mono text-sm text-slate-600">{entry.gloss}</p>
                        </div>
                        {entry.kind === "phrase" ? <Badge tone="sky">Frase</Badge> : <Badge>Seña</Badge>}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {entry.nonManual.map((n) => (
                          <Badge key={n} tone="violet">{NON_MANUAL_LABEL[n]}</Badge>
                        ))}
                        {!variantOf(entry.id)?.masterVideo && <Badge tone="amber">Falta video maestro</Badge>}
                      </div>
                      <div className="mt-3 flex items-center gap-3">
                        <ProgressBar value={progress} label={`Tomas validadas de ${entry.spanish}`} />
                        <span className="shrink-0 text-sm tabular-nums text-slate-700">
                          {done}/{target}
                        </span>
                      </div>
                      {counts.borrador > 0 && <p className="mt-1 text-sm text-slate-600">{counts.borrador} en borrador</p>}
                    </Card>
                  </Link>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </>
  );
}
