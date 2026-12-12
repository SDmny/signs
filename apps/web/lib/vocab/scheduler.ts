"use client";

/**
 * Repetición espaciada con ts-fsrs (AD-09). FSRS estima cuánto recuerdas cada
 * tarjeta (estabilidad y dificultad) y la programa justo antes de que la
 * olvides. Cada calificación (Otra vez, Difícil, Bien, Fácil) mueve la fecha.
 */
import { DefaultScheduler, Rating } from "ts-fsrs";

export type Grade = typeof Rating.Again | typeof Rating.Hard | typeof Rating.Good | typeof Rating.Easy;

export const GRADES: { grade: Grade; label: string; tone: "danger" | "secondary" | "primary" }[] = [
  { grade: Rating.Again, label: "Otra vez", tone: "danger" },
  { grade: Rating.Hard, label: "Difícil", tone: "secondary" },
  { grade: Rating.Good, label: "Bien", tone: "primary" },
  { grade: Rating.Easy, label: "Fácil", tone: "secondary" },
];

export const GOOD = Rating.Good;
export const AGAIN = Rating.Again;

type Scheduler = Awaited<ReturnType<typeof DefaultScheduler<"FSRS-7">>>;
export type FsrsCard = Parameters<Scheduler["review"]>[0]["card"];
let scheduler: Promise<Scheduler> | null = null;

export type { Scheduler };
export function getScheduler(): Promise<Scheduler> {
  scheduler ??= DefaultScheduler<"FSRS-7">({ version: "FSRS-7", enableFuzz: false, desiredRetention: 0.9 });
  return scheduler;
}

/** En localStorage las fechas quedan como texto; aquí se vuelven a Date. */
export function revive(raw: unknown): FsrsCard {
  const c = raw as Record<string, unknown>;
  return { ...c, dueAt: new Date(c.dueAt as string), lastReviewAt: c.lastReviewAt ? new Date(c.lastReviewAt as string) : null } as FsrsCard;
}

export function intervalLabel(from: Date, to: Date): string {
  const min = Math.max(1, Math.round((to.getTime() - from.getTime()) / 60000));
  if (min < 60) return `${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h`;
  const d = Math.round(h / 24);
  return d < 31 ? `${d} d` : `${Math.round(d / 30)} mes`;
}
