// Prepara lo que la página necesita servir desde public/mediapipe/ (no va en git):
// 1. Los archivos WebAssembly de @mediapipe/tasks-vision, copiados de node_modules.
// 2. Los modelos .task (Holistic y los tres del modo separado), descargados una vez y verificados con sha256.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// PC-04 reutiliza este script con ASSETS_ROOT apuntando a su propia carpeta.
const root = process.env.ASSETS_ROOT ?? join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public", "mediapipe");

// Modelos float16 versión 1 de MediaPipe, con su huella sha256.
// Holistic es el principal; los otros tres son el modo "modelos separados".
const BASE = "https://storage.googleapis.com/mediapipe-models/";
const MODELS = [
  ["holistic_landmarker/holistic_landmarker/float16/1/holistic_landmarker.task", "e2dab61191e2dcd0a15f943d8e3ed1dce13c82dfa597b9dd39f562975a50c3f8"],
  ["pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task", "59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a"],
  ["hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task", "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1"],
  ["face_landmarker/face_landmarker/float16/1/face_landmarker.task", "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff"],
];

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

mkdirSync(out, { recursive: true });
cpSync(join(root, "node_modules", "@mediapipe", "tasks-vision", "wasm"), join(out, "wasm"), {
  recursive: true,
});
console.log("✓ WebAssembly de MediaPipe copiado a public/mediapipe/wasm");

for (const [path, expected] of MODELS) {
  const name = path.split("/").at(-1);
  const modelPath = join(out, name);
  if (existsSync(modelPath) && sha256(readFileSync(modelPath)) === expected) {
    console.log(`✓ ${name} ya descargado`);
    continue;
  }
  console.log(`↓ Descargando ${name}...`);
  const res = await fetch(new URL(path, BASE));
  if (!res.ok) throw new Error(`No se pudo descargar ${name}: HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (sha256(bytes) !== expected) throw new Error(`${name} no coincide con el sha256 esperado`);
  writeFileSync(modelPath, bytes);
  console.log(`✓ ${name} descargado y verificado`);
}
