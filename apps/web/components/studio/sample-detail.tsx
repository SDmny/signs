"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { TakePlayer } from "@/components/skeleton/take-player";
import { MasterVideo } from "@/components/studio/master-video";
import { Button, Card, EmptyState, Notice, PageHeader, SampleNote } from "@/components/ui/primitives";
import { ProvenanceBadge, StateBadge } from "@/components/ui/state-badge";
import { useAppState, useMe, useSource } from "@/lib/data/provider";
import { can } from "@/lib/domain/permissions.ts";
import { qualityProblems, qualityWarnings, STATE_HELP, type Result } from "@/lib/domain/samples.ts";
import { formatDate, percent, seconds } from "@/lib/format.ts";
import { reviewsOf } from "@/lib/studio/selectors.ts";
import { RecordingGate } from "./recording-gate";
import { ReviewList } from "./review-list";

export function SampleDetail({ id }: { id: string }) {
  const { db, recording } = useAppState();
  const me = useMe();
  const source = useSource();
  const router = useRouter();
  const sample = db.samples.find((s) => s.id === id);
  const [range, setRange] = useState<[number, number]>([0, 1]);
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
  const history = db.audit.filter((a) => a.entity === sample.id);
  const total = sample.quality.durationMs;
  const startMs = Math.round(range[0] * total);
  const endMs = Math.round(range[1] * total);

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
      {message && <Notice kind={message.kind} className="mb-4">{message.text}</Notice>}
      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <h2 className="mb-3 text-lg font-bold">Tu toma</h2>
          {entry && <TakePlayer sample={sample} entry={entry} label="Reproducción del esqueleto de la toma" range={range} />}
          {mine && draft && !sample.file && (
            <fieldset className="mt-4 rounded-xl bg-slate-50 p-4">
              <legend className="px-1 font-semibold">Recortar</legend>
              <p className="text-sm text-slate-600">Quita los momentos antes y después de la seña. La toma recortada se guarda como archivo nuevo.</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-semibold">
                  Inicio: {seconds(startMs)}
                  <input type="range" min={0} max={0.9} step={0.01} value={range[0]} onChange={(e) => setRange([Math.min(Number(e.target.value), range[1] - 0.1), range[1]])} className="mt-1 w-full accent-teal-700" />
                </label>
                <label className="text-sm font-semibold">
                  Fin: {seconds(endMs)}
                  <input type="range" min={0.1} max={1} step={0.01} value={range[1]} onChange={(e) => setRange([range[0], Math.max(Number(e.target.value), range[0] + 0.1)])} className="mt-1 w-full accent-teal-700" />
                </label>
              </div>
              <Button
                variant="secondary"
                className="mt-3"
                disabled={range[0] === 0 && range[1] === 1}
                onClick={() => {
                  void act(() => source.trimSample(sample.id, startMs, endMs), `Recortada a ${seconds(endMs - startMs)}.`);
                  setRange([0, 1]);
                }}
              >
                Aplicar recorte
              </Button>
            </fieldset>
          )}
        </Card>
        <div className="flex flex-col gap-6">
          {entry && sample.file && <MasterVideo entry={entry} path={variant?.masterVideo ?? null} canEdit={false} />}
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
            {sample.trim && <p className="mt-1 text-sm text-slate-600">Recortada de {seconds(sample.trim.startMs)} a {seconds(sample.trim.endMs)}.</p>}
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
          </Card>
          <Card>
            <h2 className="mb-3 text-lg font-bold">Revisiones</h2>
            <ReviewList reviews={reviewsOf(db, sample.id)} />
          </Card>
          <Card>
            <h2 className="mb-3 text-lg font-bold">Historial</h2>
            <ol className="flex flex-col gap-2">
              <li className="text-slate-700"><span className="text-sm text-slate-500">{formatDate(sample.createdAt)}</span> · Grabada por {signer?.displayName}</li>
              {history.map((h) => (
                <li key={h.id} className="text-slate-700">
                  <span className="text-sm text-slate-500">{formatDate(h.at)}</span> · {h.detail}
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </>
  );
}
