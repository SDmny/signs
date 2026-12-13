"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, Card, Notice } from "@/components/ui/primitives";
import { useAppState, useSource } from "@/lib/data/provider";
import { slug } from "@/lib/data/seed.ts";
import type { AnswerType, Entry, NonManual } from "@/lib/domain/types.ts";
import { NON_MANUAL_LABEL } from "./catalog";

const ANSWER_LABEL: Record<AnswerType, string> = {
  deletreo: "Deletreo",
  numero: "Número",
  si_no: "Sí o no",
  sentimiento: "Sentimiento",
  parte_cuerpo: "Parte del cuerpo",
  tiempo: "Tiempo",
  comida: "Comida",
};

const input = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-base font-normal";
const label = "block text-sm font-semibold text-slate-700";

export function EntryForm({ entry, onDone }: { entry?: Entry; onDone?: () => void }) {
  const { db } = useAppState();
  const source = useSource();
  const router = useRouter();
  const [draft, setDraft] = useState<Entry>(
    entry ?? {
      id: "",
      kind: "phrase",
      packageId: db.packages[0].id,
      gloss: "",
      spanish: "",
      category: "Médicas",
      nonManual: ["pregunta_qu"],
      answerType: "si_no",
      notes: "",
      signIds: [],
      targetTakes: 30,
    },
  );
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof Entry>(k: K, v: Entry[K]) => setDraft({ ...draft, [k]: v });
  const signs = db.entries.filter((e) => e.kind === "sign" && e.packageId === draft.packageId);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const id = draft.id || `${draft.kind === "phrase" ? "phr" : "sgn"}_${slug(draft.gloss).slice(0, 24)}`;
    if (!entry && db.entries.some((x) => x.id === id)) return setError("Ya existe una entrada con esa glosa.");
    const result = source.saveEntry({ ...draft, id, gloss: draft.gloss.toUpperCase() });
    if (!result.ok) return setError(result.error);
    if (onDone) onDone();
    else router.push(`/studio/frases/${id}`);
  };

  return (
    <Card>
      <form onSubmit={submit} className="grid gap-4 md:grid-cols-2">
        <fieldset className="md:col-span-2">
          <legend className={label}>Tipo</legend>
          <div className="mt-1 flex gap-4">
            {(["phrase", "sign"] as const).map((k) => (
              <label key={k} className="inline-flex items-center gap-2">
                <input type="radio" name="kind" checked={draft.kind === k} onChange={() => set("kind", k)} disabled={!!entry} className="size-4" />
                {k === "phrase" ? "Frase" : "Seña suelta"}
              </label>
            ))}
          </div>
        </fieldset>
        <label className={label}>
          Español
          <input className={input} required value={draft.spanish} onChange={(e) => set("spanish", e.target.value)} placeholder="¿Te duele al respirar?" />
        </label>
        <label className={label}>
          Glosa (orden en que se seña)
          <input className={`${input} font-mono uppercase`} required value={draft.gloss} onChange={(e) => set("gloss", e.target.value)} placeholder="TÚ RESPIRAR DOLOR" />
        </label>
        <label className={label}>
          Paquete
          <select className={input} value={draft.packageId} onChange={(e) => set("packageId", e.target.value)} disabled={!!entry}>
            {db.packages.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
        <label className={label}>
          Categoría
          <input className={input} value={draft.category} onChange={(e) => set("category", e.target.value)} />
        </label>
        {draft.kind === "phrase" && (
          <>
            <fieldset>
              <legend className={label}>Rasgos no manuales obligatorios</legend>
              <div className="mt-1 flex flex-col gap-1">
                {(Object.keys(NON_MANUAL_LABEL) as NonManual[]).map((n) => (
                  <label key={n} className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="size-4"
                      checked={draft.nonManual.includes(n)}
                      onChange={(e) => set("nonManual", e.target.checked ? [...draft.nonManual, n] : draft.nonManual.filter((x) => x !== n))}
                    />
                    {NON_MANUAL_LABEL[n]}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className={label}>
              Tipo de respuesta esperada
              <select className={input} value={draft.answerType} onChange={(e) => set("answerType", e.target.value as AnswerType)}>
                {(Object.keys(ANSWER_LABEL) as AnswerType[]).map((a) => (
                  <option key={a} value={a}>{ANSWER_LABEL[a]}</option>
                ))}
              </select>
            </label>
            <label className={`${label} md:col-span-2`}>
              Señas sueltas que la componen (Ctrl o Cmd para elegir varias)
              <select
                multiple
                className={`${input} h-32`}
                value={draft.signIds}
                onChange={(e) => set("signIds", [...e.target.selectedOptions].map((o) => o.value))}
              >
                {signs.map((s) => (
                  <option key={s.id} value={s.id}>{s.gloss} · {s.spanish}</option>
                ))}
              </select>
            </label>
          </>
        )}
        <label className={label}>
          Tomas que se piden
          <input type="number" min={1} max={200} className={input} value={draft.targetTakes} onChange={(e) => set("targetTakes", Number(e.target.value))} />
        </label>
        <label className={`${label} md:col-span-2`}>
          Notas lingüísticas
          <textarea className={input} rows={3} value={draft.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Variantes, contexto de uso, errores comunes…" />
        </label>
        {error && <Notice kind="error" className="md:col-span-2">{error}</Notice>}
        <div className="flex gap-2 md:col-span-2">
          <Button type="submit">{entry ? "Guardar cambios" : "Crear entrada"}</Button>
          {onDone && <Button variant="secondary" onClick={onDone}>Cancelar</Button>}
        </div>
      </form>
    </Card>
  );
}

export { ANSWER_LABEL };
