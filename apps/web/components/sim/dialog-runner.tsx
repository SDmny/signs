"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Badge, Button, Card, EmptyState, LinkButton, Notice, Stat } from "@/components/ui/primitives";
import { useAppState } from "@/lib/data/provider";
import { useDeviceState } from "@/lib/device-store";
import type { AnswerType, Dialog, DialogRole, DialogTurn, Entry } from "@/lib/domain/types.ts";
import { describeAnswer } from "@/lib/sim/answers.ts";
import { advance, canRetry, counterpartDone, currentTurn, MAX_ATTEMPTS, retry, startDialog, submitAttempt, summarize, type DialogState } from "@/lib/sim/dialog.ts";
import { LAYER_LABEL, passed, type LayerFeedback } from "@/lib/sim/feedback.ts";
import { NO_HISTORY, otherRole, ROLE_LABEL, STUDENT_KEY, type DialogRecord } from "@/lib/sim/student.ts";
import { framesForEntry, framesForSigns } from "@/lib/skeleton/for-entry.ts";
import { SignAttempt, type AttemptResult } from "./attempt";
import { CounterpartVideo, PatientReply, QuestionToAsk } from "./dialog-panels";
import { LayerFeedbackList } from "./layer-feedback";
import { RolePicker, RoleSwitch } from "./role-picker";

const ANSWER_HINT: Record<AnswerType, string> = {
  deletreo: "Responde deletreando un nombre.",
  numero: "Responde con un número.",
  si_no: "Responde sí o no.",
  sentimiento: "Responde cómo te sientes.",
  parte_cuerpo: "Señala o seña la parte del cuerpo.",
  tiempo: "Responde con un número y una unidad de tiempo.",
  comida: "Responde con una comida o deletréala.",
};

function panelTitle(role: DialogRole, showsReply: boolean): string {
  if (role === "paciente") return "Personal";
  return showsReply ? "Paciente" : "Tu pregunta";
}

function continueLabel(role: DialogRole, turn: DialogTurn): string {
  if (role === "personal") return "Ver respuesta del paciente";
  return turn.next ? "Siguiente turno" : "Ver resumen";
}

/** Lo que el reconocedor entendió: la pregunta entera (personal) o la respuesta según su tipo (paciente). */
function describeAttempt(role: DialogRole, turn: DialogTurn, gloss: string, value: string) {
  if (role === "personal") return { signs: gloss, meaning: turn.subtitle };
  return describeAnswer(typeof turn.answer === "string" ? turn.answer : "sentimiento", value);
}

export function DialogRunner({ id }: { id: string }) {
  const { db } = useAppState();
  const dialog = db.dialogs.find((d) => d.id === id);
  if (!dialog) return <main className="mx-auto max-w-3xl p-8"><EmptyState title="Ese escenario no existe" /></main>;
  return <Runner dialog={dialog} />;
}

/** Elige el papel y arranca una sesión nueva cada vez que cambia o se repite (la `key` descarta la anterior). */
function Runner({ dialog }: { dialog: Dialog }) {
  const [run, setRun] = useState<{ role: DialogRole; n: number } | null>(null);
  const start = (role: DialogRole) => setRun((r) => ({ role, n: (r?.n ?? 0) + 1 }));
  if (!run) return <RolePicker dialog={dialog} onPick={start} />;
  return <Session key={run.n} dialog={dialog} role={run.role} onRestart={start} />;
}

