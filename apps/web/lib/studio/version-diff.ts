export interface VersionDiff {
  added: number;
  removed: number;
  kept: number;
}

/** Compara las tomas de dos versiones de un paquete por su identificador. */
export function versionDiff(previous: readonly string[], next: readonly string[]): VersionDiff {
  const before = new Set(previous);
  const kept = next.filter((id) => before.has(id)).length;
  return { added: next.length - kept, removed: previous.length - kept, kept };
}

/** Una versión nueva debe tener tomas distintas a la anterior (decisión de SD, 2026-12-28). */
export const hasChanges = ({ added, removed }: VersionDiff) => added + removed > 0;

/** "12 nuevas, 2 retiradas", o "sin cambios". */
export function diffText({ added, removed }: VersionDiff): string {
  const parts: string[] = [];
  if (added) parts.push(added === 1 ? "1 nueva" : `${added} nuevas`);
  if (removed) parts.push(removed === 1 ? "1 retirada" : `${removed} retiradas`);
  return parts.join(", ") || "sin cambios";
}
