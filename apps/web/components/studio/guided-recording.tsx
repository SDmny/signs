"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { NoAccess } from "@/components/layout/studio-nav";
import { useBrightness, useCamera, type CameraStatus } from "@/components/camera/use-camera";
import { useLiveDetection } from "@/components/camera/use-live-detection";
import { SkeletonPlayer } from "@/components/skeleton/skeleton-player";
import { PrecheckPanel } from "@/components/studio/precheck-panel";
import { Badge, Button, Card, EmptyState, LinkButton, Notice, PageHeader } from "@/components/ui/primitives";
import { useAppState, useMe, useSource } from "@/lib/data/provider";
import { can } from "@/lib/domain/permissions.ts";
import { MIN_QUALITY } from "@/lib/domain/samples.ts";
import type { QualityMetrics } from "@/lib/domain/types.ts";
import { percent, seconds } from "@/lib/format.ts";
import { framesForEntry } from "@/lib/skeleton/for-entry.ts";
import { NON_MANUAL_LABEL } from "@/lib/domain/non-manual.ts";

/** "armado": espera a que todo esté en verde para empezar la cuenta, sin tocar el teclado. */
type Phase = "preparar" | "armado" | "cuenta" | "grabando" | "extrayendo" | "resultado";

const MIN_BRIGHTNESS = 60;

/** Si a 1280x720 la cámara no llega a los fps mínimos durante este tiempo, se baja a 640x480. */
const SLOW_CAMERA_MS = 3000;

const CAMERA_HELP: Partial<Record<CameraStatus, string>> = {
  denied:
    "El navegador no tiene permiso para usar la cámara. Haz clic en el icono que está junto a la dirección de la página, elige «Permitir» en Cámara y recarga la página.",
  busy: "Otra aplicación está usando la cámara (por ejemplo, una videollamada). Ciérrala y vuelve a intentar.",
  unavailable: "No encontramos una cámara en este equipo. Conecta una y vuelve a intentar.",
};

