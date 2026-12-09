// Prepara lo que la página necesita servir desde public/mediapipe/ (no va en git):
// 1. Los archivos WebAssembly de @mediapipe/tasks-vision, copiados de node_modules.
// 2. El modelo holistic_landmarker.task (13.7 MB), descargado una vez y verificado con sha256.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public", "mediapipe");

// Versión 1 del modelo float16; "latest" apunta hoy al mismo archivo (mismo sha256).
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/holistic_landmarker/holistic_landmarker/float16/1/holistic_landmarker.task";
const MODEL_SHA256 = "e2dab61191e2dcd0a15f943d8e3ed1dce13c82dfa597b9dd39f562975a50c3f8";

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

mkdirSync(out, { recursive: true });
cpSync(join(root, "node_modules", "@mediapipe", "tasks-vision", "wasm"), join(out, "wasm"), {
  recursive: true,
});
console.log("✓ WebAssembly de MediaPipe copiado a public/mediapipe/wasm");

const modelPath = join(out, "holistic_landmarker.task");
if (existsSync(modelPath) && sha256(readFileSync(modelPath)) === MODEL_SHA256) {
  console.log("✓ Modelo holistic_landmarker.task ya descargado");
} else {
  console.log("↓ Descargando holistic_landmarker.task (13.7 MB)...");
  const res = await fetch(MODEL_URL);
  if (!res.ok) throw new Error(`No se pudo descargar el modelo: HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (sha256(bytes) !== MODEL_SHA256) throw new Error("El modelo descargado no coincide con el sha256 esperado");
  writeFileSync(modelPath, bytes);
  console.log("✓ Modelo descargado y verificado");
}
