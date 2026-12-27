// Deja MediaPipe en public/mediapipe antes de `next dev` y `next build`.
import { fileURLToPath } from "node:url";
import { prepareAssets } from "@signs/capture/assets";

await prepareAssets(fileURLToPath(new URL("../public/mediapipe", import.meta.url)));
