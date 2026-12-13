import { defineConfig } from "vite";

export default defineConfig({
  server: {
    port: 5174, // 5173 es PC-01: así pueden correr las dos a la vez
    open: true,
    // La página importa el codec de PC-03 (../pc-03-codec), fuera de esta carpeta.
    fs: { allow: [".."] },
  },
  preview: { port: 4174, open: false },
});
