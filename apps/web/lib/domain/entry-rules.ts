/** Reglas de la ficha que se revisan antes de guardar o subir. La base las vuelve a revisar. */
import type { Entry } from "./types.ts";

export type EntryField = "gloss" | "spanish" | "category" | "targetTakes";
export type FieldErrors = Partial<Record<EntryField, string>>;

export function validateEntry(entry: Pick<Entry, EntryField>): FieldErrors {
  const errors: FieldErrors = {};
  if (!entry.spanish.trim()) errors.spanish = "Escribe la frase en español.";
  if (!entry.gloss.trim()) errors.gloss = "Escribe la glosa.";
  if (!entry.category.trim()) errors.category = "Escribe una categoría para agruparla en el catálogo.";
  if (!Number.isInteger(entry.targetTakes) || entry.targetTakes < 1 || entry.targetTakes > 200) errors.targetTakes = "Pide entre 1 y 200 tomas.";
  return errors;
}

export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
export const VIDEO_TYPES = ["video/mp4", "video/webm"] as const;

export interface VideoFile {
  name: string;
  type: string;
  size: number;
}

export function formatMegabytes(bytes: number): string {
  return `${(bytes / 1024 / 1024).toLocaleString("es-MX", { maximumFractionDigits: 1 })} MB`;
}

/** null si el video sirve; si no, qué pasa y cómo arreglarlo. */
export function videoProblem(file: VideoFile): string | null {
  if (!(VIDEO_TYPES as readonly string[]).includes(file.type)) {
    if (file.type === "video/quicktime" || /\.mov$/i.test(file.name)) {
      return "Los videos MOV de iPhone no se ven en todos los navegadores. Expórtalo como MP4 y súbelo de nuevo.";
    }
    return file.type.startsWith("video/") ? "Ese formato de video no se acepta. Usa MP4 o WebM." : "Ese archivo no es un video. Elige un MP4 o WebM.";
  }
  if (file.size === 0) return "El archivo está vacío. Elige otro video.";
  if (file.size > MAX_VIDEO_BYTES) return `El video pesa ${formatMegabytes(file.size)} y el máximo es 50 MB. Recórtalo o bájale la resolución.`;
  return null;
}
