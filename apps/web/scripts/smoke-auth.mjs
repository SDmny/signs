// Prueba de humo de cuentas con Supabase local (Historia 1.1), en Chromium sin pantalla.
// Necesita Supabase local con la semilla (`pnpm db:start` o `pnpm db:reset` en la raíz) y
// la app compilada con NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.
// Uso: pnpm build && pnpm smoke:auth   (o `pnpm smoke:auth --dev` con `pnpm dev` abierto)
//
// Recorre el "Verify" de la historia: sin sesión no se entra al Studio; sin invitación no
// hay cuenta; el autor invitado se registra, entra como Administrador y ve el aviso de cámara.
// Historia 1.2: el autor crea una frase con su rasgo no manual y su video maestro, y la ve en
// el catálogo con 0 tomas; Historia 1.4: graba una toma, queda de borrador en el equipo y al
// validarla su archivo llega a Storage. Historia 1.5: la recorta, valida el recorte, ve los dos
// cambios en su historial y retira la original. Historia 1.6: publica 0.0.1-beta
// (la CI la exporta después con ml/). Una cuenta demo de Curador lee el catálogo pero no lo edita.
// Historia 1.7: invita desde la app, la persona crea su cuenta con el enlace y el Administrador
// la administra (smoke-accounts.mjs).
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { startHarness } from "./harness.mjs";
import { checkAccounts, signOut } from "./smoke-accounts.mjs";
import { calibrate, checkDeviceTakes, finishedTakes, markFluidInDatabase, recordTake, trimTake, turnOnCamera } from "./smoke-recording.mjs";
import { personVideos } from "./test-person.mjs";
import { testMp4 } from "./test-video.mjs";

// Contraseña nueva en cada corrida (no hay credenciales fijas en el código).
const PASSWORD = process.env.SMOKE_PASSWORD ?? `prueba-${randomUUID()}`;

const useRunning = process.argv.includes("--dev");
if (!process.env.NEXT_PUBLIC_SUPABASE_URL && !useRunning) {
  console.error("Falta NEXT_PUBLIC_SUPABASE_URL: levanta Supabase local y exporta sus variables (README).");
  process.exit(1);
}

const { base: BASE, browser, ok, waitForServer, close } = await startHarness(3211, { video: (await personVideos()).complete });
const errors = [];

