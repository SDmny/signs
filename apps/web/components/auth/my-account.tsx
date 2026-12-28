"use client";

import { useState, type FormEvent } from "react";
import { FIELD } from "@/components/studio/account-fields";
import { Badge, Button, Card, EmptyState, Notice, PageHeader } from "@/components/ui/primitives";
import { saveDisplayName, useAccount } from "@/lib/auth/account-provider";
import type { Account } from "@/lib/auth/session.ts";
import { CAPABILITIES, CAPABILITY_LABEL, permissionText, ROLE_DESCRIPTION, ROLE_LABEL } from "@/lib/domain/permissions.ts";

export function MyAccount() {
  const state = useAccount();
  if (state.mode === "demo") return <EmptyState title="Modo demostración">Aquí no hay cuentas reales. Cambia de cuenta de ejemplo en «Ver como».</EmptyState>;
  if (state.mode !== "signed-in" || state.account.displayName === undefined) return <p className="text-slate-600">Cargando…</p>;
  return <Details account={state.account} name={state.account.displayName} />;
}

function Details({ account, name }: { account: Account; name: string }) {
  const { role } = account;
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const next = String(new FormData(e.currentTarget).get("nombre") ?? "").trim();
    if (!next) return setMessage({ kind: "error", text: "Escribe tu nombre." });
    const problem = await saveDisplayName(account.userId, next);
    if (problem) return setMessage({ kind: "error", text: problem });
    globalThis.location.reload(); // el encabezado también lo muestra
  };
  return (
    <>
      <PageHeader title="Mi cuenta" description={account.email} actions={account.isDemo && <Badge tone="violet">Cuenta demo</Badge>} />
      <div className="grid gap-6">
        <Card id="nombre" className="scroll-mt-24">
          <form onSubmit={(e) => void save(e)} className="flex flex-col gap-3">
            <label className="font-semibold">Mi nombre
              <input name="nombre" required maxLength={80} defaultValue={name} autoComplete="name" className={FIELD} />
            </label>
            {message && <Notice kind={message.kind}>{message.text}</Notice>}
            <div><Button type="submit">Guardar nombre</Button></div>
          </form>
        </Card>
        <Card id="rol" className="scroll-mt-24">
          <h2 className="text-xl font-bold">Mi rol: {role ? ROLE_LABEL[role] : "sin rol"}</h2>
          {role && (
            <>
              <p className="mt-1 text-slate-700">{ROLE_DESCRIPTION[role]} Si necesitas otro, pídelo a quien administra la beta.</p>
              <dl className="mt-3 divide-y divide-slate-200">
                {CAPABILITIES.map((c) => (
                  <div key={c} className="flex justify-between gap-4 py-2">
                    <dt>{CAPABILITY_LABEL[c]}</dt>
                    <dd className={permissionText(role, c) === "No" ? "text-slate-600" : "font-bold text-teal-800"}>{permissionText(role, c)}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </Card>
      </div>
    </>
  );
}
