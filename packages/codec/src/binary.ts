/**
 * Tipos binarios del archivo de toma (arquitectura, "Reglas de codificación").
 * Sin `Buffer` ni `zlib`: el mismo código corre en Node, en el navegador y en un Web Worker.
 */

export const SCALE = 0.0001;
export const INT16_MIN = -32768;
export const INT16_MAX = 32767;

/** Cuántos valores se recortaron por salir del rango de int16 (±3.27). */
export interface EncodeStats {
  clamped: number;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Cuantiza a int16 little-endian (valor = entero × 0.0001). Pone en 0 los cuadros sin detección. */
export function packInt16(values: ArrayLike<number>, perFrame: number, present: readonly boolean[] | null, stats: EncodeStats): Uint8Array {
  const out = new Uint8Array(values.length * 2);
  const view = new DataView(out.buffer);
  for (let i = 0; i < values.length; i++) {
    let q = 0;
    if (present === null || present[Math.floor(i / perFrame)]) {
      q = Math.round(values[i] / SCALE);
      if (q > INT16_MAX || q < INT16_MIN) {
        q = q > INT16_MAX ? INT16_MAX : INT16_MIN;
        stats.clamped++;
      }
    }
    view.setInt16(i * 2, q, true);
  }
  return out;
}

export function unpackInt16(bytes: Uint8Array): Float64Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Float64Array(bytes.byteLength / 2);
  for (let i = 0; i < out.length; i++) out[i] = view.getInt16(i * 2, true) * SCALE;
  return out;
}

/** Valores de 0 a 1 a uint8 (entero / 255). */
export function packUint8Unit(values: ArrayLike<number>): Uint8Array {
  const out = new Uint8Array(values.length);
  for (let i = 0; i < values.length; i++) out[i] = Math.round(Math.min(1, Math.max(0, values[i])) * 255);
  return out;
}

export function unpackUint8Unit(bytes: Uint8Array): Float64Array {
  return Float64Array.from(bytes, (b) => b / 255);
}

export function packUint32(values: ArrayLike<number>): Uint8Array {
  const out = new Uint8Array(values.length * 4);
  const view = new DataView(out.buffer);
  for (let i = 0; i < values.length; i++) view.setUint32(i * 4, values[i], true);
  return out;
}

export function unpackUint32(bytes: Uint8Array): Uint32Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Uint32Array(bytes.byteLength / 4);
  for (let i = 0; i < out.length; i++) out[i] = view.getUint32(i * 4, true);
  return out;
}

export function packFloat32(values: ArrayLike<number>): Uint8Array {
  const out = new Uint8Array(values.length * 4);
  const view = new DataView(out.buffer);
  for (let i = 0; i < values.length; i++) view.setFloat32(i * 4, values[i], true);
  return out;
}

export function unpackFloat32(bytes: Uint8Array): Float32Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Float32Array(bytes.byteLength / 4);
  for (let i = 0; i < out.length; i++) out[i] = view.getFloat32(i * 4, true);
  return out;
}

/** Bitset: el bit (i % 8) del byte ⌊i / 8⌋ vale 1 si el cuadro i tiene detección. */
export function packBitset(flags: readonly boolean[]): Uint8Array {
  const out = new Uint8Array(Math.ceil(flags.length / 8));
  flags.forEach((on, i) => {
    if (on) out[i >> 3] |= 1 << (i & 7);
  });
  return out;
}

export function unpackBitset(bytes: Uint8Array, count: number): boolean[] {
  const out: boolean[] = [];
  for (let i = 0; i < count; i++) out.push((bytes[i >> 3] & (1 << (i & 7))) !== 0);
  return out;
}

async function pipeThrough(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const piped = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(piped).arrayBuffer());
}

export const gzip = (bytes: Uint8Array) => pipeThrough(bytes, new CompressionStream("gzip"));
export const gunzip = (bytes: Uint8Array) => pipeThrough(bytes, new DecompressionStream("gzip"));

/** ¿Empieza con la firma de gzip (1f 8b)? */
export const isGzip = (bytes: Uint8Array) => bytes.length > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
