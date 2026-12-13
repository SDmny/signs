// Prueba de humo de PC-06 en Chromium sin pantalla, con cámara simulada (el
// patrón de prueba de Chromium: no hay mano, así que no salen repeticiones).
// Comprueba que el detector carga, que una ráfaga se graba y se extrae, que
// el entrenamiento corre con datos inventados importados y que la exportación
// se vuelve a leer.
// Uso: npm run build && npm run smoke
import { spawn } from "node:child_process";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { readDataset, writeDataset } from "../src/dataset.ts";
import { synthDataset } from "../src/synthetic.ts";
import { ENTRIES } from "../src/vocab.ts";

const PORT = 4174;
const URL_BASE = `http://localhost:${PORT}/`;
const root = fileURLToPath(new URL("..", import.meta.url));

const server = spawn(process.execPath, [join(root, "node_modules/vite/bin/vite.js"), "preview", "--port", String(PORT), "--strictPort"], {
  stdio: "inherit",
  cwd: root,
});
const browser = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
try {
  await waitForServer();
  const page = await (await browser.newContext({ permissions: ["camera"] })).newPage();
  page.on("pageerror", (e) => console.error("Error en la página:", e.message));
  await page.goto(URL_BASE);

  await page.selectOption("#delegate", "CPU");
  await page.click("#start");
  await page.waitForSelector("#status.ok", { timeout: 90_000 });
  console.log("✓", await page.textContent("#status"));

  // Ráfagas cortas con la cámara simulada: en vivo, y grabando video para extraer después.
  await page.selectOption("#duration", "20");
  for (const source of ["en vivo", "video"]) {
    await page.selectOption("#source", source);
    await page.evaluate(() => (document.querySelector("#burstStatus").textContent = ""));
    await page.click("#record");
    await page.waitForFunction(() => /repeticiones/.test(document.querySelector("#burstStatus")?.textContent ?? ""), null, { timeout: 150_000 });
    console.log(`✓ Ráfaga (${source}):`, await page.textContent("#burstStatus"));
  }

  // Importar datos inventados y entrenar.
  const dir = await mkdtemp(join(tmpdir(), "pc06-"));
  const file = join(dir, "sintetico.pc06.json.gz");
  const ds = synthDataset(3, ENTRIES.filter((e) => ["A", "B", "L", "doble:L", "1", "30"].includes(e.id)));
  await writeFile(file, await writeDataset(ds));
  await page.setInputFiles("#import", file);
  await page.waitForSelector("#dataStatus.ok");
  console.log("✓", await page.textContent("#dataStatus"));
  await page.click("#train");
  await page.waitForFunction(() => /^Listo/.test(document.querySelector("#trainStatus")?.textContent ?? ""), null, { timeout: 120_000 });
  console.log("✓", await page.textContent("#trainStatus"));

  // Un intento en vivo (sin mano no reconoce nada) y exportar.
  await page.fill("#expected", "AB");
  await page.click("#attempt");
  await page.waitForTimeout(1500);
  await page.click("#stopAttempt");
  await page.waitForFunction(() => /Reconocido/.test(document.querySelector("#attemptStatus")?.textContent ?? ""));
  console.log("✓ Intento:", await page.textContent("#attemptStatus"));

  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#export")]);
  const back = await readDataset(new Uint8Array(await readFile(await download.path())));
  if (back.segments.length !== ds.segments.length || back.attempts.length !== 1) {
    throw new Error(`Exportación inesperada: ${back.segments.length} repeticiones, ${back.attempts.length} intentos`);
  }
  console.log(`✓ Exportado y vuelto a leer: ${back.segments.length} repeticiones, ${back.attempts.length} intento`);
  const report = await page.textContent("#report");
  if (!report?.includes("#### Letras")) throw new Error("El reporte no trae la exactitud");
  console.log(report);
} finally {
  await browser.close();
  server.kill();
}

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(URL_BASE)).ok) return;
    } catch {
      // todavía no arranca
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("vite preview no arrancó");
}
