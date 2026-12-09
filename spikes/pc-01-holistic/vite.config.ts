import { defineConfig } from "vite";

export default defineConfig({
  server: {
    port: 5173,
    open: true,
    // La página importa el codec de PC-03 (../pc-03-codec), fuera de esta carpeta.
    fs: { allow: [".."] },
  },
  // La prueba de humo usa `vite preview`: ahí no se abre el navegador.
  preview: { port: 4173, open: false },
});
