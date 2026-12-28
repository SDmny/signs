"use client";

/**
 * Cuenta con sesión de Supabase, al alcance de todas las pantallas.
 *
 * Mientras las demás historias conectan su parte, las pantallas siguen leyendo los
 * datos de ejemplo: aquí se elige la cuenta de ejemplo con el mismo rol que la sesión
 * real, para que cada quien vea lo que su rol permite. La marca demo y el rol vienen
 * del JWT, nunca del navegador.
 */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { createMockAccounts, type AccountsGateway } from "../data/accounts.ts";
import { useAppState, useMe, useSource } from "../data/provider";
import { can, canEnterStudio } from "../domain/permissions.ts";
import { createAccountsGateway } from "../supabase/accounts-gateway.ts";
import { getBrowserClient } from "../supabase/browser";
import { supabaseConfig } from "../supabase/config";
import { SIGN_IN_PATH, accountFromClaims, type Account } from "./session.ts";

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
      if (!account) return setState({ mode: "signed-out" });
      // Al renovarse el token se conserva el nombre ya leído, para que no parpadee.
      setState((before) => ({ mode: "signed-in", account: { ...account, displayName: before.mode === "signed-in" ? before.account.displayName : undefined } }));
      const profile = await supabase.from("profiles").select("display_name, active").eq("id", account.userId).maybeSingle<{ display_name: string; active: boolean }>();
      const mine = profile.data;
      if (!mine) return;
      if (!mine.active) {
        // La desactivaron con la sesión abierta: la base ya no le responde, así que sale del Studio.
        await supabase.auth.signOut({ scope: "local" });
        return globalThis.location.replace(SIGN_IN_PATH);
      }
      setState((before) => (before.mode === "signed-in" ? { mode: "signed-in", account: { ...account, displayName: mine.display_name } } : before));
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

  // Tomas reales (Historia 1.4) de quien graba; el Estudiante no graba.
  const signedIn = state.mode === "signed-in" ? state.account : null;
  const signerId = signedIn?.role && can(signedIn.role, "sample.record") ? signedIn.userId : null;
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

/** ¿Es una cuenta demo? Con Supabase lo dice el JWT; sin él, la cuenta de ejemplo elegida. */
export function useIsDemoAccount(): boolean {
  const me = useMe();
  const account = useAccount();
  return account.mode === "signed-in" ? account.account.isDemo : account.mode === "demo" && me.isDemo;
}

/** Cuentas e invitaciones: las de Supabase o, sin él, las de ejemplo. */
export function useAccountsGateway(): AccountsGateway {
  const source = useSource();
  return useMemo(() => {
    const client = getBrowserClient();
    return client ? createAccountsGateway(client) : createMockAccounts(source);
  }, [source]);
}

/** Cambia el nombre visible de la cuenta con sesión. Devuelve el problema, o null si se guardó. */
export async function saveDisplayName(userId: string, name: string): Promise<string | null> {
  const { error } = (await getBrowserClient()?.from("profiles").update({ display_name: name }).eq("id", userId)) ?? { error: null };
  return error ? "No se pudo guardar tu nombre. Revisa tu conexión y vuelve a intentarlo." : null;
}

export async function signOut(): Promise<void> {
  await getBrowserClient()?.auth.signOut();
}
