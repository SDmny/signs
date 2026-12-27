/**
 * Rasgos no manuales: lo que hacen el rostro, la cabeza y el torso (lista fija de la
 * Fase 1, RF-02). Un rasgo puede pedirse en toda la frase o solo en una seña (segmento).
 */
import type { NonManual, SegmentTrait } from "./types.ts";

export const NON_MANUAL_LABEL: Record<NonManual, string> = {
  pregunta_qu: "Pregunta qu",
  pregunta_si_no: "Pregunta sí/no",
  negacion: "Negación",
  intensidad: "Intensidad",
  inclinacion_cabeza: "Inclinación de cabeza",
  inclinacion_torso: "Inclinación de torso",
  mirada: "Mirada",
  gesto_boca: "Gesto de boca",
};

export const NON_MANUAL_HELP: Record<NonManual, string> = {
  pregunta_qu: "Cejas fruncidas: qué, cómo, dónde, cuánto.",
  pregunta_si_no: "Cejas arriba: se contesta con sí o no.",
  negacion: "La cabeza se mueve de lado a lado.",
  intensidad: "El rostro marca «mucho» o «muy».",
  inclinacion_cabeza: "La cabeza se inclina hacia un lado o al frente.",
  inclinacion_torso: "El cuerpo se inclina o gira.",
  mirada: "Los ojos señalan a alguien o a un lugar.",
  gesto_boca: "La boca acompaña a la seña.",
};

export const NON_MANUALS = Object.keys(NON_MANUAL_LABEL) as NonManual[];

export function isNonManual(value: unknown): value is NonManual {
  return typeof value === "string" && Object.hasOwn(NON_MANUAL_LABEL, value);
}

/** Las señas de una glosa, en orden: «TÚ DOLOR DÓNDE» → tres segmentos. */
export function segmentsOf(gloss: string): string[] {
  return gloss.trim().split(/\s+/).filter(Boolean);
}

/** Agrega o quita un rasgo en una seña de la frase. */
export function toggleSegmentTrait(traits: readonly SegmentTrait[], segment: number, gloss: string, type: NonManual): SegmentTrait[] {
  const rest = traits.filter((t) => !(t.segment === segment && t.type === type));
  return rest.length < traits.length ? rest : [...traits, { segment, gloss, type }];
}

/**
 * Al cambiar la glosa, cada rasgo sigue a su seña: si cambió de lugar, se mueve con ella; si
 * solo se corrigió su texto (mismo número de señas), se queda; si la seña ya no está, se quita
 * para no marcar otra por error.
 */
export function realignTraits(traits: readonly SegmentTrait[], previousGloss: string, gloss: string): SegmentTrait[] {
  const segments = segmentsOf(gloss);
  const sameLength = segmentsOf(previousGloss).length === segments.length;
  return traits.flatMap((t) => {
    if (segments[t.segment] === t.gloss) return [t];
    const moved = segments.indexOf(t.gloss);
    if (moved !== -1) return [{ ...t, segment: moved }];
    return sameLength ? [{ ...t, gloss: segments[t.segment] }] : [];
  });
}

/** Fruncir y subir las cejas a la vez es imposible: aviso, no error. */
export function hasBrowConflict(traits: readonly NonManual[]): boolean {
  return traits.includes("pregunta_qu") && traits.includes("pregunta_si_no");
}
