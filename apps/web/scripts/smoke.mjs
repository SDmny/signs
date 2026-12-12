// Prueba de humo de la beta en Chromium sin pantalla, con cámara simulada.
// Recorre los flujos principales como lo haría una persona: grabar como
// Contribuidor, revisar como intérprete y persona sorda, arbitrar como Curador,
// completar el diálogo de urgencias y calificar una tarjeta.
// Uso: npm run build && npm run smoke   (o `npm run smoke:dev` con `npm run dev` abierto en otra terminal)
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const PORT = Number(process.env.PORT ?? 3210);
// Con --dev usa el `npm run dev` que ya tengas abierto (puerto 3000), sin compilar.
const useRunning = process.argv.includes("--dev");
const BASE = useRunning ? "http://localhost:3000" : `http://localhost:${PORT}`;

const nextBin = fileURLToPath(new URL("../node_modules/next/dist/bin/next", import.meta.url));
const server = useRunning
  ? null
  : spawn(process.execPath, [nextBin, "start", "-p", String(PORT)], { stdio: "inherit", cwd: fileURLToPath(new URL("..", import.meta.url)) });

const browser = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
const errors = [];
let step = 0;
const ok = (msg) => console.log(`✓ ${++step}. ${msg}`);

try {
  await waitForServer();
  const context = await browser.newContext({ permissions: ["camera"], viewport: { width: 1366, height: 900 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  const go = (path) => page.goto(BASE + path);
  const as = (name) => page.getByLabel("Cuenta de demostración").selectOption({ label: name });

  await go("/");
  await page.getByText("Beta, señas no validadas por la comunidad").first().waitFor();
  ok("Inicio con etiqueta de beta");

  // 1. Contribuidor graba con la cámara simulada y envía a revisión.
  await go("/studio/grabar/phr_urg_008");
  await as("Contribuidor demo · Contribuidor");
  await page.getByRole("button", { name: "Encender cámara" }).click();
  await page.getByText("Confirmo que mi rostro").click();
  const record = page.getByRole("button", { name: "Grabar toma" });
  await waitEnabled(record);
  await record.click();
  await page.getByRole("button", { name: "Detener" }).click({ timeout: 10_000 });
  await page.getByRole("button", { name: "Guardar como borrador" }).click({ timeout: 10_000 });
  ok("Contribuidor grabó una toma con la cámara simulada");

  await go("/studio/tomas");
  await page.getByRole("link", { name: /¿Eres alérgico a algo\?/ }).first().click();
  await page.getByRole("button", { name: "Enviar a revisión" }).click();
  await page.getByText("Enviada a revisión.").waitFor();
  ok("La toma pasó a En revisión");

  // 2. Doble revisión con decisiones opuestas → Arbitraje.
  for (const [account, decision] of [
    ["Intérprete demo · Intérprete validador", "Aprobar"],
    ["Validador sordo demo · Validador sordo", "Rechazar"],
  ]) {
    await go("/studio/revision");
    await as(account);
    await page.getByRole("link", { name: /¿Eres alérgico a algo\?/ }).first().click();
    for (const group of ["configuracion", "movimiento", "ubicacion", "no_manual", "naturalidad"]) {
      await page.locator(`input[name="${group}"][value="4"]`).check({ force: true });
    }
    await page.getByLabel(/Comentario/).fill("Faltan las cejas arriba.");
    await page.getByRole("button", { name: decision, exact: true }).click();
    await page.getByRole("heading", { name: "Bandeja de revisión" }).waitFor();
  }
  ok("Intérprete aprobó y validador sordo rechazó");

  await go("/studio/arbitraje");
  await as("Curador demo · Curador");
  const card = page.locator("section").filter({ hasText: "¿Eres alérgico a algo?" });
  await card.getByRole("button", { name: "Validar" }).click();
  await page.getByText("Validaste la toma de ¿Eres alérgico a algo?").waitFor();
  ok("El Curador arbitró y validó");

  // 3. Simulador: perfil, descarga y diálogo completo.
  await as("Estudiante demo · Estudiante");
  await go("/sim");
  await page.getByRole("button", { name: /Paramédico/ }).click();
  await page.getByRole("button", { name: "Descargar para usar sin conexión" }).first().click();
  await page.getByRole("link", { name: "Empezar" }).click({ timeout: 10_000 });
  for (let turn = 1; turn <= 4; turn++) {
    await page.getByRole("button", { name: "Ya entendí" }).click();
    await page.getByRole("button", { name: "Hacer la seña" }).click();
    await page.getByText("Entendí").waitFor({ timeout: 15_000 });
    await page.getByRole("button", { name: turn < 4 ? "Siguiente turno" : "Ver resumen" }).click();
  }
  await page.getByRole("heading", { name: /Resumen/ }).waitFor();
  ok("El estudiante completó el diálogo de urgencias");

  // 4. Vocabulario: responder y calificar una tarjeta de reconocimiento.
  await go("/vocab/pkg_urgencias");
  await page.getByRole("button", { name: "Bien", exact: false }).first().waitFor();
  await page.locator("fieldset button").first().click();
  await page.getByRole("button", { name: /^Bien/ }).last().click();
  await page.getByText("Repasadas hoy: 1").waitFor();
  ok("Se calificó una tarjeta con FSRS");

  if (errors.length) throw new Error(`Errores en la página:\n${errors.join("\n")}`);
  console.log("Prueba de humo completa.");
} finally {
  await browser.close();
  server?.kill();
}

async function waitEnabled(locator) {
  for (let i = 0; i < 50; i++) {
    if (await locator.isEnabled()) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("El botón nunca se habilitó (verificación previa)");
}

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(BASE)).ok) return;
    } catch {
      /* todavía arrancando */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`No respondió ${BASE}`);
}
