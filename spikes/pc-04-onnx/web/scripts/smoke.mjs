// Prueba de humo de PC-04 en Chromium sin pantalla con cámara simulada (sin persona):
// carga el modelo sintético, comprueba la paridad con PyTorch y la latencia en el navegador
// (WASM), arranca la práctica en vivo con modelos separados y graba una toma con Holistic.
// Uso: npm run build && npm run smoke
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const PORT = 4174;
const BASE_URL = `http://localhost:${PORT}/`;

const viteBin = fileURLToPath(new URL("../node_modules/vite/bin/vite.js", import.meta.url));
const server = spawn(process.execPath, [viteBin, "preview", "--port", String(PORT), "--strictPort"], {
  stdio: "inherit",
  cwd: fileURLToPath(new URL("..", import.meta.url)),
});
const browser = await chromium.launch({
  args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
});
const fail = (msg) => {
  throw new Error(msg);
};
try {
  await waitForServer();
  const page = await (await browser.newContext({ permissions: ["camera"] })).newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto(BASE_URL);
  if (!(await page.evaluate(() => globalThis.crossOriginIsolated))) fail("La página no quedó aislada (COOP/COEP)");
  console.log("✓ Página aislada: ONNX Runtime Web puede usar hilos");

  await page.selectOption("#backend", "wasm");
  await page.click("#loadModel");
  await page.waitForSelector("#modelStatus.ok", { timeout: 60_000 });
  console.log("✓", await page.textContent("#modelStatus"));

  await page.click("#paritySection summary");
  await page.click("#parity");
  await page.waitForSelector("#parityStatus.ok, #parityStatus.bad", { timeout: 120_000 });
  const parity = await page.textContent("#parityStatus");
  console.log("✓", parity);
  const diff = Number(/wasm: Δp máx ([\d.e+-]+)/.exec(parity ?? "")?.[1]);
  if (!(diff < 1e-4)) fail(`Paridad WASM fuera de tolerancia: ${parity}`);

  await page.click("#latency");
  await page.waitForFunction(
    () => /Latencia medida|Error/.test(document.querySelector("#parityStatus")?.textContent ?? ""),
    null,
    { timeout: 120_000 },
  );
  const report = await page.textContent("#report");
  const total = /\| wasm \| 30 \| [^|]+\| [^|]+\| [^|]+\| ([\d.]+) ms \|/.exec(report ?? "");
  if (!total) fail(`No hay latencia en el reporte:\n${report}`);
  console.log(`✓ Latencia total p50 con WASM: ${total[1]} ms`);
  if (Number(total[1]) >= 500) fail("La latencia supera 500 ms");

  await page.click("#practice");
  await page.waitForSelector("#practiceStatus.ok, #practiceStatus.bad", { timeout: 120_000 });
  console.log("✓", await page.textContent("#practiceStatus"));
  await page.waitForFunction(() => Number(document.querySelector("#fps")?.textContent) > 0, null, { timeout: 30_000 });
  console.log("✓ Práctica en vivo con modelos separados:", await page.textContent("#fps"), "fps en la CI");
  await page.click("#practice"); // detener

  await page.click("#recordSection summary");
  await page.selectOption("#duration", "4");
  await page.evaluate(() => document.querySelector("#record")?.removeAttribute("disabled"));
  await page.click("#record");
  await page.waitForSelector("#recordStatus.ok, #recordStatus.bad", { timeout: 180_000 });
  const rec = (await page.textContent("#recordStatus")) ?? "";
  console.log("✓ Grabación con Holistic y extracción:", rec);
  // Sin persona frente a la cámara simulada, lo esperado es que no encuentre la frase.
  if (!rec.includes("No encontré la frase") && !rec.includes("Guardada")) fail(`Grabación falló: ${rec}`);

  if (errors.length > 0) fail(`Errores en la página: ${errors.join(" | ")}`);
  console.log(report);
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
