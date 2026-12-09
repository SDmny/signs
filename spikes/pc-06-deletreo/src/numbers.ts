/**
 * PC-06 · De una secuencia de señas de número a su valor.
 *
 * Cómo seña SD los números (frases-beta.md, 2026-12-09):
 * - Del 0 al 19 cada número tiene su propia seña: una sola seña es el número.
 * - Desde el 20 hay decenas (20, 30... 90).
 * - Dos cifras se aceptan de dos formas, y ambas dan el mismo valor:
 *   decena + unidad (TREINTA UNO = 31) o dígitos seguidos (TRES UNO = 31).
 */

export type NumberForm = "una seña" | "decena + unidad" | "dígitos seguidos";

export type ParsedNumber = { ok: true; value: number; form: NumberForm } | { ok: false; reason: string };

const isDigit = (n: number) => Number.isInteger(n) && n >= 0 && n <= 9;
const isDecade = (n: number) => Number.isInteger(n) && n >= 20 && n <= 90 && n % 10 === 0;
const isOwnSign = (n: number) => Number.isInteger(n) && n >= 0 && n <= 19;

export function parseNumber(tokens: readonly (string | number)[]): ParsedNumber {
  const values = tokens.map(Number);
  if (values.length === 0) return { ok: false, reason: "no se reconoció ninguna seña de número" };
  if (values.some((v) => !isOwnSign(v) && !isDecade(v))) return { ok: false, reason: `seña desconocida en ${tokens.join(" ")}` };
  if (values.length === 1) return { ok: true, value: values[0], form: "una seña" };
  if (values.length === 2 && isDecade(values[0]) && isDigit(values[1]) && values[1] > 0) {
    return { ok: true, value: values[0] + values[1], form: "decena + unidad" };
  }
  if (values.every(isDigit)) return { ok: true, value: Number(values.join("")), form: "dígitos seguidos" };
  return { ok: false, reason: `forma no reconocida: ${tokens.join(" ")}` };
}

/** Las dos formas de señar un número de 20 a 99 (para guiar los intentos de prueba). */
export function waysToSign(value: number): string[][] {
  if (isOwnSign(value)) return [[String(value)]];
  if (value < 20 || value > 99) return [[...String(value)]];
  const tens = Math.floor(value / 10) * 10;
  const unit = value % 10;
  const decade = unit === 0 ? [String(tens)] : [String(tens), String(unit)];
  return [decade, [...String(value)]];
}
