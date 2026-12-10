// Prepara lo que la página sirve desde public/ (nada de esto va en git):
// 1. MediaPipe (WebAssembly y modelos .task verificados con sha256), con el script de PC-01.
// 2. Los archivos de ONNX Runtime Web en public/ort/ (solo los usa la versión compilada, ver main.ts).
// 3. El modelo sintético de la CI en public/model-sintetico/ (tu modelo va en public/model/).
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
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

// Los .json se copian con saltos de línea LF: si git en Windows los dejó en CRLF
// (core.autocrlf), su sha256 ya no coincide con el manifiesto y la página los rechaza.
const modelSrc = join(root, "..", "fixtures", "model-sintetico");
const modelOut = join(root, "public", "model-sintetico");
cpSync(modelSrc, modelOut, { recursive: true });
for (const name of readdirSync(modelOut)) {
  if (!name.endsWith(".json")) continue;
  const text = readFileSync(join(modelOut, name), "utf8");
  if (text.includes("\r\n")) {
    writeFileSync(join(modelOut, name), text.replaceAll("\r\n", "\n"));
    console.log(`  (${name}: saltos de línea CRLF convertidos a LF)`);
  }
}
checkModel(modelOut, "sintético");
console.log("✓ Modelo sintético copiado a public/model-sintetico");

/** Revisa que cada archivo del manifiesto tenga su sha256, para avisar aquí y no en la página. */
function checkModel(dir, name) {
  const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
  for (const file of Object.values(manifest.files)) {
    const got = createHash("sha256").update(readFileSync(join(dir, file.path))).digest("hex");
    if (got !== file.sha256) throw new Error(`Modelo ${name}: ${file.path} no coincide con el sha256 del manifiesto`);
  }
}
