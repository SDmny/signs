"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button, Notice } from "@/components/ui/primitives";
import { useAccountsGateway } from "@/lib/auth/account-provider";
import { defaultSignerProfile, invitationMessage, invitationUrl, isLocalHost } from "@/lib/data/accounts.ts";
import type { NewInvitation } from "@/lib/data/mock-source.ts";
import { can, ROLE_DESCRIPTION, ROLE_LABEL, ROLES } from "@/lib/domain/permissions.ts";
import type { Role, SignerProfile } from "@/lib/domain/types.ts";
import { FIELD, InstitutionField } from "./account-fields";

const SIGNER_LABEL: Record<Exclude<SignerProfile, "autor_beta">, string> = { sordo: "Persona sorda", interprete: "Intérprete", aprendiz: "Aprendiz" };
const EMPTY: NewInvitation = { displayName: "", email: "", role: "contributor", signerProfile: defaultSignerProfile("contributor"), institution: "", isDemo: true };

/** Un enlace listo para enviar. */
export interface ReadyInvitation {
  code: string;
  role: Role;
}
export type InviteStep = { step: "form" } | ({ step: "ready" } & ReadyInvitation);

/** `<dialog>` del navegador: atrapa el foco, se cierra con Escape y lo devuelve al botón que lo abrió. */
export function InviteDialog({ initial, institutions, onClose, onCreated }: { initial: InviteStep; institutions: string[]; onClose: () => void; onCreated: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState(initial);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog ref={dialog} onCancel={onClose} aria-labelledby="titulo-invitar" className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-2xl p-6 text-slate-900 shadow-xl backdrop:bg-slate-900/50">
      {step.step === "form" ? (
        <InviteForm
          institutions={institutions}
          onClose={onClose}
          onReady={(ready) => {
            setStep({ step: "ready", ...ready });
            onCreated();
          }}
        />
      ) : (
        <InvitationReady {...step} onClose={onClose} />
      )}
    </dialog>
  );
}

function InviteForm({ institutions, onClose, onReady }: { institutions: string[]; onClose: () => void; onReady: (ready: ReadyInvitation) => void }) {
  const gateway = useAccountsGateway();
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const change = (patch: Partial<NewInvitation>) => setForm({ ...form, ...patch });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const result = await gateway.invite(form);
    setBusy(false);
    if (result.ok) onReady({ code: result.value, role: form.role });
    else setError(result.error);
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
      <h2 id="titulo-invitar" className="text-2xl font-bold">Invitar persona</h2>
      <label className="text-sm font-semibold">Nombre
        <input value={form.displayName} maxLength={80} onChange={(e) => change({ displayName: e.target.value })} className={FIELD} />
      </label>
      <label className="text-sm font-semibold">Correo
        <input type="email" required value={form.email} onChange={(e) => change({ email: e.target.value })} placeholder="persona@ejemplo.org" className={FIELD} />
      </label>
      <label className="text-sm font-semibold">Rol
        <select value={form.role} onChange={(e) => change({ role: e.target.value as Role, signerProfile: defaultSignerProfile(e.target.value as Role) })} className={FIELD}>
          {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
        </select>
        <span className="mt-1 block font-normal text-slate-600">{ROLE_DESCRIPTION[form.role]}</span>
      </label>
      {can(form.role, "sample.record") && (
        <label className="text-sm font-semibold">Perfil de señante
          <select value={form.signerProfile} onChange={(e) => change({ signerProfile: e.target.value as SignerProfile })} className={FIELD}>
            {Object.entries(SIGNER_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <span className="mt-1 block font-normal text-slate-600">Se guarda con sus tomas, para saber quién hizo cada seña.</span>
        </label>
      )}
      <InstitutionField value={form.institution} onChange={(institution) => change({ institution })} institutions={institutions} />
      <fieldset>
        <legend className="text-sm font-semibold">Tipo de cuenta</legend>
        <label className="flex min-h-11 items-center gap-2">
          <input type="radio" name="tipo" className="size-5" checked={form.isDemo} onChange={() => change({ isDemo: true })} /> Demo: practica, sus tomas nunca se publican
        </label>
        <label className="flex min-h-11 items-center gap-2">
          <input type="radio" name="tipo" className="size-5" checked={!form.isDemo} onChange={() => change({ isDemo: false })} /> Real: sus tomas pueden publicarse
        </label>
        <p className="text-sm text-slate-600">No se puede cambiar después.</p>
      </fieldset>
      {error && <Notice kind="error">{error}</Notice>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>{busy ? "Un momento…" : "Crear invitación"}</Button>
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
      </div>
    </form>
  );
}

function InvitationReady({ code, role, onClose }: ReadyInvitation & { onClose: () => void }) {
  const [copied, setCopied] = useState<string | null>(null);
  const { origin, hostname } = globalThis.location;
  const url = invitationUrl(origin, code);
  const message = invitationMessage(role, url);
  const copy = (text: string, what: string) =>
    navigator.clipboard.writeText(text).then(
      () => setCopied(`${what}. Ya puedes pegarlo.`),
      () => setCopied("El navegador no dejó copiar. Selecciona el texto y cópialo a mano."),
    );

  return (
    <div className="flex flex-col gap-4">
      <h2 id="titulo-invitar" className="text-2xl font-bold">Invitación lista</h2>
      <p>Envía este mensaje a la persona por el medio que uses con ella, por ejemplo WhatsApp o tu correo.</p>
      <p className="whitespace-pre-line break-words rounded-xl bg-slate-100 p-4">{message}</p>
      {isLocalHost(hostname) && <Notice kind="warn">Este enlace solo abre en esta computadora: la app todavía no está publicada en internet.</Notice>}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void copy(message, "Mensaje copiado")}>Copiar mensaje</Button>
        <Button variant="secondary" onClick={() => void copy(url, "Enlace copiado")}>Copiar solo el enlace</Button>
      </div>
      <p role="status" className="min-h-6 text-teal-900">{copied}</p>
      <p className="border-t border-slate-200 pt-4 text-slate-700">El enlace se muestra solo esta vez. Si lo pierdes, renuévalo en «Invitaciones pendientes».</p>
      <div><Button variant="secondary" onClick={onClose}>Terminar</Button></div>
    </div>
  );
}
