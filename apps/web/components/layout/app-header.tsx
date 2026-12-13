"use client";

import Link from "next/link";
import { Suspense } from "react";
import { usePathname } from "next/navigation";
import { useAppState, useMe, useSource } from "@/lib/data/provider";
import { ROLE_LABEL, canEnterStudio } from "@/lib/domain/permissions.ts";
import { BetaBadge } from "./beta-badge";

const MODULES = [
  { href: "/studio", label: "Data Studio", studio: true },
  { href: "/sim", label: "Simulador", studio: false },
  { href: "/vocab", label: "Vocabulario", studio: false },
];

export function AppHeader() {
  const me = useMe();
  const { db } = useAppState();
  const source = useSource();

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
      <a href="#contenido" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:rounded focus:bg-white focus:p-2">
        Saltar al contenido
      </a>
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
        <Link href="/" className="flex items-center gap-2 text-xl font-bold text-slate-900">
          <span aria-hidden className="grid size-9 place-items-center rounded-xl bg-teal-700 text-white">✋</span>
          Señas
        </Link>
        <Suspense fallback={<ModuleNav pathname="" />}>
          <ModuleNavWithPath />
        </Suspense>
        <div className="ml-auto flex flex-wrap items-center gap-3">
          <BetaBadge />
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <span className="hidden sm:inline">Ver como</span>
            <select
              value={me.id}
              onChange={(e) => source.signInAs(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-base text-slate-900"
              aria-label="Cuenta de demostración"
            >
              {db.profiles
                .filter((p) => p.active)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.displayName} · {ROLE_LABEL[p.role]}
                  </option>
                ))}
            </select>
          </label>
        </div>
      </div>
    </header>
  );
}

function ModuleNavWithPath() {
  return <ModuleNav pathname={usePathname()} />;
}

function ModuleNav({ pathname }: { pathname: string }) {
  const me = useMe();
  return (
        <nav aria-label="Módulos" className="flex flex-wrap gap-1">
      {MODULES.filter((m) => !m.studio || canEnterStudio(me.role)).map((m) => {
        const active = pathname.startsWith(m.href);
        return (
          <Link
            key={m.href}
            href={m.href}
            aria-current={active ? "page" : undefined}
            className={`rounded-lg px-3 py-2 font-semibold ${active ? "bg-teal-50 text-teal-900" : "text-slate-700 hover:bg-slate-100"}`}
          >
            {m.label}
          </Link>
        );
      })}
    </nav>
  );
}
