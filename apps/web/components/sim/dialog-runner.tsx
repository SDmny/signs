"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { SkeletonPlayer } from "@/components/skeleton/skeleton-player";
import { Badge, Button, Card, EmptyState, LinkButton, Notice, Stat } from "@/components/ui/primitives";
import { useAppState } from "@/lib/data/provider";
import { useDeviceState } from "@/lib/device-store";
import type { AnswerType, Dialog } from "@/lib/domain/types.ts";
import { describeAnswer } from "@/lib/sim/answers.ts";
import { advance, canRetry, currentTurn, instructorDone, MAX_ATTEMPTS, retry, startDialog, submitAttempt, summarize, type DialogState } from "@/lib/sim/dialog.ts";
import { LAYER_LABEL, passed, type LayerFeedback } from "@/lib/sim/feedback.ts";
import { NO_HISTORY, STUDENT_KEY, type DialogRecord } from "@/lib/sim/student.ts";
import { framesForEntry } from "@/lib/skeleton/for-entry.ts";
import { SignAttempt, type AttemptResult } from "./attempt";
import { LayerFeedbackList } from "./layer-feedback";

const ANSWER_HINT: Record<AnswerType, string> = {
  deletreo: "Responde deletreando un nombre.",
  numero: "Responde con un número.",
  si_no: "Responde sí o no.",
  sentimiento: "Responde cómo te sientes.",
  parte_cuerpo: "Señala o seña la parte del cuerpo.",
  tiempo: "Responde con un número y una unidad de tiempo.",
  comida: "Responde con una comida o deletréala.",
};

export function DialogRunner({ id }: { id: string }) {
  const { db } = useAppState();
  const dialog = db.dialogs.find((d) => d.id === id);
  if (!dialog) return <main className="mx-auto max-w-3xl p-8"><EmptyState title="Ese escenario no existe" /></main>;
  return <Runner dialog={dialog} />;
}

