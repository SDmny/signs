"use client";

import { useState, type ReactNode } from "react";
import { SkeletonPlayer } from "@/components/skeleton/skeleton-player";
import { NON_MANUAL_LABEL } from "@/components/studio/catalog";
import { Badge, Button } from "@/components/ui/primitives";
import type { DialogTurn, Entry } from "@/lib/domain/types.ts";
import { framesForEntry } from "@/lib/skeleton/for-entry.ts";
import type { SkeletonFrame } from "@/lib/skeleton/synthetic.ts";

/** Lo que el estudiante debe preguntar. El modelo se abre solo si lo pide, para que primero intente recordarlo. */
export function QuestionToAsk({ turn, prompt }: { turn: DialogTurn; prompt: Entry }) {
  const [showModel, setShowModel] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-xl bg-sky-50 p-4 ring-1 ring-sky-200">
        <p className="text-sm text-slate-700">Pregúntale al paciente</p>
        <p className="text-3xl font-bold">{turn.subtitle}</p>
        <p className="mt-1 font-mono text-slate-700">{prompt.gloss}</p>
        <div className="mt-2 flex flex-wrap gap-1">{prompt.nonManual.map((n) => <Badge key={n} tone="violet">{NON_MANUAL_LABEL[n]}</Badge>)}</div>
      </div>
      <Button variant="secondary" className="self-start" aria-expanded={showModel} onClick={() => setShowModel(!showModel)}>
        {showModel ? "Ocultar modelo" : "Ver cómo se seña"}
      </Button>
      {showModel && <SkeletonPlayer frames={framesForEntry(prompt)} label={`Modelo de ${turn.subtitle}`} caption={turn.subtitle} />}
    </div>
  );
}

/** Video de la otra persona del diálogo, con botón para repetirlo. */
export function CounterpartVideo({ frames, who, caption, onEnded, children }: { frames: SkeletonFrame[]; who: string; caption: string; onEnded?: () => void; children?: ReactNode }) {
  const [replay, setReplay] = useState(0);
  return (
    <>
      <SkeletonPlayer key={replay} frames={frames} label={`${who}: ${caption}`} caption={caption} loop={false} onEnded={onEnded} />
      <p className="mt-2 text-sm text-slate-600">Video de ejemplo: lo grabará una persona sorda (Historia 2.4).</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => setReplay((r) => r + 1)}>Ver otra vez</Button>
        {children}
      </div>
    </>
  );
}

/** Respuesta del paciente en texto y glosa, junto a su video. */
export function PatientReply({ turn, signs, onContinue }: { turn: DialogTurn; signs: Entry[]; onContinue: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-xl bg-slate-900 p-4 text-white">
        <p className="text-sm text-slate-300">El paciente contestó</p>
        <p className="text-3xl font-bold">{turn.reply.subtitle}</p>
        <p className="mt-1 font-mono text-slate-300">{signs.map((e) => e.gloss).join(" · ")}</p>
      </div>
      <Button className="self-start" onClick={onContinue}>{turn.next ? "Siguiente pregunta" : "Ver resumen"}</Button>
    </div>
  );
}
