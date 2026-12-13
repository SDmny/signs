"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { SignAttempt, type AttemptResult } from "@/components/sim/attempt";
import { LayerFeedbackList } from "@/components/sim/layer-feedback";
import { SkeletonPlayer } from "@/components/skeleton/skeleton-player";
import { Badge, Button, Card, EmptyState, LinkButton, Notice } from "@/components/ui/primitives";
import { useAppState } from "@/lib/data/provider";
import { rng } from "@/lib/data/seed.ts";
import { useDeviceState } from "@/lib/device-store";
import type { Entry } from "@/lib/domain/types.ts";
import { passed, type LayerFeedback } from "@/lib/sim/feedback.ts";
import { STUDENT_KEY } from "@/lib/sim/student.ts";
import { framesForEntry } from "@/lib/skeleton/for-entry.ts";
import { buildDeck, deckEntries, recognitionOptions, type VocabCard } from "@/lib/vocab/deck.ts";
import { AGAIN, getScheduler, GOOD, GRADES, intervalLabel, revive, type FsrsCard, type Grade } from "@/lib/vocab/scheduler.ts";

const NEW_PER_SESSION = 10;
const NO_CARDS: Record<string, unknown> = {};

import type { Scheduler } from "@/lib/vocab/scheduler.ts";

export function StudySession({ packageId }: { packageId: string }) {
  const { db } = useAppState();
  const pkg = db.packages.find((p) => p.id === packageId);
  const [scheduler, setScheduler] = useState<Scheduler | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    getScheduler().then(setScheduler, () => setFailed(true));
  }, []);

  if (!pkg) return <main className="mx-auto max-w-3xl p-8"><EmptyState title="Ese mazo no existe" /></main>;
  if (failed) return <main className="mx-auto max-w-3xl p-8"><EmptyState title="No se pudo preparar la repetición espaciada">Recarga la página.</EmptyState></main>;
  if (!scheduler) return <main className="mx-auto max-w-3xl p-8 text-slate-600">Preparando tarjetas…</main>;
  return <Session packageId={packageId} packageName={pkg.name} scheduler={scheduler} />;
}

function Session({ packageId, packageName, scheduler }: { packageId: string; packageName: string; scheduler: Scheduler }) {
  const { db } = useAppState();
  const [stored, setStored] = useDeviceState(STUDENT_KEY.cards, NO_CARDS);
  const [done, setDone] = useState(0);
  // La cola se arma una vez al abrir: primero las que tocan hoy, luego hasta 10 nuevas.
  const [queue, setQueue] = useState<VocabCard[]>(() => {
    const now = Date.now();
    const deck = buildDeck(db.entries, packageId);
    const due = deck
      .filter((c) => stored[c.id] && revive(stored[c.id]).dueAt.getTime() <= now)
      .sort((a, b) => revive(stored[a.id]).dueAt.getTime() - revive(stored[b.id]).dueAt.getTime());
    const fresh = deck.filter((c) => !stored[c.id]).slice(0, NEW_PER_SESSION);
    return [...due, ...fresh];
  });
  const pool = useMemo(() => deckEntries(db.entries, packageId), [db.entries, packageId]);

  const card = queue[0];
  const entry = card ? db.entries.find((e) => e.id === card.entryId) : undefined;

  const grade = (g: Grade) => {
    if (!card) return;
    const now = new Date();
    const current = stored[card.id] ? revive(stored[card.id]) : (scheduler.newCard({ now }) as FsrsCard);
    const result = scheduler.review({ card: current, grade: g, now });
    setStored((s) => ({ ...s, [card.id]: result.card }));
    // "Otra vez" la regresa al final de la sesión; las demás salen de la cola.
    setQueue((q) => (g === AGAIN ? [...q.slice(1), q[0]] : q.slice(1)));
    setDone((d) => d + 1);
  };

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-6">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Link href="/vocab" className="text-fuchsia-800 underline">← Mazos</Link>
        <h1 className="text-2xl font-bold">{packageName}</h1>
        <span className="ml-auto text-slate-700">Repasadas hoy: <strong>{done}</strong> · Faltan: <strong>{queue.length}</strong></span>
      </div>
      {!card || !entry ? (
        <EmptyState title="¡Terminaste por hoy!">
          <p>FSRS te traerá cada tarjeta de vuelta justo antes de que la olvides.</p>
          <LinkButton href="/sim" variant="secondary" className="mt-4">Practicar un diálogo</LinkButton>
        </EmptyState>
      ) : (
        <CardView
          key={`${card.id}-${done}`}
          card={card}
          entry={entry}
          pool={pool}
          seed={done}
          preview={(g) => {
            const now = new Date();
            const current = stored[card.id] ? revive(stored[card.id]) : (scheduler.newCard({ now }) as FsrsCard);
            const due = (scheduler.review({ card: current, grade: g, now }).card as FsrsCard).dueAt;
            return intervalLabel(now, due);
          }}
          isNew={!stored[card.id]}
          onGrade={grade}
        />
      )}
    </main>
  );
}

