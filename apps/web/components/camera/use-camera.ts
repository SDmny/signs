"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type CameraStatus = "idle" | "starting" | "on" | "denied" | "unavailable";

/**
 * Enciende la cámara a 640x480 (lo que usaron PC-01 y PC-04) y la apaga al
 * salir de la pantalla. Nada de esto sale del navegador.
 */
export function useCamera() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<CameraStatus>("idle");
  const [fps, setFps] = useState<number | null>(null);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setStatus("idle");
  }, []);

  const start = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus("unavailable");
      return;
    }
    setStatus("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, frameRate: { ideal: 30 } }, audio: false });
      streamRef.current = stream;
      setFps(stream.getVideoTracks()[0]?.getSettings().frameRate ?? null);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setStatus("on");
    } catch (err) {
      setStatus(err instanceof DOMException && err.name === "NotAllowedError" ? "denied" : "unavailable");
    }
  }, []);

  useEffect(() => stop, [stop]);

  return { videoRef, streamRef, status, fps, start, stop };
}

/**
 * Brillo promedio (0 a 255) del cuadro actual, en una imagen reducida para que
 * no cueste. Sirve para avisar de poca luz antes de grabar.
 */
export function useBrightness(videoRef: React.RefObject<HTMLVideoElement | null>, active: boolean) {
  const [value, setValue] = useState<number | null>(null);
  useEffect(() => {
    if (!active) return;
    const canvas = document.createElement("canvas");
    canvas.width = 32;
    canvas.height = 24;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const id = window.setInterval(() => {
      const video = videoRef.current;
      if (!ctx || !video || video.readyState < 2) return;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      setValue(sum / (data.length / 4));
    }, 500);
    return () => window.clearInterval(id);
  }, [videoRef, active]);
  return value;
}
