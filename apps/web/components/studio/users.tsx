"use client";

import { useState, type FormEvent } from "react";
import { NoAccess } from "@/components/layout/studio-nav";
import { Badge, Button, Card, Notice, PageHeader } from "@/components/ui/primitives";
import { useAppState, useMe, useSource } from "@/lib/data/provider";
import { can, ROLE_DESCRIPTION, ROLE_LABEL, ROLES } from "@/lib/domain/permissions.ts";
import type { Role, SignerProfile } from "@/lib/domain/types.ts";

const SIGNER_LABEL: Record<SignerProfile, string> = { sordo: "Persona sorda", interprete: "Intérprete", aprendiz: "Aprendiz", autor_beta: "Autor de la beta" };

export function Users() {
  const { db } = useAppState();
  const me = useMe();
  const source = useSource();
  const [form, setForm] = useState({ displayName: "", email: "", role: "contributor" as Role, signerProfile: "aprendiz" as SignerProfile });
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  if (!can(me.role, "accounts.manage")) return <NoAccess what="administrar cuentas" />;

  const report = (r: { ok: true } | { ok: false; error: string }, text: string) => setMessage(r.ok ? { kind: "success", text } : { kind: "error", text: r.error });

  const invite = (e: FormEvent) => {
    e.preventDefault();
    const r = source.invite(form);
    report(r, `Invitación enviada a ${form.email}. En la beta real llega por correo y solo esa cuenta puede registrarse.`);
    if (r.ok) setForm({ ...form, displayName: "", email: "" });
  };

  return (
    <>
      <PageHeader title="Usuarios y roles" description="Solo se registra quien recibe invitación. Cada cuenta tiene un rol, y los permisos los aplica la base de datos, no la pantalla." />
      {message && <Notice kind={message.kind} className="mb-4">{message.text}</Notice>}
      <div className="grid gap-6 xl:grid-cols-[3fr_2fr]">
        <Card className="p-0">
          <ul className="divide-y divide-slate-100">
            {db.profiles.map((p) => (
              <li key={p.id} className={`flex flex-wrap items-center gap-3 px-5 py-3 ${p.active ? "" : "opacity-60"}`}>
                <div className="min-w-48 flex-1">
                  <p className="font-semibold">{p.displayName} {p.id === me.id && <span className="text-sm text-slate-600">(tú)</span>}</p>
                  <p className="text-sm text-slate-600">{p.email} · {SIGNER_LABEL[p.signerProfile]} · {p.region}</p>
                </div>
                {p.isDemo && <Badge tone="violet">Demo</Badge>}
                {!p.active && <Badge tone="rose">Desactivada</Badge>}
                <label className="sr-only" htmlFor={`role-${p.id}`}>Rol de {p.displayName}</label>
                <select
                  id={`role-${p.id}`}
                  value={p.role}
                  disabled={p.id === me.id}
                  onChange={(e) => report(source.setRole(p.id, e.target.value as Role), `${p.displayName} ahora es ${ROLE_LABEL[e.target.value as Role]}.`)}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1.5"
                >
                  {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                </select>
                {p.id !== me.id && (
                  <Button variant="ghost" className="px-2 py-1" onClick={() => report(source.setActive(p.id, !p.active), `${p.displayName} ${p.active ? "desactivada" : "reactivada"}.`)}>
                    {p.active ? "Desactivar" : "Reactivar"}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
        <div className="flex flex-col gap-6">
          <Card>
            <h2 className="text-lg font-bold">Invitar</h2>
            <form onSubmit={invite} className="mt-3 flex flex-col gap-3">
              <label className="text-sm font-semibold">Nombre
                <input value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-base font-normal" />
              </label>
              <label className="text-sm font-semibold">Correo
                <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-base font-normal" placeholder="persona@ejemplo.org" />
              </label>
              <label className="text-sm font-semibold">Rol
                <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-base font-normal">
                  {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                </select>
                <span className="mt-1 block font-normal text-slate-600">{ROLE_DESCRIPTION[form.role]}</span>
              </label>
              <label className="text-sm font-semibold">Perfil de señante
                <select value={form.signerProfile} onChange={(e) => setForm({ ...form, signerProfile: e.target.value as SignerProfile })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-base font-normal">
                  {(["sordo", "interprete", "aprendiz"] as const).map((s) => <option key={s} value={s}>{SIGNER_LABEL[s]}</option>)}
                </select>
              </label>
              <Button type="submit">Enviar invitación</Button>
              <p className="text-sm text-slate-600">En la beta toda cuenta nueva se marca como demo. Para invitar al DIF hará falta un correo SMTP propio (PC-05).</p>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
