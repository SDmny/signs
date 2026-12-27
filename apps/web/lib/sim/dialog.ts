/**
 * Motor de diálogo del simulador: una máquina de estados que no depende del
 * modelo (arquitectura, "Diálogos"). Un escenario nuevo es solo otro guion JSON.
 *
 * El mismo guion sirve para los dos papeles; solo cambia el orden de cada turno:
 * - paciente: el personal pregunta en video → el estudiante contesta → resultado → siguiente.
 * - personal: el estudiante hace la pregunta → resultado → el paciente contesta en video → siguiente.
 */
import type { Dialog, DialogRole, DialogTurn } from "../domain/types.ts";

export interface TurnResult {
  turnId: string;
  /** Lo que se reconoció, como texto (nombre deletreado, número, seña). */
  recognized: string;
  passed: boolean;
  attempts: number;
  /** Capas que salieron en rojo en el último intento, para sugerir práctica. */
  weakLayers: string[];
}

/** "contraparte" es el video de la otra persona; "intento" es el turno del estudiante frente a la cámara. */
export type Phase = "contraparte" | "intento" | "resultado" | "fin";

export interface DialogState {
  dialogId: string;
  role: DialogRole;
  turnId: string | null;
  phase: Phase;
  attempts: number;
  results: TurnResult[];
}

export const MAX_ATTEMPTS = 3;

/** Cómo empieza cada turno: el personal siempre habla primero. */
function openingPhase(role: DialogRole): Phase {
  return role === "personal" ? "intento" : "contraparte";
}

export function startDialog(dialog: Dialog, role: DialogRole): DialogState {
  const first = dialog.turns[0];
  return { dialogId: dialog.id, role, turnId: first?.id ?? null, phase: first ? openingPhase(role) : "fin", attempts: 0, results: [] };
}

function nextTurn(dialog: Dialog, state: DialogState): DialogState {
  const next = currentTurn(dialog, state)?.next ?? null;
  if (!next) return { ...state, turnId: null, phase: "fin" };
  return { ...state, turnId: next, phase: openingPhase(state.role), attempts: 0 };
}

export function currentTurn(dialog: Dialog, state: DialogState): DialogTurn | undefined {
  return dialog.turns.find((t) => t.id === state.turnId);
}

/** Se vio el video de la otra persona: el paciente ahora contesta; el personal pasa a la siguiente pregunta. */
export function counterpartDone(dialog: Dialog, state: DialogState): DialogState {
  if (state.phase !== "contraparte") return state;
  return state.role === "personal" ? nextTurn(dialog, state) : { ...state, phase: "intento" };
}

/** Llega un intento del estudiante. */
export function submitAttempt(state: DialogState, attempt: Omit<TurnResult, "turnId" | "attempts">): DialogState {
  if (state.phase !== "intento" || !state.turnId) return state;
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
  return canRetry(state) ? { ...state, phase: "intento" } : state;
}

/** Deja atrás el resultado: el personal ve la respuesta del paciente; el paciente pasa al siguiente turno. */
export function advance(dialog: Dialog, state: DialogState): DialogState {
  if (state.phase !== "resultado") return state;
  return state.role === "personal" ? { ...state, phase: "contraparte" } : nextTurn(dialog, state);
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
