// Prepara lo que la página sirve desde public/ (nada de esto va en git):
// 1. MediaPipe (WebAssembly y modelos .task verificados con sha256), con el script de PC-01.
// 2. Los archivos WebAssembly de ONNX Runtime Web en public/ort/.
// 3. El modelo sintético de la CI en public/model-sintetico/ (tu modelo va en public/model/).
import { cpSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
process.env.ASSETS_ROOT = root;
await import("../../../pc-01-holistic/scripts/fetch-assets.mjs");

const ortDist = join(root, "node_modules", "onnxruntime-web", "dist");
const ortOut = join(root, "public", "ort");
mkdirSync(ortOut, { recursive: true });
for (const name of readdirSync(ortDist)) {
  if (name.startsWith("ort-wasm") && (name.endsWith(".wasm") || name.endsWith(".mjs"))) {
    cpSync(join(ortDist, name), join(ortOut, name));
  }
}
console.log("✓ WebAssembly de ONNX Runtime Web copiado a public/ort");

cpSync(join(root, "..", "fixtures", "model-sintetico"), join(root, "public", "model-sintetico"), { recursive: true });
console.log("✓ Modelo sintético copiado a public/model-sintetico");
