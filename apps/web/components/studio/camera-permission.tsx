"use client";

import { useEffect, useState } from "react";
import { Button, Card } from "@/components/ui/primitives";

type Permission = "desconocido" | "concedido" | "pendiente" | "negado" | "sin-camara";

/**
 * Aviso del Studio: pide permiso de cámara antes de grabar (Historia 1.1, "Verify").
 * Solo abre la cámara un instante para que el navegador pregunte y la vuelve a cerrar;
 * la vista de cámara con landmarks llega en la Historia 1.3. Todo en texto (INV-10).
 */
export function CameraPermission() {
  const [state, setState] = useState<Permission>("desconocido");
  // Si ya había permiso no hace falta ocupar espacio: el aviso «Listo» solo sale al darlo aquí.
  const [asked, setAsked] = useState(false);

  useEffect(() => {
    let status: PermissionStatus | null = null;
    const update = () => setState(status?.state === "granted" ? "concedido" : status?.state === "denied" ? "negado" : "pendiente");
    const check = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setState("sin-camara");
        return;
      }
      try {
        status = await navigator.permissions.query({ name: "camera" as PermissionName });
        status.addEventListener("change", update);
      } catch {
        status = null; // Navegadores sin la API de permisos: se pregunta al pulsar el botón.
      }
      update();
    };
    void check();
    return () => status?.removeEventListener("change", update);
  }, []);

  const ask = async () => {
    setAsked(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      stream.getTracks().forEach((t) => t.stop());
      setState("concedido");
    } catch (err) {
      setState(err instanceof DOMException && err.name === "NotAllowedError" ? "negado" : "sin-camara");
    }
  };

  if (state === "desconocido" || (state === "concedido" && !asked)) return null;
  return (
    <Card className="mb-6" aria-labelledby="permiso-camara">
      <h2 id="permiso-camara" className="text-lg font-bold">Permiso de cámara</h2>
      {state === "concedido" && <p className="mt-1 text-slate-700">Listo: el Studio puede usar tu cámara. El video nunca sale de tu navegador.</p>}
      {state === "pendiente" && (
        <>
          <p className="mt-1 text-slate-700">
            Para grabar tomas, el Studio necesita tu cámara. El video se procesa en tu navegador y se borra; solo se guardan las coordenadas de los puntos.
          </p>
          <Button className="mt-3" onClick={() => void ask()}>Dar permiso de cámara</Button>
        </>
      )}
      {state === "negado" && (
        <p className="mt-1 text-slate-700">
          El navegador bloqueó la cámara. Ábrela desde el candado junto a la dirección de la página, elige «Cámara: Permitir» y recarga.
        </p>
      )}
      {state === "sin-camara" && <p className="mt-1 text-slate-700">No encontramos una cámara en este equipo. Conecta una y recarga la página.</p>}
    </Card>
  );
}
