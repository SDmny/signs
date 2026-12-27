"use client";

import { useState } from "react";
import { Notice } from "@/components/ui/primitives";
import { NON_MANUALS, NON_MANUAL_HELP, NON_MANUAL_LABEL, hasBrowConflict, segmentsOf, toggleSegmentTrait } from "@/lib/domain/non-manual.ts";
import type { NonManual, SegmentTrait } from "@/lib/domain/types.ts";

/** Marca los rasgos obligatorios de la frase completa y, si hace falta, de una sola seña. */
export function TraitEditor({
  gloss,
  nonManual,
  segmentTraits,
  onChange,
}: {
  gloss: string;
  nonManual: NonManual[];
  segmentTraits: SegmentTrait[];
  onChange: (next: { nonManual: NonManual[]; segmentTraits: SegmentTrait[] }) => void;
}) {
  const segments = segmentsOf(gloss);
  const [bySignOpen, setBySignOpen] = useState(segmentTraits.length > 0);
  const toggle = (type: NonManual) =>
    onChange({ segmentTraits, nonManual: nonManual.includes(type) ? nonManual.filter((t) => t !== type) : [...nonManual, type] });

  return (
    <div className="flex flex-col gap-5">
      <fieldset>
        <legend className="font-semibold text-slate-800">En toda la frase</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {NON_MANUALS.map((type) => {
            const on = nonManual.includes(type);
            return (
              <label key={type} className={`flex cursor-pointer items-start gap-3 rounded-xl p-3 ring-1 ${on ? "bg-violet-50 ring-violet-400" : "bg-white ring-slate-300 hover:bg-slate-50"}`}>
                <input type="checkbox" className="mt-1 size-4 shrink-0 accent-violet-700" checked={on} onChange={() => toggle(type)} />
                <span>
                  <span className="font-semibold">{NON_MANUAL_LABEL[type]}</span>
                  <span className="block text-sm text-slate-600">{NON_MANUAL_HELP[type]}</span>
                </span>
              </label>
            );
          })}
        </div>
        {hasBrowConflict(nonManual) && (
          <Notice kind="warn" className="mt-3">Marcaste cejas fruncidas y cejas arriba en la misma frase. Si cada una va en una seña distinta, márcalas abajo, seña por seña.</Notice>
        )}
      </fieldset>

      {segments.length > 0 && (
        <details className="rounded-xl p-3 ring-1 ring-slate-300" open={bySignOpen} onToggle={(e) => setBySignOpen(e.currentTarget.open)}>
          <summary className="cursor-pointer font-semibold text-slate-800">Solo en una seña (opcional)</summary>
          <p className="mt-1 text-sm text-slate-600">Úsalo cuando el rasgo va en una sola parte de la frase.</p>
          <ol className="mt-3 flex flex-col gap-3">
            {segments.map((sign, i) => (
              <li key={`${i}-${sign}`}>
                <fieldset className="flex flex-wrap items-center gap-1.5">
                  <legend className="mb-1 font-mono font-bold">{i + 1}. {sign}</legend>
                  {NON_MANUALS.map((type) => {
                    const on = segmentTraits.some((t) => t.segment === i && t.type === type);
                    return (
                      <button
                        key={type}
                        type="button"
                        aria-pressed={on}
                        onClick={() => onChange({ nonManual, segmentTraits: toggleSegmentTrait(segmentTraits, i, sign, type) })}
                        className={`rounded-full px-3 py-1 text-sm font-medium ring-1 focus-visible:outline-3 focus-visible:outline-teal-600 ${on ? "bg-violet-700 text-white ring-violet-700" : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50"}`}
                      >
                        {NON_MANUAL_LABEL[type]}
                      </button>
                    );
                  })}
                </fieldset>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}