function CardView({ card, entry, pool, seed, preview, isNew, onGrade }: { card: VocabCard; entry: Entry; pool: Entry[]; seed: number; preview: (g: Grade) => string; isNew: boolean; onGrade: (g: Grade) => void }) {
  const [answer, setAnswer] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<LayerFeedback[] | null>(null);
  const options = useMemo(() => recognitionOptions(entry, pool, rng(seed + entry.id.length * 31)), [entry, pool, seed]);
  const onResult = useCallback((r: AttemptResult) => setFeedback(r.outcome === "no_reconocida" ? r.feedback.map((f) => ({ ...f, level: "rojo" as const })) : r.feedback), []);
  const revealed = card.mode === "reconocimiento" ? answer !== null : feedback !== null;
  const right = card.mode === "reconocimiento" ? answer === entry.id : !!feedback && passed(feedback);
  const suggested: Grade = right ? GOOD : AGAIN;

  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Badge tone={card.mode === "reconocimiento" ? "sky" : "violet"}>{card.mode === "reconocimiento" ? "Reconocimiento" : "Producción"}</Badge>
        {isNew && <Badge tone="amber">Nueva</Badge>}
        <Badge>{entry.category}</Badge>
      </div>
      {card.mode === "reconocimiento" ? (
        <div className="grid gap-6 md:grid-cols-2">
          <div>
            <p className="mb-2 text-lg font-semibold">¿Qué seña es?</p>
            <SkeletonPlayer frames={framesForEntry(entry)} label="Seña a reconocer" />
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="sr-only">Opciones</legend>
            {options.map((o) => {
              const state = !revealed ? "idle" : o.id === entry.id ? "right" : o.id === answer ? "wrong" : "idle";
              const cls = { idle: "bg-white ring-slate-300 hover:bg-slate-50", right: "bg-emerald-50 ring-emerald-500", wrong: "bg-rose-50 ring-rose-500" }[state];
              return (
                <button key={o.id} type="button" disabled={revealed} onClick={() => setAnswer(o.id)} className={`rounded-xl px-4 py-3 text-left text-lg font-semibold ring-2 ${cls}`}>
                  {o.spanish}
                  {state === "right" && <span className="sr-only"> (correcta)</span>}
                </button>
              );
            })}
          </fieldset>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          <div>
            <p className="text-lg text-slate-700">Haz la seña de</p>
            <p className="text-4xl font-bold">{entry.spanish}</p>
            {revealed && (
              <div className="mt-4">
                <p className="mb-2 font-semibold">Así se hace</p>
                <SkeletonPlayer frames={framesForEntry(entry)} label={`Modelo de ${entry.spanish}`} />
              </div>
            )}
          </div>
          <div>{feedback ? <LayerFeedbackList feedback={feedback} /> : <SignAttempt entry={entry} onResult={onResult} />}</div>
        </div>
      )}
      {revealed && (
        <div className="mt-6 border-t border-slate-200 pt-4">
          <Notice kind={right ? "success" : "warn"}>{right ? "¡Correcto!" : `Era «${entry.spanish}».`} ¿Qué tan difícil fue? Te sugerimos «{GRADES.find((g) => g.grade === suggested)?.label}».</Notice>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {GRADES.map((g) => (
              <Button key={g.grade} variant={g.grade === suggested ? "primary" : g.tone === "danger" ? "danger" : "secondary"} onClick={() => onGrade(g.grade)} className="flex-col gap-0">
                {g.label}
                <span className="text-sm font-normal opacity-90">{preview(g.grade)}</span>
              </Button>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
