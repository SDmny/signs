// Arnés compartido de las pruebas de humo: levanta `next start` (o usa `pnpm dev` con --dev),
// abre Chromium con cámara simulada y espera a que la app responda.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

/**
 * Chromium con cámara simulada. `video`: archivo Y4M que hace de cámara (si falta, el patrón verde de Chromium).
 */
export const launchBrowser = ({ video } = {}) =>
  chromium.launch({
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      ...(video ? [`--use-file-for-fake-video-capture=${video}`] : []),
    ],
  });

/**
 * @param {number} defaultPort puerto para `next start` (cada prueba usa uno distinto).
 * @param {{ video?: string }} [camera] ver launchBrowser
 */
export async function startHarness(defaultPort, camera) {
  const port = Number(process.env.PORT ?? defaultPort);
  // Con --dev usa el `pnpm dev` que ya tengas abierto (puerto 3000), sin compilar.
  const useRunning = process.argv.includes("--dev");
  const base = useRunning ? "http://localhost:3000" : `http://localhost:${port}`;
  const nextBin = fileURLToPath(new URL("../node_modules/next/dist/bin/next", import.meta.url));
  const server = useRunning
    ? null
    : spawn(process.execPath, [nextBin, "start", "-p", String(port)], { stdio: "inherit", cwd: fileURLToPath(new URL("..", import.meta.url)) });
  const browser = await launchBrowser(camera);
  let step = 0;
  return {
    base,
    useRunning,
    browser,
    ok: (msg) => console.log(`✓ ${++step}. ${msg}`),
    waitForServer: () => waitForServer(base),
    close: async () => {
      await browser.close();
      server?.kill();
    },
  };
}

async function waitForServer(base) {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(base)).ok) return;
    } catch {
      /* todavía arrancando */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`No respondió ${base}`);
}
