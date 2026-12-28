"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useAppState, useMe, useSource } from "@/lib/data/provider";
import { ROLE_LABEL, canEnterStudio } from "@/lib/domain/permissions.ts";
import { signOut, useAccount } from "@/lib/auth/account-provider";
import type { Account } from "@/lib/auth/session.ts";
import { BetaBadge } from "./beta-badge";

const MODULES = [
  { href: "/studio", label: "Data Studio", studio: true },
  { href: "/sim", label: "Simulador", studio: false },
  { href: "/vocab", label: "Vocabulario", studio: false },
];

export function AppHeader() {
  return (
    <header className="top-0 z-20 border-b md:sticky border-slate-200 bg-white/95 backdrop-blur">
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
          <AccountControls />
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

/** Con Supabase: la cuenta real y «Cerrar sesión». En modo demostración: el selector «Ver como». */
function AccountControls() {
  const state = useAccount();
  if (state.mode === "demo") return <DemoAccountPicker />;
  if (state.mode === "loading") return null;
  if (state.mode === "signed-out") {
    return (
      <Link href="/ingresar" className="rounded-lg bg-teal-700 px-3 py-1.5 font-semibold text-white hover:bg-teal-800">
        Iniciar sesión
      </Link>
    );
  }
  const { account } = state;
  return (
    <div className="flex items-center gap-3 text-sm text-slate-700">
      {account.isDemo && <span className="rounded-full bg-violet-100 px-2 py-0.5 font-semibold text-violet-900 ring-1 ring-violet-300">Cuenta demo</span>}
      <AccountMenu account={account} />
    </div>
  );
}

function AccountMenu({ account }: { account: Account }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const close = () => menu.current?.removeAttribute("open");
  // <details> no se cierra solo: se cierra con Escape o al salir de él, con el ratón o con el teclado.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !menu.current?.open) return;
      close();
      menu.current.querySelector("summary")?.focus();
    };
    const onPointer = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) close();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, []);
  const item = "block w-full rounded-lg px-3 py-2.5 text-left text-base text-slate-900 hover:bg-slate-100";
  return (
    <details ref={menu} className="relative" onBlur={(e) => e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node) && close()}>
      <summary aria-label="Mi cuenta" className="flex cursor-pointer list-none items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
        <span className="max-w-48 truncate font-semibold text-slate-900">{account.displayName ?? account.email}</span>
        <span data-testid="rol-de-la-cuenta">{account.role ? ROLE_LABEL[account.role] : "Sin rol"}</span>
        <span aria-hidden>▾</span>
      </summary>
      <div className="absolute right-0 z-30 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl bg-white p-2 shadow-lg ring-1 ring-slate-200">
        <p className="mb-1 truncate border-b border-slate-200 px-3 py-2 text-slate-600">{account.email}</p>
        <Link href="/cuenta#nombre" onClick={close} className={item}>Cambiar mi nombre</Link>
        <Link href="/cuenta#rol" onClick={close} className={item}>Qué puedo hacer con mi rol</Link>
        <button type="button" onClick={() => void signOut().then(() => globalThis.location.replace("/ingresar"))} className={item}>Cerrar sesión</button>
      </div>
    </details>
  );
}

function DemoAccountPicker() {
  const me = useMe();
  const { db } = useAppState();
  const source = useSource();
  return (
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
  );
}
