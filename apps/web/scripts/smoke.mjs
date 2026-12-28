// Prueba de humo de la beta en Chromium sin pantalla, con cámara simulada.
// Recorre los flujos principales como lo haría una persona: grabar como
// Contribuidor, revisar como intérprete y persona sorda, arbitrar como Curador,
// completar el diálogo de urgencias en los dos papeles y calificar una tarjeta.
// Uso: pnpm build && pnpm smoke   (o `pnpm smoke:dev` con `pnpm dev` abierto en otra terminal)
import { checkCamera } from "./smoke-camera.mjs";
import { startHarness } from "./harness.mjs";
import { calibrate, checkDeviceTakes, checkNoConsent, finishedTakes, markFluidInDemo, recordTake, trimTake, turnOnCamera } from "./smoke-recording.mjs";
import { personVideos } from "./test-person.mjs";

const videos = await personVideos();
const { base: BASE, browser, ok, waitForServer, close } = await startHarness(3210, { video: videos.complete });
const errors = [];

try {
  await waitForServer();
  const context = await browser.newContext({ permissions: ["camera"], viewport: { width: 1366, height: 900 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  // networkidle: en `pnpm dev` (laptop lenta) espera a que React termine de hidratar antes de interactuar.
  const go = (path) => page.goto(BASE + path, { waitUntil: "networkidle" });
  const as = async (name) => {
    const picker = page.getByLabel("Cuenta de demostración");
    await picker.selectOption({ label: name });
    // Si la página aún hidrataba, React puede regresar el selector a la cuenta anterior: confirmar.
    const value = await picker.inputValue();
    await page.waitForTimeout(300);
    if ((await picker.inputValue()) !== value) await picker.selectOption({ label: name });
  };

  await go("/");
  await page.getByText("Beta, señas no validadas por la comunidad").first().waitFor();
  ok("Inicio con etiqueta de beta");

  // Catálogo con datos de ejemplo: buscar sin acentos y editar una ficha (Historia 1.2).
  await go("/studio");
  await page.getByLabel("Buscar").fill("estomago");
  await page.getByRole("link", { name: /ESTÓMAGO/ }).click();
  await page.getByRole("button", { name: "Editar ficha" }).click();
  await page.getByLabel("Notas críticas").fill("Mano abierta sobre el abdomen.");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await page.getByText("Cambios guardados.").waitFor();
  await page.getByText("Mano abierta sobre el abdomen.").waitFor();
  ok("Se buscó una seña sin acentos y se editó su ficha");

  // 1. Contribuidor graba dos tomas seguidas con la cámara simulada y envía una a revisión (Historia 1.4).
  const uploads = [];
  page.on("request", (r) => {
    if (/^https?:/.test(r.url()) && r.method() !== "GET" && !r.failure()) uploads.push(r);
  });
  await go("/studio/grabar/phr_urg_008");
  await as("Contribuidor demo · Contribuidor");
  await turnOnCamera(page);
  if (await page.getByRole("button", { name: "Grabar con manos libres" }).isEnabled()) throw new Error("Se puede grabar sin medir el rostro neutral");
  await calibrate(page);
  await recordTake(page);
  await page.locator('[data-job="extrayendo"]').waitFor();
  await recordTake(page); // la segunda, mientras la primera se extrae
  if ((await finishedTakes(page).count()) > 1) throw new Error("La segunda toma no debía estar lista todavía");
  await page.getByRole("button", { name: "Apagar cámara" }).click({ timeout: 30_000 });
  await finishedTakes(page).nth(1).waitFor({ timeout: 480_000 });
  const takes = await checkDeviceTakes(page, 2);
  ok(`Dos tomas grabadas y extraídas: ${takes.map((t) => `${t.raw.frameCount} cuadros a ${Math.round(t.doc.quality.fps)} fps, ${Math.round(t.bytes / 1024)} KB`).join(" y ")}, misma sesión`);
  const sent = uploads.filter((r) => !r.failure()).map((r) => `${r.method()} ${r.url()}`);
  if (sent.length > 0) throw new Error(`Al grabar salieron datos del navegador: ${sent.join(", ")}`);
  ok("El video no salió del navegador ni quedó guardado en el equipo");

  const [take] = takes;
  await markFluidInDemo(page, take.id);
  await go("/studio/tomas");
  await page.locator(`a[href="/studio/tomas/${take.id}"]`).first().click();
  await page.getByRole("img", { name: "Reproducción del esqueleto de la toma" }).waitFor();
  await page.getByRole("heading", { name: "Video maestro" }).waitFor();

  // Recortar crea otra toma y no toca la original (Historia 1.5).
  const trimId = await trimTake(page);
  const after = await checkDeviceTakes(page, 3);
  const cut = after.find((t) => t.id === trimId);
  const original = after.find((t) => t.id === take.id);
  if (!cut || cut.raw.frameCount >= take.raw.frameCount || cut.doc.sample_id !== trimId) throw new Error("El recorte no es una toma nueva más corta");
  if (original.sha256 !== take.sha256) throw new Error("Al recortar cambió el archivo original");
  ok(`Recorte de ${cut.raw.frameCount} de ${take.raw.frameCount} cuadros en un archivo nuevo; el original quedó igual`);
  await page.getByRole("button", { name: "Descartar", exact: true }).click();
  await page.waitForURL(/\/studio\/tomas$/);
  await page.locator(`a[href="/studio/tomas/${take.id}"]`).first().click();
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
  // Primero como personal (pregunta y ve la respuesta del paciente), luego como paciente.
  await page.getByRole("button", { name: /^Personal/ }).click();
  for (let turn = 1; turn <= 4; turn++) {
    await page.getByRole("button", { name: "Hacer la seña" }).click();
    await page.getByText("Entendí", { exact: true }).waitFor({ timeout: 15_000 });
    await page.getByRole("button", { name: "Ver respuesta del paciente" }).click();
    await page.getByRole("button", { name: turn < 4 ? "Siguiente pregunta" : "Ver resumen" }).click();
  }
  await page.getByRole("heading", { name: /Resumen/ }).waitFor();
  ok("El estudiante completó el diálogo como personal");

  await page.getByRole("button", { name: "Probar como paciente" }).click();
  for (let turn = 1; turn <= 4; turn++) {
    await page.getByRole("button", { name: "Ya entendí" }).click();
    await page.getByRole("button", { name: "Hacer la seña" }).click();
    await page.getByText("Entendí", { exact: true }).waitFor({ timeout: 15_000 });
    await page.getByRole("button", { name: turn < 4 ? "Siguiente turno" : "Ver resumen" }).click();
  }
  await page.getByRole("heading", { name: /Resumen/ }).waitFor();
  ok("El estudiante completó el diálogo como paciente");

  // 4. Vocabulario: responder y calificar una tarjeta de reconocimiento.
  await go("/vocab/pkg_urgencias");
  await page.getByRole("button", { name: "Bien", exact: false }).first().waitFor();
  await page.locator("fieldset button").first().click();
  await page.getByRole("button", { name: /^Bien/ }).last().click();
  await page.getByText("Repasadas hoy: 1").waitFor();
  ok("Se calificó una tarjeta con FSRS");

  // 5. Invitar y crear una cuenta de ejemplo con su enlace (Historia 1.7).
  await as("Autor de la beta · Administrador");
  await go("/studio/usuarios");
  await page.getByRole("button", { name: "Invitar persona" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre").fill("Ana");
  await dialog.getByLabel("Correo").fill("ana@demo.local");
  await dialog.getByLabel("Rol").selectOption({ label: "Estudiante" });
  await dialog.getByRole("button", { name: "Crear invitación" }).click();
  const link = (await dialog.getByText(/\/invitacion#/).innerText()).match(/\/invitacion#\S+/)?.[0];
  await go(link);
  await page.getByRole("button", { name: "Crear cuenta y entrar" }).click();
  await page.waitForURL(/\/sim$/);
  ok("Una persona invitada creó su cuenta con el enlace y llegó al Simulador");

  // 6. Vista de cámara: mano fuera de cuadro, permiso negado y nada sale del navegador (Historia 1.3).
  await checkCamera({ base: BASE, videos, ok });

  // 7. Sin consentimiento no se graba (INV-7).
  await checkNoConsent(browser, BASE);
  ok("Sin consentimiento vigente no se puede grabar");

  if (errors.length) throw new Error(`Errores en la página:\n${errors.join("\n")}`);
  console.log("Prueba de humo completa.");
} finally {
  await close();
}
