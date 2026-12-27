"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Notice } from "@/components/ui/primitives";
import { useSource } from "@/lib/data/provider";
import type { Sample } from "@/lib/domain/types.ts";
import { seconds } from "@/lib/format.ts";

/** Inicio y fin, en fracción de 0 a 1 de la toma. */
export type Range = [number, number];
const FULL: Range = [0, 1];
/** Distancia mínima entre los dos controles. */
const GAP = 0.05;

/** Quita el principio y el final de una toma (E01-REQ-10). Crea otra toma y abre su página. */
export function TrimPanel({ sample, range, onRange }: { sample: Sample; range: Range; onRange: (range: Range) => void }) {
  const source = useSource();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [start, end] = range;
  const total = sample.quality.durationMs;
  const startMs = Math.round(start * total);
  const endMs = Math.round(end * total);
  const whole = start === 0 && end === 1;

  const trim = async () => {
    setBusy(true);
    const r = await source.trimSample(sample.id, startMs, endMs);
    setBusy(false);
    if (r.ok) router.push(`/studio/tomas/${r.value.id}`);
    else setError(r.error);
  };

  return (
    <fieldset disabled={busy} className="mt-4 rounded-xl bg-slate-50 p-4">
      <legend className="px-1 font-semibold">Recortar</legend>
      <p className="text-sm text-slate-600">Quita lo que sobra antes y después de la seña. El recorte se guarda como una toma nueva y esta no cambia.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-semibold">
          Inicio: {seconds(startMs)}
          <input type="range" min={0} max={1 - GAP} step={0.01} value={start} aria-valuetext={seconds(startMs)} onChange={(e) => onRange([Math.min(Number(e.target.value), end - GAP), end])} className="mt-1 w-full accent-teal-700" />
        </label>
        <label className="text-sm font-semibold">
          Fin: {seconds(endMs)}
          <input type="range" min={GAP} max={1} step={0.01} value={end} aria-valuetext={seconds(endMs)} onChange={(e) => onRange([start, Math.max(Number(e.target.value), start + GAP)])} className="mt-1 w-full accent-teal-700" />
        </label>
      </div>
      {error && <Notice kind="error" className="mt-3">{error}</Notice>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button variant="secondary" disabled={whole || busy} onClick={() => void trim()}>
          {busy ? "Recortando…" : whole ? "Guardar recorte" : `Guardar recorte de ${seconds(endMs - startMs)}`}
        </Button>
        {!whole && <Button variant="ghost" onClick={() => onRange(FULL)}>Ver toda la toma</Button>}
      </div>
    </fieldset>
  );
}
