"use client";

import { useState } from "react";
import { NoAccess } from "@/components/layout/studio-nav";
import { Card, PageHeader } from "@/components/ui/primitives";
import { useAppState, useMe } from "@/lib/data/provider";
import { can } from "@/lib/domain/permissions.ts";
import { formatDate } from "@/lib/format.ts";

const GROUP: Record<string, string> = {
  account: "Cuentas",
  consent: "Consentimiento",
  sample: "Tomas",
  package: "Paquetes",
  entry: "Catálogo",
  variant: "Catálogo",
};

export function AuditLog() {
  const { db } = useAppState();
  const me = useMe();
  const [group, setGroup] = useState("todo");
  if (!can(me.role, "audit.view")) return <NoAccess what="ver la bitácora" />;
  const events = [...db.audit].reverse().filter((a) => group === "todo" || GROUP[a.action.split(".")[0]] === group);

  return (
    <>
      <PageHeader title="Bitácora" description="Registro de solo inserción: cada cambio de estado, cuenta o paquete queda aquí, en la misma transacción que el cambio." />
      <label className="mb-4 flex w-fit flex-col text-sm font-semibold text-slate-700">
        Tipo
        <select value={group} onChange={(e) => setGroup(e.target.value)} className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base font-normal">
          <option value="todo">Todo</option>
          {[...new Set(Object.values(GROUP))].map((g) => <option key={g}>{g}</option>)}
        </select>
      </label>
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left">
          <thead className="bg-slate-50 text-sm text-slate-600">
            <tr>
              <th className="px-5 py-2 font-semibold">Fecha</th>
              <th className="px-5 py-2 font-semibold">Quién</th>
              <th className="px-5 py-2 font-semibold">Acción</th>
              <th className="px-5 py-2 font-semibold">Detalle</th>
            </tr>
          </thead>
          <tbody>
            {events.map((a) => (
              <tr key={a.id} className="border-t border-slate-100">
                <td className="whitespace-nowrap px-5 py-2 text-slate-700">{formatDate(a.at)}</td>
                <td className="px-5 py-2">{db.profiles.find((p) => p.id === a.actorId)?.displayName ?? a.actorId}</td>
                <td className="px-5 py-2 font-mono text-sm">{a.action}</td>
                <td className="px-5 py-2">{a.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}
