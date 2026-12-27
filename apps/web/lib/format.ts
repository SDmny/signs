/** Fechas en español de México y zona horaria fija para que servidor y navegador coincidan. */
const DATE = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Mexico_City" });

export function formatDate(iso: string): string {
  return DATE.format(new Date(iso));
}

export function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

export function percent(x: number): string {
  return `${Math.round(x * 100)} %`;
}

/** Renglón del historial de un recorte. */
export const trimText = (startMs: number, endMs: number) => `Recortada de otra toma, de ${seconds(startMs)} a ${seconds(endMs)}`;