function Runner({ dialog }: { dialog: Dialog }) {
  const { db } = useAppState();
  const [state, setState] = useState<DialogState>(() => startDialog(dialog));
  const [last, setLast] = useState<{ feedback: LayerFeedback[]; text: string; signs: string } | null>(null);
  const [replay, setReplay] = useState(0);
  const [, setHistory] = useDeviceState<DialogRecord[]>(STUDENT_KEY.history, NO_HISTORY);
  const saved = useRef(false);
  const turn = currentTurn(dialog, state);
  const prompt = db.entries.find((e) => e.id === turn?.promptEntryId);
  const index = dialog.turns.findIndex((t) => t.id === state.turnId);

  useEffect(() => {
    if (state.phase !== "fin" || saved.current) return;
    saved.current = true;
    const s = summarize(dialog, state);
    setHistory((h) => [...h, { dialogId: dialog.id, at: new Date().toISOString(), passed: s.passed, total: s.total }]);
  }, [state, dialog, setHistory]);

  const onResult = useCallback(
    (r: AttemptResult) => {
      if (!turn) return;
      const type = typeof turn.answer === "string" ? turn.answer : "sentimiento";
      const { signs, meaning } = describeAnswer(type, r.value);
      const ok = passed(r.feedback) && r.outcome !== "no_reconocida";
      setLast({ feedback: r.feedback, text: r.outcome === "no_reconocida" ? "No reconocí la respuesta" : meaning, signs });
      setState((s) => submitAttempt(s, { recognized: meaning, passed: ok, weakLayers: r.feedback.filter((f) => f.level !== "verde").map((f) => f.layer) }));
    },
    [turn],
  );

  if (state.phase === "fin") {
    const s = summarize(dialog, state);
    return (
      <main className="mx-auto w-full max-w-4xl px-4 py-8">
        <h1 className="text-3xl font-bold">Resumen: {dialog.title}</h1>
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <Stat label="Turnos logrados" value={`${s.passed}/${s.total}`} />
          <Stat label="A la primera" value={s.firstTry} />
          <Stat label="Para practicar" value={s.toPractice.length} />
        </div>
        <Card className="mt-6">
          <h2 className="text-xl font-bold">Turno por turno</h2>
          <ol className="mt-3 flex flex-col gap-2">
            {dialog.turns.map((t, i) => {
              const r = state.results.find((x) => x.turnId === t.id);
              return (
                <li key={t.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-3">
                  <span className="font-semibold">{i + 1}. {t.subtitle}</span>
                  <span className="text-slate-700">Respondiste: <strong>{r?.recognized ?? "—"}</strong></span>
                  <span className="ml-auto flex gap-1">
                    {r?.passed ? <Badge tone="emerald">Logrado{r.attempts > 1 ? ` en ${r.attempts} intentos` : ""}</Badge> : <Badge tone="rose">No logrado</Badge>}
                    {r?.weakLayers.map((l) => <Badge key={l} tone="amber">{LAYER_LABEL[l as keyof typeof LAYER_LABEL]}</Badge>)}
                  </span>
                </li>
              );
            })}
          </ol>
        </Card>
        <div className="mt-6 flex flex-wrap gap-2">
          <Button onClick={() => { saved.current = false; setLast(null); setState(startDialog(dialog)); }}>Repetir el diálogo</Button>
          {s.toPractice.length > 0 && <LinkButton href="/vocab" variant="secondary">Practicar en tarjetas</LinkButton>}
          <LinkButton href="/sim" variant="ghost">Volver al inicio</LinkButton>
        </div>
      </main>
    );
  }

  if (!turn || !prompt) return null;
  const answerType = typeof turn.answer === "string" ? turn.answer : undefined;
  const feedbackEntry = { ...prompt, nonManual: [] };

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-6">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Link href="/sim" className="text-sky-800 underline">← Salir</Link>
        <h1 className="text-2xl font-bold">{dialog.title}</h1>
        <ol className="ml-auto flex gap-1.5" aria-label="Turnos">
          {dialog.turns.map((t, i) => {
            const r = state.results.find((x) => x.turnId === t.id);
            const color = r ? (r.passed ? "bg-emerald-600" : "bg-rose-600") : i === index ? "bg-sky-600" : "bg-slate-300";
            return <li key={t.id} className={`h-2.5 w-10 rounded-full ${color}`} aria-label={`Turno ${i + 1}${i === index ? ", actual" : ""}`} />;
          })}
        </ol>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-lg font-bold">Instructor</h2>
            <Badge tone="sky">Turno {index + 1} de {dialog.turns.length}</Badge>
          </div>
          <SkeletonPlayer
            key={`${turn.id}-${replay}`}
            frames={framesForEntry(prompt)}
            label={`Instructor: ${turn.subtitle}`}
            caption={turn.subtitle}
            loop={false}
            onEnded={() => setState((s) => instructorDone(s))}
          />
          <p className="mt-2 text-sm text-slate-600">Video del instructor de ejemplo: lo grabará una persona sorda (Historia 2.4).</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setReplay((r) => r + 1)}>Ver otra vez</Button>
            {state.phase === "instructor" && <Button variant="ghost" onClick={() => setState((s) => instructorDone(s))}>Ya entendí</Button>}
          </div>
          <Notice className="mt-4">
            <strong>Tu turno:</strong> {answerType ? ANSWER_HINT[answerType] : "Responde con una de las señas."} {turn.hint}
          </Notice>
        </Card>
        <Card>
          <h2 className="mb-2 text-lg font-bold">Tú</h2>
          {state.phase === "resultado" && last ? (
            <div className="flex flex-col gap-3">
              <div className="rounded-xl bg-slate-900 p-4 text-white">
                <p className="text-sm text-slate-300">Entendí</p>
                <p className="text-3xl font-bold">{last.text}</p>
                {last.signs && <p className="mt-1 font-mono text-slate-300">{last.signs}</p>}
              </div>
              <LayerFeedbackList feedback={last.feedback} />
              <div className="flex flex-wrap gap-2">
                {canRetry(state) && <Button variant="secondary" onClick={() => setState((s) => retry(s))}>Intentar otra vez ({MAX_ATTEMPTS - state.attempts} restantes)</Button>}
                <Button onClick={() => { setLast(null); setState((s) => advance(dialog, s)); }}>{turn.next ? "Siguiente turno" : "Ver resumen"}</Button>
              </div>
            </div>
          ) : (
            <SignAttempt entry={feedbackEntry} answerType={answerType} onResult={onResult} disabled={state.phase !== "respuesta"} />
          )}
          {state.phase === "instructor" && <p className="mt-2 text-slate-600">Mira la pregunta del instructor; luego responde.</p>}
        </Card>
      </div>
    </main>
  );
}
