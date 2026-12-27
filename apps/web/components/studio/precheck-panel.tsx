import type { Precheck } from "@signs/capture";
import type { CameraDevice, CameraStatus } from "@/components/camera/use-camera";
import type { DetectionStatus } from "@/components/camera/use-live-detection";
import { Card, LinkButton, Notice } from "@/components/ui/primitives";
import { indicators, isSlow, type CheckState } from "@/lib/studio/precheck.ts";

const DOT: Record<CheckState, string> = { ok: "bg-emerald-500", falla: "bg-rose-500", midiendo: "bg-slate-300" };
const SPOKEN: Record<CheckState, string> = { ok: ": correcto", falla: ": falta", midiendo: ": midiendo" };

interface Props {
  camera: CameraStatus;
  device: CameraDevice | null;
  detection: DetectionStatus;
  precheck: Precheck | null;
  paused: boolean;
  /** Hay una toma en extracción: es normal que el equipo vaya lento. */
  extracting: boolean;
  lowLight: boolean;
  hasConsent: boolean;
}

/** Los cinco indicadores de E01-REQ-04, con qué hacer cuando uno está en rojo. */
export function PrecheckPanel({ camera, device, detection, precheck, paused, extracting, lowLight, hasConsent }: Props) {
  return (
    <Card>
      <h2 className="text-lg font-bold">Verificación previa</h2>
      {!hasConsent && (
        <Notice kind="warn" className="mt-3">
          <p>Firma el consentimiento antes de grabar.</p>
          <LinkButton href="/studio/consentimiento" variant="secondary" className="mt-2">Firmar consentimiento</LinkButton>
        </Notice>
      )}
      {camera !== "on" && <p className="mt-2 text-slate-700">Enciende la cámara para revisar tu encuadre.</p>}
      {camera === "on" && paused && <p className="mt-2 text-slate-700">En pausa mientras se graba, para no quitarle cuadros a la cámara.</p>}
      {camera === "on" && !paused && detection === "error" && (
        <Notice kind="error" className="mt-3">No se pudo iniciar la detección. Apaga la cámara y vuelve a encenderla; si sigue igual, recarga la página.</Notice>
      )}
      {camera === "on" && !paused && detection !== "error" && (
        <>
          {detection === "loading" && <p role="status" className="mt-2 text-slate-700">Cargando la detección. La primera vez tarda un poco.</p>}
          <ul className="mt-3 flex flex-col gap-2">
            {indicators(precheck).map((i) => (
              <li key={i.id} data-check={i.id} data-state={i.state} className="flex items-start gap-3">
                <span aria-hidden className={`mt-1 size-3.5 shrink-0 rounded-full ${DOT[i.state]}`} />
                <span>
                  <span className="font-semibold">{i.label}</span>
                  <span className="sr-only">{SPOKEN[i.state]}</span>
                  <span className="block text-sm text-slate-600">{i.detail}</span>
                </span>
              </li>
            ))}
          </ul>
          {isSlow(precheck) &&
            (extracting ? (
              <p className="mt-3 text-sm text-slate-600">La detección va más lenta mientras se extraen los puntos. Tu grabación no se afecta.</p>
            ) : (
              <Notice kind="warn" className="mt-3">Tu equipo va lento. Conecta la laptop a la corriente y cierra otras pestañas.</Notice>
            ))}
          {lowLight && <Notice kind="warn" className="mt-3">Hay poca luz. Ilumina tu rostro de frente.</Notice>}
          {device && (
            <p className="mt-3 text-sm tabular-nums text-slate-600">
              Cámara a {device.width} × {device.height}
              {precheck?.detectionFps != null && `, detección a ${Math.round(precheck.detectionFps)} fps`}
            </p>
          )}
        </>
      )}
    </Card>
  );
}
