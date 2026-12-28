"use client";

import { useEffect, useState } from "react";
import { Badge, Button, Card, EmptyState, Notice } from "@/components/ui/primitives";
import { useAccountsGateway } from "@/lib/auth/account-provider";
import { filterAccounts, type AccountRecord, type AccountsFilter, type AccountsSnapshot } from "@/lib/data/accounts.ts";
import type { SampleEvent } from "@/lib/data/mock-source.ts";
import { ROLE_DESCRIPTION, ROLE_LABEL, ROLES } from "@/lib/domain/permissions.ts";
import type { Role } from "@/lib/domain/types.ts";
import { formatDate } from "@/lib/format.ts";
import { FIELD, InstitutionField } from "./account-fields";

function StatusBadges({ account }: { account: AccountRecord }) {
  return (
    <span className="flex flex-wrap gap-1">
      {account.isDemo ? <Badge tone="violet">Demo</Badge> : <Badge tone="teal">Real</Badge>}
      {!account.active && <Badge tone="rose">Desactivada</Badge>}
    </span>
  );
}

export function AccountList({ data, myId, onChange }: { data: AccountsSnapshot; myId: string; onChange: () => Promise<void> }) {
  const [filter, setFilter] = useState<AccountsFilter>({ query: "", role: "todos", institution: "" });
  const [openId, setOpenId] = useState<string | null>(null);
  const visible = filterAccounts(data.accounts, filter);
  const open = data.accounts.find((a) => a.id === openId);

  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
        <label className="text-sm font-semibold">Buscar
          <input type="search" value={filter.query} onChange={(e) => setFilter({ ...filter, query: e.target.value })} className={FIELD} />
        </label>
        <label className="text-sm font-semibold">Rol
          <select value={filter.role} onChange={(e) => setFilter({ ...filter, role: e.target.value as AccountsFilter["role"] })} className={FIELD}>
            <option value="todos">Todos</option>
            {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </select>
        </label>
        <label className="text-sm font-semibold">Institución
          <select value={filter.institution} onChange={(e) => setFilter({ ...filter, institution: e.target.value })} className={FIELD}>
            <option value="">Todas</option>
            {data.institutions.map((i) => <option key={i}>{i}</option>)}
          </select>
        </label>
      </div>
      <div className={open ? "grid items-start gap-5 xl:grid-cols-[1fr_20rem]" : undefined}>
        {visible.length === 0 ? (
          <EmptyState title="Nadie coincide con la búsqueda" />
        ) : (
          <Card className="overflow-x-auto p-0">
            <table className="w-full text-left">
              <thead className="bg-slate-50 text-sm text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3 font-semibold">Persona</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Rol</th>
                  {!open && <th scope="col" className="px-4 py-3 font-semibold">Institución</th>}
                  <th scope="col" className="px-4 py-3 font-semibold">Estado</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Acción</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((a) => (
                  <tr key={a.id} className={`border-t border-slate-200 ${a.id === openId ? "bg-teal-50" : ""}`}>
                    <th scope="row" className="px-4 py-3 font-semibold">
                      {a.displayName} {a.id === myId && <span className="font-normal text-slate-600">(tú)</span>}
                      <span className="block text-sm font-normal text-slate-600">{a.email}</span>
                    </th>
                    <td className="px-4 py-3">{ROLE_LABEL[a.role]}</td>
                    {!open && <td className="px-4 py-3">{a.institution ?? <span className="text-slate-600">Sin anotar</span>}</td>}
                    <td className="px-4 py-3"><StatusBadges account={a} /></td>
                    <td className="px-2 py-1"><Button variant="ghost" aria-label={`Abrir la ficha de ${a.displayName}`} onClick={() => setOpenId(a.id)}>Abrir</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
        {open && (
          <AccountPanel
            key={open.id}
            account={open}
            isMe={open.id === myId}
            institutions={data.institutions}
            onChange={onChange}
            onClose={() => setOpenId(null)}
          />
        )}
      </div>
    </>
  );
}

interface PanelProps {
  account: AccountRecord;
  isMe: boolean;
  institutions: string[];
  onChange: () => Promise<void>;
  onClose: () => void;
}

function AccountPanel({ account, isMe, institutions, onChange, onClose }: PanelProps) {
  const gateway = useAccountsGateway();
  const [role, setRole] = useState<Role>(account.role);
  const [institution, setInstitution] = useState(account.institution ?? "");
  const [events, setEvents] = useState<SampleEvent[]>([]);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  // `account` cambia después de cada guardado: el historial se vuelve a leer.
  useEffect(() => {
    let current = true;
    void gateway.history(account.id).then((r) => current && r.ok && setEvents(r.value));
    return () => {
      current = false;
    };
  }, [gateway, account]);

  const run = async (action: ReturnType<typeof gateway.update>, text: string) => {
    setBusy(true);
    const result = await action;
    if (result.ok) await onChange();
    setBusy(false);
    setConfirming(false);
    setMessage(result.ok ? { kind: "success", text } : { kind: "error", text: result.error });
  };
  const changed = role !== account.role || institution.trim() !== (account.institution ?? "");

  return (
    <Card aria-label={`Ficha de ${account.displayName}`} className="order-first flex flex-col gap-4 xl:order-none">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-xl font-bold">{account.displayName}</h2>
          <p className="mb-2 break-words text-slate-600">{account.email}</p>
          <StatusBadges account={account} />
        </div>
        <Button variant="ghost" className="px-2" onClick={onClose}>Cerrar</Button>
      </div>
      {message && <Notice kind={message.kind}>{message.text}</Notice>}
      <label className="text-sm font-semibold">Rol
        <select value={role} disabled={isMe} onChange={(e) => setRole(e.target.value as Role)} className={FIELD}>
          {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
        </select>
        <span className="mt-1 block font-normal text-slate-600">
          {isMe ? "Tu propio rol lo cambia otro Administrador." : `${ROLE_DESCRIPTION[role]} El cambio aplica al renovarse su sesión, en una hora como máximo.`}
        </span>
      </label>
      <InstitutionField value={institution} onChange={setInstitution} institutions={institutions} />
      <Button disabled={!changed || busy} onClick={() => void run(gateway.update(account.id, role, institution), "Cambios guardados.")}>Guardar cambios</Button>
      {events.length > 0 && (
        <div>
          <h3 className="font-semibold">Últimos movimientos</h3>
          <ul aria-label="Últimos movimientos" className="mt-1 space-y-1 text-sm text-slate-700">
            {events.slice(0, 5).map((e) => <li key={e.id}>{e.text}, {formatDate(e.at)}</li>)}
          </ul>
        </div>
      )}
      {!isMe && (
        <div className="border-t border-slate-200 pt-4">
          {account.active && !confirming && <Button variant="secondary" className="w-full" onClick={() => setConfirming(true)}>Desactivar cuenta</Button>}
          {account.active && confirming && (
            <div className="flex flex-wrap gap-2">
              <Button variant="danger" disabled={busy} onClick={() => void run(gateway.setActive(account.id, false), "Cuenta desactivada.")}>Sí, desactivar</Button>
              <Button variant="secondary" onClick={() => setConfirming(false)}>Cancelar</Button>
            </div>
          )}
          {!account.active && <Button variant="secondary" className="w-full" disabled={busy} onClick={() => void run(gateway.setActive(account.id, true), "Cuenta reactivada.")}>Reactivar cuenta</Button>}
          <p className="mt-2 text-sm text-slate-600">
            {account.active ? "Pierde el acceso de inmediato. Sus tomas se conservan y puedes reactivarla." : "Al reactivarla vuelve a entrar con su misma contraseña y su mismo rol."}
          </p>
        </div>
      )}
    </Card>
  );
}
