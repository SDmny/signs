"use client";

/**
 * Pone la fuente de datos al alcance de todas las pantallas (patrón "contexto"
 * de React). `useSyncExternalStore` hace que cada pantalla se vuelva a dibujar
 * cuando los datos cambian, sin bibliotecas de estado.
 */
import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { createMockSource, type DataSource, type State } from "./mock-source.ts";
import type { Profile } from "../domain/types.ts";
import { getBrowserClient } from "../supabase/browser";
import { createCatalogGateway } from "../supabase/catalog-gateway.ts";
import { supabaseConfig } from "../supabase/config";
import { LOADING_CATALOG, createConnectedSource } from "./connected-source.ts";

const DataContext = createContext<DataSource | null>(null);

/** Estado del servidor: la semilla sin lo que la persona guardó en su navegador. */
const serverSource = createMockSource();
const serverState: State = supabaseConfig ? { ...serverSource.getState(), catalog: LOADING_CATALOG } : serverSource.getState();

function createBrowserSource(): DataSource {
  const base = createMockSource(window.localStorage);
  const client = getBrowserClient();
  return client ? createConnectedSource(base, createCatalogGateway(client)) : base;
}

export function DataProvider({ children }: { children: ReactNode }) {
  const source = useMemo(() => (typeof window === "undefined" ? serverSource : createBrowserSource()), []);
  return <DataContext.Provider value={source}>{children}</DataContext.Provider>;
}

export function useSource(): DataSource {
  const source = useContext(DataContext);
  if (!source) throw new Error("useSource necesita <DataProvider>");
  return source;
}

export function useAppState(): State {
  const source = useSource();
  return useSyncExternalStore(source.subscribe, source.getState, () => serverState);
}

export function useMe(): Profile {
  const { db, session } = useAppState();
  return db.profiles.find((p) => p.id === session.userId) ?? db.profiles[0];
}
