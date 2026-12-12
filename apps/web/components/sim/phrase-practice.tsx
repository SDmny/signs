"use client";

import Link from "next/link";
import { useState } from "react";
import { SkeletonPlayer } from "@/components/skeleton/skeleton-player";
import { Badge, Card, Notice, PageHeader } from "@/components/ui/primitives";
import { useAppState } from "@/lib/data/provider";
import { passed, type LayerFeedback } from "@/lib/sim/feedback.ts";
import { framesForEntry } from "@/lib/skeleton/for-entry.ts";
import { NON_MANUAL_LABEL } from "@/components/studio/catalog";
import { SignAttempt, type AttemptResult } from "./attempt";
import { LayerFeedbackList } from "./layer-feedback";

export function PhrasePractice() {
  const { db } = useAppState();
  const phrases = db.entries.filter((e) => e.kind === "phrase");
  const [selected, setSelected] = useState(phrases[5]?.id ?? phrases[0].id);
  const [result, setResult] = useState<{ id: string; feedback: LayerFeedback[]; recognized: boolean } | null>(null);
  const entry = phrases.find((p) => p.id === selected) ?? phrases[0];
  const onResult = (r: AttemptResult) => setResult({ id: entry.id, feedback: r.feedback, recognized: r.outcome !== "no_reconocida" });
  const current = result?.id === entry.id ? result : null;

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-6">
      <Link href="/sim" className="text-sky-800 underline">← Simulador</Link>
      <PageHeader title="Practicar frases" description="Haz la pregunta frente a la cámara. Te decimos por separado cómo van tus manos, tu movimiento y tu rostro." />
      <div className="grid gap-6 lg:grid-cols-[16rem_1fr_1fr]">
        <nav aria-label="Frases">
          <ul className="flex flex-col gap-1">
            {phrases.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  aria-current={p.id === entry.id ? "true" : undefined}
                  onClick={() => setSelected(p.id)}
                  className={`w-full rounded-lg px-3 py-2 text-left ${p.id === entry.id ? "bg-sky-700 text-white" : "hover:bg-slate-200/60"}`}
                >
                  {p.spanish}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <Card>
          <h2 className="text-lg font-bold">{entry.spanish}</h2>
          <p className="font-mono text-slate-700">{entry.gloss}</p>
          <div className="my-2 flex gap-1">{entry.nonManual.map((n) => <Badge key={n} tone="violet">{NON_MANUAL_LABEL[n]}</Badge>)}</div>
          <SkeletonPlayer frames={framesForEntry(entry)} label={`Modelo de ${entry.spanish}`} caption={entry.spanish} />
        </Card>
        <Card>
          <h2 className="mb-2 text-lg font-bold">Tu intento</h2>
          {current ? (
            <div className="flex flex-col gap-3">
              {current.recognized ? (
                <Notice kind={passed(current.feedback) ? "success" : "warn"}>
                  {passed(current.feedback) ? "¡Bien! La frase se reconoció." : "Se reconoció la frase, con algo que corregir."}
                </Notice>
              ) : (
                <Notice kind="error">No reconocí la frase. Mira el modelo a media velocidad e inténtalo de nuevo.</Notice>
              )}
              <LayerFeedbackList feedback={current.feedback} />
              <button type="button" onClick={() => setResult(null)} className="self-start font-semibold text-sky-800 underline">Intentar otra vez</button>
            </div>
          ) : (
            <SignAttempt key={entry.id} entry={entry} onResult={onResult} />
          )}
        </Card>
      </div>
    </main>
  );
}
