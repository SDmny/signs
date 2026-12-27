"use client";

import { useEffect, useState } from "react";
import { Notice } from "@/components/ui/primitives";
import { useSource } from "@/lib/data/provider";
import type { Entry, Sample } from "@/lib/domain/types.ts";
import { framesForEntry } from "@/lib/skeleton/for-entry.ts";
import type { TakeFrames } from "@/lib/skeleton/from-take.ts";
import { SkeletonPlayer, type SkeletonPlayerProps } from "./skeleton-player";

type Props = Omit<SkeletonPlayerProps, "frames" | "fps" | "aspect" | "example"> & { sample: Sample; entry: Entry };

/** Los puntos de una toma: los grabados si tiene archivo; si es de ejemplo, un esqueleto inventado que lo dice. */
export function TakePlayer({ sample, entry, ...player }: Props) {
  if (sample.file === "falta") return <Notice kind="info">Los puntos de esta toma no están en este equipo. Un borrador se queda donde se grabó, y el archivo de una toma descartada o retirada se borra.</Notice>;
  if (!sample.file) return <SkeletonPlayer frames={framesForEntry(entry, sample.id)} {...player} />;
  return <RecordedTake key={sample.id} sample={sample} {...player} />;
}

function RecordedTake({ sample, ...player }: Omit<Props, "entry">) {
  const source = useSource();
  const [take, setTake] = useState<TakeFrames | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    const load = async () => {
      const file = await source.readTake(sample.id);
      if (!file.ok) throw new Error(file.error);
      const [{ readTakeFile }, { framesFromTake }] = await Promise.all([import("@signs/codec"), import("@/lib/skeleton/from-take.ts")]);
      const { doc, raw } = await readTakeFile(file.value);
      if (current) setTake(framesFromTake(doc, raw));
    };
    load().catch((err: Error) => {
      if (current) setError(err.message);
    });
    return () => {
      current = false;
    };
  }, [source, sample.id]);

  if (error) return <Notice kind="error">{error}</Notice>;
  if (!take) return <div role="status" className="grid aspect-video w-full place-items-center rounded-xl bg-slate-200 text-slate-700">Cargando puntos…</div>;
  return <SkeletonPlayer {...take} example={false} {...player} />;
}
