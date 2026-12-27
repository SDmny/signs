"use client";

import { PrecheckWindow, drawLiveFrame, type LiveFrame, type Point, type Precheck } from "@signs/capture";
import type { LiveEngine } from "@signs/capture/engine";
import { useEffect, useRef, useState } from "react";

const PUBLISH_MS = 250;
/** Al grabar solo se busca el momento en que bajan las manos: 5 veces por segundo alcanza y casi no le quita tiempo a la cámara. */
const POSE_MS = 200;
/** En un equipo lento, entre una pose y otra se descansa varias veces lo que tardó: primero está grabar sin perder cuadros. */
const POSE_REST = 4;

export type DetectionStatus = "off" | "loading" | "on" | "error";

interface Options {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  /** La cámara está encendida: carga MediaPipe (unos 30 MB la primera vez). */
  enabled: boolean;
  /**
   * `true` mientras se graba: solo busca la pose, unas pocas veces por segundo, para no quitarle
   * cuadros a la cámara. Los puntos de la toma se extraen después (AD-02).
   */
  recording: boolean;
  /** Cada cuadro analizado de la vista previa. */
  onFrame?: (frame: LiveFrame, at: number) => void;
  /** Cada pose encontrada mientras se graba. */
  onPose?: (pose: Point[] | null, at: number) => void;
}

/**
 * Llama a `onFrame` por cada cuadro nuevo del video, con el total de cuadros mostrados.
 * `presentedFrames` cuenta también los que pasaron mientras MediaPipe ocupaba el hilo
 * principal, así que mide a la cámara y no a la detección.
 */
function watchFrames(video: HTMLVideoElement, onFrame: (total: number) => void): () => void {
  let handle = 0;
  if ("requestVideoFrameCallback" in video) {
    const next = () => {
      handle = video.requestVideoFrameCallback((_now, meta) => {
        onFrame(meta.presentedFrames);
        next();
      });
    };
    next();
    return () => video.cancelVideoFrameCallback(handle);
  }
  // Respaldo para navegadores sin requestVideoFrameCallback.
  const fallback = video as HTMLVideoElement;
  let lastTime = -1;
  let total = 0;
  const tick = () => {
    if (fallback.currentTime !== lastTime) {
      lastTime = fallback.currentTime;
      onFrame(++total);
    }
    handle = requestAnimationFrame(tick);
  };
  handle = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(handle);
}

/** Detección en vivo sobre la vista de cámara: dibuja los landmarks y calcula la verificación previa. */
export function useLiveDetection({ videoRef, canvasRef, enabled, recording, onFrame, onPose }: Options) {
  const engineRef = useRef<LiveEngine | null>(null);
  const [status, setStatus] = useState<DetectionStatus>("off");
  const [precheck, setPrecheck] = useState<Precheck | null>(null);
  const callbacks = useRef({ onFrame, onPose });
  useEffect(() => {
    callbacks.current = { onFrame, onPose };
  });

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const load = async () => {
      setStatus("loading");
      try {
        const { createLiveEngine } = await import("@signs/capture/engine");
        const engine = await createLiveEngine();
        if (cancelled) {
          engine.close();
          return;
        }
        engineRef.current = engine;
        // El primer cuadro compila los modelos y puede tardar segundos: se gasta aquí, todavía en «Cargando».
        if (videoRef.current?.videoWidth) engine.detect(videoRef.current, performance.now());
        setStatus("on");
      } catch (err) {
        console.error("No se pudo cargar MediaPipe", err);
        if (!cancelled) setStatus("error");
      }
    };
    void load();
    return () => {
      cancelled = true;
      engineRef.current?.close();
      engineRef.current = null;
      setStatus("off");
    };
  }, [enabled, videoRef]);

  useEffect(() => {
    const engine = engineRef.current;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (status !== "on" || recording || !engine || !video || !canvas || !ctx) return;

    const checks = new PrecheckWindow();
    const unwatch = watchFrames(video, (total) => {
      // Al apagar la cámara el motor se cierra un instante antes que este ciclo; usarlo cerrado aborta MediaPipe.
      if (engineRef.current !== engine || video.videoWidth === 0) return;
      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
      }
      checks.addCameraFrame(performance.now(), total);
      try {
        const frame = engine.detect(video, performance.now());
        checks.addDetection(performance.now(), frame);
        callbacks.current.onFrame?.(frame, performance.now());
        drawLiveFrame(ctx, frame, canvas.width, canvas.height);
      } catch (err) {
        console.error("MediaPipe falló al analizar un cuadro", err);
        setStatus("error");
      }
    });
    const timer = window.setInterval(() => setPrecheck(checks.evaluate(performance.now())), PUBLISH_MS);
    return () => {
      unwatch();
      window.clearInterval(timer);
      drawLiveFrame(ctx, null, canvas.width, canvas.height);
      setPrecheck(null);
    };
  }, [status, recording, videoRef, canvasRef]);

  useEffect(() => {
    const engine = engineRef.current;
    const video = videoRef.current;
    if (status !== "on" || !recording || !engine || !video) return;
    let timer = 0;
    const look = () => {
      if (engineRef.current !== engine || video.videoWidth === 0) return;
      const at = performance.now();
      try {
        callbacks.current.onPose?.(engine.detectPose(video, at), at);
      } catch (err) {
        // La toma sigue: termina con el botón o a los 6 s.
        console.error("MediaPipe falló al buscar la pose", err);
        return;
      }
      timer = window.setTimeout(look, Math.max(POSE_MS, POSE_REST * (performance.now() - at)));
    };
    timer = window.setTimeout(look, POSE_MS);
    return () => window.clearTimeout(timer);
  }, [status, recording, videoRef]);

  return { status, precheck };
}
