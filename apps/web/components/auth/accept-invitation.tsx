"use client";

import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { FIELD } from "@/components/studio/account-fields";
import { Badge, Button, Card, LinkButton, Notice } from "@/components/ui/primitives";
import { signOut, useAccount, useAccountsGateway } from "@/lib/auth/account-provider";
import type { InvitationPreview } from "@/lib/data/accounts.ts";
import { homePath, ROLE_DESCRIPTION, ROLE_LABEL } from "@/lib/domain/permissions.ts";

const onHashChange = (notify: () => void) => {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
};

/** Lo que abre el enlace de invitación (Historia 1.7). El código viene después de `#`. */
export function AcceptInvitation() {
  const code = useSyncExternalStore(onHashChange, () => window.location.hash.slice(1), () => null);
  const account = useAccount();
  if (code === null || account.mode === "loading") return <Card>Cargando…</Card>;
  if (account.mode === "signed-in") {
    return (
      <Card>
        <h1 className="text-2xl font-bold">Ya hay una sesión abierta</h1>
        <p className="my-3 text-slate-700">Entraste como {account.account.email}. Para usar esta invitación, primero cierra esa sesión.</p>
        <Button onClick={() => void signOut()}>Cerrar sesión y continuar</Button>
      </Card>
    );
  }
  return <Invitation key={code} code={code} needsPassword={account.mode !== "demo"} />;
}

function Invitation({ code, needsPassword }: { code: string; needsPassword: boolean }) {
  const gateway = useAccountsGateway();
  /** undefined: cargando; null: el enlace no sirve. */
  const [invitation, setInvitation] = useState<InvitationPreview | null | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    void gateway.preview(code).then((r) => {
      if (!current) return;
      setError(r.ok ? null : r.error);
      if (r.ok) setInvitation(r.value);
    });
    return () => {
      current = false;
    };
  }, [gateway, code, attempt]);

  if (invitation === undefined) {
    return error ? (
      <Card>
        <Notice kind="error" className="mb-3">{error}</Notice>
        <Button onClick={() => setAttempt(attempt + 1)}>Reintentar</Button>
      </Card>
    ) : (
      <Card>Cargando…</Card>
    );
  }
  if (invitation === null) {
    return (
      <Card>
        <h1 className="text-2xl font-bold">Este enlace no sirve</h1>
        <p className="my-3 text-slate-700">Venció, ya se usó o llegó incompleto. Pide uno nuevo a quien te invitó.</p>
        <LinkButton href="/ingresar" variant="secondary">Ya tengo cuenta</LinkButton>
      </Card>
    );
  }

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    const result = await gateway.accept(code, invitation.email, String(form.get("nombre") ?? ""), String(form.get("password") ?? ""));
    if (!result.ok) {
      setBusy(false);
      return setError(result.error);
    }
    // Navegación completa, igual que al iniciar sesión: el proxy debe ver la cookie nueva.
    globalThis.location.replace(homePath(invitation.role));
  };

  return (
    <Card>
      <h1 className="text-2xl font-bold">Crea tu cuenta</h1>
      <p className="mt-2 text-slate-700">Te invitaron como <strong>{ROLE_LABEL[invitation.role]}</strong>. {ROLE_DESCRIPTION[invitation.role]}</p>
      {invitation.isDemo && <p className="mt-3 text-slate-700"><Badge tone="violet">Cuenta demo</Badge> Es para conocer la app: lo que grabes no se publica.</p>}
      <form onSubmit={(e) => void submit(e)} className="mt-5 flex flex-col gap-4">
        <label className="font-semibold">Correo
          <input name="email" type="email" readOnly value={invitation.email} autoComplete="username" className={`${FIELD} read-only:bg-slate-100`} />
        </label>
        <label className="font-semibold">Tu nombre
          <input name="nombre" required maxLength={80} defaultValue={invitation.displayName} autoComplete="name" className={FIELD} />
        </label>
        {needsPassword && (
          <label className="font-semibold">Contraseña
            <input name="password" type="password" required minLength={8} autoComplete="new-password" className={FIELD} />
            <span className="mt-1 block text-sm font-normal text-slate-600">Al menos 8 caracteres.</span>
          </label>
        )}
        {error && <Notice kind="error">{error}</Notice>}
        <Button type="submit" disabled={busy}>{busy ? "Un momento…" : "Crear cuenta y entrar"}</Button>
      </form>
    </Card>
  );
}
