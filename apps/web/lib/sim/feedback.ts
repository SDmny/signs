/**
 * Retroalimentación por capa (AD-08). El reconocedor real compara la seña del
 * estudiante con la plantilla usando DTW y da una distancia por capa; aquí se
 * recibe ya convertida en una calificación de 0 (muy distinta) a 1 (igual).
 *
 * Las reglas de mensajes dependen de los rasgos no manuales que declara la
 * frase: si es pregunta sí/no y el rostro sale mal, el mensaje habla de subir
 * las cejas; si es pregunta qu, de fruncirlas.
 */
import type { Entry } from "../domain/types.ts";

export type Layer = "manos" | "trayectoria" | "rostro";
export type Level = "verde" | "amarillo" | "rojo";

export interface LayerScores {
  manos: number;
  trayectoria: number;
  rostro: number;
}

export interface LayerFeedback {
  layer: Layer;
  level: Level;
  score: number;
  message: string;
}

export interface Thresholds {
  green: number;
  yellow: number;
}

/** Valores iniciales; los reales salen de thresholds.json junto al modelo. */
export const DEFAULT_THRESHOLDS: Thresholds = { green: 0.75, yellow: 0.5 };

export const LAYER_LABEL: Record<Layer, string> = {
  manos: "Configuración de manos",
  trayectoria: "Trayectoria y ubicación",
  rostro: "Expresión facial",
};

export function levelFor(score: number, t: Thresholds = DEFAULT_THRESHOLDS): Level {
  if (score >= t.green) return "verde";
  if (score >= t.yellow) return "amarillo";
  return "rojo";
}

function faceMessage(entry: Entry, level: Level): string {
  if (level === "verde") return "Expresión correcta.";
  if (entry.nonManual.includes("pregunta_si_no")) return "Sube las cejas: es una pregunta de sí o no.";
  if (entry.nonManual.includes("pregunta_qu")) return "Frunce las cejas: es una pregunta qu (qué, cómo, dónde…).";
  return "Revisa la expresión del rostro del video maestro.";
}

const MESSAGES: Record<Exclude<Layer, "rostro">, Record<Level, string>> = {
  manos: {
    verde: "Forma de las manos correcta.",
    amarillo: "Casi: revisa la forma de la mano dominante.",
    rojo: "La forma de las manos no coincide; mira el video maestro en cámara lenta.",
  },
  trayectoria: {
    verde: "Movimiento y lugar correctos.",
    amarillo: "Casi: el movimiento queda corto o fuera de lugar.",
    rojo: "El movimiento o el lugar no coinciden con la seña.",
  },
};

export function layerFeedback(entry: Entry, scores: LayerScores, t: Thresholds = DEFAULT_THRESHOLDS): LayerFeedback[] {
  return (["manos", "trayectoria", "rostro"] as const).map((layer) => {
    const score = scores[layer];
    const level = levelFor(score, t);
    const message = layer === "rostro" ? faceMessage(entry, level) : MESSAGES[layer][level];
    return { layer, level, score, message };
  });
}

/** La seña cuenta como lograda si ninguna capa sale en rojo. */
export function passed(feedback: readonly LayerFeedback[]): boolean {
  return feedback.every((f) => f.level !== "rojo");
}

/**
 * Resultados simulados mientras no hay modelo (Historia 2.1). En la demo se
 * elige uno para mostrar cada caso.
 */
export type SimOutcome = "correcta" | "corregir_rostro" | "corregir_manos" | "no_reconocida";

export const SIM_OUTCOME_LABEL: Record<SimOutcome, string> = {
  correcta: "Seña correcta",
  corregir_rostro: "Expresión facial incorrecta",
  corregir_manos: "Forma de mano dudosa",
  no_reconocida: "No se reconoce",
};

export function simulatedScores(outcome: SimOutcome, jitter: () => number = Math.random): LayerScores {
  const j = () => (jitter() - 0.5) * 0.08;
  switch (outcome) {
    case "correcta":
      return { manos: 0.9 + j(), trayectoria: 0.88 + j(), rostro: 0.86 + j() };
    case "corregir_rostro":
      return { manos: 0.88 + j(), trayectoria: 0.85 + j(), rostro: 0.3 + j() };
    case "corregir_manos":
      return { manos: 0.62 + j(), trayectoria: 0.8 + j(), rostro: 0.82 + j() };
    case "no_reconocida":
      return { manos: 0.2 + j(), trayectoria: 0.25 + j(), rostro: 0.5 + j() };
  }
}
