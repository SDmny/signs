// PC-06 · Deja en public/mediapipe/ (fuera de git) lo que la página sirve:
// el WebAssembly de @mediapipe/tasks-vision y el modelo de manos, verificado con sha256.
// PC-06 solo usa HandLandmarker (el mismo modelo que el modo "separados" de PC-01).
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const target = join(here, "..", "public", "mediapipe");
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const MODEL_SHA256 = "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1";

const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function ensureModel(file) {
  if (existsSync(file) && digest(readFileSync(file)) === MODEL_SHA256) return "ya estaba";
  const response = await fetch(MODEL_URL);
  if (!response.ok) throw new Error(`Descarga fallida (HTTP ${response.status})`);
  const data = new Uint8Array(await response.arrayBuffer());
  if (digest(data) !== MODEL_SHA256) throw new Error("hand_landmarker.task no coincide con el sha256 esperado");
  writeFileSync(file, data);
  return "descargado y verificado";
}

mkdirSync(target, { recursive: true });
cpSync(join(here, "..", "node_modules", "@mediapipe", "tasks-vision", "wasm"), join(target, "wasm"), { recursive: true });
console.log(`✓ WebAssembly de MediaPipe en public/mediapipe/wasm`);
console.log(`✓ hand_landmarker.task ${await ensureModel(join(target, "hand_landmarker.task"))}`);
