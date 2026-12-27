"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { TakePlayer } from "@/components/skeleton/take-player";
import { MasterVideo } from "@/components/studio/master-video";
import { Button, Card, EmptyState, LinkButton, Notice, PageHeader, SampleNote } from "@/components/ui/primitives";
import { ProvenanceBadge, StateBadge } from "@/components/ui/state-badge";
import { useAppState, useMe, useSource } from "@/lib/data/provider";
import { can } from "@/lib/domain/permissions.ts";
import { isFingerspelling } from "@/lib/capture/take-meta.ts";
import { canTrim, qualityProblems, qualityWarnings, STATE_HELP, trimOf, type Result } from "@/lib/domain/samples.ts";
import { percent, seconds } from "@/lib/format.ts";
import { reviewsOf } from "@/lib/studio/selectors.ts";
import { RecordingGate } from "./recording-gate";
import { ReviewList } from "./review-list";
import { SampleHistory } from "./sample-history";
import { TrimPanel, type Range } from "./trim-panel";

/** Cada toma empieza de cero: al pasar de la original a su recorte no se arrastran mensajes ni el tramo elegido. */
export function SampleDetail({ id }: { id: string }) {
  return <Detail key={id} id={id} />;
}

function Detail({ id }: { id: string }) {
  const { db, recording } = useAppState();
  const me = useMe();
  const source = useSource();
  const router = useRouter();
  const sample = db.samples.find((s) => s.id === id);
  const [range, setRange] = useState<Range>([0, 1]);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const [busy, setBusy] = useState(false);

  if (recording.status !== "ready") return <RecordingGate status={recording} />;
  if (!sample) return <EmptyState title="Esa toma ya no existe"><Link href="/studio/tomas" className="text-teal-800 underline">Volver a mis tomas</Link></EmptyState>;
  if (sample.signerId !== me.id && !can(me.role, "sample.view_others")) return <EmptyState title="Solo ves tus propias tomas" />;

  const entry = db.entries.find((e) => e.id === sample.entryId);
  const signer = db.profiles.find((p) => p.id === sample.signerId);
  const mine = sample.signerId === me.id;
  const draft = sample.state === "borrador";
  const problems = [...qualityProblems(sample, signer?.dominantHand ?? "derecha"), ...qualityWarnings(sample.quality)];
  const variant = db.variants.find((v) => v.id === sample.variantId);
  const trimmed = trimOf(db.samples, sample.id);
  const original = db.samples.find((s) => s.id === sample.derivedFrom);

  const act = async (fn: () => Result<unknown> | Promise<Result<unknown>>, success: string) => {
    setBusy(true);
    const r = await fn();
    setBusy(false);
    setMessage(r.ok ? { kind: "success", text: success } : { kind: "error", text: r.error });
  };

  return (
    <>
      <nav aria-label="Ruta" className="mb-2 text-sm text-slate-600">
        <Link href="/studio/tomas" className="underline">Mis tomas</Link> / {sample.id}
      </nav>
      <PageHeader
        title={entry?.spanish ?? sample.entryId}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono">{entry?.gloss}</span>
            <StateBadge state={sample.state} />
            <ProvenanceBadge provenance={sample.provenance} />
            {!sample.file && <SampleNote />}
          </span>
        }
      />
      <p className="-mt-3 mb-5 text-slate-700">{STATE_HELP[sample.state]}</p>
      {original && (
        <Notice kind="info" className="mb-4">
          Este es un recorte de <Link href={`/studio/tomas/${original.id}`} className="underline">otra toma</Link>, que sigue igual.
          {mine && original.state === "validado_autor" && " Si el recorte queda bien, retira la original para no publicar la misma seña dos veces."}
        </Notice>
      )}
      {trimmed && (
        <Notice kind="info" className="mb-4">
          Esta toma ya tiene un <Link href={`/studio/tomas/${trimmed.id}`} className="underline">recorte</Link>.
          {mine && draft && " «Enviar borradores» manda solo el recorte."}
        </Notice>
      )}
      {message && <Notice kind={message.kind} className="mb-4">{message.text}</Notice>}
      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <h2 className="mb-3 text-lg font-bold">Tu toma</h2>
          {entry && <TakePlayer sample={sample} entry={entry} label="Reproducción del esqueleto de la toma" range={range} />}
          {mine && canTrim(sample) && <TrimPanel sample={sample} range={range} onRange={setRange} />}
        </Card>
        <div className="flex flex-col gap-6">
          {entry && <MasterVideo entry={entry} path={variant?.masterVideo ?? null} canEdit={false} />}
          <Card>
            <h2 className="text-lg font-bold">Calidad</h2>
            <dl className="mt-3 grid grid-cols-2 gap-3">
              {[
                ["Duración", seconds(sample.quality.durationMs)],
                ["Cuadros por segundo", Math.floor(sample.quality.fps)],
                ["Mano derecha", percent(sample.quality.rightHand)],
                ["Mano izquierda", percent(sample.quality.leftHand)],
                ["Rostro", percent(sample.quality.face)],
                ["Tamaño", `${sample.quality.sizeKb} KB`],
              ].map(([k, v]) => (
                <div key={k} className="rounded-lg bg-slate-50 px-3 py-2">
                  <dt className="text-sm text-slate-600">{k}</dt>
                  <dd className="text-lg font-bold tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
            {problems.length > 0 && <Notice kind="warn" className="mt-3">{problems.join(" ")}</Notice>}
            <p className="mt-3 break-all font-mono text-xs text-slate-500">sha256 {sample.sha256}</p>
            {sample.unregistered && <Notice kind="warn" className="mt-3">Guardada solo en este equipo. Se registra en la base al enviarla.</Notice>}
            {mine && draft && (
              <div className="mt-4 flex flex-wrap gap-2">
                <Button disabled={busy} onClick={() => void act(() => source.submitSample(sample.id), sample.provenance === "beta" ? "La validaste como autor." : "Enviada a revisión.")}>
                  {busy ? "Enviando…" : sample.provenance === "beta" ? "Validar como autor" : "Enviar a revisión"}
                </Button>
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={async () => {
                    const r = await source.discardSample(sample.id);
                    if (r.ok) router.push("/studio/tomas");
                    else setMessage({ kind: "error", text: r.error });
                  }}
                >
                  Descartar
                </Button>
              </div>
            )}
            {mine && sample.state === "validado_autor" && <RetireButton busy={busy} onRetire={() => void act(() => source.retireSample(sample.id), "La retiraste. No entrará a los próximos paquetes.")} />}
            {mine && entry && !isFingerspelling(entry) && <LinkButton variant="ghost" href={`/studio/grabar/${entry.id}`} className="mt-2">Grabar otra vez</LinkButton>}
          </Card>
          <Card>
            <h2 className="mb-3 text-lg font-bold">Revisiones</h2>
            <ReviewList reviews={reviewsOf(db, sample.id)} />
          </Card>
          <SampleHistory sample={sample} signerName={signer?.displayName} />
        </div>
      </div>
    </>
  );
}

/** Retirar borra el archivo y no se deshace: pide confirmar. */
function RetireButton({ busy, onRetire }: { busy: boolean; onRetire: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <Button variant="secondary" className="mt-4" onClick={() => setAsking(true)}>Retirar toma</Button>;
  return (
    <Notice kind="warn" className="mt-4">
      <p>Se borra su archivo y no se puede deshacer. Si ya está en un paquete publicado, ese paquete no cambia.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button disabled={busy} onClick={onRetire}>{busy ? "Retirando…" : "Sí, retirar"}</Button>
        <Button variant="ghost" disabled={busy} onClick={() => setAsking(false)}>Cancelar</Button>
      </div>
    </Notice>
  );
}
