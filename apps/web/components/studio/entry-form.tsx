"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button, Card, LinkButton, Notice } from "@/components/ui/primitives";
import { useAppState, useSource } from "@/lib/data/provider";
import { slug } from "@/lib/data/seed.ts";
import { validateEntry, type EntryField, type FieldErrors } from "@/lib/domain/entry-rules.ts";
import { realignTraits } from "@/lib/domain/non-manual.ts";
import type { AnswerType, Entry } from "@/lib/domain/types.ts";
import { SignPicker } from "./sign-picker";
import { TraitEditor } from "./trait-editor";

export const ANSWER_LABEL: Record<AnswerType, string> = {
  deletreo: "Deletreo",
  numero: "Número",
  si_no: "Sí o no",
  sentimiento: "Sentimiento",
  parte_cuerpo: "Parte del cuerpo",
  tiempo: "Tiempo",
  comida: "Comida",
};

const INPUT = "mt-1 w-full rounded-lg border bg-white px-3 py-2 text-base font-normal";
const FIELD_ORDER: EntryField[] = ["spanish", "gloss", "category", "targetTakes"];

export function EntryForm({ entry, onDone, onCancel }: { entry?: Entry; onDone?: () => void; onCancel?: () => void }) {
  const { db } = useAppState();
  const source = useSource();
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [initial] = useState<Entry>(
    () => ({
      id: "",
      kind: "phrase",
      packageId: db.packages[0].id,
      gloss: "",
      spanish: "",
      category: "",
      nonManual: [],
      segmentTraits: [],
      answerType: "si_no",
      notes: "",
      signIds: [],
      targetTakes: 30,
      ...entry,
    }),
  );
  const [draft, setDraft] = useState(initial);
  // La glosa a la que corresponden los rasgos por seña: se realinean al salir del campo.
  const [alignedGloss, setAlignedGloss] = useState(initial.gloss);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const isPhrase = draft.kind === "phrase";
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const categories = [...new Set(db.entries.filter((e) => e.packageId === draft.packageId).map((e) => e.category))];

  const set = (patch: Partial<Entry>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setErrors((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !(k in patch))));
  };

  // Cerrar o recargar la pestaña con cambios sin guardar pide confirmación.
  useEffect(() => {
    if (!dirty || saving) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, saving]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const gloss = draft.gloss.trim().replace(/\s+/g, " ");
    const id = draft.id || `${isPhrase ? "phr" : "sgn"}_${slug(gloss).slice(0, 40)}`;
    const ready: Entry = {
      ...draft,
      id,
      gloss,
      spanish: draft.spanish.trim(),
      category: draft.category.trim(),
      segmentTraits: isPhrase ? realignTraits(draft.segmentTraits ?? [], alignedGloss, gloss) : [],
      nonManual: isPhrase ? draft.nonManual : [],
      signIds: isPhrase ? draft.signIds : [],
      answerType: isPhrase ? draft.answerType : undefined,
    };
    const found = validateEntry(ready);
    if (!entry && gloss && db.entries.some((x) => x.id === id)) found.gloss = "Ya existe una entrada con esa glosa.";
    setErrors(found);
    setSaveError(null);
    const first = FIELD_ORDER.find((f) => found[f]);
    if (first) {
      formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }
    setSaving(true);
    const result = await source.saveEntry(ready);
    if (!result.ok) {
      setSaving(false);
      setSaveError(result.error);
      return;
    }
    if (onDone) onDone();
    else router.push(`/studio/frases/${id}`);
  };

  return (
    <form ref={formRef} onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-6">
      <Card>
        <h2 className="text-lg font-bold">Qué se dice</h2>
        <div className="mt-3 grid gap-4 md:grid-cols-2">
          {!entry && (
            <fieldset className="md:col-span-2">
              <legend className="text-sm font-semibold text-slate-700">Tipo</legend>
              <div className="mt-1 flex gap-4">
                {(["phrase", "sign"] as const).map((k) => (
                  <label key={k} className="inline-flex items-center gap-2">
                    <input type="radio" name="kind" checked={draft.kind === k} onChange={() => set({ kind: k })} className="size-4 accent-teal-700" />
                    {k === "phrase" ? "Frase" : "Seña suelta"}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <Field name="spanish" label="Español" error={errors.spanish}>
            {(props) => <input {...props} value={draft.spanish} onChange={(e) => set({ spanish: e.target.value })} placeholder={isPhrase ? "¿Te duele al respirar?" : "Respirar"} />}
          </Field>
          <Field name="gloss" label="Glosa" hint="Las señas en el orden en que se hacen, separadas por espacios." error={errors.gloss}>
            {(props) => (
              <input
                {...props}
                className={`${props.className} font-mono`}
                value={draft.gloss}
                autoCapitalize="characters"
                spellCheck={false}
                onChange={(e) => set({ gloss: e.target.value.toLocaleUpperCase("es-MX") })}
                onBlur={() => {
                  set({ segmentTraits: realignTraits(draft.segmentTraits ?? [], alignedGloss, draft.gloss) });
                  setAlignedGloss(draft.gloss);
                }}
                placeholder={isPhrase ? "TÚ RESPIRAR DOLOR" : "RESPIRAR"}
              />
            )}
          </Field>
          {!entry && (
            <Field name="packageId" label="Paquete">
              {(props) => (
                <select {...props} value={draft.packageId} onChange={(e) => set({ packageId: e.target.value })}>
                  {db.packages.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              )}
            </Field>
          )}
          <Field name="category" label="Categoría" hint="Elige una de la lista o escribe otra." error={errors.category}>
            {(props) => (
              <>
                <input {...props} list="categorias" value={draft.category} onChange={(e) => set({ category: e.target.value })} />
                <datalist id="categorias">{categories.map((c) => <option key={c} value={c} />)}</datalist>
              </>
            )}
          </Field>
        </div>
      </Card>

      {isPhrase && (
        <Card>
          <h2 className="text-lg font-bold">Rasgos no manuales obligatorios</h2>
          <p className="mt-1 mb-4 text-slate-600">Lo que hacen el rostro y el cuerpo. El simulador los exigirá a quien practique esta frase.</p>
          <TraitEditor gloss={alignedGloss} nonManual={draft.nonManual} segmentTraits={draft.segmentTraits ?? []} onChange={set} />
        </Card>
      )}

      <Card>
        <h2 className="text-lg font-bold">Detalles</h2>
        <div className="mt-3 grid gap-4 md:grid-cols-2">
          {isPhrase && (
            <Field name="answerType" label="Respuesta esperada">
              {(props) => (
                <select {...props} value={draft.answerType} onChange={(e) => set({ answerType: e.target.value as AnswerType })}>
                  {(Object.keys(ANSWER_LABEL) as AnswerType[]).map((a) => <option key={a} value={a}>{ANSWER_LABEL[a]}</option>)}
                </select>
              )}
            </Field>
          )}
          <Field name="targetTakes" label="Tomas que se piden" error={errors.targetTakes}>
            {(props) => <input {...props} type="number" inputMode="numeric" min={1} max={200} value={Number.isNaN(draft.targetTakes) ? "" : draft.targetTakes} onChange={(e) => set({ targetTakes: e.target.valueAsNumber })} />}
          </Field>
          {isPhrase && (
            <div className="md:col-span-2">
              <SignPicker signs={db.entries.filter((e) => e.kind === "sign")} gloss={draft.gloss} value={draft.signIds} onChange={(signIds) => set({ signIds })} />
            </div>
          )}
          <div className="md:col-span-2">
            <Field name="notes" label="Notas críticas" hint="Contexto de uso, errores comunes, con qué se confunde.">
              {(props) => <textarea {...props} rows={3} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} />}
            </Field>
          </div>
        </div>
      </Card>

      {saveError && <Notice kind="error">{saveError} Tus cambios siguen aquí.</Notice>}
      <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center gap-2 border-t border-slate-200 bg-slate-50/95 px-4 py-3 backdrop-blur">
        <Button type="submit" disabled={saving}>{saving ? "Guardando…" : entry ? "Guardar cambios" : "Crear entrada"}</Button>
        {onCancel ? <Button variant="secondary" onClick={onCancel} disabled={saving}>Cancelar</Button> : <LinkButton variant="secondary" href="/studio">Cancelar</LinkButton>}
        {dirty && !saving && <span className="text-sm text-slate-600">Cambios sin guardar</span>}
      </div>
    </form>
  );
}

interface ControlProps {
  id: string;
  name: string;
  className: string;
  "aria-invalid"?: true;
  "aria-describedby"?: string;
}

/** Etiqueta, ayuda y error de un campo, ligados para lectores de pantalla. */
function Field({ name, label, hint, error, children }: { name: string; label: string; hint?: string; error?: string; children: (props: ControlProps) => ReactNode }) {
  const id = `ficha-${name}`;
  const described = [hint && `${id}-ayuda`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold text-slate-700">{label}</label>
      {children({
        id,
        name,
        className: `${INPUT} ${error ? "border-rose-600 ring-1 ring-rose-600" : "border-slate-300"}`,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": described || undefined,
      })}
      {error && <p id={`${id}-error`} className="mt-1 text-sm font-semibold text-rose-800">{error}</p>}
      {hint && <p id={`${id}-ayuda`} className="mt-1 text-sm text-slate-600">{hint}</p>}
    </div>
  );
}
