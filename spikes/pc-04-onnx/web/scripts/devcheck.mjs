// Igual que la prueba de humo, pero contra `vite` en modo desarrollo (npm run dev), que es lo que usa SD.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
const PORT = 5199;
const viteBin = fileURLToPath(new URL("../node_modules/vite/bin/vite.js", import.meta.url));
const server = spawn(process.execPath, [viteBin, "--port", String(PORT), "--strictPort", "--open", "false"], {
  stdio: "inherit",
  env: { ...process.env, BROWSER: "none" }, // que vite no intente abrir un navegador
  cwd: fileURLToPath(new URL("..", import.meta.url)),
});
const browser = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
try {
  await new Promise((r) => setTimeout(r, 3000));
  const page = await (await browser.newContext({ permissions: ["camera"] })).newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`http://localhost:${PORT}/`);
  await page.click("#loadModel");
  await page.waitForSelector("#modelStatus.ok, #modelStatus.bad", { timeout: 120_000 });
  console.log("modelo:", await page.textContent("#modelStatus"));
  await page.click("#paritySection summary");
  await page.click("#parity");
  await page.waitForFunction(() => /Paridad lista|Error/.test(document.querySelector("#parityStatus")?.textContent ?? ""), null, { timeout: 120_000 });
  console.log("paridad:", await page.textContent("#parityStatus"));
  await page.click("#practice");
  await page.waitForSelector("#practiceStatus.ok, #practiceStatus.bad", { timeout: 120_000 });
  console.log("práctica:", await page.textContent("#practiceStatus"));
  for (const [id, text] of [
    ["#modelStatus", "Modelo"],
    ["#parityStatus", "Paridad lista"],
    ["#practiceStatus", "Listo"],
  ]) {
    if (!((await page.textContent(id)) ?? "").includes(text)) throw new Error(`${id} no dice "${text}"`);
  }
  if (errors.length > 0) throw new Error(`Errores en la página: ${errors.join(" | ")}`);
  console.log("✓ La página funciona con npm run dev");
} finally {
  await browser.close();
  server.kill();
}
