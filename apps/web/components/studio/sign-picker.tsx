"use client";

import { useId, useState } from "react";
import type { Entry } from "@/lib/domain/types.ts";
import { segmentsOf } from "@/lib/domain/non-manual.ts";
import { normalizeText } from "@/lib/studio/catalog.ts";

const MAX_RESULTS = 8;

/** Elige, en orden, las señas del catálogo que componen la frase. Sugiere las que ya están en la glosa. */
export function SignPicker({ signs, gloss, value, onChange }: { signs: Entry[]; gloss: string; value: string[]; onChange: (ids: string[]) => void }) {
  const [query, setQuery] = useState("");
  const searchId = useId();
  const q = normalizeText(query.trim());
  const free = signs.filter((s) => !value.includes(s.id));
  const inGloss = new Set(segmentsOf(gloss).map(normalizeText));
  const options = (q ? free.filter((s) => normalizeText(`${s.gloss} ${s.spanish}`).includes(q)) : free.filter((s) => inGloss.has(normalizeText(s.gloss)))).slice(0, MAX_RESULTS);
  const glossOf = (id: string) => signs.find((s) => s.id === id)?.gloss ?? id;

  return (
    <fieldset>
      <legend className="font-semibold text-slate-800">Señas del catálogo que usa (opcional)</legend>
      {value.length > 0 && (
        <ol className="mt-2 flex flex-wrap gap-2">
          {value.map((id) => (
            <li key={id}>
              <button
                type="button"
                onClick={() => onChange(value.filter((x) => x !== id))}
                aria-label={`Quitar ${glossOf(id)}`}
                className="rounded-full bg-teal-50 px-3 py-1 font-mono text-sm text-teal-950 ring-1 ring-teal-300 hover:bg-teal-100"
              >
                {glossOf(id)} <span aria-hidden>×</span>
              </button>
            </li>
          ))}
        </ol>
      )}
      <label htmlFor={searchId} className="mt-2 block text-sm text-slate-600">Busca una seña para agregarla</label>
      <input
        id={searchId}
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          // Enter agrega la primera seña en vez de enviar el formulario a medias.
          if (e.key !== "Enter") return;
          e.preventDefault();
          if (q && options[0]) {
            onChange([...value, options[0].id]);
            setQuery("");
          }
        }}
        className="mt-1 w-full max-w-sm rounded-lg border border-slate-300 bg-white px-3 py-2"
      />
      {options.length > 0 && (
        <div className="mt-2">
          {!q && <p className="text-sm text-slate-600">Están en tu glosa:</p>}
          <ul className="mt-1 flex flex-wrap gap-2">
            {options.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => {
                    onChange([...value, s.id]);
                    setQuery("");
                  }}
                  aria-label={`Agregar ${s.gloss}`}
                  className="rounded-full bg-white px-3 py-1 font-mono text-sm ring-1 ring-slate-300 hover:bg-slate-50"
                >
                  <span aria-hidden>+</span> {s.gloss}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {q && options.length === 0 && <p className="mt-2 text-sm text-slate-600">No hay una seña así en el catálogo. Puedes crearla después como seña suelta.</p>}
    </fieldset>
  );
}
