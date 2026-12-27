"use client";

import type { ReactNode } from "react";
import { Button, Notice } from "@/components/ui/primitives";
import { useAppState, useSource } from "@/lib/data/provider";

/** Muestra el catálogo cuando ya cargó; mientras, un esqueleto, y si falla, cómo reintentar. */
export function CatalogGate({ children }: { children: ReactNode }) {
  const { catalog } = useAppState();
  const source = useSource();
  if (catalog.status === "loading") {
    return (
      <div role="status">
        <span className="sr-only">Cargando el catálogo…</span>
        <div aria-hidden className="animate-pulse">
          <div className="mb-6 h-9 w-56 rounded-lg bg-slate-200" />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="h-36 rounded-2xl bg-slate-200/70" />
            ))}
          </div>
        </div>
      </div>
    );
  }
  if (catalog.status === "error") {
    return (
      <Notice kind="error">
        <p className="font-bold">No pudimos cargar el catálogo</p>
        <p className="mt-1">{catalog.error}</p>
        <Button className="mt-3" onClick={() => void source.loadCatalog()}>Reintentar</Button>
      </Notice>
    );
  }
  return children;
}
