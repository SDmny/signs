"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { TakePlayer } from "@/components/skeleton/take-player";
import { Button, Card, Notice, ProgressBar } from "@/components/ui/primitives";
import { StateBadge } from "@/components/ui/state-badge";
import { getTakeQueue, type TakeJob } from "@/lib/capture/pipeline.ts";
import type { ExtractionQueue, Job } from "@/lib/capture/queue.ts";
import { useAppState, useSource } from "@/lib/data/provider";
import { qualityProblems, qualityWarnings } from "@/lib/domain/samples.ts";
import type { Sample } from "@/lib/domain/types.ts";
import { percent, seconds } from "@/lib/format.ts";

const NO_JOBS: readonly Job<TakeJob>[] = [];
const isPending = (j: Job<TakeJob>) => j.status === "espera" || j.status === "extrayendo";

/** Tomas grabadas desde que se abrió la app. Avisa antes de cerrar la pestaña si falta extraer alguna. */
export function useTakeQueue(): { queue: ExtractionQueue<TakeJob>; jobs: readonly Job<TakeJob>[]; pending: number } {
  const queue = getTakeQueue(useSource());
  const jobs = useSyncExternalStore(queue.subscribe, queue.getJobs, () => NO_JOBS);
  const pending = jobs.filter(isPending).length;
  useEffect(() => {
    if (pending === 0) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault(); // el video solo vive en memoria: se perdería
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pending]);
  return { queue, jobs, pending };
}

/** Renglón para otras pantallas: la extracción sigue aunque se salga de la grabación. */
export function ExtractionStatus() {
  const { pending } = useTakeQueue();
  if (pending === 0) return null;
  return <Notice kind="info" className="mb-4">Extrayendo los puntos de {pending === 1 ? "1 toma" : `${pending} tomas`}. No cierres esta pestaña; aparecerán aquí al terminar.</Notice>;
}

export function TakeQueue({ holding }: { holding: boolean }) {
  const { queue, jobs, pending } = useTakeQueue();
  const { db } = useAppState();
  if (jobs.length === 0) return null;
  const newest = jobs.findLast((j) => j.status === "lista" && db.samples.some((s) => s.id === j.id));

  return (
    <Card className="mt-6">
      <h2 className="text-lg font-bold">Tomas de esta visita</h2>
      <p className="text-slate-700">
        {pending > 0
          ? `${pending === 1 ? "Falta 1 toma" : `Faltan ${pending} tomas`} por extraer. Puedes grabar otra mientras tanto; no cierres esta pestaña.`
          : "Cada toma ya quedó guardada como borrador en este equipo y su video se borró."}
      </p>
      <ol className="mt-3 flex flex-col gap-4" aria-label="Tomas grabadas">
        {[...jobs].reverse().map((job) => {
          const sample = db.samples.find((s) => s.id === job.id);
          return (
            <li key={job.id} data-job={job.status} className="border-t border-slate-100 pt-4">
              <p className="font-semibold">{job.label}</p>
              {isPending(job) && <Pending job={job} holding={holding} />}
              {job.status === "error" && (
                <Notice kind="error" className="mt-2">
                  <p>{job.error}</p>
                  <Button variant="secondary" className="mt-2" onClick={() => queue.remove(job.id)}>Quitar de la lista</Button>
                </Notice>
              )}
              {job.status === "lista" && (sample ? <Finished sample={sample} expanded={job === newest} /> : <p className="text-slate-600">Descartada.</p>)}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

function Pending({ job, holding }: { job: Job<TakeJob>; holding: boolean }) {
  const text = job.status === "espera" ? "En espera" : holding ? "En pausa mientras grabas" : `Extrayendo puntos, ${percent(job.progress)}`;
  return (
    <div className="mt-2">
      <p className="mb-1 text-sm tabular-nums text-slate-700">{text}</p>
      <ProgressBar value={job.progress} label={`Avance de ${job.label}`} />
    </div>
  );
}

function Finished({ sample, expanded }: { sample: Sample; expanded: boolean }) {
  const { db } = useAppState();
  const source = useSource();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const entry = db.entries.find((e) => e.id === sample.entryId);
  const signer = db.profiles.find((p) => p.id === sample.signerId);
  const problems = qualityProblems(sample, signer?.dominantHand ?? "derecha");
  const warnings = qualityWarnings(sample.quality);
  const { quality } = sample;

  const act = async (action: () => ReturnType<typeof source.submitSample> | ReturnType<typeof source.discardSample>) => {
    setBusy(true);
    const r = await action();
    setBusy(false);
    setError(r.ok ? null : r.error);
  };

  return (
    <div className="mt-2">
      <div className={expanded ? "grid gap-4 md:grid-cols-2" : ""}>
        {expanded && entry && <TakePlayer sample={sample} entry={entry} label="Esqueleto con los puntos de tu toma" compact />}
        <dl className="grid grid-cols-[1fr_auto] content-start gap-x-4 gap-y-1">
          <dt>Duración</dt>
          <dd className="tabular-nums">{seconds(quality.durationMs)}</dd>
          <dt>Cuadros por segundo</dt>
          <dd className="tabular-nums">{Math.floor(quality.fps)}</dd>
          <dt>Mano derecha detectada</dt>
          <dd className="tabular-nums">{percent(quality.rightHand)}</dd>
          <dt>Mano izquierda detectada</dt>
          <dd className="tabular-nums">{percent(quality.leftHand)}</dd>
          <dt>Rostro detectado</dt>
          <dd className="tabular-nums">{percent(quality.face)}</dd>
          <dt>Tamaño del archivo</dt>
          <dd className="tabular-nums">{quality.sizeKb} KB</dd>
          <dd className="col-span-2 text-sm text-slate-600">Las manos se cuentan solo mientras señas.</dd>
        </dl>
      </div>
      {problems.length > 0 && <Notice kind="warn" className="mt-3">{problems.join(" ")} Así no podrá enviarse: descártala y repítela.</Notice>}
      {warnings.map((w) => <Notice key={w} kind="warn" className="mt-3">{w}</Notice>)}
      {sample.unregistered && <Notice kind="warn" className="mt-3">No hubo conexión con la base. La toma está guardada en este equipo y se registra al enviarla.</Notice>}
      {error && <Notice kind="error" className="mt-3">{error}</Notice>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {sample.state === "borrador" ? (
          <>
            <Button disabled={busy || problems.length > 0} onClick={() => void act(() => source.submitSample(sample.id))}>
              {busy ? "Un momento…" : sample.provenance === "beta" ? "Validar como autor" : "Enviar a revisión"}
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => void act(() => source.discardSample(sample.id))}>Descartar</Button>
          </>
        ) : (
          <StateBadge state={sample.state} />
        )}
        <Link href={`/studio/tomas/${sample.id}`} className="text-teal-800 underline">Ver toma</Link>
      </div>
    </div>
  );
}