export function GuidedRecording({ id }: { id: string }) {
  const { db, catalog } = useAppState();
  const me = useMe();
  const source = useSource();
  const entry = db.entries.find((e) => e.id === id);
  const { videoRef, streamRef, status, device, start, stop, downgrade } = useCamera("hd");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const brightness = useBrightness(videoRef, status === "on");
  const [phase, setPhase] = useState<Phase>("preparar");
  const [count, setCount] = useState(3);
  const [elapsed, setElapsed] = useState(0);
  const [progress, setProgress] = useState(0);
  const [quality, setQuality] = useState<QualityMetrics | null>(null);
  const [saved, setSaved] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const startedAt = useRef(0);
  // Al grabar se pausa la detección: los landmarks de la toma se extraen después del video (AD-02).
  const paused = phase === "grabando" || phase === "extrayendo" || phase === "resultado";
  const detection = useLiveDetection({ videoRef, canvasRef, enabled: status === "on", paused });
  const { precheck } = detection;
  const cameraFps = useRef<number | null>(null); // último valor medido antes de la pausa
  const maxMs = entry?.kind === "phrase" ? 8000 : 5000;

  const consent = db.consents.find((c) => c.profileId === me.id && c.revokedAt === null);

  const ready = !!consent && status === "on" && precheck?.ready === true;

  useEffect(() => {
    if (precheck?.cameraFps != null) cameraFps.current = precheck.cameraFps;
  }, [precheck]);

  const slowHd = device?.width === 1280 && precheck?.checks.camera === false;
  useEffect(() => {
    if (!slowHd || phase !== "preparar") return;
    const t = window.setTimeout(() => void downgrade(), SLOW_CAMERA_MS);
    return () => window.clearTimeout(t);
  }, [slowHd, phase, downgrade]);

  // Manos libres: quien graba solo no puede tener las dos manos en cuadro y pulsar el botón a la vez.
  useEffect(() => {
    if (phase !== "armado" || !ready) return;
    const t = window.setTimeout(startCountdown, 500);
    return () => window.clearTimeout(t);
  }, [phase, ready]);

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

  const cameraHelp = CAMERA_HELP[status];

  function startCountdown() {
    setCount(3);
    setPhase("cuenta");
  }

  function turnOff() {
    stop();
    setPhase("preparar");
  }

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
    const camFps = cameraFps.current ?? 30;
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
    setPhase(again ? "armado" : "preparar");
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
            <video
              ref={videoRef}
              muted
              playsInline
              className="w-full -scale-x-100"
              style={{ aspectRatio: device ? `${device.width} / ${device.height}` : "4 / 3" }}
              aria-label="Vista de tu cámara (espejo)"
            />
            <canvas ref={canvasRef} aria-hidden className="pointer-events-none absolute inset-0 size-full -scale-x-100" />
            {status !== "on" && (
              <div className="absolute inset-0 grid place-items-center p-6 text-center text-white">
                <div>
                  {cameraHelp && <p role="alert" className="mx-auto mb-3 max-w-md">{cameraHelp}</p>}
                  <Button onClick={start} disabled={status === "starting"}>{status === "starting" ? "Encendiendo…" : "Encender cámara"}</Button>
                  <p className="mt-2 text-sm text-slate-300">La imagen no sale de tu equipo hasta que guardas una toma, y solo como puntos.</p>
                </div>
              </div>
            )}
            {phase === "armado" && status === "on" && (
              <div className="absolute inset-x-0 top-0 bg-slate-950/70 px-4 py-2 text-center font-semibold text-white" role="status">
                Colócate con el rostro y las dos manos a la vista. La cuenta empieza sola cuando todo esté en verde.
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
              <Notice kind="success">Listo. El video se borró. Todavía no se extraen tus puntos: el esqueleto y la detección de abajo son de ejemplo (Historia 1.4).</Notice>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <SkeletonPlayer frames={framesForEntry(entry, `take${saved.length}`)} label="Esqueleto de ejemplo, no son los puntos de tu toma" compact />
                <dl className="grid grid-cols-[1fr_auto] content-start gap-x-4 gap-y-2">
                  <dt>Duración</dt>
                  <dd className="tabular-nums">{seconds(quality.durationMs)}</dd>
                  <dt>Cuadros por segundo</dt>
                  <dd className="tabular-nums">{Math.round(quality.fps)}</dd>
                  <dt>Mano dominante detectada</dt>
                  <dd className="tabular-nums">{percent(dominantCoverage)}</dd>
                  <dt>Rostro detectado</dt>
                  <dd className="tabular-nums">{percent(quality.face)}</dd>
                  <dd className="col-span-2 text-sm text-slate-600">La detección es de ejemplo; la duración y los fps son reales.</dd>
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
              {phase === "grabando" && <Button variant="danger" onClick={finishRecording}>Detener</Button>}
              {phase === "armado" && <Button variant="secondary" onClick={() => setPhase("preparar")}>Cancelar</Button>}
              {(phase === "preparar" || phase === "cuenta") && !cameraHelp && (
                <>
                  <Button disabled={!ready || phase !== "preparar"} onClick={startCountdown}>Grabar toma</Button>
                  <Button variant="secondary" disabled={!consent || status !== "on" || phase !== "preparar"} onClick={() => setPhase("armado")}>
                    Grabar con manos libres
                  </Button>
                </>
              )}
              {status === "on" && phase === "preparar" && <Button variant="ghost" onClick={turnOff}>Apagar cámara</Button>}
              {!ready && phase === "preparar" && !cameraHelp && (
                <p className="basis-full text-slate-700">
                  «Grabar toma» se activa con todo en verde. Con «manos libres», la cuenta empieza sola cuando te colocas.
                </p>
              )}
            </div>
          )}
        </Card>

        <div className="flex flex-col gap-6">
          <PrecheckPanel
            camera={status}
            device={device}
            detection={detection.status}
            precheck={precheck}
            paused={paused}
            lowLight={brightness !== null && brightness < MIN_BRIGHTNESS}
            hasConsent={!!consent}
          />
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
