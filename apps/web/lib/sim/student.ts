import type { StudentProfile } from "../domain/types.ts";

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

export interface DialogRecord {
  dialogId: string;
  at: string;
  passed: number;
  total: number;
}

/** Paquete descargado → versión que tiene el dispositivo. */
export type Downloads = Record<string, string>;

export const NO_PROFILE: StudentProfile | null = null;
export const NO_DOWNLOADS: Downloads = {};
export const NO_HISTORY: DialogRecord[] = [];
