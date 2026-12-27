import type { DialogRole, StudentProfile } from "../domain/types.ts";

export const STUDENT_KEY = {
  profile: "lsm-estudiante-perfil",
  downloads: "lsm-estudiante-descargas",
  history: "lsm-estudiante-dialogos",
  cards: "lsm-estudiante-tarjetas",
} as const;

export const PROFILE_LABEL: Record<StudentProfile, string> = {
  paramedico: "Paramédico",
  recepcion: "Recepción",
  trabajo_social: "Trabajo Social",
};

export const PROFILE_TEXT: Record<StudentProfile, string> = {
  paramedico: "Atención en ambulancia y urgencias: síntomas, dolor y datos básicos.",
  recepcion: "Primer contacto en ventanilla: nombre, edad y motivo de la visita.",
  trabajo_social: "Entrevista y seguimiento: cómo se siente, desde cuándo, con quién vive.",
};

export const ROLES: readonly DialogRole[] = ["personal", "paciente"];

export const ROLE_LABEL: Record<DialogRole, string> = { personal: "Personal", paciente: "Paciente" };

export const ROLE_TEXT: Record<DialogRole, string> = {
  personal: "Tú haces las preguntas en LSM y el paciente te contesta en video.",
  paciente: "El personal te pregunta en video y tú contestas en LSM.",
};

export function otherRole(role: DialogRole): DialogRole {
  return role === "personal" ? "paciente" : "personal";
}

export interface DialogRecord {
  dialogId: string;
  /** Los registros anteriores a los dos papeles no lo traen: eran de paciente. */
  role?: DialogRole;
  at: string;
  passed: number;
  total: number;
}

/** Paquete descargado → versión que tiene el dispositivo. */
export type Downloads = Record<string, string>;

export const NO_PROFILE: StudentProfile | null = null;
export const NO_DOWNLOADS: Downloads = {};
export const NO_HISTORY: DialogRecord[] = [];

export function recordRole(record: DialogRecord): DialogRole {
  return record.role ?? "paciente";
}

/** Mejor resultado (0 a 1) de un diálogo en un papel; null si no se ha intentado. */
export function bestResult(history: readonly DialogRecord[], dialogId: string, role: DialogRole): number | null {
  const scores = history.filter((h) => h.dialogId === dialogId && recordRole(h) === role).map((h) => h.passed / h.total);
  return scores.length ? Math.max(...scores) : null;
}
