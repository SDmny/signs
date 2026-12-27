"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { NoAccess } from "@/components/layout/studio-nav";
import { useBrightness, useCamera } from "@/components/camera/use-camera";
import { SkeletonPlayer } from "@/components/skeleton/skeleton-player";
import { Badge, Button, Card, EmptyState, LinkButton, Notice, PageHeader } from "@/components/ui/primitives";
import { useAppState, useMe, useSource } from "@/lib/data/provider";
import { can } from "@/lib/domain/permissions.ts";
import { MIN_QUALITY } from "@/lib/domain/samples.ts";
import type { QualityMetrics } from "@/lib/domain/types.ts";
import { percent, seconds } from "@/lib/format.ts";
import { framesForEntry } from "@/lib/skeleton/for-entry.ts";
import { NON_MANUAL_LABEL } from "@/lib/domain/non-manual.ts";

type Phase = "preparar" | "cuenta" | "grabando" | "extrayendo" | "resultado";

const MIN_BRIGHTNESS = 60;

interface Check {
  label: string;
  ok: boolean;
  detail: string;
}

export function GuidedRecording({ id }: { id: string }) {
  const { db, catalog } = useAppState();
  const me = useMe();
  const source = useSource();
  const entry = db.entries.find((e) => e.id === id);
  const { videoRef, streamRef, status, fps, start, stop } = useCamera();
  const brightness = useBrightness(videoRef, status === "on");
  const [framing, setFraming] = useState(false);
  const [phase, setPhase] = useState<Phase>("preparar");
  const [count, setCount] = useState(3);
  const [elapsed, setElapsed] = useState(0);
  const [progress, setProgress] = useState(0);
  const [quality, setQuality] = useState<QualityMetrics | null>(null);
  const [saved, setSaved] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const startedAt = useRef(0);
  const maxMs = entry?.kind === "phrase" ? 8000 : 5000;

  const consent = db.consents.find((c) => c.profileId === me.id && c.revokedAt === null);

  // Cuenta regresiva 3, 2, 1 antes de grabar (da tiempo de volver a la pose neutra).
  useEffect(() => {
    if (phase !== "cuenta") return;
    if (count === 0) {
      beginRecording();
      return;
    }
    const t = window.setTimeout(() => setCount((c) => c - 1), 800);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- beginRecording solo depende de refs
  }, [phase, count]);

  useEffect(() => {
    if (phase !== "grabando") return;
    const t = window.setInterval(() => {
      const ms = performance.now() - startedAt.current;
      setElapsed(ms);
      if (ms >= maxMs) finishRecording();
    }, 100);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- finishRecording solo depende de refs
  }, [phase, maxMs]);

  // Extracción posterior (AD-02): en la app real Holistic recorre el video cuadro por cuadro.
  useEffect(() => {
    if (phase !== "extrayendo") return;
    const t = window.setInterval(() => {
      setProgress((p) => {
        if (p >= 1) {
          window.clearInterval(t);
          setPhase("resultado");
          return 1;
        }
        return p + 0.08;
      });
    }, 90);
    return () => window.clearInterval(t);
  }, [phase]);

  if (catalog.status === "loading") return <p role="status" className="p-6 text-slate-600">Cargando…</p>;
  if (!entry) return <EmptyState title="No encontramos esa entrada" />;
  if (!can(me.role, "sample.record")) return <NoAccess what="grabar tomas" />;

  const checks: Check[] = [
    { label: "Consentimiento vigente", ok: !!consent, detail: consent ? `Versión ${consent.textVersion}` : "Fírmalo antes de grabar" },
    { label: "Cámara encendida", ok: status === "on", detail: status === "on" ? `${fps ? Math.round(fps) : "?"} fps a 640×480` : "Enciéndela abajo" },
    {
      label: "Luz suficiente",
      ok: brightness !== null && brightness >= MIN_BRIGHTNESS,
      detail: brightness === null ? "Midiendo…" : brightness < MIN_BRIGHTNESS ? "Hay poca luz; ilumina tu rostro de frente" : "Bien",
    },
    {
      label: "Rostro y manos dentro del cuadro",
      ok: framing,
      detail: "Confírmalo tú; con MediaPipe se detectará solo (Historia 1.3)",
    },
  ];
  const ready = checks.every((c) => c.ok);

  function beginRecording() {
    const stream = streamRef.current;
    if (stream && typeof MediaRecorder !== "undefined") {
      const recorder = new MediaRecorder(stream);
      recorder.start();
      recorderRef.current = recorder;
    }
    startedAt.current = performance.now();
    setElapsed(0);
    setPhase("grabando");
  }

  function finishRecording() {
    const durationMs = Math.round(performance.now() - startedAt.current);
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      // El video solo vive en memoria mientras se extraen los puntos; luego se descarta.
      recorder.ondataavailable = () => undefined;
      recorder.stop();
    }
    recorderRef.current = null;
    const camFps = fps ?? 30;
    setQuality({
      fps: camFps,
      leftHand: 0.86 + Math.random() * 0.12,
      rightHand: 0.92 + Math.random() * 0.08,
      face: 0.97 + Math.random() * 0.03,
      durationMs,
      sizeKb: Math.round(durationMs * 0.03),
    });
    setProgress(0);
    setPhase("extrayendo");
  }

  function save(again: boolean) {
    if (!quality || !entry) return;
    const result = source.addSample({ entryId: entry.id, quality });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setSaved((s) => [...s, result.value.id]);
    setError(null);
    setPhase("preparar");
    if (again) {
      setCount(3);
      setPhase("cuenta");
    }
  }

  const dominantCoverage = quality ? (me.dominantHand === "derecha" ? quality.rightHand : quality.leftHand) : 0;

  return (
    <>
      <nav aria-label="Ruta" className="mb-2 text-sm text-slate-600">
        <Link href="/studio" className="underline">Catálogo</Link> / <Link href={`/studio/frases/${id}`} className="underline">{entry.spanish}</Link> / Grabar
      </nav>
      <PageHeader
        title={`Grabar: ${entry.spanish}`}
        description="Mira el video maestro, revisa que todo esté en verde y graba. Se guarda el video solo mientras se extraen los puntos; después se borra."
        actions={saved.length > 0 && <LinkButton href="/studio/tomas" variant="secondary">Ver mis tomas ({saved.length} nuevas)</LinkButton>}
      />
      <div className="grid gap-6 xl:grid-cols-[3fr_2fr]">
        <Card>
          <div className="relative overflow-hidden rounded-xl bg-slate-900">
            <video ref={videoRef} muted playsInline className="aspect-[4/3] w-full -scale-x-100 object-cover" aria-label="Vista de tu cámara (espejo)" />
            {status !== "on" && (
              <div className="absolute inset-0 grid place-items-center p-6 text-center text-white">
                <div>
                  {status === "denied" && <p className="mb-3">El navegador no dio permiso de cámara. Actívalo en el candado de la barra de direcciones.</p>}
                  {status === "unavailable" && <p className="mb-3">No encontramos una cámara en este equipo.</p>}
                  <Button onClick={start} disabled={status === "starting"}>{status === "starting" ? "Encendiendo…" : "Encender cámara"}</Button>
                  <p className="mt-2 text-sm text-slate-300">La imagen no sale de tu equipo hasta que guardas una toma, y solo como puntos.</p>
                </div>
              </div>
            )}
            {phase === "cuenta" && (
              <div className="absolute inset-0 grid place-items-center bg-slate-950/40" aria-live="assertive">
                <span className="text-8xl font-bold text-white">{count || "¡Ya!"}</span>
              </div>
            )}
            {phase === "grabando" && (
              <div className="absolute left-3 top-3 flex items-center gap-2 rounded-full bg-rose-700 px-3 py-1 font-bold text-white" aria-live="polite">
                <span className="size-3 animate-pulse rounded-full bg-white" /> Grabando {seconds(elapsed)} / {seconds(maxMs)}
              </div>
            )}
            {phase === "extrayendo" && (
              <div className="absolute inset-0 grid place-items-center bg-slate-950/70 p-6 text-white" aria-live="polite">
                <div className="w-2/3 text-center">
                  <p className="text-lg font-semibold">Extrayendo puntos cuadro por cuadro…</p>
                  <div className="mt-3 h-3 overflow-hidden rounded-full bg-white/20">
                    <div className="h-full bg-teal-400" style={{ width: `${Math.round(Math.min(progress, 1) * 100)}%` }} />
                  </div>
                  <p className="mt-2 text-sm text-slate-300">Cuerpo, manos, rostro y expresiones (Holistic con blendshapes)</p>
                </div>
              </div>
            )}
          </div>

          {phase === "resultado" && quality ? (
            <div className="mt-4">
              <Notice kind="success">Listo. El video se borró; quedan solo los puntos ({quality.sizeKb} KB).</Notice>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <SkeletonPlayer frames={framesForEntry(entry, `take${saved.length}`)} label="Puntos extraídos de tu toma" compact />
                <dl className="grid grid-cols-[1fr_auto] content-start gap-x-4 gap-y-2">
                  <dt>Duración</dt>
                  <dd className="tabular-nums">{seconds(quality.durationMs)}</dd>
                  <dt>Cuadros por segundo</dt>
                  <dd className="tabular-nums">{Math.round(quality.fps)}</dd>
                  <dt>Mano dominante detectada</dt>
                  <dd className="tabular-nums">{percent(dominantCoverage)}</dd>
                  <dt>Rostro detectado</dt>
                  <dd className="tabular-nums">{percent(quality.face)}</dd>
                  <dd className="col-span-2 text-sm text-slate-600">Detección de ejemplo hasta conectar MediaPipe; duración y fps son reales.</dd>
                </dl>
              </div>
              {quality.fps < MIN_QUALITY.fps && <Notice kind="warn" className="mt-3">La cámara dio menos de {MIN_QUALITY.fps} fps; esta toma no podrá enviarse.</Notice>}
              {error && <Notice kind="error" className="mt-3">{error}</Notice>}
              <div className="mt-4 flex flex-wrap gap-2">
                <Button onClick={() => save(true)}>Guardar y grabar otra</Button>
                <Button variant="secondary" onClick={() => save(false)}>Guardar como borrador</Button>
                <Button variant="ghost" onClick={() => setPhase("preparar")}>Descartar y repetir</Button>
              </div>
            </div>
          ) : (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {phase === "grabando" ? (
                <Button variant="danger" onClick={finishRecording}>Detener</Button>
              ) : (
                <Button
                  disabled={!ready || phase !== "preparar"}
                  onClick={() => {
                    setCount(3);
                    setPhase("cuenta");
                  }}
                >
                  Grabar toma
                </Button>
              )}
              {!ready && phase === "preparar" && <span className="text-slate-700">Todo debe estar en verde para grabar.</span>}
              {status === "on" && phase === "preparar" && <Button variant="ghost" onClick={stop}>Apagar cámara</Button>}
            </div>
          )}
        </Card>

        <div className="flex flex-col gap-6">
          <Card>
            <h2 className="text-lg font-bold">Video maestro</h2>
            <p className="font-mono text-slate-700">{entry.gloss}</p>
            <div className="mt-1 flex flex-wrap gap-1">
              {entry.nonManual.map((n) => (
                <Badge key={n} tone="violet">{NON_MANUAL_LABEL[n]}</Badge>
              ))}
            </div>
            <div className="mt-3">
              <SkeletonPlayer frames={framesForEntry(entry)} label={`Video maestro de ${entry.spanish}`} caption={entry.spanish} />
            </div>
          </Card>
          <Card>
            <h2 className="text-lg font-bold">Verificación previa</h2>
            <ul className="mt-3 flex flex-col gap-2">
              {checks.map((c) => (
                <li key={c.label} className="flex items-start gap-3">
                  <span aria-hidden className={`mt-1 size-3.5 shrink-0 rounded-full ${c.ok ? "bg-emerald-500" : "bg-rose-500"}`} />
                  <span>
                    <span className="font-semibold">{c.label}</span>
                    <span className="sr-only">{c.ok ? ": correcto" : ": falta"}</span>
                    <span className="block text-sm text-slate-600">{c.detail}</span>
                  </span>
                </li>
              ))}
            </ul>
            <label className="mt-3 flex items-center gap-2">
              <input type="checkbox" className="size-4" checked={framing} onChange={(e) => setFraming(e.target.checked)} />
              Confirmo que mi rostro y mis manos se ven completos
            </label>
            {!consent && (
              <LinkButton href="/studio/consentimiento" variant="secondary" className="mt-3">Firmar consentimiento</LinkButton>
            )}
          </Card>
          <Card>
            <h2 className="text-lg font-bold">Consejos de la sesión</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-700">
              <li>Empieza y termina con las manos abajo (pose neutra).</li>
              <li>Cambia de ropa, luz o distancia entre sesiones: el modelo aprende mejor con variedad.</li>
              <li>Exagera un poco la expresión del rostro: es parte de la gramática.</li>
            </ul>
            <p className="mt-3 text-sm text-slate-600">Tomas guardadas en esta sesión: <strong>{saved.length}</strong></p>
          </Card>
        </div>
      </div>
    </>
  );
}
