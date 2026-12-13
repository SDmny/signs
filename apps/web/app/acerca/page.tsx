"use client";

import { useState } from "react";
import { Button, Card, Notice, PageHeader } from "@/components/ui/primitives";
import { useAppState, useSource } from "@/lib/data/provider";
import { clearDeviceState } from "@/lib/device-store";

export default function AcercaPage() {
  const source = useSource();
  const { db } = useAppState();
  const [done, setDone] = useState(false);
  const versions = db.packageVersions;

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-8">
      <PageHeader title="Acerca de la beta" description="Qué es real y qué es de ejemplo en esta versión." />
      <div className="grid gap-6">
        <Card>
          <h2 className="text-xl font-bold">Señas no validadas por la comunidad</h2>
          <p className="mt-2 text-slate-700">
            En la beta una sola persona, el autor, graba todas las señas de la región ficticia <strong>MX-BETA</strong> y las revisa. Ningún intérprete ni
            persona sorda las ha validado todavía. No uses esta app como referencia de LSM fuera de la demostración.
          </p>
          <p className="mt-2 text-slate-700">
            El flujo institucional (doble revisión, arbitraje, consentimiento de terceros) funciona completo y se muestra con cuentas y tomas marcadas como
            <strong> demo</strong>, que nunca entran a un paquete ni al entrenamiento.
          </p>
        </Card>
        <Card>
          <h2 className="text-xl font-bold">Con qué se entrenó el modelo (trained_on)</h2>
          {versions.length === 0 ? (
            <p className="mt-2 text-slate-700">Todavía no hay paquetes publicados.</p>
          ) : (
            <ul className="mt-2 space-y-1 text-slate-700">
              {versions.map((v) => (
                <li key={v.id}>
                  {db.packages.find((p) => p.id === v.packageId)?.name} <strong>{v.version}</strong> · {v.sampleIds.length} tomas · normalización v{v.normVersion}
                </li>
              ))}
            </ul>
          )}
          <Notice className="mt-3">El reconocimiento del simulador está simulado hasta que se entrene el modelo de la Historia 2.1 con el paquete 0.1.0-beta.</Notice>
        </Card>
        <Card>
          <h2 className="text-xl font-bold">Privacidad</h2>
          <p className="mt-2 text-slate-700">
            El simulador y las tarjetas procesan la cámara solo en tu dispositivo; no envían video ni puntos a ningún servidor. El Data Studio solo sube los
            puntos extraídos (no el video) de quien firmó su consentimiento.
          </p>
        </Card>
        <Card>
          <h2 className="text-xl font-bold">Reiniciar la demo</h2>
          <p className="mt-2 text-slate-700">Borra lo que hiciste en este navegador (incluido tu progreso de estudiante) y vuelve a los datos de ejemplo.</p>
          <div className="mt-3 flex items-center gap-3">
            <Button
              variant="secondary"
              onClick={() => {
                source.reset();
                clearDeviceState("lsm-estudiante");
                setDone(true);
              }}
            >
              Reiniciar datos de la demo
            </Button>
            {done && <span className="text-emerald-800">Listo, la demo volvió al inicio.</span>}
          </div>
        </Card>
      </div>
    </main>
  );
}
