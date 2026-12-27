"use client";

/**
 * Visor de esqueleto: dibuja cuadro por cuadro los landmarks de una toma.
 * Colores fijos por capa: manos ámbar, cuerpo azul, rostro magenta.
 * Recibe cuadros sintéticos o los de una toma grabada (`TakePlayer`), con los
 * mismos índices de MediaPipe.
 */
import { useEffect, useRef, useState } from "react";
import { HAND_EDGES, LAYER_COLORS as COLORS, POSE_EDGES } from "@signs/capture";
import type { Point, SkeletonFrame } from "@/lib/skeleton/synthetic.ts";

export interface Layers {
  manos: boolean;
  cuerpo: boolean;
  rostro: boolean;
}

function drawFrame(ctx: CanvasRenderingContext2D, frame: SkeletonFrame, w: number, h: number, layers: Layers, highlight?: keyof Layers) {
  ctx.clearRect(0, 0, w, h);
  const P = (p: Point) => [p[0] * w, p[1] * h] as const;
  const line = (a: Point, b: Point) => {
    const [ax, ay] = P(a);
    const [bx, by] = P(b);
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
  };
  const poly = (pts: Point[]) => pts.slice(1).forEach((p, i) => line(pts[i], p));
  const width = (k: keyof Layers) => (highlight === k ? 5 : 3);

  if (layers.cuerpo && frame.pose) {
    const { pose } = frame;
    ctx.beginPath();
    ctx.strokeStyle = COLORS.cuerpo;
    ctx.lineWidth = width("cuerpo");
    for (const [a, b] of POSE_EDGES) line(pose[a], pose[b]);
    // Cuello: de la barbilla al centro de los hombros (no es un punto de MediaPipe).
    const chin = frame.face?.outline.reduce((low, p) => (p[1] > low[1] ? p : low));
    if (chin) line(chin, [(pose[11][0] + pose[12][0]) / 2, (pose[11][1] + pose[12][1]) / 2]);
    ctx.stroke();
  }
  if (layers.rostro && frame.face) {
    ctx.beginPath();
    ctx.strokeStyle = COLORS.rostro;
    ctx.lineWidth = width("rostro") - 1;
    poly(frame.face.outline);
    poly(frame.face.mouth);
    ctx.stroke();
    ctx.beginPath();
    ctx.lineWidth = width("rostro") + 1;
    poly(frame.face.leftBrow);
    poly(frame.face.rightBrow);
    ctx.stroke();
  }
  if (layers.manos) {
    for (const hand of [frame.leftHand, frame.rightHand]) {
      if (!hand) continue;
      ctx.beginPath();
      ctx.strokeStyle = COLORS.manos;
      ctx.lineWidth = width("manos") - 1;
      for (const [a, b] of HAND_EDGES) line(hand[a], hand[b]);
      ctx.stroke();
      ctx.fillStyle = COLORS.manos;
      for (const p of hand) {
        const [x, y] = P(p);
        ctx.beginPath();
        ctx.arc(x, y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

export interface SkeletonPlayerProps {
  frames: SkeletonFrame[];
  fps?: number;
  /** Ancho / alto de la imagen de donde salieron los puntos. */
  aspect?: number;
  /** Los cuadros son inventados: se avisa para que nadie los confunda con una seña ni con su toma. */
  example?: boolean;
  label: string;
  /** Recorte visible, en fracción de 0 a 1. */
  range?: [number, number];
  autoPlay?: boolean;
  loop?: boolean;
  compact?: boolean;
  highlight?: keyof Layers;
  caption?: string;
  onEnded?: () => void;
}

export function SkeletonPlayer({ frames, fps = 30, aspect = 4 / 3, example = true, label, range = [0, 1], autoPlay = true, loop = true, compact = false, highlight, caption, onEnded }: SkeletonPlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [playing, setPlaying] = useState(autoPlay);
  const [speed, setSpeed] = useState(1);
  const [layers, setLayers] = useState<Layers>({ manos: true, cuerpo: true, rostro: true });
  const [index, setIndex] = useState(0);
  const first = Math.floor(range[0] * (frames.length - 1));
  const last = Math.ceil(range[1] * (frames.length - 1));
  const shown = Math.min(Math.max(index, first), last);
  const endedRef = useRef(onEnded);
  useEffect(() => {
    endedRef.current = onEnded;
  }, [onEnded]);

  useEffect(() => {
    if (!playing || frames.length === 0) return;
    const id = window.setInterval(() => {
      setIndex((i) => {
        const next = Math.max(i, first) + 1;
        if (next <= last) return next;
        if (loop) return first;
        setPlaying(false);
        endedRef.current?.();
        return last;
      });
    }, 1000 / (fps * speed));
    return () => window.clearInterval(id);
  }, [playing, speed, fps, first, last, loop, frames.length]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const frame = frames[shown];
    if (!canvas || !ctx || !frame) return;
    drawFrame(ctx, frame, canvas.width, canvas.height, layers, highlight);
  }, [frames, shown, layers, highlight]);

  return (
    <figure className="flex flex-col gap-2">
      <div className="relative overflow-hidden rounded-xl bg-slate-900">
        <canvas ref={canvasRef} width={Math.round(360 * aspect)} height={360} role="img" aria-label={label} className="w-full" style={{ aspectRatio: aspect }} />
        {example && <span className="absolute left-2 top-2 rounded-full bg-amber-100 px-2.5 py-0.5 text-sm font-semibold text-amber-950">Esqueleto de ejemplo</span>}
        {caption && <figcaption className="absolute inset-x-0 bottom-0 bg-slate-950/75 px-3 py-2 text-center text-lg font-semibold text-white">{caption}</figcaption>}
      </div>
      {!compact && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <button
            type="button"
            onClick={() => {
              if (!playing && shown >= last) setIndex(first);
              setPlaying(!playing);
            }}
            className="rounded-lg bg-slate-800 px-3 py-1.5 font-semibold text-white hover:bg-slate-700"
          >
            {playing ? "Pausa" : "Reproducir"}
          </button>
          <button
            type="button"
            onClick={() => setSpeed(speed === 1 ? 0.5 : 1)}
            aria-pressed={speed === 0.5}
            className="rounded-lg px-3 py-1.5 font-semibold ring-1 ring-slate-300 hover:bg-slate-100"
          >
            {speed === 1 ? "Velocidad normal" : "Media velocidad"}
          </button>
          <span className="mx-1 text-slate-400" aria-hidden>|</span>
          {(Object.keys(layers) as (keyof Layers)[]).map((k) => (
            <label key={k} className="inline-flex items-center gap-1.5 capitalize">
              <input type="checkbox" checked={layers[k]} onChange={(e) => setLayers({ ...layers, [k]: e.target.checked })} className="size-4" style={{ accentColor: COLORS[k] }} />
              <span style={{ color: COLORS[k] }} className="font-semibold">{k}</span>
            </label>
          ))}
          <span className="ml-auto tabular-nums text-slate-600">
            {((shown / fps) || 0).toFixed(1)} s / {((frames.length - 1) / fps).toFixed(1)} s
          </span>
        </div>
      )}
    </figure>
  );
}
