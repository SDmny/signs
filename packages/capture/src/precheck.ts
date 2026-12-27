/**
 * Verificación previa (E01-REQ-04, 05 y 28): sobre una ventana de 1 s decide si el encuadre,
 * cada mano, el rostro y los fps de la cámara alcanzan para grabar. Funciones puras, sin DOM;
 * los textos los pone cada pantalla.
 */
import { POSE, type LiveFrame, type Point } from "./types.ts";

export const WINDOW_MS = 1000;
/** Lo que se graba: por debajo de esto una seña rápida pierde movimiento. */
export const MIN_CAMERA_FPS = 20;
/** La vista previa solo sirve para encuadrar (AD-02), le basta con menos. */
export const MIN_DETECTION_FPS = 6;
/** Fracción de los cuadros de la ventana en que debe verse una capa: tolera que MediaPipe la pierda un instante. */
export const MIN_RATIO = 0.7;
const MIN_VISIBILITY = 0.5;
const MIN_DETECTIONS = 2;
/** En un equipo muy lento, o mientras se extrae otra toma, las últimas detecciones valen este tiempo aunque ya no quepan en la ventana. */
const SLOW_WINDOW_MS = 3 * WINDOW_MS;
/** Con menos tiempo observado, los fps de la cámara todavía no significan nada. */
const MIN_SPAN_MS = 400;
/** Sin cuadros nuevos durante este tiempo, la cámara está congelada. Menos puede ser solo un cuadro lento de MediaPipe. */
const FROZEN_MS = 2 * WINDOW_MS;
/** Punto más alto de la malla del rostro. */
const FOREHEAD = 10;

export type FramingIssue = "sin-cuerpo" | "cabeza" | "hombros" | "caderas";
export type CheckId = "framing" | "leftHand" | "rightHand" | "face" | "camera";
export const CHECK_IDS: readonly CheckId[] = ["framing", "leftHand", "rightHand", "face", "camera"];

export interface Precheck {
  /** `null` mientras no hay datos suficientes. */
  checks: Record<CheckId, boolean | null>;
  /** Qué parte del cuerpo falta con más frecuencia, si el encuadre falla. */
  framingIssue: FramingIssue | null;
  cameraFps: number | null;
  detectionFps: number | null;
  /** Los cinco indicadores en verde. */
  ready: boolean;
}

const inside = (p: Point) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
const seen = (p: Point | undefined) => p !== undefined && inside(p) && (p.visibility ?? 1) >= MIN_VISIBILITY;

/** Encuadre de cabeza a cadera. MediaPipe también estima puntos fuera de la imagen, por eso se revisan posición y visibilidad. */
export function framingIssue({ pose, face }: Pick<LiveFrame, "pose" | "face">): FramingIssue | null {
  if (!pose) return "sin-cuerpo";
  const all = (...ids: number[]) => ids.every((i) => seen(pose[i]));
  if (!all(POSE.nose, POSE.leftEye, POSE.rightEye) || (face?.[FOREHEAD] && !inside(face[FOREHEAD]))) return "cabeza";
  if (!all(POSE.leftShoulder, POSE.rightShoulder)) return "hombros";
  return all(POSE.leftHip, POSE.rightHip) ? null : "caderas";
}

interface Detection {
  at: number;
  framing: FramingIssue | null;
  face: boolean;
  leftHand: boolean;
  rightHand: boolean;
}

function mostCommon(issues: FramingIssue[]): FramingIssue | null {
  const counts = new Map<FramingIssue, number>();
  for (const i of issues) counts.set(i, (counts.get(i) ?? 0) + 1);
  let best: FramingIssue | null = null;
  for (const [issue, n] of counts) if (best === null || n > (counts.get(best) ?? 0)) best = issue;
  return best;
}

export class PrecheckWindow {
  private camera: { at: number; frames: number }[] = [];
  private detections: Detection[] = [];
  private startedAt: number | null = null;

  /** `frames` es el total acumulado de cuadros que mostró el video (`presentedFrames`): cuenta también los que no se analizaron. */
  addCameraFrame(at: number, frames: number): void {
    this.startedAt ??= at;
    // Al reabrir la cámara el contador vuelve a empezar.
    if (frames < (this.camera.at(-1)?.frames ?? 0)) this.camera = [];
    this.camera.push({ at, frames });
  }

  addDetection(at: number, frame: LiveFrame): void {
    this.detections.push({
      at,
      framing: framingIssue(frame),
      face: frame.face !== null,
      leftHand: frame.leftHand !== null,
      rightHand: frame.rightHand !== null,
    });
  }

  private cameraFps(now: number): number | null {
    if (this.startedAt === null) return null;
    const first = this.camera.at(0);
    const last = this.camera.at(-1);
    if (!first || !last) return null;
    if (now - last.at > FROZEN_MS) return 0;
    if (last.at - first.at < MIN_SPAN_MS) return null;
    return ((last.frames - first.frames) * 1000) / (last.at - first.at);
  }

  evaluate(now: number): Precheck {
    const recent = (s: { at: number }) => s.at >= now - WINDOW_MS;
    // Se conserva el último cuadro anterior a la ventana: con detección lenta puede ser el único punto de comparación.
    const firstRecent = this.camera.findIndex(recent);
    this.camera = this.camera.slice(firstRecent === -1 ? -2 : Math.max(0, firstRecent - 1));
    const inWindow = this.detections.filter(recent);
    const lastOnes = this.detections.slice(-MIN_DETECTIONS).filter((d) => d.at >= now - SLOW_WINDOW_MS);
    this.detections = inWindow.length >= MIN_DETECTIONS ? inWindow : lastOnes;

    const seenFrames = this.detections;
    const enough = seenFrames.length >= MIN_DETECTIONS;
    const passes = (ok: (d: Detection) => boolean) => (enough ? seenFrames.filter(ok).length / seenFrames.length >= MIN_RATIO : null);
    const cameraFps = this.cameraFps(now);
    const checks: Precheck["checks"] = {
      framing: passes((d) => d.framing === null),
      leftHand: passes((d) => d.leftHand),
      rightHand: passes((d) => d.rightHand),
      face: passes((d) => d.face),
      camera: cameraFps === null ? null : cameraFps >= MIN_CAMERA_FPS,
    };
    return {
      checks,
      framingIssue: checks.framing === false ? mostCommon(seenFrames.flatMap((d) => d.framing ?? [])) : null,
      cameraFps,
      detectionFps: this.startedAt !== null && now - this.startedAt >= WINDOW_MS ? (inWindow.length * 1000) / WINDOW_MS : null,
      ready: CHECK_IDS.every((id) => checks[id] === true),
    };
  }
}
