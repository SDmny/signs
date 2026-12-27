/** Un tramo de una toma. Copia los valores tal cual: no vuelve a detectar ni a normalizar nada. */
import type { RawTake } from "./take.ts";

/** Cuadros de `start` a `end`, sin incluir `end`. El tiempo vuelve a empezar en 0. */
export function sliceTake<T extends RawTake>(raw: T, start: number, end: number): T {
  const { frameCount } = raw;
  if (!(Number.isInteger(start) && Number.isInteger(end) && start >= 0 && start < end && end <= frameCount)) {
    throw new RangeError(`Tramo inválido: ${start} a ${end} de ${frameCount} cuadros`);
  }
  const cut = Object.fromEntries(
    Object.entries(raw).map(([key, value]) => {
      if (key === "mask") return [key, Object.fromEntries(Object.entries(raw.mask).map(([layer, flags]) => [layer, flags.slice(start, end)]))];
      if (!ArrayBuffer.isView(value)) return [key, value];
      const values = value as Float64Array;
      const perFrame = values.length / frameCount;
      return [key, values.slice(start * perFrame, end * perFrame)];
    }),
  ) as T;
  const from = cut.timestampsMs[0];
  return { ...cut, frameCount: end - start, timestampsMs: cut.timestampsMs.map((t) => t - from) };
}