try {
  await waitForServer();
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  if (process.env.SMOKE_DEBUG) {
    page.on("console", (m) => console.log("[consola]", m.text()));
    page.on("request", (r) => r.url().includes("54321") && console.log("[red]", r.method(), r.url()));
    page.on("framenavigated", (f) => f === page.mainFrame() && console.log("[nav]", f.url()));
  }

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
  await page.getByRole("button", { name: "Crear la primera cuenta de Administrador" }).click();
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
  await signOut(page);
  await page.goto(`${BASE}/studio`);
  await page.waitForURL(/\/ingresar/);
  await fill("autor@beta.local");
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(/\/studio$/);
  ok("Cerrar sesión y volver a entrar");

  // 6. Catálogo real: las 10 frases de la beta con 0 tomas (Historia 1.2).
  const phrase = page.getByRole("link", { name: /¿Cuál es tu nombre\?/ });
  await phrase.filter({ hasText: "0 tomas" }).filter({ hasText: "Falta video maestro" }).waitFor();
  ok("El catálogo sale de la base, con el estado y las tomas de cada frase");

  // 7. Sin glosa no se guarda y se señala el campo.
  await page.getByRole("link", { name: "Nueva entrada" }).click();
  await page.getByLabel("Español").fill("¿Te duele al respirar?");
  await page.getByLabel("Categoría").fill("Médicas");
  await page.getByRole("button", { name: "Crear entrada" }).click();
  await page.getByText("Escribe la glosa").waitFor();
  if ((await page.getByLabel("Glosa").getAttribute("aria-invalid")) !== "true") throw new Error("La glosa vacía no quedó señalada");
  ok("Sin glosa no se guarda y el campo queda señalado");

  // 8. Frase completa, con un rasgo de la frase y otro de una sola seña.
  await page.getByLabel("Glosa").fill("tú respirar dolor");
  await page.getByRole("checkbox", { name: /Pregunta sí\/no/ }).check();
  await page.getByText("Solo en una seña (opcional)").click();
  await page.getByRole("group", { name: "3. DOLOR" }).getByRole("button", { name: "Intensidad" }).click();
  await page.getByRole("button", { name: "Agregar DOLOR" }).click();
  await page.getByRole("button", { name: "Crear entrada" }).click();
  await page.waitForURL(/\/studio\/frases\/phr_tu_respirar_dolor$/);
  await page.getByText("Esta entrada aún no tiene video maestro").waitFor();
  ok("La frase se guardó con sus rasgos no manuales");

  // 9. Video maestro: un archivo que no es video se rechaza; un MP4 de 10 MB se sube y se reproduce.
  const file = page.getByLabel("Archivo del video maestro");
  await file.setInputFiles({ name: "notas.txt", mimeType: "text/plain", buffer: Buffer.from("hola") });
  await page.getByText("Ese archivo no es un video").waitFor();
  await file.setInputFiles({ name: "maestro.mp4", mimeType: "video/mp4", buffer: await testMp4(context, BASE, 10 * 1024 * 1024) });
  await page.getByText("Video maestro guardado.").waitFor({ timeout: 60_000 });
  const plays = () =>
    page.locator("video").evaluate(async (v) => {
      await v.play();
      return v.videoWidth > 0 && v.muted;
    });
  await page.locator("video").waitFor();
  if (!(await plays())) throw new Error("El video maestro no se reproduce");
  ok("Se subió un MP4 de 10 MB y la ficha lo reproduce sin sonido");

  // 10. Todo sigue ahí al recargar, y el catálogo la muestra con 0 tomas.
  await page.reload();
  await page.locator("video").waitFor();
  await page.getByText("En DOLOR:").waitFor();
  await page.getByRole("navigation", { name: "Ruta" }).getByRole("link", { name: "Catálogo" }).click();
  await page.getByLabel("Buscar").fill("tu respirar");
  await page.getByRole("link", { name: /¿Te duele al respirar\?/ }).filter({ hasText: "0 tomas" }).filter({ hasText: "Lista para grabar" }).waitFor();
  ok("La frase nueva aparece en el catálogo con 0 tomas");

  // 11. Graba una toma: el borrador se registra en la base, pero su archivo se queda en el equipo (AD-11).
  await page.getByRole("link", { name: /¿Te duele al respirar\?/ }).click();
  await page.getByRole("link", { name: "Grabar tomas" }).click();
  const storage = [];
  page.on("request", (r) => /\/storage\/v1\/object\/(?!sign)/.test(r.url()) && r.method() === "POST" && storage.push(r.url()));
  await markFluidInDatabase(page);
  await turnOnCamera(page);
  await calibrate(page);
  await recordTake(page, 3500);
  await page.getByRole("button", { name: "Apagar cámara" }).click({ timeout: 30_000 });
  await finishedTakes(page).first().waitFor({ timeout: 480_000 });
  const [take] = await checkDeviceTakes(page, 1);
  if (await page.getByText("No hubo conexión con la base").count()) throw new Error("El borrador no se registró en la base");
  if (storage.length > 0) throw new Error(`El borrador no debía subir a Storage: ${storage.join(", ")}`);
  ok(`Toma grabada a ${Math.round(take.doc.quality.fps)} fps: borrador registrado en la base y archivo solo en el equipo`);

  // 12. Al validarla sube el archivo; después se lee desde la base, sin copia en el equipo.
  await page.goto(`${BASE}/studio/tomas/${take.id}`);
  await page.getByRole("button", { name: "Validar como autor" }).click();
  await page.getByText("La validaste como autor.").waitFor({ timeout: 30_000 });
  if (storage.length !== 1 || !/\/samples\/.+\.lsm\.json\.gz$/.test(storage[0])) throw new Error(`Subidas inesperadas: ${storage.join(", ")}`);
  await checkDeviceTakes(page, 0);
  await page.reload();
  await page.getByRole("img", { name: "Reproducción del esqueleto de la toma" }).waitFor({ timeout: 30_000 });
  ok("El autor validó la toma: su archivo está en Storage y se reproduce desde ahí");

  // 13. Recorta la toma ya validada: el recorte es otra toma, y su historial sale de la bitácora (Historia 1.5).
  const originalUrl = page.url();
  await trimTake(page);
  await checkDeviceTakes(page, 1);
  await page.reload(); // toma los fps de la base (markFluidInDatabase)
  await page.getByRole("button", { name: "Validar como autor" }).click();
  await page.getByText("La validaste como autor.").waitFor({ timeout: 30_000 });
  if (storage.length !== 2 || storage[0] === storage[1]) throw new Error(`El recorte debía subir su propio archivo: ${storage.join(", ")}`);
  await page.reload();
  const history = page.getByRole("list", { name: "Historial de la toma" });
  await history.getByText(/Recortada de otra toma/).waitFor();
  await history.getByText(/Validada por el autor/).waitFor();
  ok("El recorte es un archivo nuevo y su historial muestra los dos cambios");

  // 14. Retira la original: cambia de estado y su archivo se borra de Storage.
  await page.goto(originalUrl);
  const removed = page.waitForResponse((r) => r.request().method() === "DELETE" && r.url().includes("/storage/v1/object/samples"));
  await page.getByRole("button", { name: "Retirar toma" }).click();
  await page.getByRole("button", { name: "Sí, retirar" }).click();
  if (!(await removed).ok()) throw new Error("No se borró el archivo de la toma retirada");
  await history.getByText(/Retirada por su autor/).waitFor();
  ok("La original quedó retirada y sin archivo en Storage");

  // 15. Publica 0.0.1-beta: entra solo el recorte, y el manifiesto y el catálogo suben a Storage (Historia 1.6).
  await page.goto(`${BASE}/studio/paquetes`);
  const pack = page.getByRole("region", { name: "Urgencias y Primer Contacto" });
  await pack.getByText("1 toma para publicar").waitFor();
  const published = storage.length;
  await pack.getByRole("button", { name: "Publicar 0.0.1-beta" }).click();
  await page.getByText(/^Publicaste .* 0\.0\.1-beta\.$/).waitFor({ timeout: 30_000 });
  if (await page.getByText("Falta subir archivos").count()) throw new Error("La publicación dejó archivos sin subir");
  const uploads = storage.slice(published).flatMap((u) => u.split("/object/packages/")[1] ?? []); // sin contar los listados
  if (uploads.join() !== "urgencias-primer-contacto/0.0.1-beta.json,catalog.json") throw new Error(`Subidas inesperadas al publicar: ${uploads.join(", ")}`);
  await page.reload();
  await pack.getByText("0.0.1-beta", { exact: true }).waitFor();
  const [manifest] = await Promise.all([page.waitForEvent("download"), pack.getByRole("button", { name: "Descargar manifiesto" }).click()]);
  const { samples } = JSON.parse(await readFile(await manifest.path(), "utf8"));
  if (samples.length !== 1 || !/^[0-9a-f]{64}$/.test(samples[0].sha256)) throw new Error("El manifiesto no lista la toma con su sha256");
  ok("El autor publicó 0.0.1-beta: manifiesto y catálogo en Storage, y la versión sigue ahí al recargar");

  // 16. Invitar con enlace, crear la cuenta y administrarla (Historia 1.7).
  await checkAccounts({ browser, page, base: BASE, password: PASSWORD, ok, errors });

  // 17. El Curador demo lee el catálogo real, pero no lo edita.
  await signOut(page);
  await page.getByRole("button", { name: "Crear la primera cuenta de Administrador" }).click();
  await fill("curador@demo.local");
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await page.waitForURL(/\/studio$/);
  await page.getByRole("link", { name: /¿Te duele al respirar\?/ }).waitFor();
  if (await page.getByRole("link", { name: "Nueva entrada" }).count()) throw new Error("La cuenta demo no debe editar el catálogo");
  ok("El Curador demo ve el catálogo sin botones para editarlo");

  // 18. Una cuenta demo muestra su marca y su rol; el Estudiante llega directo al Simulador.
  await signOut(page);
  await page.getByRole("button", { name: "Crear la primera cuenta de Administrador" }).click();
  await fill("estudiante@demo.local");
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await page.waitForURL(/\/sim$/);
  await page.getByText("Cuenta demo").waitFor();
  await page.getByTestId("rol-de-la-cuenta").filter({ hasText: "Estudiante" }).waitFor();
  await page.goto(`${BASE}/studio/tomas`);
  await page.waitForURL(/\/sim$/);
  ok("La cuenta demo de estudiante muestra su marca, llega al Simulador y no entra al Studio");

  if (errors.length) throw new Error(`Errores en la página:\n${errors.join("\n")}`);
  console.log("Prueba de humo de cuentas completa.");
} catch (e) {
  if (errors.length) console.error(`Errores en la página:\n${errors.join("\n")}`);
  for (const ctx of browser.contexts())
    for (const pg of ctx.pages())
      console.error(
        "URL:",
        pg.url(),
        "\nTexto:",
        (
          await pg
            .locator("main")
            .innerText()
            .catch(() => "")
        ).slice(0, 600),
      );
  throw e;
} finally {
  await close();
}
