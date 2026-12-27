/** Textos de la verificación previa (E01-REQ-04). Todo aviso va escrito, nunca en audio (INV-10). */
import { CHECK_IDS, MIN_CAMERA_FPS, MIN_DETECTION_FPS, type CheckId, type FramingIssue, type Precheck } from "@signs/capture";

export type CheckState = "ok" | "falla" | "midiendo";

export interface Indicator {
  id: CheckId;
  label: string;
  state: CheckState;
  detail: string;
}

const LABEL: Record<CheckId, string> = {
  framing: "Encuadre de cabeza a cadera",
  leftHand: "Mano izquierda",
  rightHand: "Mano derecha",
  face: "Rostro",
  camera: "Fluidez de la cámara",
};

const FRAMING_HELP: Record<FramingIssue, string> = {
  "sin-cuerpo": "No te vemos: ponte frente a la cámara.",
  cabeza: "Tu cabeza se sale: aléjate o inclina la pantalla hacia atrás.",
  hombros: "Falta un hombro: céntrate o aléjate.",
  caderas: "No se ven tus caderas: aléjate o inclina la pantalla hacia abajo.",
};

const FAIL_HELP: Record<Exclude<CheckId, "framing">, string> = {
  leftHand: "No se ve: súbela dentro del cuadro.",
  rightHand: "No se ve: súbela dentro del cuadro.",
  face: "No se ve: mira a la cámara, con luz de frente.",
  camera: `Se necesitan ${MIN_CAMERA_FPS} fps o más.`,
};

function detail(id: CheckId, state: CheckState, p: Precheck | null): string {
  const fps = id === "camera" && p?.cameraFps != null ? `${Math.round(p.cameraFps)} fps` : "";
  if (state === "midiendo") return "Midiendo…";
  if (state === "ok") return fps || "Bien";
  if (id === "framing") return FRAMING_HELP[p?.framingIssue ?? "sin-cuerpo"];
  return fps ? `${fps}. ${FAIL_HELP[id]}` : FAIL_HELP[id];
}

export function indicators(p: Precheck | null): Indicator[] {
  return CHECK_IDS.map((id) => {
    const value = p?.checks[id] ?? null;
    const state: CheckState = value === null ? "midiendo" : value ? "ok" : "falla";
    return { id, label: LABEL[id], state, detail: detail(id, state, p) };
  });
}

/** La cámara o la detección van por debajo de su mínimo (E01-REQ-28): casi siempre es la batería (PC-06). */
export function isSlow(p: Precheck | null): boolean {
  if (!p) return false;
  return p.checks.camera === false || (p.detectionFps !== null && p.detectionFps < MIN_DETECTION_FPS);
}
