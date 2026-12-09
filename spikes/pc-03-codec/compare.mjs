// PC-03 · Compara el formato de AD-05 con dos variantes, para decidir con datos.
// Uso: node spikes/pc-03-codec/compare.mjs
import { POINTS, bytesToBase64, gzip, packInt16 } from "./codec.ts";
import { syntheticTake } from "./synthetic.ts";

const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

/** Diferencia contra el cuadro anterior para cada coordenada (el primer cuadro queda igual). */
function deltaOverTime(bytes, perFrame) {
  const view = new DataView(bytes.buffer);
  const n = bytes.byteLength / 2;
  const out = new Uint8Array(bytes.byteLength);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < n; i++) {
    const prev = i >= perFrame ? view.getInt16((i - perFrame) * 2, true) : 0;
    outView.setInt16(i * 2, (view.getInt16(i * 2, true) - prev) << 16 >> 16, true);
  }
  return out;
}

async function sizes(mode) {
  const raw = syntheticTake(150, 30, mode);
  const stats = { clamped: 0 };
  const layers = [
    [raw.pose, POINTS.pose * 3, null],
    [raw.poseWorld, POINTS.pose * 3, null],
    [raw.face, POINTS.face * 3, raw.mask.face],
    [raw.leftHand, POINTS.left_hand * 3, raw.mask.left_hand],
    [raw.rightHand, POINTS.right_hand * 3, raw.mask.right_hand],
  ].map(([v, per, mask]) => ({ bytes: packInt16(v, per, mask, stats), per }));

  const join = (parts) => {
    const total = parts.reduce((s, p) => s + p.length, 0);
    const out = new Uint8Array(total);
    let o = 0;
    for (const p of parts) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  };
  const enc = new TextEncoder();
  const b64gz = async (parts) => (await gzip(enc.encode(parts.map((p) => bytesToBase64(p)).join(",")))).length;

  const plain = layers.map((l) => l.bytes);
  const delta = layers.map((l) => deltaOverTime(l.bytes, l.per));
  return {
    modo: mode,
    "AD-05 (int16 base64 gzip)": kb(await b64gz(plain)),
    "int16 delta en el tiempo, base64 gzip": kb(await b64gz(delta)),
    "int16 binario gzip, sin base64": kb((await gzip(join(plain))).length),
    "delta binario gzip, sin base64": kb((await gzip(join(delta))).length),
  };
}

console.log("Solo coordenadas (pose, pose_world, rostro y manos), 5 s a 30 fps:");
console.table([await sizes("realista"), await sizes("ruido")]);
