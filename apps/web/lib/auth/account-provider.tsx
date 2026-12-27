"use client";

/**
 * Cuenta con sesión de Supabase, al alcance de todas las pantallas.
 *
 * Mientras las demás historias conectan su parte, las pantallas siguen leyendo los
 * datos de ejemplo: aquí se elige la cuenta de ejemplo con el mismo rol que la sesión
 * real, para que cada quien vea lo que su rol permite. La marca demo y el rol vienen
 * del JWT, nunca del navegador.
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useAppState, useMe, useSource } from "../data/provider";
import { can, canEnterStudio } from "../domain/permissions.ts";
import { getBrowserClient } from "../supabase/browser";
import { supabaseConfig } from "../supabase/config";
import { accountFromClaims, type Account } from "./session.ts";

export type AccountState =
  | { mode: "demo" }
  | { mode: "loading" }
  | { mode: "signed-out" }
  | { mode: "signed-in"; account: Account };

const AccountContext = createContext<AccountState>({ mode: "demo" });

export function AccountProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AccountState>(supabaseConfig ? { mode: "loading" } : { mode: "demo" });
  const source = useSource();
  const { db } = useAppState();

  useEffect(() => {
    const supabase = getBrowserClient();
    if (!supabase) return;
    const refresh = async () => {
      const { data } = await supabase.auth.getClaims();
      const account = accountFromClaims(data?.claims as Record<string, unknown> | undefined);
      setState(account ? { mode: "signed-in", account } : { mode: "signed-out" });
    };
    void refresh();
    const { data } = supabase.auth.onAuthStateChange(() => void refresh());
    return () => data.subscription.unsubscribe();
  }, []);

  // Pantallas con datos de ejemplo: actuar como la cuenta de ejemplo del mismo rol.
  const role = state.mode === "signed-in" ? state.account.role : null;
  useEffect(() => {
    if (!role) return;
    const twin = db.profiles.find((p) => p.role === role && p.active);
    if (twin) source.signInAs(twin.id);
  }, [role, db.profiles, source]);

  // Catálogo real (Historia 1.2) para quien entra al Studio; el Estudiante practica con el de ejemplo.
  useEffect(() => {
    if (role && canEnterStudio(role)) void source.loadCatalog();
  }, [role, source]);

  // Tomas reales (Historia 1.4) solo para el autor: las demás cuentas podrán leer las suyas con la Historia 1.7.
  const signedIn = state.mode === "signed-in" ? state.account : null;
  const signerId = signedIn?.role === "admin" && !signedIn.isDemo ? signedIn.userId : null;
  const accountKnown = signedIn !== null;
  useEffect(() => {
    if (accountKnown) void source.loadSamples(signerId);
  }, [accountKnown, signerId, source]);

  return <AccountContext.Provider value={state}>{children}</AccountContext.Provider>;
}

export function useAccount(): AccountState {
  return useContext(AccountContext);
}

/**
 * ¿Mostrar los botones de editar el catálogo? Una cuenta demo de Supabase lee el catálogo
 * real pero no lo cambia (la base también lo impide).
 */
export function useCanEditCatalog(): boolean {
  const me = useMe();
  const account = useAccount();
  if (account.mode === "signed-in") return !account.account.isDemo && account.account.role !== null && can(account.account.role, "catalog.edit");
  return account.mode === "demo" && can(me.role, "catalog.edit");
}

export async function signOut(): Promise<void> {
  await getBrowserClient()?.auth.signOut();
}
