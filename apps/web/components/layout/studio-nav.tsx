"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAccount, useIsDemoAccount } from "@/lib/auth/account-provider";
import { useAppState, useMe } from "@/lib/data/provider";
import { can, canEnterStudio, ROLE_DESCRIPTION, ROLE_LABEL, type Capability } from "@/lib/domain/permissions.ts";
import { reviewInbox } from "@/lib/studio/selectors.ts";
import { EmptyState, LinkButton } from "@/components/ui/primitives";
import { Suspense, type ReactNode } from "react";

interface Item {
  href: string;
  label: string;
  needs?: Capability;
  count?: number;
}

export function StudioShell({ children }: { children: ReactNode }) {
  const me = useMe();
  const demo = useAccount().mode === "demo";
  const isDemoAccount = useIsDemoAccount();

  if (!canEnterStudio(me.role)) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-12">
        <EmptyState title="El Data Studio es para quien graba y revisa señas">
          <p>Con la cuenta de Estudiante practicas en el simulador y con tarjetas.</p>
          <div className="mt-4 flex justify-center gap-2">
            <LinkButton href="/sim">Ir al simulador</LinkButton>
            <LinkButton href="/vocab" variant="secondary">Ir a vocabulario</LinkButton>
          </div>
        </EmptyState>
      </main>
    );
  }

  return (
    <>
      {isDemoAccount && (
        <p className="border-b border-violet-200 bg-violet-50 py-2 text-violet-950">
          <span className="mx-auto block max-w-7xl px-4"><strong>Estás en una cuenta demo.</strong> Lo que grabes se marca como demo y nunca se publica.</span>
        </p>
      )}
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 px-4 py-4 lg:flex-row lg:gap-6 lg:py-6">
      <aside className="lg:w-60 lg:shrink-0">
        {/* En el celular el rol ya está en el encabezado: el menú deja el espacio al contenido. */}
        <div className="mb-4 hidden rounded-xl bg-white p-3 ring-1 ring-slate-200 lg:block">
          <p className="text-sm text-slate-600">Estás como</p>
          {demo && <p className="font-bold">{me.displayName}</p>}
          <p className="text-sm font-semibold text-teal-800">{ROLE_LABEL[me.role]}</p>
          <p className="mt-1 text-sm text-slate-600">{ROLE_DESCRIPTION[me.role]}</p>
        </div>
        {/* usePathname espera a conocer la URL; mientras, el menú se ve sin resaltar. */}
        <Suspense fallback={<StudioNav pathname="" />}>
          <StudioNavWithPath />
        </Suspense>
      </aside>
      <main className="min-w-0 flex-1">{children}</main>
    </div>
    </>
  );
}

function StudioNavWithPath() {
  return <StudioNav pathname={usePathname()} />;
}

function StudioNav({ pathname }: { pathname: string }) {
  const me = useMe();
  const { db } = useAppState();
  const inbox = reviewInbox(db, me).length;
  const disputes = db.samples.filter((s) => s.state === "arbitraje").length;
  const myDrafts = db.samples.filter((s) => s.signerId === me.id && s.state === "borrador").length;

  const groups: { title: string; items: Item[] }[] = [
    {
      title: "Grabar",
      items: [
        { href: "/studio", label: "Catálogo" },
        { href: "/studio/tomas", label: "Mis tomas", needs: "sample.record", count: myDrafts },
        { href: "/studio/consentimiento", label: "Mi consentimiento", needs: "sample.record" },
      ],
    },
    {
      title: "Validar",
      items: [
        { href: "/studio/revision", label: "Bandeja de revisión", needs: "sample.review", count: inbox },
        { href: "/studio/arbitraje", label: "Arbitraje", needs: "sample.arbitrate", count: disputes },
      ],
    },
    {
      title: "Publicar",
      items: [
        { href: "/studio/paquetes", label: "Paquetes", needs: "package.publish" },
        { href: "/studio/tablero", label: "Tablero de cobertura", needs: "sample.view_others" },
      ],
    },
    {
      title: "Administrar",
      items: [
        { href: "/studio/usuarios", label: "Usuarios y roles", needs: "accounts.manage" },
        { href: "/studio/bitacora", label: "Bitácora", needs: "audit.view" },
      ],
    },
  ];

  const isActive = (href: string) => (href === "/studio" ? pathname === "/studio" || pathname.startsWith("/studio/frases") || pathname.startsWith("/studio/grabar") : pathname.startsWith(href));

  return (
        <nav aria-label="Data Studio" className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-col lg:gap-4 lg:overflow-visible lg:p-0">
          {groups.map((g) => {
            const items = g.items.filter((i) => !i.needs || can(me.role, i.needs));
            if (items.length === 0) return null;
            return (
              <div key={g.title}>
                <p className="mb-1 hidden px-3 text-xs font-bold uppercase tracking-wider text-slate-500 lg:block">{g.title}</p>
                <ul className="flex gap-1 lg:flex-col lg:gap-0.5">
                  {items.map((i) => (
                    <li key={i.href}>
                      <Link
                        href={i.href}
                        aria-current={isActive(i.href) ? "page" : undefined}
                        className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 font-medium whitespace-nowrap ${isActive(i.href) ? "bg-teal-700 text-white" : "text-slate-800 hover:bg-slate-200/60"}`}
                      >
                        {i.label}
                        {!!i.count && (
                          <span className={`rounded-full px-2 text-sm ${isActive(i.href) ? "bg-white/20" : "bg-slate-200"}`} aria-label={`${i.count} pendientes`}>
                            {i.count}
                          </span>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </nav>
  );
}

/** Mensaje cuando el rol actual no tiene permiso para una pantalla. */
export function NoAccess({ what }: { what: string }) {
  const me = useMe();
  const demo = useAccount().mode === "demo";
  return (
    <EmptyState title={`Tu rol (${ROLE_LABEL[me.role]}) no puede ${what}`}>
      <p>{demo ? "Cambia de cuenta en «Ver como» para probar esta pantalla con otro rol." : "Si lo necesitas, pídelo a quien administra la beta."}</p>
    </EmptyState>
  );
}
