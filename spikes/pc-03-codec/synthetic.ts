/**
 * Toma sintética para PC-03: misma forma que la salida de MediaPipe Holistic,
 * con movimiento suave y temblor de detección, para medir sin cámara.
 *
 * Dos modos:
 * - "realista": cuerpo y cabeza casi quietos, manos que se mueven, temblor de ±0.002
 *   y manos sin detectar al inicio y al final (como cuando bajan a la pose neutra).
 * - "ruido": cada valor es aleatorio. Es el peor caso para gzip y da el límite superior de tamaño.
 */
import { BLENDSHAPES, POINTS, type RawTake, type TakeMeta } from "./codec.ts";

export type Mode = "realista" | "ruido";

/** Generador pseudoaleatorio con semilla (mulberry32) para que la toma dorada sea reproducible. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Plantilla fija de puntos alrededor de un centro, en un rectángulo de ancho w y alto h. */
function template(rand: () => number, count: number, w: number, h: number) {
  const pts: number[] = [];
  for (let i = 0; i < count; i++) pts.push((rand() - 0.5) * w, (rand() - 0.5) * h, (rand() - 0.5) * 0.05);
  return pts;
}

export function syntheticTake(frames = 150, fps = 30, mode: Mode = "realista", seed = 42): RawTake {
  const rand = rng(seed);
  const jitter = () => (rand() - 0.5) * 0.004; // ±0.002
  const noise = () => rand() * 1.2 - 0.1; // de −0.1 a 1.1: algunos puntos fuera del cuadro

  const take: RawTake = {
    frameCount: frames,
    timestampsMs: new Uint32Array(frames),
    pose: new Float64Array(frames * POINTS.pose * 3),
    poseWorld: new Float64Array(frames * POINTS.pose * 3),
    poseVisibility: new Float64Array(frames * POINTS.pose),
    face: new Float64Array(frames * POINTS.face * 3),
    faceBlendshapes: new Float64Array(frames * BLENDSHAPES),
    leftHand: new Float64Array(frames * POINTS.left_hand * 3),
    rightHand: new Float64Array(frames * POINTS.right_hand * 3),
    mask: { face: [], left_hand: [], right_hand: [] },
    normPerFrame: new Float32Array(frames * 3),
  };

  const poseT = template(rand, POINTS.pose, 0.5, 0.8);
  const faceT = template(rand, POINTS.face, 0.16, 0.22);
  const handT = template(rand, POINTS.left_hand, 0.08, 0.1);
  const blendBase = Array.from({ length: BLENDSHAPES }, () => rand() * 0.3);

  for (let f = 0; f < frames; f++) {
    const t = f / fps;
    // Ritmo de captura real: 33 ms con variación de ±3 ms.
    take.timestampsMs[f] = Math.round(f * (1000 / fps) + (f === 0 ? 0 : (rand() - 0.5) * 6));

    const sway = 0.01 * Math.sin(t * 1.3);
    const bodyX = 0.5 + sway;
    const bodyY = 0.55;
    const headX = bodyX + 0.005 * Math.sin(t * 2.1);
    const headY = 0.3 + 0.004 * Math.cos(t * 1.7);
    // Las manos suben del borde inferior, señan y vuelven a bajar.
    const handsUp = f >= 12 && f < frames - 12;
    const lx = 0.38 + 0.08 * Math.sin(t * 3.0);
    const ly = 0.45 + 0.06 * Math.cos(t * 2.4);
    const rx = 0.62 + 0.1 * Math.sin(t * 2.7 + 1);
    const ry = 0.42 + 0.07 * Math.sin(t * 3.3);

    take.mask.face.push(true);
    take.mask.left_hand.push(handsUp);
    take.mask.right_hand.push(handsUp);

    const fill = (dst: Float64Array, tpl: number[], n: number, cx: number, cy: number) => {
      for (let p = 0; p < n; p++) {
        const i = (f * n + p) * 3;
        if (mode === "ruido") {
          dst[i] = noise();
          dst[i + 1] = noise();
          dst[i + 2] = noise() - 0.5;
        } else {
          dst[i] = cx + tpl[p * 3] + jitter();
          dst[i + 1] = cy + tpl[p * 3 + 1] + jitter();
          dst[i + 2] = tpl[p * 3 + 2] + jitter();
        }
      }
    };
    fill(take.pose, poseT, POINTS.pose, bodyX, bodyY);
    fill(take.face, faceT, POINTS.face, headX, headY);
    if (handsUp) {
      fill(take.leftHand, handT, POINTS.left_hand, lx, ly);
      fill(take.rightHand, handT, POINTS.right_hand, rx, ry);
    }

    for (let p = 0; p < POINTS.pose; p++) {
      const i = (f * POINTS.pose + p) * 3;
      // Coordenadas en metros con centro en la cadera: de −1 a 1 aprox.
      take.poseWorld[i] = (take.pose[i] - bodyX) * 1.7;
      take.poseWorld[i + 1] = (take.pose[i + 1] - bodyY) * 1.7;
      take.poseWorld[i + 2] = take.pose[i + 2] * 1.7;
      take.poseVisibility[f * POINTS.pose + p] = mode === "ruido" ? rand() : 0.9 + rand() * 0.1;
    }
    for (let b = 0; b < BLENDSHAPES; b++) {
      const v = blendBase[b] + 0.1 * Math.sin(t * (1 + b / 10)) + jitter();
      take.faceBlendshapes[f * BLENDSHAPES + b] = mode === "ruido" ? rand() : Math.min(1, Math.max(0, v));
    }
    take.normPerFrame[f * 3] = bodyX;
    take.normPerFrame[f * 3 + 1] = bodyY - 0.15;
    take.normPerFrame[f * 3 + 2] = 0.22 + 0.002 * Math.sin(t);
  }
  return take;
}

export function syntheticMeta(sampleId = "pc03-golden-0001"): TakeMeta {
  return {
    sample_id: sampleId,
    provenance: "demo",
    entry: { entry_id: "frase-01", variant_id: "frase-01-v1", kind: "phrase", gloss: "HOLA COMO-TE-LLAMAS" },
    signer: {
      signer_id: "signer-demo",
      profile: "autor_beta",
      region: "MX-BETA",
      dominant_hand: "right",
      consent_id: "consent-demo",
    },
    captured_at: "2026-12-09T00:00:00Z",
    extractor: { name: "synthetic-pc03", version: "0.1.0", fps: 30 },
    norm_version: "0.0.0-pc03",
    quality: { hands_detected_ratio: 0.84, mean_pose_visibility: 0.95 },
  };
}
