import type { Entry } from "../domain/types.ts";
import { syntheticSign, type SkeletonFrame } from "./synthetic.ts";

const cache = new Map<string, SkeletonFrame[]>();

/** Varias señas seguidas, por ejemplo un nombre deletreado o la respuesta del paciente. */
export function framesForSigns(entries: readonly Pick<Entry, "id" | "nonManual" | "kind">[]): SkeletonFrame[] {
  return entries.flatMap((e) => framesForEntry(e));
}

/** Cuadros sintéticos de una entrada, con las cejas que pide su rasgo no manual. */
export function framesForEntry(entry: Pick<Entry, "id" | "nonManual" | "kind">, variant = ""): SkeletonFrame[] {
  const key = entry.id + variant;
  let frames = cache.get(key);
  if (!frames) {
    const brows = entry.nonManual.includes("pregunta_si_no") ? 1 : entry.nonManual.includes("pregunta_qu") ? -1 : 0;
    frames = syntheticSign(key, { brows, frames: entry.kind === "phrase" ? 120 : 75 });
    cache.set(key, frames);
  }
  return frames;
}
