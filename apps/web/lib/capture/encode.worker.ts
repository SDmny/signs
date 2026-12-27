/** Web Worker: cuantiza, valida, comprime y calcula el sha256 sin congelar la pantalla (E01-REQ-08). */
import { writeTakeFile, type RawTake, type TakeMeta } from "@signs/codec";

export interface EncodeRequest {
  raw: RawTake;
  meta: TakeMeta;
}
export type EncodeResponse = { ok: true; bytes: Uint8Array; sha256: string } | { ok: false; error: string };

const respond = (message: EncodeResponse) => self.postMessage(message);

self.onmessage = async ({ data }: MessageEvent<EncodeRequest>) => {
  try {
    const { bytes, sha256 } = await writeTakeFile(data.raw, data.meta);
    respond({ ok: true, bytes, sha256 });
  } catch (err) {
    respond({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
