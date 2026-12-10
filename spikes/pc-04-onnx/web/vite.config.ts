import { createReadStream, existsSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { defineConfig, type Connect, type Plugin } from "vite";

/** Mapa fijo URL → archivo de todas las tomas `.lsm.json.gz` dentro de `dir` (solo se sirven esas). */
function takeFiles(dir: string): Map<string, string> {
  const files = new Map<string, string>();
  if (!existsSync(dir)) return files;
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".lsm.json.gz")) continue;
    const full = join(entry.parentPath, entry.name);
    files.set("/" + relative(dir, full).split(sep).join("/"), full);
  }
  return files;
}

/**
 * Sirve las tomas `.lsm.json.gz` tal cual (application/gzip). El servidor de Vite les pone
 * `Content-Encoding: gzip`, y entonces el navegador las descomprime solo y falla la lectura.
 */
function rawGzip(): Plugin {
  const handler = (dir: string): Connect.NextHandleFunction => (req, res, next) => {
    const url = (req.url ?? "").split("?")[0];
    if (!url.endsWith(".lsm.json.gz")) return next();
    const file = takeFiles(dir).get(url);
    if (!file) return next();
    res.setHeader("Content-Type", "application/gzip");
    createReadStream(file).pipe(res);
  };
  return {
    name: "lsm-raw-gzip",
    configureServer: (s) => void s.middlewares.use(handler(s.config.publicDir)),
    configurePreviewServer: (s) => void s.middlewares.use(handler(s.config.build.outDir)),
  };
}

// Aislamiento entre orígenes (COOP + COEP): permite que ONNX Runtime Web use varios hilos de WASM.
const isolation = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
};

export default defineConfig({
  plugins: [rawGzip()],
  server: {
    port: 5174,
    open: true,
    headers: isolation,
    // La página importa código de PC-01 y PC-03 (fuera de esta carpeta).
    fs: { allow: ["../.."] },
  },
  preview: { port: 4174, open: false, headers: isolation },
  resolve: {
    // El código de PC-01 importa MediaPipe: que use la copia instalada aquí.
    dedupe: ["@mediapipe/tasks-vision"],
  },
  optimizeDeps: { exclude: ["onnxruntime-web"] },
});
