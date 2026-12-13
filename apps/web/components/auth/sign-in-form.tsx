"use client";

import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, Card, Notice } from "@/components/ui/primitives";
import { authErrorMessage, safeNext } from "@/lib/auth/session.ts";
import { getBrowserClient } from "@/lib/supabase/browser";

type Mode = "entrar" | "registrar";

/**
 * Inicio de sesión con correo y contraseña (Historia 1.1). El registro solo funciona
 * con invitación: lo decide la base (hook before_user_created), no esta pantalla.
 */
export function SignInForm() {
  const next = safeNext(useSearchParams().get("siguiente"));
  const [mode, setMode] = useState<Mode>("entrar");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const supabase = getBrowserClient();

  if (!supabase) {
    return (
      <Card>
        <h1 className="text-2xl font-bold">Modo demostración</h1>
        <p className="mt-2 text-slate-700">
          Esta copia de la app no está conectada a Supabase. Usa el selector «Ver como» de arriba para recorrerla con las cuentas de ejemplo.
        </p>
      </Card>
    );
  }

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email") ?? "").trim().toLowerCase();
    const password = String(form.get("password") ?? "");
    setBusy(true);
    setError(null);
    setInfo(null);
    const { data, error: authError } =
      mode === "entrar"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password });
    setBusy(false);
    if (authError) {
      setError(authErrorMessage(authError));
      return;
    }
    if (!data.session) {
      setInfo("Te enviamos un correo para confirmar tu cuenta. Ábrelo y luego inicia sesión.");
      setMode("entrar");
      return;
    }
    // Navegación completa: el enrutador del cliente pudo guardar (prefetch) la redirección
    // a /ingresar de cuando no había sesión; recargar asegura que el proxy vea la cookie nueva.
    globalThis.location.replace(next);
  };

  return (
    <Card>
      <h1 className="text-2xl font-bold">{mode === "entrar" ? "Iniciar sesión" : "Crear cuenta con invitación"}</h1>
      <p className="mt-1 text-slate-700">
        {mode === "entrar"
          ? "Entra con el correo con el que te invitaron."
          : "Usa el correo con el que te invitaron y elige una contraseña de al menos 8 caracteres."}
      </p>
      <form onSubmit={(e) => void submit(e)} className="mt-5 flex flex-col gap-4">
        <label className="flex flex-col gap-1 font-semibold">
          Correo
          <input name="email" type="email" required autoComplete="email" className="rounded-lg border border-slate-300 px-3 py-2 font-normal" />
        </label>
        <label className="flex flex-col gap-1 font-semibold">
          Contraseña
          <input
            name="password"
            type="password"
            required
            minLength={8}
            autoComplete={mode === "entrar" ? "current-password" : "new-password"}
            className="rounded-lg border border-slate-300 px-3 py-2 font-normal"
          />
        </label>
        {error && <Notice kind="error">{error}</Notice>}
        {info && <Notice kind="info">{info}</Notice>}
        <Button type="submit" disabled={busy}>
          {busy ? "Un momento…" : mode === "entrar" ? "Entrar" : "Crear cuenta"}
        </Button>
      </form>
      <button
        type="button"
        onClick={() => {
          setMode(mode === "entrar" ? "registrar" : "entrar");
          setError(null);
        }}
        className="mt-4 text-teal-800 underline underline-offset-4"
      >
        {mode === "entrar" ? "¿Te invitaron y aún no tienes cuenta? Créala aquí" : "Ya tengo cuenta: iniciar sesión"}
      </button>
    </Card>
  );
}
