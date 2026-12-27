import { Button, Card, ProgressBar } from "@/components/ui/primitives";
import type { Calibrating } from "./use-recording-session";

interface Props {
  calibrating: Calibrating;
  /** La cámara ya ve el rostro. */
  faceVisible: boolean;
  /** No se cambia de sesión a media toma. */
  locked: boolean;
}

/** Abre la sesión de grabación midiendo el rostro neutral. */
export function SessionCard({ calibrating: { session, progress, begin, cancel, end }, faceVisible, locked }: Props) {
  if (session) {
    return (
      <Card>
        <h2 className="text-lg font-bold">Sesión de grabación</h2>
        <p className="mt-1 text-slate-700">Rostro neutral medido. Tus tomas quedan en la misma sesión aunque cambies de frase.</p>
        <Button variant="ghost" className="mt-2 px-2 py-1" disabled={locked} onClick={end}>Empezar otra sesión</Button>
        <p className="text-sm text-slate-600">Hazlo si cambias de lugar, luz o ropa, o si vuelves otro día.</p>
      </Card>
    );
  }
  return (
    <Card>
      <h2 className="text-lg font-bold">Antes de la primera toma</h2>
      <p className="mt-1 text-slate-700">Mira a la cámara 2 segundos con el rostro relajado, sin subir ni fruncir las cejas. Con eso se mide después cuánto las mueves en cada seña.</p>
      {progress === null ? (
        <>
          <Button className="mt-3" disabled={!faceVisible} onClick={begin}>Medir rostro neutral</Button>
          {!faceVisible && <p className="mt-2 text-sm text-slate-600">Se activa cuando la cámara ve tu rostro.</p>}
        </>
      ) : (
        <div className="mt-3" role="status">
          <p className="mb-1 font-semibold">Midiendo, no te muevas…</p>
          <ProgressBar value={progress} label="Avance de la medición" />
          <Button variant="ghost" className="mt-2 px-2 py-1" onClick={cancel}>Cancelar</Button>
        </div>
      )}
    </Card>
  );
}
