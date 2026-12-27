// Vista de cámara de la Historia 1.3, con MediaPipe de verdad sobre la foto de prueba.
import { launchBrowser } from "./harness.mjs";

const RECORD = "/studio/grabar/phr_urg_008";

async function openRecording(browser, base, init) {
  const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  if (init) await page.addInitScript(init);
  await page.goto(base + RECORD, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Encender cámara" }).click();
  return page;
}

const states = (page) =>
  page.locator("[data-check]").evaluateAll((items) => Object.fromEntries(items.map((i) => [i.dataset.check, i.dataset.state])));

/** Con la mano derecha fuera de cuadro, solo su indicador en rojo y «Grabar toma» deshabilitado (E01-REQ-05). */
async function missingHand(base, video) {
  const browser = await launchBrowser({ video });
  try {
    const page = await openRecording(browser, base);
    const outside = [];
    const failures = [];
    page.on("console", (m) => /MediaPipe falló|No se pudo cargar MediaPipe/.test(m.text()) && failures.push(m.text()));
    page.on("requestfinished", (r) => {
      if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== new URL(base).origin) outside.push(r.url());
    });
    await page.locator('[data-check="rightHand"][data-state="falla"]').waitFor({ timeout: 90_000 });
    for (const id of ["framing", "leftHand", "face"]) await page.locator(`[data-check="${id}"][data-state="ok"]`).waitFor({ timeout: 15_000 });
    const seen = await states(page);
    if (seen.rightHand !== "falla") throw new Error(`La mano derecha debía seguir en rojo: ${JSON.stringify(seen)}`);
    if (await page.getByRole("button", { name: "Grabar toma" }).isEnabled()) throw new Error("Se puede grabar sin la mano derecha a la vista");
    await page.getByText("Cámara a 640 × 480").waitFor();

    // Al apagar, MediaPipe intenta mandar sus métricas de uso a Google: la política CSP debe impedirlo.
    const blocked = page.evaluate(
      () => new Promise((resolve) => document.addEventListener("securitypolicyviolation", (e) => resolve(e.blockedURI), { once: true })),
    );
    await page.getByRole("button", { name: "Apagar cámara" }).click();
    const uri = await Promise.race([blocked, page.waitForTimeout(10_000).then(() => null)]);
    if (failures.length > 0) throw new Error(`MediaPipe falló al usar o apagar la cámara: ${failures.join("\n")}`);
    if (outside.length > 0) throw new Error(`Salieron datos del navegador: ${outside.join(", ")}`);
    return uri;
  } finally {
    await browser.close();
  }
}

/** Lo que recibe la página cuando la persona pulsa «Bloquear»; Chromium sin pantalla no sabe mostrar esa pregunta. */
function denyCamera() {
  navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("Permission denied", "NotAllowedError"));
}

/** Sin permiso, instrucciones en texto y ningún botón de grabar. */
async function deniedPermission(base) {
  const browser = await launchBrowser();
  try {
    const page = await openRecording(browser, base, denyCamera);
    await page.getByText("El navegador no tiene permiso para usar la cámara").waitFor({ timeout: 15_000 });
    if ((await page.getByRole("button", { name: /^Grabar/ }).count()) > 0) throw new Error("Hay botón de grabar sin permiso de cámara");
  } finally {
    await browser.close();
  }
}

export async function checkCamera({ base, videos, ok }) {
  const blocked = await missingHand(base, videos.noRightHand);
  ok("Mano derecha fuera de cuadro: su indicador en rojo y no se puede grabar (cámara a 640 × 480)");
  ok(`Nada salió del navegador${blocked ? ` (se bloqueó ${blocked})` : ""}`);
  await deniedPermission(base);
  ok("Sin permiso de cámara: instrucciones en texto y sin botón de grabar");
}
