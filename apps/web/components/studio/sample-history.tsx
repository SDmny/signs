"use client";

import { useEffect, useState } from "react";
import { Card, Notice } from "@/components/ui/primitives";
import { useSource } from "@/lib/data/provider";
import type { SampleEvent } from "@/lib/data/mock-source.ts";
import type { Result } from "@/lib/domain/samples.ts";
import type { Sample } from "@/lib/domain/types.ts";
import { formatDate } from "@/lib/format.ts";

/** Cambios de la toma según la bitácora (E01-REQ-11). Se vuelve a leer cuando cambia de estado. */
export function SampleHistory({ sample, signerName }: { sample: Sample; signerName?: string }) {
  const source = useSource();
  const [history, setHistory] = useState<Result<SampleEvent[]> | null>(null);

  useEffect(() => {
    let current = true;
    void source.sampleHistory(sample.id).then((r) => {
      if (current) setHistory(r);
    });
    return () => {
      current = false;
    };
  }, [source, sample.id, sample.state, sample.unregistered]);

  return (
    <Card>
      <h2 className="mb-3 text-lg font-bold">Historial</h2>
      <ol aria-label="Historial de la toma" className="flex flex-col gap-2 text-slate-700">
        {!sample.derivedFrom && <Row at={sample.createdAt} text={`Grabada por ${signerName ?? "su autor"}`} />}
        {history?.ok && history.value.map((e) => <Row key={e.id} at={e.at} text={e.text} />)}
      </ol>
      {history?.ok === false && <Notice kind="error" className="mt-3">{history.error}</Notice>}
    </Card>
  );
}

function Row({ at, text }: { at: string; text: string }) {
  return (
    <li>
      <span className="text-sm text-slate-500">{formatDate(at)}</span> · {text}
    </li>
  );
}
