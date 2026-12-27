// Personas de prueba para la cámara simulada: una foto de las que usa Google para probar
// MediaPipe, descargada y verificada (no va en el repositorio), recortada como la vería una webcam.
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { download } from "@signs/capture/assets";
import { chromium } from "playwright";

const PHOTO = "https://storage.googleapis.com/mediapipe-assets/business-person.png";
const PHOTO_SHA = "1f61cf0603cef77ffca4e24848ddf8290b5651d03b957e93b742c9ef963b5c11";
const DIR = fileURLToPath(new URL("../node_modules/.cache/signs-smoke", import.meta.url));

/**
 * `crop`: recorte de la foto (958 × 1358); lo que cae fuera queda en blanco, como su fondo.
 * - complete: de cabeza a cadera y las dos manos, a 1280 × 720.
 * - noRightHand: en espejo y con una mano tapada, que así es la derecha; a 640 × 480 (también prueba el respaldo de resolución).
 */
const SCENES = {
  complete: { width: 1280, height: 720, crop: { x: -1032, y: -40, height: 1700 } },
  noRightHand: { width: 640, height: 480, crop: { x: -654, y: -40, height: 1700 }, mirror: true, hide: { x: 0, y: 1000, width: 290, height: 240 } },
};

/** Dos cuadros iguales a 30 fps en Y4M (I420 sin comprimir); Chromium los repite sin fin. */
function y4m({ width, height }, i420) {
  const frame = Buffer.concat([Buffer.from("FRAME\n"), i420]);
  return Buffer.concat([Buffer.from(`YUV4MPEG2 W${width} H${height} F30:1 Ip A1:1 C420jpeg\n`), frame, frame]);
}

/** Corre en la página: recorta la foto y la pasa a I420, que es lo que lee Chromium. */
async function renderScene({ photo, scene: { width, height, crop, mirror, hide } }) {
  const img = new Image();
  img.src = photo;
  await img.decode();
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  const scale = height / crop.height;
  if (mirror) ctx.setTransform(-1, 0, 0, 1, width, 0);
  ctx.drawImage(img, -crop.x * scale, -crop.y * scale, img.width * scale, img.height * scale);
  if (hide) ctx.fillRect((hide.x - crop.x) * scale, (hide.y - crop.y) * scale, hide.width * scale, hide.height * scale);
  const rgba = ctx.getImageData(0, 0, width, height).data;
  const luma = width * height;
  const out = new Uint8Array((luma * 3) / 2);
  for (let i = 0; i < luma; i++) out[i] = 16 + (65.7 * rgba[i * 4] + 129.1 * rgba[i * 4 + 1] + 25.1 * rgba[i * 4 + 2]) / 256;
  for (let y = 0, n = luma; y < height; y += 2) {
    for (let x = 0; x < width; x += 2, n++) {
      const i = (y * width + x) * 4;
      const [r, g, b] = [rgba[i], rgba[i + 1], rgba[i + 2]];
      out[n] = 128 + (-37.9 * r - 74.5 * g + 112.4 * b) / 256;
      out[n + luma / 4] = 128 + (112.4 * r - 94.2 * g - 18.3 * b) / 256;
    }
  }
  const blob = new Blob([out]);
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.readAsDataURL(blob);
  });
}

/** @returns {Promise<{ complete: string, noRightHand: string }>} rutas de los videos para `launchBrowser`. */
export async function personVideos() {
  mkdirSync(DIR, { recursive: true });
  const file = join(DIR, "persona.png");
  await download(PHOTO, file, PHOTO_SHA);
  const photo = `data:image/png;base64,${readFileSync(file).toString("base64")}`;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const paths = {};
    for (const [name, scene] of Object.entries(SCENES)) {
      const i420 = Buffer.from(await page.evaluate(renderScene, { photo, scene }), "base64");
      paths[name] = join(DIR, `${name}.y4m`);
      writeFileSync(paths[name], y4m(scene, i420));
    }
    return paths;
  } finally {
    await browser.close();
  }
}