function Session({ dialog, role, onRestart }: { dialog: Dialog; role: DialogRole; onRestart: (role: DialogRole) => void }) {
  const { db } = useAppState();
  const [state, setState] = useState<DialogState>(() => startDialog(dialog, role));
  const [last, setLast] = useState<{ feedback: LayerFeedback[]; text: string; signs: string } | null>(null);
  const [, setHistory] = useDeviceState<DialogRecord[]>(STUDENT_KEY.history, NO_HISTORY);
  const saved = useRef(false);
  const turn = currentTurn(dialog, state);
  const prompt = db.entries.find((e) => e.id === turn?.promptEntryId);
  const gloss = prompt?.gloss ?? "";
  const index = dialog.turns.findIndex((t) => t.id === state.turnId);

  useEffect(() => {
    if (state.phase !== "fin" || saved.current) return;
    saved.current = true;
    const s = summarize(dialog, state);
    setHistory((h) => [...h, { dialogId: dialog.id, role, at: new Date().toISOString(), passed: s.passed, total: s.total }]);
  }, [state, dialog, role, setHistory]);

  const onResult = useCallback(
    (r: AttemptResult) => {
      if (!turn) return;
      const recognized = r.outcome !== "no_reconocida";
      const { signs, meaning } = recognized ? describeAttempt(role, turn, gloss, r.value) : { signs: "", meaning: role === "personal" ? "No reconocí la pregunta" : "No reconocí la respuesta" };
      const ok = passed(r.feedback) && recognized;
      setLast({ feedback: r.feedback, text: meaning, signs });
      setState((s) => submitAttempt(s, { recognized: recognized ? meaning : "no se reconoció", passed: ok, weakLayers: r.feedback.filter((f) => f.level !== "verde").map((f) => f.layer) }));
    },
    [turn, gloss, role],
  );

  if (state.phase === "fin") {
    const s = summarize(dialog, state);
    return (
      <main className="mx-auto w-full max-w-4xl px-4 py-8">
        <h1 className="text-3xl font-bold">Resumen: {dialog.title}</h1>
        <p className="mt-1 text-slate-700">Tu papel: {ROLE_LABEL[role].toLowerCase()}</p>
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
                  <span className="text-slate-700">{role === "personal" ? "Entendí" : "Respondiste"}: <strong>{r?.recognized ?? "—"}</strong></span>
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
          <Button onClick={() => onRestart(role)}>Repetir el diálogo</Button>
          <Button variant="secondary" onClick={() => onRestart(otherRole(role))}>Probar como {ROLE_LABEL[otherRole(role)].toLowerCase()}</Button>
          {s.toPractice.length > 0 && <LinkButton href="/vocab" variant="secondary">Practicar en tarjetas</LinkButton>}
          <LinkButton href="/sim" variant="ghost">Volver al inicio</LinkButton>
        </div>
      </main>
    );
  }

  if (!turn || !prompt) return null;
  const answerType = typeof turn.answer === "string" ? turn.answer : undefined;
  // Como personal se califica la pregunta, cejas incluidas; una respuesta no lleva gesto de pregunta.
  const feedbackEntry: Entry = role === "personal" ? prompt : { ...prompt, nonManual: [] };
  const showsReply = role === "personal" && state.phase === "contraparte";
  const replySigns = turn.reply.signIds.flatMap((id) => db.entries.find((e) => e.id === id) ?? []);
  const onCounterpartDone = () => setState((s) => counterpartDone(dialog, s));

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
      <RoleSwitch role={role} hasProgress={state.results.length > 0} onChange={onRestart} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-lg font-bold">{panelTitle(role, showsReply)}</h2>
            <Badge tone="sky">Turno {index + 1} de {dialog.turns.length}</Badge>
          </div>
          {role === "personal" && !showsReply && <QuestionToAsk key={turn.id} turn={turn} prompt={prompt} />}
          {showsReply && <CounterpartVideo key={turn.id} frames={framesForSigns(replySigns)} who="Paciente" caption={turn.reply.subtitle} />}
          {role === "paciente" && (
            <>
              <CounterpartVideo key={turn.id} frames={framesForEntry(prompt)} who="Personal" caption={turn.subtitle} onEnded={onCounterpartDone}>
                {state.phase === "contraparte" && <Button variant="ghost" onClick={onCounterpartDone}>Ya entendí</Button>}
              </CounterpartVideo>
              <Notice className="mt-4">
                <strong>Tu turno:</strong> {answerType ? ANSWER_HINT[answerType] : "Responde con una de las señas."} {turn.hint}
              </Notice>
            </>
          )}
        </Card>
        <Card>
          <h2 className="mb-2 text-lg font-bold">{showsReply ? "Respuesta" : "Tú"}</h2>
          {showsReply && <PatientReply turn={turn} signs={replySigns} onContinue={onCounterpartDone} />}
          {state.phase === "resultado" && last && (
            <div className="flex flex-col gap-3">
              <div className="rounded-xl bg-slate-900 p-4 text-white">
                <p className="text-sm text-slate-300">Entendí</p>
                <p className="text-3xl font-bold">{last.text}</p>
                {last.signs && <p className="mt-1 font-mono text-slate-300">{last.signs}</p>}
              </div>
              <LayerFeedbackList feedback={last.feedback} />
              <div className="flex flex-wrap gap-2">
                {canRetry(state) && <Button variant="secondary" onClick={() => setState((s) => retry(s))}>Intentar otra vez ({MAX_ATTEMPTS - state.attempts} restantes)</Button>}
                <Button onClick={() => { setLast(null); setState((s) => advance(dialog, s)); }}>{continueLabel(role, turn)}</Button>
              </div>
            </div>
          )}
          {state.phase !== "resultado" && !showsReply && (
            <SignAttempt entry={feedbackEntry} answerType={role === "paciente" ? answerType : undefined} onResult={onResult} disabled={state.phase !== "intento"} />
          )}
          {role === "paciente" && state.phase === "contraparte" && <p className="mt-2 text-slate-600">Mira la pregunta del personal; luego contesta.</p>}
        </Card>
      </div>
    </main>
  );
}
