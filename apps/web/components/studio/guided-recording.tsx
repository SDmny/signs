"use client";

import { NeutralStop, handsUp, recordCamera, type CameraRecording } from "@signs/capture";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { NoAccess } from "@/components/layout/studio-nav";
import { useBrightness, useCamera, type CameraStatus } from "@/components/camera/use-camera";
import { useLiveDetection } from "@/components/camera/use-live-detection";
import { MasterVideo } from "@/components/studio/master-video";
import { PrecheckPanel } from "@/components/studio/precheck-panel";
import { Badge, Button, Card, EmptyState, LinkButton, Notice, PageHeader } from "@/components/ui/primitives";
import { isFingerspelling } from "@/lib/capture/take-meta.ts";
import { useAppState, useMe } from "@/lib/data/provider";
import { NON_MANUAL_LABEL } from "@/lib/domain/non-manual.ts";
import { can } from "@/lib/domain/permissions.ts";
import { consentIsValid } from "@/lib/domain/samples.ts";
import type { Entry } from "@/lib/domain/types.ts";
import { seconds } from "@/lib/format.ts";
import { RecordingGate } from "./recording-gate";
import { SessionCard } from "./session-card";
import { TakeQueue, useTakeQueue } from "./take-queue";
import { useRecordingSession } from "./use-recording-session";

/** "armado": espera a que todo esté en verde para empezar la cuenta, sin tocar el teclado. */
type Phase = "preparar" | "armado" | "cuenta" | "grabando" | "fin";

const MIN_BRIGHTNESS = 60;
const MAX_TAKE_MS = 6000;
/** Cuánto se queda en pantalla la señal de fin. */
const END_SIGNAL_MS = 1200;

/** Si a 1280x720 la cámara no llega a los fps mínimos durante este tiempo, se baja a 640x480. */
const SLOW_CAMERA_MS = 3000;

const CAMERA_HELP: Partial<Record<CameraStatus, string>> = {
  denied:
    "El navegador no tiene permiso para usar la cámara. Haz clic en el icono que está junto a la dirección de la página, elige «Permitir» en Cámara y recarga la página.",
  busy: "Otra aplicación está usando la cámara (por ejemplo, una videollamada). Ciérrala y vuelve a intentar.",
  unavailable: "No encontramos una cámara en este equipo. Conecta una y vuelve a intentar.",
};

export function GuidedRecording({ id }: { id: string }) {
  const { db, recording } = useAppState();
  const me = useMe();
  const entry = db.entries.find((e) => e.id === id);

  if (!entry) return <EmptyState title="No encontramos esa entrada" />;
  if (!can(me.role, "sample.record")) return <NoAccess what="grabar tomas" />;
  if (recording.status !== "ready") return <RecordingGate status={recording} />;
  if (isFingerspelling(entry)) {
    return (
      <EmptyState title="Las letras y los números se graban en otra pantalla">
        <p>Se graban en ráfagas y solo con la mano dominante. Esa pantalla llega con la Historia 1.12. Por ahora graba <Link href="/studio" className="text-teal-800 underline">frases y señas sueltas</Link>.</p>
      </EmptyState>
    );
  }
  return <Recorder key={id} entry={entry} signerId={recording.signerId} />;
}

