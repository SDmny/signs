"use client";

import { cameraFailure, openCamera, type CameraFailure, type CameraSize } from "@signs/capture";
import { useCallback, useEffect, useRef, useState } from "react";

export type CameraStatus = "idle" | "starting" | "on" | CameraFailure;

/** Tamaño real de la imagen: va en `capture.device`, lo necesita la normalización (PC-04). */
export interface CameraDevice {
  width: number;
  height: number;
}

/**
 * Enciende la cámara (1280x720, o 640x480 si el equipo no puede) y la apaga al
 * salir de la pantalla. Nada de esto sale del navegador.
 */
export function useCamera(size: CameraSize = "vga") {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  // Cada encendido o apagado invalida al anterior: si la cámara tarda en abrir y la
  // persona ya salió de la pantalla, se cierra en cuanto llegue.
  const attempt = useRef(0);
  const [status, setStatus] = useState<CameraStatus>("idle");
  const [device, setDevice] = useState<CameraDevice | null>(null);

  const release = useCallback(() => {
    attempt.current++;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const stop = useCallback(() => {
    release();
    setStatus("idle");
  }, [release]);

  const open = useCallback(
    async (wanted: CameraSize, reopening = false) => {
      release();
      const mine = attempt.current;
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus("unavailable");
        return;
      }
      if (!reopening) setStatus("starting");
      try {
        const stream = await openCamera(navigator.mediaDevices, wanted);
        const video = videoRef.current;
        if (mine !== attempt.current || !video) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        stream.getVideoTracks()[0]?.addEventListener("ended", () => {
          // Se desconectó la cámara o se quitó el permiso a medio uso.
          if (mine !== attempt.current) return;
          release();
          setStatus("unavailable");
        });
        video.srcObject = stream;
        await video.play().catch(() => undefined);
        if (mine !== attempt.current) return;
        setDevice({ width: video.videoWidth || 640, height: video.videoHeight || 480 });
        setStatus("on");
      } catch (err) {
        if (mine === attempt.current) setStatus(cameraFailure(err));
      }
    },
    [release],
  );

  const start = useCallback(() => open(size), [open, size]);
  /** Vuelve a abrir la cámara a 640x480, cuando a 1280x720 no da cuadros suficientes. No pasa por «starting», para no recargar MediaPipe. */
  const downgrade = useCallback(() => open("vga", true), [open]);

  useEffect(() => release, [release]);

  return { videoRef, streamRef, status, device, start, stop, downgrade };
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
