// Recorrido de cuentas de la Historia 1.7, con Supabase local. Lo llama smoke-auth.mjs con la
// sesión del Administrador abierta en `page`.
// SMOKE_SHOTS=carpeta guarda capturas de las pantallas.
import { join } from "node:path";

const EMAIL = "persona.invitada@demo.local";

export async function signOut(page) {
  await page.getByLabel("Mi cuenta").click();
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await page.waitForURL(/\/ingresar/);
}

export async function checkAccounts({ browser, page, base, password, ok, errors }) {
  const shot = async (p, name) => {
    if (process.env.SMOKE_SHOTS) await p.screenshot({ path: join(process.env.SMOKE_SHOTS, `${name}.png`) });
  };
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const guest = await context.newPage();
  guest.on("pageerror", (e) => errors.push(e.message));
  try {
    // Invitar: el enlace anterior deja de servir al renovarlo.
    await page.goto(`${base}/studio/usuarios`);
    await page.getByRole("button", { name: "Invitar persona" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Nombre").fill("Persona Invitada");
    await dialog.getByLabel("Correo").fill(EMAIL);
    await dialog.getByLabel("Institución").fill("Escuela de prueba");
    await shot(page, "2-invitar");
    await dialog.getByRole("button", { name: "Crear invitación" }).click();
    const oldLink = await readLink(dialog);
    await shot(page, "3-invitacion-lista");
    await dialog.getByRole("button", { name: "Terminar" }).click();
    await page.getByRole("button", { name: "Invitaciones pendientes" }).click();
    const pending = page.getByRole("listitem").filter({ hasText: EMAIL });
    await pending.getByRole("button", { name: "Renovar enlace" }).click();
    const link = await readLink(dialog);
    await dialog.getByRole("button", { name: "Terminar" }).click();
    if (link === oldLink) throw new Error("Renovar no cambió el enlace");
    await guest.goto(oldLink);
    await guest.getByRole("heading", { name: "Este enlace no sirve" }).waitFor();
    ok("El Administrador invitó desde la app y al renovar el enlace el anterior dejó de servir");

    // Conocer el correo invitado no basta: hace falta el enlace.
    await guest.goto(`${base}/ingresar`);
    await guest.getByRole("button", { name: "Crear la primera cuenta de Administrador" }).click();
    await guest.getByLabel("Correo").fill(EMAIL);
    await guest.getByLabel("Contraseña").fill(password);
    await guest.getByRole("button", { name: "Crear cuenta" }).click();
    await guest.getByText("Esta dirección no tiene invitación").waitFor();
    ok("Con el correo invitado, pero sin el enlace, no se crea la cuenta");

    // Crear la cuenta con el enlace.
    await guest.goto(link);
    await guest.getByText("Te invitaron como Contribuidor").waitFor();
    await shot(guest, "4-crear-cuenta");
    await guest.getByLabel("Contraseña").fill(password);
    await guest.getByRole("button", { name: "Crear cuenta y entrar" }).click();
    await guest.waitForURL(/\/studio$/);
    await guest.getByText("Estás en una cuenta demo.").waitFor();
    await guest.getByTestId("rol-de-la-cuenta").filter({ hasText: "Contribuidor" }).waitFor();
    await guest.getByRole("link", { name: /¿Te duele al respirar\?/ }).waitFor();
    await guest.goto(`${base}/studio/usuarios`);
    await guest.getByText("no puede administrar cuentas").waitFor();
    ok("La persona creó su cuenta demo con el enlace, ve su marca y no administra cuentas");

    // Mi cuenta: cambiar el nombre.
    await guest.getByLabel("Mi cuenta").click();
    await shot(guest, "5-menu-de-cuenta");
    await guest.getByRole("link", { name: "Cambiar mi nombre" }).click();
    await guest.getByLabel("Mi nombre").fill("Invitada Pérez");
    await guest.getByRole("button", { name: "Guardar nombre" }).click();
    await guest.getByLabel("Mi cuenta").filter({ hasText: "Invitada Pérez" }).waitFor();
    ok("La persona cambió su nombre");

    // El Administrador la encuentra, le cambia el rol y la desactiva.
    await page.reload();
    await page.getByLabel("Buscar").fill("invitada perez");
    await page.getByRole("button", { name: "Abrir la ficha de Invitada Pérez" }).click();
    const panel = page.getByLabel("Ficha de Invitada Pérez", { exact: true });
    await panel.getByLabel("Rol").selectOption({ label: "Validador sordo" });
    await panel.getByRole("button", { name: "Guardar cambios" }).click();
    await panel.getByText("Cambios guardados.").waitFor();
    await panel.getByText(/Cambió de rol a Validador sordo/).waitFor();
    await page.getByLabel("Buscar").fill("");
    await shot(page, "1-personas-y-ficha");
    await panel.getByRole("button", { name: "Desactivar cuenta" }).click();
    await panel.getByRole("button", { name: "Sí, desactivar" }).click();
    await panel.getByText("Cuenta desactivada.").waitFor();
    await guest.goto(`${base}/studio`);
    await guest.waitForURL(/\/ingresar/);
    const signIn = async () => {
      await guest.getByLabel("Correo").fill(EMAIL);
      await guest.getByLabel("Contraseña").fill(password);
      await guest.getByRole("button", { name: "Entrar", exact: true }).click();
    };
    await signIn();
    await guest.getByText(/desactivada/).waitFor();
    ok("Al desactivarla sale de su sesión abierta y ya no puede entrar");

    // Reactivada, vuelve con su rol nuevo y llega a su bandeja.
    await panel.getByRole("button", { name: "Reactivar cuenta" }).click();
    await panel.getByText("Cuenta reactivada.").waitFor();
    await signIn();
    await guest.waitForURL(/\/studio\/revision$/);
    await guest.getByTestId("rol-de-la-cuenta").filter({ hasText: "Validador sordo" }).waitFor();
    await page.getByRole("button", { name: "Qué puede cada rol" }).click();
    await shot(page, "6-que-puede-cada-rol");
    ok("Reactivada, entra con su rol nuevo y llega directo a su bandeja");
  } finally {
    await context.close();
  }
}

async function readLink(dialog) {
  await dialog.getByRole("heading", { name: "Invitación lista" }).waitFor();
  const link = (await dialog.innerText()).match(/https?:\/\/\S+\/invitacion#\S+/)?.[0];
  if (!link) throw new Error("La invitación no muestra su enlace");
  return link;
}
