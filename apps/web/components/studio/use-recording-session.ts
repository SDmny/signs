"use client";

import { CalibrationWindow, type LiveFrame } from "@signs/capture";
import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { createSessionStore, type RecordingSession, type SessionStore } from "@/lib/capture/session.ts";

let store: SessionStore | null = null;
const getStore = () => (store ??= createSessionStore(window.sessionStorage));
const subscribe = (listener: () => void) => getStore().subscribe(listener);

export interface Calibrating {
  session: RecordingSession | null;
  /** Avance de la calibración, de 0 a 1; `null` si no está midiendo. */
  progress: number | null;
  begin(): void;
  cancel(): void;
  /** Recibe cada cuadro de la vista previa. */
  onFrame(frame: LiveFrame, at: number, aspect: number): void;
  end(): void;
}

/** Sesión de grabación con su rostro neutral (AD-08). Empieza al terminar la calibración. */
export function useRecordingSession(signerId: string | null): Calibrating {
  const session = useSyncExternalStore(
    subscribe,
    () => (signerId ? getStore().get(signerId) : null),
    () => null,
  );
  const windowRef = useRef<CalibrationWindow | null>(null);
  const [progress, setProgress] = useState<number | null>(null);

  const begin = useCallback(() => {
    windowRef.current = new CalibrationWindow();
    setProgress(0);
  }, []);
  const cancel = useCallback(() => {
    windowRef.current = null;
    setProgress(null);
  }, []);
  const end = useCallback(() => getStore().end(), []);

  const onFrame = (frame: LiveFrame, at: number, aspect: number) => {
    const measuring = windowRef.current;
    if (!measuring || !signerId) return;
    measuring.add(at, frame.face, aspect);
    const calibration = measuring.result(at);
    if (!calibration) return setProgress(measuring.progress(at));
    getStore().start(signerId, calibration);
    cancel();
  };

  return { session, progress, begin, cancel, onFrame, end };
}
