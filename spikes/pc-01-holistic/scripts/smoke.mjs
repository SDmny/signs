// Prueba de humo de PC-01 en Chromium sin pantalla, con una cámara simulada
// (el patrón de prueba de Chromium, sin persona): la página carga el modelo,
// procesa cuadros y descarga una toma que el codec de PC-03 vuelve a leer.
// Uso: npm run build && npm run smoke
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { readTakeFile } from "../../pc-03-codec/codec.ts";

const PORT = 4173;
const BASE_URL = `http://localhost:${PORT}/`;

// Se lanza vite con node directamente (no con npx) para que server.kill() lo detenga de verdad.
const viteBin = fileURLToPath(new URL("../node_modules/vite/bin/vite.js", import.meta.url));
const server = spawn(process.execPath, [viteBin, "preview", "--port", String(PORT), "--strictPort"], {
  stdio: "inherit",
  cwd: fileURLToPath(new URL("..", import.meta.url)),
});
const browser = await chromium.launch({
  args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
});
try {
  await waitForServer();
  const page = await (await browser.newContext({ permissions: ["camera"] })).newPage();
  page.on("pageerror", (e) => console.error("Error en la página:", e.message));
  await page.goto(BASE_URL);
  // Dos pasadas: Holistic grabando video y extrayendo después, y modelos separados en vivo.
  for (const [mode, source] of [
    ["holistic", "video"],
    ["separados", "en vivo"],
  ]) {
    console.log(`— ${mode}, ${source}`);
    await page.selectOption("#mode", mode);
    await page.selectOption("#delegate", "CPU");
    await page.click("#start");
    await page.waitForSelector("#status.ok", { timeout: 90_000 });
    console.log("✓", await page.textContent("#active"));

    await page.selectOption("#duration", "5");
    await page.selectOption("#source", source);
    await page.click("#record");
    await page.waitForSelector("#download:not([hidden])", { timeout: 90_000 });
    console.log("✓ Toma:", await page.textContent("#takeStatus"));

    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#download")]);
    const take = await readTakeFile(new Uint8Array(await readFile(await download.path())));
    if (take.frameCount < 2) throw new Error(`La toma tiene ${take.frameCount} cuadros`);
    console.log(`✓ ${download.suggestedFilename()}: ${take.frameCount} cuadros, se lee con el codec de PC-03`);
    await page.evaluate(() => document.querySelector("#download")?.setAttribute("hidden", ""));
  }
  console.log(await page.textContent("#report"));
} finally {
  await browser.close();
  server.kill();
}

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(BASE_URL)).ok) return;
    } catch {
      // todavía no arranca
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("vite preview no arrancó");
}
