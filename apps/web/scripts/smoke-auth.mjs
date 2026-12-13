// Prueba de humo de cuentas con Supabase local (Historia 1.1), en Chromium sin pantalla.
// Necesita Supabase local con la semilla (`pnpm db:start` o `pnpm db:reset` en la raíz) y
// la app compilada con NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.
// Uso: pnpm build && pnpm smoke:auth   (o `pnpm smoke:auth --dev` con `pnpm dev` abierto)
//
// Recorre el "Verify" de la historia: sin sesión no se entra al Studio; sin invitación no
// hay cuenta; el autor invitado se registra, entra como Administrador y ve el aviso de cámara.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const PORT = Number(process.env.PORT ?? 3211);
const useRunning = process.argv.includes("--dev");
const BASE = useRunning ? "http://localhost:3000" : `http://localhost:${PORT}`;
const PASSWORD = "contrasena-de-prueba";

if (!process.env.NEXT_PUBLIC_SUPABASE_URL && !useRunning) {
  console.error("Falta NEXT_PUBLIC_SUPABASE_URL: levanta Supabase local y exporta sus variables (README).");
  process.exit(1);
}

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
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  if (process.env.SMOKE_DEBUG) { page.on("console", (m) => console.log("[consola]", m.text())); page.on("request", (r) => r.url().includes("54321") && console.log("[red]", r.method(), r.url())); page.on("framenavigated", (f) => f === page.mainFrame() && console.log("[nav]", f.url())); }

  async function fill(email) {
    await page.getByLabel("Correo").fill(email);
    await page.getByLabel("Contraseña").fill(PASSWORD);
  }

  // 1. Sin sesión, el Studio manda a iniciar sesión y recuerda a dónde ibas.
  await page.goto(`${BASE}/studio/tomas`);
  await page.waitForURL(/\/ingresar\?siguiente=%2Fstudio%2Ftomas/);
  await page.getByRole("heading", { name: "Iniciar sesión" }).waitFor();
  ok("Sin sesión, /studio lleva a /ingresar");

  // 2. Registro sin invitación: la base lo rechaza.
  await page.getByRole("button", { name: /Créala aquí/ }).click();
  await fill(`sin-invitacion-${Date.now()}@ejemplo.local`);
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await page.getByText("Esta dirección no tiene invitación").waitFor();
  ok("Registro sin invitación rechazado con mensaje en español");

  // 3. El autor invitado se registra y entra como Administrador.
  await fill("autor@beta.local");
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await page.waitForURL(/\/studio\/tomas$/);
  await page.getByTestId("rol-de-la-cuenta").filter({ hasText: "Administrador" }).waitFor();
  ok("El autor se registró con su invitación y entró como Administrador");

  // 4. El Studio pide permiso de cámara (Verify de la historia).
  await page.goto(`${BASE}/studio`);
  await page.getByRole("heading", { name: "Permiso de cámara" }).waitFor();
  await page.getByRole("button", { name: "Dar permiso de cámara" }).click();
  await page.getByText("Listo: el Studio puede usar tu cámara").waitFor();
  ok("El Studio pide permiso de cámara y lo recibe");

  // 5. Cerrar sesión y volver a entrar con contraseña.
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await page.waitForURL(/\/ingresar/);
  await page.goto(`${BASE}/studio`);
  await page.waitForURL(/\/ingresar/);
  await fill("autor@beta.local");
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(/\/studio$/);
  ok("Cerrar sesión y volver a entrar");

  // 6. Una cuenta demo muestra su marca y su rol.
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await page.waitForURL(/\/ingresar/);
  await page.getByRole("button", { name: /Créala aquí/ }).click();
  await fill("estudiante@demo.local");
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await page.waitForURL(/\/studio$/);
  await page.getByText("Cuenta demo").waitFor();
  await page.getByTestId("rol-de-la-cuenta").filter({ hasText: "Estudiante" }).waitFor();
  ok("La cuenta demo de estudiante muestra su marca y su rol");

  if (errors.length) throw new Error(`Errores en la página:\n${errors.join("\n")}`);
  console.log("Prueba de humo de cuentas completa.");
} catch (e) {
  for (const ctx of browser.contexts()) for (const pg of ctx.pages()) console.error("URL:", pg.url(), "\nTexto:", (await pg.locator("main").innerText().catch(() => "")).slice(0, 600));
  throw e;
} finally {
  await browser.close();
  server?.kill();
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
