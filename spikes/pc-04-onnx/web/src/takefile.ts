/** PC-04 · Lee una toma `.lsm.json.gz` con el codec de PC-03 y conserva la entrada y sus segmentos. */
import { decodeTake, gunzip, type EncodedTake, type RawTake } from "../../../pc-03-codec/codec.ts";

export interface SegmentInfo {
  gloss: string;
  start_frame: number;
  end_frame: number;
}

export interface LabeledTake {
  raw: RawTake;
  entryId: string;
  sampleId: string;
  segments: SegmentInfo[];
}

/** ¿Empieza con la firma de gzip (1f 8b)? */
export const isGzip = (b: Uint8Array) => b.length > 2 && b[0] === 0x1f && b[1] === 0x8b;

export async function readLabeledTake(bytes: Uint8Array): Promise<LabeledTake> {
  // Si un servidor la mandó con Content-Encoding: gzip, el navegador ya la descomprimió.
  const json = isGzip(bytes) ? await gunzip(bytes) : bytes;
  const doc = JSON.parse(new TextDecoder().decode(json)) as EncodedTake & {
    entry: { segments?: SegmentInfo[] };
  };
  return {
    raw: decodeTake(doc),
    entryId: doc.entry.entry_id,
    sampleId: doc.sample_id,
    segments: doc.entry.segments ?? [],
  };
}

/** Cuadros de la seña: el primer segmento si existe; si no, la toma completa. */
export function activeRange(t: LabeledTake): [number, number] {
  const s = t.segments[0];
  return s ? [s.start_frame, s.end_frame] : [0, t.raw.frameCount - 1];
}
