"use client";

import { useState } from "react";
import { Badge, Button, Card, Notice } from "@/components/ui/primitives";
import { useAccountsGateway } from "@/lib/auth/account-provider";
import { ROLE_LABEL } from "@/lib/domain/permissions.ts";
import type { Invitation } from "@/lib/domain/types.ts";
import { formatDate } from "@/lib/format.ts";
import type { ReadyInvitation } from "./invite-dialog";

interface Props {
  invitations: Invitation[];
  onChange: () => Promise<void>;
  onRenewed: (ready: ReadyInvitation) => void;
}

export function PendingInvitations({ invitations, onChange, onRenewed }: Props) {
  const gateway = useAccountsGateway();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now] = useState(() => Date.now());

  const renew = async (i: Invitation) => {
    setBusy(true);
    const result = await gateway.renew(i.email);
    await onChange();
    setBusy(false);
    setError(result.ok ? null : result.error);
    if (result.ok) onRenewed({ code: result.value, role: i.role });
  };
  const cancel = async (i: Invitation) => {
    setBusy(true);
    const result = await gateway.cancel(i.email);
    await onChange();
    setBusy(false);
    setError(result.ok ? null : result.error);
  };

  return (
    <>
      {error && <Notice kind="error" className="mb-4">{error}</Notice>}
      <Card className="p-0">
        <ul aria-label="Invitaciones pendientes" className="divide-y divide-slate-200">
          {invitations.map((i) => {
            const expired = i.expiresAt !== null && Date.parse(i.expiresAt) <= now;
            return (
              <li key={i.email} className="flex flex-wrap items-center gap-3 px-5 py-4">
                <div className="min-w-56 flex-1">
                  <p className="font-semibold">{i.displayName || i.email}</p>
                  <p className="text-sm text-slate-600">{[i.displayName && i.email, ROLE_LABEL[i.role], i.institution].filter(Boolean).join(" · ")}</p>
                  {i.expiresAt && <p className="text-sm text-slate-600">{expired ? "Venció" : "Vence"} el {formatDate(i.expiresAt)}</p>}
                </div>
                {i.isDemo ? <Badge tone="violet">Demo</Badge> : <Badge tone="teal">Real</Badge>}
                {expired && <Badge tone="amber">Vencida</Badge>}
                <Button variant="secondary" disabled={busy} onClick={() => void renew(i)}>Renovar enlace</Button>
                <Button variant="ghost" disabled={busy} aria-label={`Cancelar la invitación de ${i.email}`} onClick={() => void cancel(i)}>Cancelar</Button>
              </li>
            );
          })}
        </ul>
      </Card>
      <p className="mt-3 text-slate-700">Al renovar se crea un enlace nuevo y el anterior deja de servir.</p>
    </>
  );
}
