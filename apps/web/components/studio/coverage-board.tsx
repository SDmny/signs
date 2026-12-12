"use client";

import Link from "next/link";
import { useState } from "react";
import { NoAccess } from "@/components/layout/studio-nav";
import { Card, PageHeader, SampleNote, Stat } from "@/components/ui/primitives";
import { useAppState, useMe } from "@/lib/data/provider";
import { can } from "@/lib/domain/permissions.ts";
import { coverage, totals } from "@/lib/studio/selectors.ts";

/** Una toma con cuenta regresiva y revisión toma unos 15 s (frases-beta.md). */
const SECONDS_PER_TAKE = 15;

export function CoverageBoard() {
  const { db } = useAppState();
  const me = useMe();
  const [packageId, setPackageId] = useState<string>("todos");
  if (!can(me.role, "sample.view_others")) return <NoAccess what="ver el tablero" />;

  const rows = coverage(db, packageId === "todos" ? undefined : packageId);
  const t = totals(rows);
  const remaining = t.target - t.done;
  const byCategory = [...new Set(rows.map((r) => r.entry.category))].map((cat) => {
    const list = rows.filter((r) => r.entry.category === cat);
    return { cat, list, ...totals(list) };
  });

  return (
    <>
      <PageHeader title="Tablero de cobertura" description="Qué falta grabar. Cuentan solo tomas validadas (por el autor o por doble revisión); las demo no cuentan." actions={<SampleNote />} />
      <label className="mb-4 flex w-fit flex-col text-sm font-semibold text-slate-700">
        Paquete
        <select value={packageId} onChange={(e) => setPackageId(e.target.value)} className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base font-normal">
          <option value="todos">Todos</option>
          {db.packages.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Tomas validadas" value={`${t.done.toLocaleString("es-MX")}`} hint={`de ${t.target.toLocaleString("es-MX")}`} />
        <Stat label="Avance" value={`${Math.round(t.progress * 100)} %`} />
        <Stat label="Entradas completas" value={`${t.complete}`} hint={`de ${rows.length}`} />
        <Stat label="Tiempo de grabación restante" value={`≈ ${(remaining * SECONDS_PER_TAKE / 3600).toFixed(1)} h`} hint={`${remaining.toLocaleString("es-MX")} tomas × ${SECONDS_PER_TAKE} s`} />
      </div>
      <div className="flex flex-col gap-4">
        {byCategory.map(({ cat, list, done, target }) => (
          <Card key={cat} className="p-4">
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="text-lg font-bold">{cat}</h2>
              <span className="tabular-nums text-slate-700">{done}/{target}</span>
            </div>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2">
              {list.map((r) => {
                const pct = Math.round(r.progress * 100);
                const color = pct >= 100 ? "bg-emerald-600 text-white" : pct > 0 ? "bg-amber-100 text-amber-950" : "bg-slate-100 text-slate-700";
                return (
                  <li key={r.entry.id}>
                    <Link
                      href={`/studio/frases/${r.entry.id}`}
                      className={`block rounded-lg px-2.5 py-2 ${color} hover:ring-2 hover:ring-teal-600`}
                      title={`${r.entry.spanish}: ${r.done} de ${r.target} validadas, ${r.counts.borrador} en borrador`}
                    >
                      <span className="block truncate font-semibold">{r.entry.kind === "phrase" ? r.entry.spanish : r.entry.gloss}</span>
                      <span className="text-sm tabular-nums">{r.done}/{r.target}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Card>
        ))}
      </div>
    </>
  );
}
