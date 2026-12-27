"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, Notice, PageHeader } from "@/components/ui/primitives";
import type { Dialog, DialogRole } from "@/lib/domain/types.ts";
import { ROLE_LABEL, ROLE_TEXT, ROLES } from "@/lib/sim/student.ts";

/** Antes de empezar: qué papel quiere practicar el estudiante. */
export function RolePicker({ dialog, onPick }: { dialog: Dialog; onPick: (role: DialogRole) => void }) {
  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-8">
      <Link href="/sim" className="text-sky-800 underline">← Salir</Link>
      <PageHeader title={dialog.title} description="¿Qué papel quieres practicar? Puedes cambiarlo cuando quieras." />
      <div className="grid gap-4 md:grid-cols-2">
        {ROLES.map((r) => (
          <button key={r} type="button" onClick={() => onPick(r)} className="rounded-2xl bg-white p-5 text-left shadow-sm ring-1 ring-slate-200 hover:ring-2 hover:ring-sky-600 focus-visible:outline-3 focus-visible:outline-sky-600">
            <span className="block text-xl font-bold">{ROLE_LABEL[r]}</span>
            <span className="mt-2 block text-slate-700">{ROLE_TEXT[r]}</span>
          </button>
        ))}
      </div>
    </main>
  );
}

/** Cambio de papel durante el diálogo. Pide confirmar solo si ya hay turnos hechos, porque empieza de nuevo. */
export function RoleSwitch({ role, hasProgress, onChange }: { role: DialogRole; hasProgress: boolean; onChange: (role: DialogRole) => void }) {
  const [pending, setPending] = useState<DialogRole | null>(null);
  const pick = (next: DialogRole) => {
    if (next === role) setPending(null);
    else if (hasProgress) setPending(next);
    else onChange(next);
  };
  return (
    <div className="mb-4 flex flex-col gap-3">
      <div role="group" aria-label="Tu papel" className="flex items-center gap-2">
        <span className="font-semibold text-slate-700">Tu papel:</span>
        <span className="inline-flex rounded-lg bg-slate-200 p-1">
          {ROLES.map((r) => (
            <button key={r} type="button" aria-pressed={r === role} onClick={() => pick(r)} className={`rounded-md px-3 py-1.5 font-semibold focus-visible:outline-3 focus-visible:outline-sky-600 ${r === role ? "bg-white text-sky-900 shadow-sm" : "text-slate-700 hover:text-slate-950"}`}>
              {ROLE_LABEL[r]}
            </button>
          ))}
        </span>
      </div>
      {pending && (
        <Notice kind="warn">
          <p>Si cambias de papel, el diálogo empieza otra vez desde el turno 1.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button onClick={() => onChange(pending)}>Cambiar a {ROLE_LABEL[pending].toLowerCase()}</Button>
            <Button variant="secondary" onClick={() => setPending(null)}>Seguir como {ROLE_LABEL[role].toLowerCase()}</Button>
          </div>
        </Notice>
      )}
    </div>
  );
}
