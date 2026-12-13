/** Archivo `.lsm.json.gz` ⇄ toma, validando el esquema en las dos direcciones. */
import type { SampleDocument } from "@signs/schema";
import { gunzip, gzip, isGzip, sha256Hex, type EncodeStats } from "./binary.ts";
import { decodeSample, encodeSample, type RawTake, type TakeMeta } from "./take.ts";
import { assertValid } from "./validate.ts";

export interface TakeFile {
  bytes: Uint8Array;
  sha256: string;
  doc: SampleDocument;
}

/** Toma → bytes del archivo `.lsm.json.gz` y su sha256. Falla si el resultado no cumple el esquema. */
export async function writeTakeFile(raw: RawTake, meta: TakeMeta, stats?: EncodeStats): Promise<TakeFile> {
  const doc = encodeSample(raw, meta, stats);
  assertValid("sample", doc);
  const bytes = await gzip(new TextEncoder().encode(JSON.stringify(doc)));
  return { bytes, sha256: await sha256Hex(bytes), doc };
}

/**
 * Bytes → documento validado y toma. Acepta el archivo comprimido o ya descomprimido:
 * si un servidor lo manda con `Content-Encoding: gzip`, el navegador lo descomprime antes (PC-04, hallazgo 7).
 */
export async function readTakeFile(bytes: Uint8Array): Promise<{ doc: SampleDocument; raw: RawTake }> {
  const json = isGzip(bytes) ? await gunzip(bytes) : bytes;
  const doc = JSON.parse(new TextDecoder().decode(json)) as unknown;
  assertValid("sample", doc);
  const sample = doc as SampleDocument;
  return { doc: sample, raw: decodeSample(sample) };
}
