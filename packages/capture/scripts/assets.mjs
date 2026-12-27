// Prepara lo que el navegador necesita para detectar, sin pedirlo a otros servidores al usar la app:
// el WebAssembly de @mediapipe/tasks-vision (de node_modules) y los modelos de AD-02 (los tres en vivo y Holistic, para extraer las tomas),
// que se descargan una vez y se verifican con su sha256. No van en git.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = "https://storage.googleapis.com/mediapipe-models/";
const MODELS = [
  ["holistic_landmarker/holistic_landmarker/float16/1/holistic_landmarker.task", "e2dab61191e2dcd0a15f943d8e3ed1dce13c82dfa597b9dd39f562975a50c3f8"],
  ["pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task", "59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a"],
  ["hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task", "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1"],
  ["face_landmarker/face_landmarker/float16/1/face_landmarker.task", "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff"],
];

export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

/** Descarga `url` a `file` si no está ya, y comprueba su sha256. */
export async function download(url, file, expected) {
  if (existsSync(file) && sha256(readFileSync(file)) === expected) return;
  console.log(`↓ Descargando ${basename(file)}…`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`No se pudo descargar ${basename(file)}: HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (sha256(bytes) !== expected) throw new Error(`${basename(file)} no coincide con el sha256 esperado`);
  writeFileSync(file, bytes);
}

/** @param {string} dir carpeta pública de la app, por ejemplo apps/web/public/mediapipe */
export async function prepareAssets(dir) {
  mkdirSync(join(dir, "wasm"), { recursive: true });
  for (const name of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) {
    copyFileSync(fileURLToPath(import.meta.resolve(`@mediapipe/tasks-vision/${name}`)), join(dir, "wasm", name));
  }
  for (const [path, expected] of MODELS) {
    await download(new URL(path, BASE), join(dir, basename(path)), expected);
  }
  console.log("✓ MediaPipe listo (WebAssembly y modelos verificados)");
}
