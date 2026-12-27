// Video MP4 de prueba, dibujado en el navegador (sin archivos de video en el repositorio).
// El Chromium de Playwright no trae H.264, así que se graba con VP9, que también cabe en MP4.

/** @returns {Promise<Buffer>} un MP4 válido de `size` bytes, rellenado con una caja `free` que los reproductores ignoran. */
export async function testMp4(context, base, size) {
  const page = await context.newPage();
  await page.goto(base);
  const encoded = await page.evaluate(async () => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 640, height: 360 });
    const ctx = canvas.getContext("2d");
    const chunks = [];
    const recorder = new MediaRecorder(canvas.captureStream(15), { mimeType: "video/mp4;codecs=vp9" });
    recorder.ondataavailable = (e) => chunks.push(e.data);
    const stopped = new Promise((resolve) => (recorder.onstop = resolve));
    recorder.start();
    for (let i = 0; i < 20; i++) {
      ctx.fillStyle = `hsl(${i * 18} 60% 40%)`;
      ctx.fillRect(0, 0, 640, 360);
      await new Promise((r) => setTimeout(r, 60));
    }
    recorder.stop();
    await stopped;
    return Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer()));
  });
  await page.close();
  const video = Buffer.from(encoded);
  const padding = Buffer.alloc(size - video.length);
  padding.writeUInt32BE(padding.length, 0);
  padding.write("free", 4, "ascii");
  return Buffer.concat([video, padding]);
}
