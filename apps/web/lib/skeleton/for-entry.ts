import type { Entry } from "../domain/types.ts";
import { syntheticSign, type SkeletonFrame } from "./synthetic.ts";

const cache = new Map<string, SkeletonFrame[]>();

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
