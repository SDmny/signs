"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge, Button, Card, LinkButton, PageHeader, ProgressBar } from "@/components/ui/primitives";
import { useAppState } from "@/lib/data/provider";
import { useDeviceState } from "@/lib/device-store";
import type { StudentProfile } from "@/lib/domain/types.ts";
import { formatDate } from "@/lib/format.ts";
import { NO_DOWNLOADS, NO_HISTORY, NO_PROFILE, bestResult, recordRole, ROLE_LABEL, ROLES, PROFILE_LABEL, PROFILE_TEXT, STUDENT_KEY, type DialogRecord, type Downloads } from "@/lib/sim/student.ts";

const PROFILES: StudentProfile[] = ["paramedico", "recepcion", "trabajo_social"];

export function StudentHome() {
  const { db } = useAppState();
  const [profile, setProfile] = useDeviceState(STUDENT_KEY.profile, NO_PROFILE);
  const [downloads, setDownloads] = useDeviceState<Downloads>(STUDENT_KEY.downloads, NO_DOWNLOADS);
  const [history] = useDeviceState<DialogRecord[]>(STUDENT_KEY.history, NO_HISTORY);
  const [downloading, setDownloading] = useState<{ id: string; progress: number } | null>(null);

  // Descarga simulada: en la app real el service worker guarda modelo, plantillas y videos (Historia 2.6).
  useEffect(() => {
    if (!downloading) return;
    const t = window.setTimeout(() => {
      const progress = downloading.progress + 0.12;
      if (progress < 1) return setDownloading({ ...downloading, progress });
      setDownloads((d) => ({ ...d, [downloading.id]: latestVersion(downloading.id) ?? "sin publicar" }));
      setDownloading(null);
    }, 120);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- latestVersion lee db del render actual
  }, [downloading]);

  function latestVersion(packageId: string) {
    return db.packageVersions.filter((v) => v.packageId === packageId).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))[0]?.version;
  }

  if (!profile) {
    return (
      <main className="mx-auto w-full max-w-5xl px-4 py-10">
        <PageHeader title="¿En qué trabajas?" description="Elige tu perfil para descargar solo los paquetes que te sirven. Puedes cambiarlo después." />
        <div className="grid gap-4 md:grid-cols-3">
          {PROFILES.map((p) => (
            <button key={p} type="button" onClick={() => setProfile(p)} className="rounded-2xl bg-white p-5 text-left shadow-sm ring-1 ring-slate-200 hover:ring-2 hover:ring-sky-600 focus-visible:outline-3 focus-visible:outline-sky-600">
              <span className="block text-xl font-bold">{PROFILE_LABEL[p]}</span>
              <span className="mt-2 block text-slate-700">{PROFILE_TEXT[p]}</span>
            </button>
          ))}
        </div>
      </main>
    );
  }

  const packages = db.packages.filter((p) => p.studentProfiles.includes(profile));
  const dialogs = db.dialogs.filter((d) => d.profiles.includes(profile));
  const ready = (packageId: string) => !!downloads[packageId];

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <PageHeader
        title={`Hola, ${PROFILE_LABEL[profile]}`}
        description="Practica diálogos reales con retroalimentación. Tu cámara y tu progreso no salen de este dispositivo."
        actions={<Button variant="secondary" onClick={() => setProfile(null)}>Cambiar perfil</Button>}
      />
      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="flex flex-col gap-6">
          <Card>
            <h2 className="text-xl font-bold">Escenarios</h2>
            <ul className="mt-3 flex flex-col gap-3">
              {dialogs.map((d) => {
                const enabled = ready(d.packageId);
                return (
                  <li key={d.id} className="rounded-xl bg-sky-50/60 p-4 ring-1 ring-sky-200">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="max-w-md">
                        <p className="text-lg font-bold">{d.title}</p>
                        <p className="text-slate-700">{d.description}</p>
                        <p className="mt-1 text-sm text-slate-600">{d.turns.length} turnos · eliges tu papel al empezar</p>
                        <ul className="mt-1 text-sm text-slate-600">
                          {ROLES.map((r) => {
                            const best = bestResult(history, d.id, r);
                            return <li key={r}>Como {ROLE_LABEL[r].toLowerCase()}: {best === null ? "sin intentos" : `mejor resultado ${Math.round(best * 100)} %`}</li>;
                          })}
                        </ul>
                      </div>
                      {enabled ? <LinkButton href={`/sim/dialogo/${d.id}`}>Empezar</LinkButton> : <Badge tone="amber">Descarga su paquete primero</Badge>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
          <Card>
            <h2 className="text-xl font-bold">Practicar frases sueltas</h2>
            <p className="mt-1 text-slate-700">Haz cada pregunta frente a la cámara y mira qué corregir en manos, movimiento y rostro.</p>
            <LinkButton href="/sim/practica" variant="secondary" className="mt-3">Practicar frases</LinkButton>
          </Card>
        </div>
        <div className="flex flex-col gap-6">
          <Card>
            <h2 className="text-xl font-bold">Mis paquetes</h2>
            <ul className="mt-3 flex flex-col gap-3">
              {packages.map((p) => {
                const latest = latestVersion(p.id);
                const have = downloads[p.id];
                const outdated = have && latest && have !== latest;
                const busy = downloading?.id === p.id;
                return (
                  <li key={p.id} className="rounded-xl p-3 ring-1 ring-slate-200">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{p.name}</span>
                      {have && !outdated && <Badge tone="emerald">Descargado {have}</Badge>}
                      {outdated && <Badge tone="amber">Actualización {latest}</Badge>}
                    </div>
                    {busy ? (
                      <div className="mt-2"><ProgressBar value={downloading.progress} label={`Descargando ${p.name}`} tone="sky" /></div>
                    ) : (
                      (!have || outdated) && (
                        <Button variant={outdated ? "secondary" : "primary"} className="mt-2" onClick={() => setDownloading({ id: p.id, progress: 0 })}>
                          {outdated ? "Actualizar sin perder progreso" : "Descargar para usar sin conexión"}
                        </Button>
                      )
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
          <Card>
            <h2 className="text-xl font-bold">Mi progreso</h2>
            {history.length === 0 ? (
              <p className="mt-2 text-slate-600">Todavía no completas ningún diálogo.</p>
            ) : (
              <ul className="mt-2 flex flex-col gap-1">
                {[...history].reverse().slice(0, 5).map((h) => (
                  <li key={h.at} className="flex justify-between text-slate-700">
                    <span>{db.dialogs.find((d) => d.id === h.dialogId)?.title} · {ROLE_LABEL[recordRole(h)].toLowerCase()}</span>
                    <span className="tabular-nums">{h.passed}/{h.total} · {formatDate(h.at)}</span>
                  </li>
                ))}
              </ul>
            )}
            <Link href="/vocab" className="mt-3 inline-block font-semibold text-sky-800 underline">Repasar vocabulario con tarjetas</Link>
          </Card>
        </div>
      </div>
    </main>
  );
}
