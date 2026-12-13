"use client";

import { useEffect, useRef, useState } from "react";
import { useCamera } from "@/components/camera/use-camera";
import { Button } from "@/components/ui/primitives";
import type { AnswerType, Entry } from "@/lib/domain/types.ts";
import { DEFAULT_ANSWER } from "@/lib/sim/answers.ts";
import { layerFeedback, SIM_OUTCOME_LABEL, simulatedScores, type LayerFeedback, type SimOutcome } from "@/lib/sim/feedback.ts";

export interface AttemptResult {
  feedback: LayerFeedback[];
  outcome: SimOutcome;
  /** Valor elegido en la simulación (nombre, número…), o vacío si es una frase. */
  value: string;
}

type Phase = "listo" | "cuenta" | "viendo";

/**
 * Cámara del estudiante y un intento de seña. El reconocimiento real (Historias
 * 2.2 y 2.3) correrá en el navegador con ONNX y DTW; mientras, el resultado se
 * elige en el panel «Simulación de la demo».
 */
export function SignAttempt({ entry, answerType, onResult, disabled = false }: { entry: Entry; answerType?: AnswerType; onResult: (r: AttemptResult) => void; disabled?: boolean }) {
  const { videoRef, status, start, stop } = useCamera();
  const [phase, setPhase] = useState<Phase>("listo");
  const [count, setCount] = useState(3);
  const [outcome, setOutcome] = useState<SimOutcome>("correcta");
  const [value, setValue] = useState(answerType ? DEFAULT_ANSWER[answerType] : "");
  // Guardamos la función en una referencia para que el temporizador no se reinicie si la pantalla se vuelve a dibujar.
  const onResultRef = useRef(onResult);
  useEffect(() => {
    onResultRef.current = onResult;
  }, [onResult]);

  useEffect(() => {
    if (phase === "cuenta") {
      const t = window.setTimeout(() => {
        if (count <= 1) setPhase("viendo");
        else setCount(count - 1);
      }, 700);
      return () => window.clearTimeout(t);
    }
    if (phase === "viendo") {
      const t = window.setTimeout(() => {
        setPhase("listo");
        onResultRef.current({ feedback: layerFeedback(entry, simulatedScores(outcome)), outcome, value });
      }, 2200);
      return () => window.clearTimeout(t);
    }
  }, [phase, count, entry, outcome, value]);

  return (
    <div className="flex flex-col gap-3">
      <div className="relative overflow-hidden rounded-xl bg-slate-900">
        <video ref={videoRef} muted playsInline className="aspect-[4/3] w-full -scale-x-100 object-cover" aria-label="Tu cámara (espejo)" />
        {status !== "on" && (
          <div className="absolute inset-0 grid place-items-center p-4 text-center text-white">
            <div>
              <Button onClick={start} disabled={status === "starting"}>Encender cámara</Button>
              <p className="mt-2 text-sm text-slate-300">
                {status === "denied" ? "Sin permiso de cámara. Puedes seguir en modo simulado." : "Se procesa solo en tu dispositivo. Sin cámara, la demo funciona en modo simulado."}
              </p>
            </div>
          </div>
        )}
        {phase === "cuenta" && (
          <div className="absolute inset-0 grid place-items-center bg-slate-950/40" aria-live="assertive">
            <span className="text-7xl font-bold text-white">{count}</span>
          </div>
        )}
        {phase === "viendo" && (
          <div className="absolute inset-x-0 top-0 flex items-center justify-center gap-2 bg-sky-700/90 py-2 font-semibold text-white" aria-live="polite">
            <span className="size-3 animate-pulse rounded-full bg-white" /> Te estoy viendo… baja las manos al terminar
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={disabled || phase !== "listo"} onClick={() => { setCount(3); setPhase("cuenta"); }}>
          Hacer la seña
        </Button>
        {status === "on" && <Button variant="ghost" onClick={stop}>Apagar cámara</Button>}
      </div>
      <details className="rounded-xl bg-violet-50 p-3 ring-1 ring-violet-200">
        <summary className="cursor-pointer font-semibold text-violet-950">Simulación de la demo (sin modelo todavía)</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-semibold text-violet-950">
            Resultado que dará el reconocedor
            <select value={outcome} onChange={(e) => setOutcome(e.target.value as SimOutcome)} className="mt-1 w-full rounded-lg border border-violet-300 bg-white px-2 py-1.5 text-base font-normal">
              {(Object.keys(SIM_OUTCOME_LABEL) as SimOutcome[]).map((o) => <option key={o} value={o}>{SIM_OUTCOME_LABEL[o]}</option>)}
            </select>
          </label>
          {answerType && (
            <label className="text-sm font-semibold text-violet-950">
              {answerType === "deletreo" ? "Nombre que deletreas" : answerType === "numero" ? "Número que señas" : "Seña que respondes"}
              <input value={value} onChange={(e) => setValue(e.target.value)} className="mt-1 w-full rounded-lg border border-violet-300 bg-white px-2 py-1.5 text-base font-normal uppercase" />
            </label>
          )}
        </div>
      </details>
    </div>
  );
}
