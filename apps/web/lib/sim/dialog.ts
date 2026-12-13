/**
 * Motor de diálogo del simulador: una máquina de estados que no depende del
 * modelo (arquitectura, "Diálogos"). Un escenario nuevo es solo otro guion JSON.
 *
 * Flujo de cada turno: el instructor hace la pregunta en video → el estudiante
 * responde con señas → se muestra lo reconocido y la retroalimentación → siguiente.
 */
import type { Dialog, DialogTurn } from "../domain/types.ts";

export interface TurnResult {
  turnId: string;
  /** Lo que se reconoció, como texto (nombre deletreado, número, seña). */
  recognized: string;
  passed: boolean;
  attempts: number;
  /** Capas que salieron en rojo en el último intento, para sugerir práctica. */
  weakLayers: string[];
}

export type Phase = "instructor" | "respuesta" | "resultado" | "fin";

export interface DialogState {
  dialogId: string;
  turnId: string | null;
  phase: Phase;
  attempts: number;
  results: TurnResult[];
}

export const MAX_ATTEMPTS = 3;

export function startDialog(dialog: Dialog): DialogState {
  return { dialogId: dialog.id, turnId: dialog.turns[0]?.id ?? null, phase: dialog.turns.length ? "instructor" : "fin", attempts: 0, results: [] };
}

export function currentTurn(dialog: Dialog, state: DialogState): DialogTurn | undefined {
  return dialog.turns.find((t) => t.id === state.turnId);
}

/** El instructor terminó la pregunta: toca responder. */
export function instructorDone(state: DialogState): DialogState {
  return state.phase === "instructor" ? { ...state, phase: "respuesta" } : state;
}

/** Llega un intento del estudiante. */
export function submitAttempt(state: DialogState, attempt: Omit<TurnResult, "turnId" | "attempts">): DialogState {
  if (state.phase !== "respuesta" || !state.turnId) return state;
  const attempts = state.attempts + 1;
  const result: TurnResult = { ...attempt, turnId: state.turnId, attempts };
  const results = [...state.results.filter((r) => r.turnId !== state.turnId), result];
  return { ...state, attempts, results, phase: "resultado" };
}

/** ¿Puede repetir? Solo si falló y le quedan intentos. */
export function canRetry(state: DialogState): boolean {
  const last = state.results.find((r) => r.turnId === state.turnId);
  return state.phase === "resultado" && !!last && !last.passed && state.attempts < MAX_ATTEMPTS;
}

export function retry(state: DialogState): DialogState {
  return canRetry(state) ? { ...state, phase: "respuesta" } : state;
}

export function advance(dialog: Dialog, state: DialogState): DialogState {
  if (state.phase !== "resultado") return state;
  const next = currentTurn(dialog, state)?.next ?? null;
  if (!next) return { ...state, turnId: null, phase: "fin" };
  return { ...state, turnId: next, phase: "instructor", attempts: 0 };
}

export interface DialogSummary {
  total: number;
  passed: number;
  firstTry: number;
  toPractice: { turnId: string; weakLayers: string[] }[];
}

export function summarize(dialog: Dialog, state: DialogState): DialogSummary {
  const results = dialog.turns.map((t) => state.results.find((r) => r.turnId === t.id)).filter((r): r is TurnResult => !!r);
  return {
    total: dialog.turns.length,
    passed: results.filter((r) => r.passed).length,
    firstTry: results.filter((r) => r.passed && r.attempts === 1).length,
    toPractice: results.filter((r) => !r.passed || r.weakLayers.length > 0).map((r) => ({ turnId: r.turnId, weakLayers: r.weakLayers })),
  };
}
