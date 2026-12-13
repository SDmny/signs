"use client";

import { useState } from "react";
import { NoAccess } from "@/components/layout/studio-nav";
import { SkeletonPlayer } from "@/components/skeleton/skeleton-player";
import { Badge, Button, Card, Notice, PageHeader } from "@/components/ui/primitives";
import { useAppState, useMe, useSource } from "@/lib/data/provider";
import { can } from "@/lib/domain/permissions.ts";
import type { ConsentScopes } from "@/lib/domain/types.ts";
import { formatDate } from "@/lib/format.ts";
import { syntheticSign } from "@/lib/skeleton/synthetic.ts";

const SCOPES: { key: keyof ConsentScopes; title: string; text: string; required?: boolean }[] = [
  { key: "entrenamiento", title: "Entrenar modelos", text: "Tus puntos (no tu video) se usan para entrenar el reconocedor de la app.", required: true },
  { key: "publicacion_abierta", title: "Publicación abierta", text: "Tus tomas pueden publicarse en un conjunto de datos abierto para investigación." },
  { key: "uso_comercial", title: "Uso comercial", text: "Tus tomas pueden usarse en productos con fines comerciales." },
  { key: "video", title: "Guardar video", text: "Se guarda tu video, no solo los puntos (por ejemplo, para videos maestros)." },
];

const consentFrames = syntheticSign("consentimiento-lsm", { frames: 150 });

export function Consent() {
  const { db } = useAppState();
  const me = useMe();
  const source = useSource();
  const current = db.consents.find((c) => c.profileId === me.id && c.revokedAt === null);
  const past = db.consents.filter((c) => c.profileId === me.id && c.revokedAt !== null);
  const [scopes, setScopes] = useState<ConsentScopes>(current?.scopes ?? { entrenamiento: false, publicacion_abierta: false, uso_comercial: false, video: false });
  const [understood, setUnderstood] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  if (!can(me.role, "sample.record")) return <NoAccess what="grabar tomas" />;
  const mySamples = db.samples.filter((s) => s.signerId === me.id && s.consentId === current?.id && s.state !== "retirado").length;

  return (
    <>
      <PageHeader title="Mi consentimiento" description="Antes de grabar decides para qué se pueden usar tus señas. Puedes cambiarlo o revocarlo cuando quieras." />
      {message && <Notice kind={message.kind} className="mb-4">{message.text}</Notice>}
      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <h2 className="text-lg font-bold">En LSM</h2>
          <p className="mb-3 text-slate-600">El autor graba el video del consentimiento en LSM (Historia 1.9). Mientras, se muestra un esqueleto de ejemplo.</p>
          <SkeletonPlayer frames={consentFrames} label="Video del consentimiento en LSM" caption="Consentimiento 1.0-beta" />
        </Card>
        <Card>
          <h2 className="text-lg font-bold">En español</h2>
          {current ? (
            <p className="mt-1 flex flex-wrap items-center gap-2 text-slate-700"><Badge tone="emerald">Vigente</Badge> Firmado el {formatDate(current.signedAt)}, versión {current.textVersion}</p>
          ) : (
            <p className="mt-1"><Badge tone="amber">Sin consentimiento vigente</Badge></p>
          )}
          <fieldset className="mt-4 flex flex-col gap-3">
            <legend className="font-semibold">Alcances</legend>
            {SCOPES.map((s) => (
              <label key={s.key} className="flex gap-3 rounded-xl p-3 ring-1 ring-slate-200 has-checked:bg-teal-50 has-checked:ring-teal-300">
                <input type="checkbox" className="mt-1 size-5" checked={scopes[s.key]} onChange={(e) => setScopes({ ...scopes, [s.key]: e.target.checked })} />
                <span>
                  <span className="font-semibold">{s.title}</span> {s.required && <span className="text-sm text-slate-600">(necesario para grabar)</span>}
                  <span className="block text-slate-700">{s.text}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <label className="mt-4 flex items-center gap-2">
            <input type="checkbox" className="size-5" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
            Vi el video en LSM o leí el texto y entiendo para qué se usan mis señas.
          </label>
          <Button
            className="mt-4"
            disabled={!understood}
            onClick={() => {
              const r = source.signConsent(scopes);
              setMessage(r.ok ? { kind: "success", text: "Consentimiento firmado. Ya puedes grabar." } : { kind: "error", text: r.error });
              setUnderstood(false);
            }}
          >
            {current ? "Firmar con estos cambios" : "Firmar consentimiento"}
          </Button>
          {current && (
            <div className="mt-6 rounded-xl bg-rose-50 p-4 ring-1 ring-rose-200">
              <h3 className="font-semibold text-rose-950">Revocar</h3>
              <p className="text-rose-950">Tus {mySamples} tomas ligadas a este consentimiento pasarán a Retirado y no entrarán a nuevos paquetes.</p>
              {confirmRevoke ? (
                <div className="mt-2 flex gap-2">
                  <Button variant="danger" onClick={() => { const r = source.revokeConsent(current.id); setMessage(r.ok ? { kind: "success", text: `Revocado. ${r.value} tomas pasaron a Retirado.` } : { kind: "error", text: r.error }); setConfirmRevoke(false); }}>Sí, revocar</Button>
                  <Button variant="secondary" onClick={() => setConfirmRevoke(false)}>Cancelar</Button>
                </div>
              ) : (
                <Button variant="secondary" className="mt-2" onClick={() => setConfirmRevoke(true)}>Revocar consentimiento</Button>
              )}
            </div>
          )}
          {past.length > 0 && <p className="mt-4 text-sm text-slate-600">Consentimientos anteriores: {past.length}.</p>}
        </Card>
      </div>
    </>
  );
}
