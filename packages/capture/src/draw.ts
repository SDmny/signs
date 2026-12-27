/** Dibujo de landmarks sobre el video, con un color fijo por capa en toda la app. */
import type { LiveFrame, Point } from "./types.ts";

export const LAYER_COLORS = { manos: "#d97706", cuerpo: "#0284c7", rostro: "#c026d3" } as const;

export type Edge = readonly [number, number];

/** Torso y brazos de la pose de MediaPipe. */
export const POSE_EDGES: readonly Edge[] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
];

/** Conexiones de la mano de MediaPipe (muñeca 0, pulgar 1-4, índice 5-8…). */
export const HAND_EDGES: readonly Edge[] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

type Context = Pick<
  CanvasRenderingContext2D,
  "clearRect" | "beginPath" | "moveTo" | "lineTo" | "stroke" | "fillRect" | "strokeStyle" | "fillStyle" | "lineWidth" | "lineCap"
>;

/** Dibuja un cuadro. Con `null` solo limpia. */
export function drawLiveFrame(ctx: Context, frame: LiveFrame | null, width: number, height: number): void {
  ctx.clearRect(0, 0, width, height);
  if (!frame) return;
  const unit = width / 640; // el grosor acompaña a la resolución de la cámara
  const lines = (points: Point[], edges: readonly Edge[], color: string, thickness: number) => {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = thickness * unit;
    ctx.lineCap = "round";
    for (const [a, b] of edges) {
      ctx.moveTo(points[a].x * width, points[a].y * height);
      ctx.lineTo(points[b].x * width, points[b].y * height);
    }
    ctx.stroke();
  };
  const dots = (points: Point[], color: string, size: number) => {
    const side = size * unit;
    ctx.fillStyle = color;
    for (const p of points) ctx.fillRect(p.x * width - side / 2, p.y * height - side / 2, side, side);
  };

  if (frame.pose) lines(frame.pose, POSE_EDGES, LAYER_COLORS.cuerpo, 4);
  if (frame.face) dots(frame.face, LAYER_COLORS.rostro, 1.5);
  for (const hand of [frame.leftHand, frame.rightHand]) {
    if (!hand) continue;
    lines(hand, HAND_EDGES, LAYER_COLORS.manos, 3);
    dots(hand, LAYER_COLORS.manos, 6);
  }
}
