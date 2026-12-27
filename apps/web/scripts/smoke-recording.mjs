// Grabación guiada de la Historia 1.4: cámara simulada con una persona, Holistic de verdad y archivo real.
import { createHash } from "node:crypto";
import { readTakeFile } from "@signs/codec";

const MAX_BYTES = 1024 * 1024;

/** Enciende la cámara y espera los cinco indicadores en verde. */
export async function turnOnCamera(page) {
  await page.getByRole("button", { name: "Encender cámara" }).click();
  try {
    await page.locator('[data-check][data-state="ok"]').nth(4).waitFor({ timeout: 90_000 });
  } catch (err) {
    const seen = await page.locator("[data-check]").allInnerTexts();
    throw new Error(`La cámara no quedó lista: ${seen.join(" | ").replaceAll("\n", ": ")}`, { cause: err });
  }
}

/** Mide el rostro neutral, que abre la sesión de grabación. */
export async function calibrate(page) {
  await page.getByRole("button", { name: "Medir rostro neutral" }).click({ timeout: 30_000 });
  await page.getByRole("heading", { name: "Sesión de grabación" }).waitFor({ timeout: 60_000 });
}

/** Quien revocó su consentimiento ve cómo firmarlo y no puede grabar. */
export async function checkNoConsent(browser, base) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto(`${base}/studio/consentimiento`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Revocar consentimiento" }).click();
    await page.getByRole("button", { name: "Sí, revocar" }).click();
    await page.getByText(/tomas pasaron a Retirado/).waitFor();
    await page.goto(`${base}/studio/grabar/phr_urg_008`, { waitUntil: "networkidle" });
    await page.getByText("Firma el consentimiento antes de grabar.").waitFor();
    await turnOnCamera(page);
    for (const name of ["Grabar toma", "Grabar con manos libres"]) {
      if (await page.getByRole("button", { name }).isEnabled()) throw new Error(`Sin consentimiento, «${name}» está activo`);
    }
  } finally {
    await context.close();
  }
}

/** Graba una toma con manos libres y la termina con el botón a los `ms`. */
export async function recordTake(page, ms = 2500) {
  await page.getByRole("button", { name: "Grabar con manos libres" }).click({ timeout: 60_000 });
  await page.getByText("¡Ya! Grabando").waitFor({ timeout: 60_000 });
  await page.waitForTimeout(ms);
  await page.getByRole("button", { name: "Terminar" }).click();
}

export const finishedTakes = (page) => page.locator('[data-job="lista"]');

/**
 * Fps que se anotan en la ficha de la toma para poder enviarla. Las máquinas de la CI no tienen GPU y a veces
 * graban a menos de 20 fps, el mínimo: aquí se prueba el recorrido, no la cámara. Que una toma lenta se
 * rechace lo comprueban las pruebas de unidad (samples.test.ts) y pgTAP (04_grabar_tomas.test.sql).
 */
const FLUID_FPS = 25;

/** Modo demostración: la ficha vive en localStorage. Se ve al volver a cargar la página. */
export const markFluidInDemo = (page, sampleId) =>
  page.evaluate(
    ({ sampleId, fps }) => {
      const key = "lsm-beta-demo-v1";
      const state = JSON.parse(localStorage.getItem(key));
      state.db.samples.find((s) => s.id === sampleId).quality.fps = fps;
      localStorage.setItem(key, JSON.stringify(state));
    },
    { sampleId, fps: FLUID_FPS },
  );

/** Con Supabase: cambia los fps en la llamada que registra el borrador. Se ve al volver a cargar la página. */
export const markFluidInDatabase = (page) =>
  page.route("**/rest/v1/rpc/create_sample", (route) => {
    const args = route.request().postDataJSON();
    return route.continue({ postData: { ...args, p_quality: { ...args.p_quality, fps: FLUID_FPS } } });
  });

/** Lo que hay guardado en IndexedDB en este equipo. */
async function deviceTakes(page) {
  const takes = await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open("signs-tomas");
        open.onerror = () => reject(new Error(`IndexedDB no abrió: ${open.error}`));
        open.onsuccess = () => {
          const all = open.result.transaction("tomas").objectStore("tomas").getAll();
          all.onsuccess = () => {
            open.result.close();
            resolve(all.result.map((t) => ({ ...t, file: { ...t.file, bytes: Array.from(t.file.bytes) } })));
          };
        };
      }),
  );
  return takes.map((t) => ({ ...t, file: { ...t.file, bytes: Uint8Array.from(t.file.bytes) } }));
}

/** Revisa los borradores guardados con el mismo lector que usan los demás: formato, peso, sha256 y sesión. */
export async function checkDeviceTakes(page, expected) {
  const takes = await deviceTakes(page);
  if (takes.length !== expected) throw new Error(`Debía haber ${expected} tomas en el equipo y hay ${takes.length}`);
  const docs = [];
  for (const { file, sample } of takes) {
    const { doc, raw } = await readTakeFile(file.bytes); // falla si no cumple el esquema
    if (file.bytes.length >= MAX_BYTES) throw new Error(`La toma pesa ${file.bytes.length} bytes`);
    if (createHash("sha256").update(file.bytes).digest("hex") !== sample.sha256) throw new Error("El sha256 no coincide con el archivo");
    docs.push({ id: sample.id, doc, raw, bytes: file.bytes.length });
  }
  if (expected > 0 && new Set(docs.map(({ doc }) => doc.capture.session_id)).size !== 1) throw new Error("Las tomas debían compartir la sesión");
  if (docs.some(({ doc }) => !(doc.capture.calibration?.brow_eye > 0))) throw new Error("Falta el rostro neutral en el archivo");
  return docs;
}