function Recorder({ entry, signerId }: { entry: Entry; signerId: string }) {
  const { db } = useAppState();
  const me = useMe();
  const { queue, jobs, pending } = useTakeQueue();
  const { videoRef, streamRef, status, device, start, stop, downgrade } = useCamera("hd");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const brightness = useBrightness(videoRef, status === "on");
  const [phase, setPhase] = useState<Phase>("preparar");
  const [count, setCount] = useState(3);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const takeRef = useRef<{ recording: CameraRecording; startedAt: number; capturedAt: string; neutral: NeutralStop } | null>(null);

  const calibrating = useRecordingSession(signerId);
  const { session } = calibrating;
  const aspect = device ? device.width / device.height : 4 / 3;
  const recording = phase === "grabando";
  const detection = useLiveDetection({
    videoRef,
    canvasRef,
    enabled: status === "on",
    recording,
    onFrame: (frame, at) => calibrating.onFrame(frame, at, aspect),
    onPose: (pose, at) => {
      if (takeRef.current?.neutral.push(at, handsUp(pose, aspect))) void finishRecording();
    },
  });
  const { precheck } = detection;

  const variant = db.variants.find((v) => v.entryId === entry.id);
  const consent = db.consents.find((c) => c.profileId === me.id && consentIsValid(c));
  const ready = !!consent && !!session && status === "on" && precheck?.ready === true;
  const holding = phase === "armado" || phase === "cuenta" || phase === "grabando";

  // Mientras se graba, el equipo es para la cámara: la extracción espera.
  useEffect(() => {
    queue.hold(holding);
    return () => queue.hold(false);
  }, [queue, holding]);

  // Con la extracción en marcha el equipo va lento por eso, no por la cámara.
  const slowHd = device?.width === 1280 && precheck?.checks.camera === false && pending === 0;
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

  // Cuenta regresiva de 3 s antes de grabar (da tiempo de bajar las manos).
  useEffect(() => {
    if (phase !== "cuenta") return;
    const t = window.setTimeout(() => (count > 1 ? setCount(count - 1) : beginRecording()), 1000);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- beginRecording solo depende de refs
  }, [phase, count]);

  useEffect(() => {
    if (phase !== "grabando") return;
    const t = window.setInterval(() => {
      const ms = performance.now() - (takeRef.current?.startedAt ?? performance.now());
      setElapsed(ms);
      if (ms >= MAX_TAKE_MS) void finishRecording();
    }, 100);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- finishRecording lee la toma de una ref
  }, [phase]);

  useEffect(() => {
    if (phase !== "fin") return;
    const t = window.setTimeout(() => setPhase("preparar"), END_SIGNAL_MS);
    return () => window.clearTimeout(t);
  }, [phase]);

  // Al salir de la pantalla a media toma, se descarta.
  useEffect(
    () => () => {
      void takeRef.current?.recording.stop();
      takeRef.current = null;
    },
    [],
  );

  const cameraHelp = CAMERA_HELP[status];

  function startCountdown() {
    setError(null);
    setCount(3);
    setPhase("cuenta");
  }

  function turnOff() {
    calibrating.cancel();
    stop();
    setPhase("preparar");
  }

  function beginRecording() {
    const stream = streamRef.current;
    if (!stream) return setPhase("preparar");
    try {
      takeRef.current = { recording: recordCamera(stream), startedAt: performance.now(), capturedAt: new Date().toISOString(), neutral: new NeutralStop() };
    } catch (err) {
      console.error("MediaRecorder no arrancó", err);
      setError("Este navegador no pudo grabar la cámara. Usa Chrome o Edge actualizado.");
      return setPhase("preparar");
    }
    setElapsed(0);
    setPhase("grabando");
  }

  async function finishRecording() {
    const take = takeRef.current;
    takeRef.current = null; // el botón, el límite de tiempo y las manos abajo pueden llegar casi juntos
    if (!take) return;
    const durationMs = performance.now() - take.startedAt;
    setPhase("fin");
    const blob = await take.recording.stop();
    if (!blob) {
      setError("La cámara se apagó durante la toma y se descartó. Enciéndela y vuelve a grabar.");
      return;
    }
    if (!consent || !session || !variant) return;
    const sampleId = crypto.randomUUID();
    const label = `Toma ${jobs.length + 1}: ${entry.spanish}`;
    queue.add(sampleId, label, {
      video: { blob, durationMs },
      context: { sampleId, entry, variantId: variant.id, signerId, profile: me, consentId: consent.id, session, capturedAt: take.capturedAt },
    });
  }

  return (
    <>
      <nav aria-label="Ruta" className="mb-2 text-sm text-slate-600">
        <Link href="/studio" className="underline">Catálogo</Link> / <Link href={`/studio/frases/${entry.id}`} className="underline">{entry.spanish}</Link> / Grabar
      </nav>
      <PageHeader
        title={`Grabar: ${entry.spanish}`}
        description="Mira el video maestro, revisa que todo esté en verde y graba. El video solo vive en la memoria de tu equipo mientras se extraen los puntos; después se borra."
        actions={<LinkButton href="/studio/tomas" variant="secondary">Mis tomas</LinkButton>}
      />
      <div className="grid gap-6 xl:grid-cols-[3fr_2fr]">
        <div>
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
                    <p className="mt-2 text-sm text-slate-300">La imagen no sale de tu equipo. Al enviar una toma solo se suben sus puntos.</p>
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
                  <div className="text-center text-white">
                    <span className="text-8xl font-bold">{count}</span>
                    <p className="mt-2 text-xl font-semibold">Baja las manos</p>
                  </div>
                </div>
              )}
              {phase === "grabando" && (
                <div className="absolute inset-0 rounded-xl ring-8 ring-inset ring-rose-600">
                  <p className="absolute left-4 top-4 flex items-center gap-2 rounded-full bg-rose-700 px-3 py-1 font-bold text-white">
                    <span className="size-3 animate-pulse rounded-full bg-white" /> <span aria-live="assertive">¡Ya! Grabando</span>
                    <span className="tabular-nums">{seconds(elapsed)} / {seconds(MAX_TAKE_MS)}</span>
                  </p>
                </div>
              )}
              {phase === "fin" && (
                <div className="absolute inset-0 grid place-items-center bg-slate-950/60" aria-live="assertive">
                  <span className="text-4xl font-bold text-white">Fin de la toma</span>
                </div>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              {phase === "grabando" && <Button variant="danger" onClick={finishRecording}>Terminar</Button>}
              {phase === "armado" && <Button variant="secondary" onClick={() => setPhase("preparar")}>Cancelar</Button>}
              {(phase === "preparar" || phase === "cuenta" || phase === "fin") && !cameraHelp && (
                <>
                  <Button disabled={!ready || phase !== "preparar"} onClick={startCountdown}>Grabar toma</Button>
                  <Button variant="secondary" disabled={!consent || !session || status !== "on" || phase !== "preparar"} onClick={() => setPhase("armado")}>
                    Grabar con manos libres
                  </Button>
                </>
              )}
              {status === "on" && phase === "preparar" && <Button variant="ghost" onClick={turnOff}>Apagar cámara</Button>}
              {!ready && phase === "preparar" && !cameraHelp && (
                <p className="basis-full text-slate-700">
                  {status === "on" && consent && !session
                    ? "Primero mide tu rostro neutral, en el recuadro «Antes de la primera toma»."
                    : "«Grabar toma» se activa con todo en verde. Con «manos libres», la cuenta empieza sola cuando te colocas."}
                </p>
              )}
            </div>
            {error && <Notice kind="error" className="mt-3">{error}</Notice>}
          </Card>
          <TakeQueue holding={holding} />
        </div>

        <div className="flex flex-col gap-6">
          {/* Desde la cuenta regresiva lo que importa es la referencia: sube al primer lugar. */}
          <div className={phase === "cuenta" || recording ? "order-first" : "order-3"}>
            <MasterVideo entry={entry} path={variant?.masterVideo ?? null} canEdit={false} />
            {entry.nonManual.length > 0 && (
              <p className="mt-2 flex flex-wrap items-center gap-1 px-2">
                Con el rostro:
                {entry.nonManual.map((n) => <Badge key={n} tone="violet">{NON_MANUAL_LABEL[n]}</Badge>)}
              </p>
            )}
          </div>
          {status === "on" && consent && (
            <SessionCard calibrating={calibrating} faceVisible={precheck?.checks.face === true} locked={phase !== "preparar"} />
          )}
          <PrecheckPanel
            camera={status}
            device={device}
            detection={detection.status}
            precheck={precheck}
            paused={recording}
            extracting={pending > 0}
            lowLight={brightness !== null && brightness < MIN_BRIGHTNESS}
            hasConsent={!!consent}
          />
          <Card className="order-last">
            <h2 className="text-lg font-bold">Consejos de la sesión</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-700">
              <li>Empieza y termina con las manos abajo. La toma termina sola medio segundo después de bajarlas, o a los 6 segundos.</li>
              <li>Cambia de ropa, luz o distancia entre sesiones: el modelo aprende mejor con variedad.</li>
              <li>Exagera un poco la expresión del rostro: es parte de la gramática.</li>
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
