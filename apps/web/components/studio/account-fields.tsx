import { useId } from "react";

export const FIELD = "mt-1 min-h-11 w-full rounded-lg border border-slate-400 bg-white px-3 py-2 text-base font-normal text-slate-900 disabled:bg-slate-100 disabled:text-slate-600";

/** Texto libre con las instituciones que ya existen como sugerencias: así no se escribe dos veces distinto. */
export function InstitutionField({ value, onChange, institutions }: { value: string; onChange: (value: string) => void; institutions: string[] }) {
  const list = useId();
  return (
    <label className="text-sm font-semibold">Institución
      <input value={value} maxLength={80} list={list} onChange={(e) => onChange(e.target.value)} className={FIELD} />
      <datalist id={list}>{institutions.map((i) => <option key={i} value={i} />)}</datalist>
      <span className="mt-1 block font-normal text-slate-600">Solo sirve para filtrar y contar. No cambia lo que puede ver.</span>
    </label>
  );
}
