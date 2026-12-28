"use client";

import { useCallback, useEffect, useState } from "react";
import { NoAccess } from "@/components/layout/studio-nav";
import { Button, EmptyState, Notice, PageHeader } from "@/components/ui/primitives";
import { useAccount, useAccountsGateway, useIsDemoAccount } from "@/lib/auth/account-provider";
import type { AccountsGateway, AccountsSnapshot } from "@/lib/data/accounts.ts";
import { useMe } from "@/lib/data/provider";
import { can } from "@/lib/domain/permissions.ts";
import { AccountList } from "./account-list";
import { InviteDialog, type InviteStep } from "./invite-dialog";
import { PendingInvitations } from "./pending-invitations";
import { RoleMatrix } from "./role-matrix";

const TABS = ["personas", "invitaciones", "permisos"] as const;
type Tab = (typeof TABS)[number];

export function Users() {
  const me = useMe();
  const account = useAccount();
  const isDemo = useIsDemoAccount();
  if (account.mode === "loading") return <p className="text-slate-600">Cargando…</p>;
  // La cuenta de ejemplo del mismo rol se elige un instante después: manda el rol de la sesión.
  const role = account.mode === "signed-in" ? account.account.role : me.role;
  if (!role || isDemo || !can(role, "accounts.manage")) return <NoAccess what="administrar cuentas" />;
  return <UsersPanel myId={account.mode === "signed-in" ? account.account.userId : me.id} />;
}

function UsersPanel({ myId }: { myId: string }) {
  const gateway = useAccountsGateway();
  const [data, setData] = useState<AccountsSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("personas");
  const [invite, setInvite] = useState<InviteStep | null>(null);

  const apply = useCallback((result: Awaited<ReturnType<AccountsGateway["load"]>>) => {
    if (result.ok) setData(result.value);
    setError(result.ok ? null : result.error);
  }, []);
  const reload = useCallback(async () => apply(await gateway.load()), [gateway, apply]);
  useEffect(() => {
    let current = true;
    void gateway.load().then((result) => current && apply(result));
    return () => {
      current = false;
    };
  }, [gateway, apply]);

  const label: Record<Tab, string> = {
    personas: "Personas",
    invitaciones: `Invitaciones pendientes${data ? ` (${data.invitations.length})` : ""}`,
    permisos: "Qué puede cada rol",
  };

  return (
    <>
      <PageHeader
        title="Usuarios y roles"
        description="Solo se registra quien recibe invitación. Cada cuenta tiene un rol."
        actions={<Button disabled={!data} onClick={() => setInvite({ step: "form" })}>Invitar persona</Button>}
      />
      <div role="group" aria-label="Secciones" className="mb-5 flex gap-1 overflow-x-auto border-b border-slate-300">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
            className={`min-h-11 whitespace-nowrap border-b-3 px-4 font-semibold focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-teal-600 ${tab === t ? "border-teal-700 text-teal-900" : "border-transparent text-slate-600 hover:text-slate-900"}`}
          >
            {label[t]}
          </button>
        ))}
      </div>
      {error && (
        <Notice kind="error" className="mb-4">
          {error} <button type="button" className="font-semibold underline" onClick={() => void reload()}>Reintentar</button>
        </Notice>
      )}
      {tab === "permisos" && <RoleMatrix />}
      {tab !== "permisos" && !data && !error && <p className="text-slate-600">Cargando…</p>}
      {tab === "personas" && data && <AccountList data={data} myId={myId} onChange={reload} />}
      {tab === "invitaciones" && data && (
        data.invitations.length === 0 ? (
          <EmptyState title="No hay invitaciones pendientes">Cuando invites a alguien, aparecerá aquí hasta que cree su cuenta.</EmptyState>
        ) : (
          <PendingInvitations invitations={data.invitations} onChange={reload} onRenewed={(ready) => setInvite({ step: "ready", ...ready })} />
        )
      )}
      {invite && data && (
        <InviteDialog
          initial={invite}
          institutions={data.institutions}
          onClose={() => setInvite(null)}
          onCreated={() => void reload()}
        />
      )}
    </>
  );
}
