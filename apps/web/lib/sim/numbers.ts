/**
 * Convierte una secuencia de señas de número al número que significa, con las
 * reglas de SD (2026-12-09):
 * - Del 0 al 19 cada número tiene su propia seña.
 * - Desde el 20 hay decenas (20, 30… 90).
 * - Un número de dos cifras se acepta como decena + unidad (TREINTA UNO = 31)
 *   o como dígitos seguidos (TRES UNO = 31).
 * Devuelve null si la secuencia no forma un número válido.
 */
export function composeNumber(tokens: readonly number[]): number | null {
  if (tokens.length === 0) return null;
  if (tokens.some((t) => !Number.isInteger(t) || t < 0 || (t > 19 && t % 10 !== 0) || t > 90)) return null;
  if (tokens.length === 1) return tokens[0];
  if (tokens.length === 2 && tokens[0] >= 20 && tokens[1] >= 1 && tokens[1] <= 9) return tokens[0] + tokens[1];
  if (tokens.every((t) => t <= 9)) {
    if (tokens[0] === 0) return null;
    return Number(tokens.join(""));
  }
  return null;
}

/** Glosa en español de una seña de número, para mostrar lo que se reconoció. */
export function numberGloss(n: number): string {
  const names = [
    "CERO", "UNO", "DOS", "TRES", "CUATRO", "CINCO", "SEIS", "SIETE", "OCHO", "NUEVE",
    "DIEZ", "ONCE", "DOCE", "TRECE", "CATORCE", "QUINCE", "DIECISÉIS", "DIECISIETE", "DIECIOCHO", "DIECINUEVE",
  ];
  const tens: Record<number, string> = { 20: "VEINTE", 30: "TREINTA", 40: "CUARENTA", 50: "CINCUENTA", 60: "SESENTA", 70: "SETENTA", 80: "OCHENTA", 90: "NOVENTA" };
  return names[n] ?? tens[n] ?? String(n);
}
