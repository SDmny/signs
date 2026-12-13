/**
 * Texto de lo que el reconocedor "entendió" para cada tipo de respuesta.
 * En la demo el valor lo elige quien presenta; con el modelo real llegará la
 * secuencia de señas y se armará igual.
 */
import type { AnswerType } from "../domain/types.ts";
import { composeNumber, numberGloss } from "./numbers.ts";

export const DEFAULT_ANSWER: Record<AnswerType, string> = {
  deletreo: "ANA",
  numero: "34",
  si_no: "SÍ",
  sentimiento: "CANSADO",
  parte_cuerpo: "ESTÓMAGO",
  tiempo: "DOS DÍA",
  comida: "PAN",
};

/** Señas de número que forman n, en la forma decena + unidad. */
export function numberTokens(n: number): number[] {
  if (n < 20) return [n];
  const tens = Math.floor(n / 10) * 10;
  return n % 10 === 0 ? [tens] : [tens, n % 10];
}

export function describeAnswer(type: AnswerType, raw: string): { signs: string; meaning: string } {
  const value = raw.trim().toUpperCase();
  if (type === "deletreo") {
    const letters = value.replace(/[^A-ZÑ]/g, "").split("");
    return { signs: letters.join(" · "), meaning: letters.join("") || "—" };
  }
  if (type === "numero") {
    const n = Number.parseInt(value, 10);
    if (!Number.isFinite(n) || n < 0 || n > 99) return { signs: value, meaning: "no es un número" };
    const tokens = numberTokens(n);
    return { signs: tokens.map(numberGloss).join(" "), meaning: String(composeNumber(tokens)) };
  }
  return { signs: value, meaning: value };
}
