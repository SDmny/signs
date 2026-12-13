"use client";

import { useState } from "react";
import { NoAccess } from "@/components/layout/studio-nav";
import { Badge, Button, Card, Notice, PageHeader, SampleNote } from "@/components/ui/primitives";
import { useAppState, useMe, useSource } from "@/lib/data/provider";
import { can } from "@/lib/domain/permissions.ts";
import { eligibleForPackage, nextBetaVersion } from "@/lib/domain/samples.ts";
import type { PackageVersion } from "@/lib/domain/types.ts";
import { formatDate } from "@/lib/format.ts";

function downloadManifest(v: PackageVersion, packageName: string) {
  const manifest = {
    package: packageName,
    version: v.version,
    norm_version: v.normVersion,
    published_at: v.publishedAt,
    samples: v.sampleIds.length,
    sample_ids: v.sampleIds,
    note: "Manifiesto de ejemplo de la demo; el real incluye ruta y sha256 de cada toma.",
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(manifest, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${v.packageId}-${v.version}.manifest.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function Packages() {
  const { db } = useAppState();
  const me = useMe();
  const source = useSource();
  const [bump, setBump] = useState<Record<string, "minor" | "patch">>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  if (!can(me.role, "package.publish")) return <NoAccess what="publicar paquetes" />;

  return (
    <>
      <PageHeader
        title="Paquetes"
        description="Una versión publicada es inmutable: congela qué tomas entraron, con su hash, para que cualquier modelo se pueda rastrear a sus datos."
        actions={<SampleNote />}
      />
      {message && <Notice kind={message.kind} className="mb-4">{message.text}</Notice>}
      <div className="flex flex-col gap-6">
        {db.packages.map((p) => {
          const entryIds = new Set(db.entries.filter((e) => e.packageId === p.id).map((e) => e.id));
          const eligible = db.samples.filter((s) => entryIds.has(s.entryId) && eligibleForPackage(s, "beta")).length;
          const versions = db.packageVersions.filter((v) => v.packageId === p.id).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
          const kind = bump[p.id] ?? "patch";
          const next = nextBetaVersion(versions.map((v) => v.version), kind);
          return (
            <Card key={p.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold">{p.name}</h2>
                  <p className="text-slate-700">{p.description}</p>
                </div>
                <Badge tone="teal">{eligible} tomas listas para publicar</Badge>
              </div>
              <div className="mt-4 grid gap-6 lg:grid-cols-2">
                <div>
                  <h3 className="font-semibold">Versiones publicadas</h3>
                  {versions.length === 0 ? (
                    <p className="mt-2 text-slate-600">Ninguna todavía.</p>
                  ) : (
                    <ul className="mt-2 flex flex-col gap-2">
                      {versions.map((v) => (
                        <li key={v.id} className="rounded-xl bg-slate-50 p-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <strong className="font-mono">{v.version}</strong>
                            <Badge>{v.sampleIds.length} tomas</Badge>
                            <Badge tone="slate">norm v{v.normVersion}</Badge>
                            <span className="ml-auto text-sm text-slate-600">{formatDate(v.publishedAt)}</span>
                          </div>
                          {v.notes && <p className="mt-1 text-slate-700">{v.notes}</p>}
                          <p className="mt-1 break-all font-mono text-xs text-slate-500">manifiesto sha256 {v.manifestSha256}</p>
                          <Button variant="ghost" className="mt-1 px-2 py-1 text-sm" onClick={() => downloadManifest(v, p.name)}>Descargar manifiesto</Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <form
                  className="rounded-xl bg-teal-50/60 p-4 ring-1 ring-teal-200"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const r = source.publishVersion(p.id, kind, notes[p.id] ?? "");
                    setMessage(r.ok ? { kind: "success", text: `Publicaste ${p.name} ${r.value}.` } : { kind: "error", text: r.error });
                    if (r.ok) setNotes({ ...notes, [p.id]: "" });
                  }}
                >
                  <h3 className="font-semibold">Publicar nueva versión</h3>
                  <fieldset className="mt-2 flex gap-4">
                    <legend className="sr-only">Tipo de cambio</legend>
                    <label className="inline-flex items-center gap-2"><input type="radio" className="size-4" checked={kind === "patch"} onChange={() => setBump({ ...bump, [p.id]: "patch" })} /> Más tomas (parche)</label>
                    <label className="inline-flex items-center gap-2"><input type="radio" className="size-4" checked={kind === "minor"} onChange={() => setBump({ ...bump, [p.id]: "minor" })} /> Entradas nuevas (menor)</label>
                  </fieldset>
                  <label className="mt-3 block text-sm font-semibold">
                    Notas de la versión
                    <textarea rows={2} value={notes[p.id] ?? ""} onChange={(e) => setNotes({ ...notes, [p.id]: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base font-normal" />
                  </label>
                  <p className="mt-2 text-slate-700">Se publicará <strong className="font-mono">{next}</strong> con {eligible} tomas. Las tomas demo nunca entran.</p>
                  <Button type="submit" className="mt-3" disabled={eligible === 0}>Publicar {next}</Button>
                </form>
              </div>
            </Card>
          );
        })}
        <Card>
          <h2 className="text-lg font-bold">Exportar para entrenar</h2>
          <p className="mt-1 text-slate-700">El entrenamiento (Python, carpeta <code>ml/</code>) descarga una versión publicada, verifica cada sha256 y la convierte a NumPy con particiones por señante:</p>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-3 text-sm text-slate-100">python -m lsm_ml.export --paquete pkg_urgencias --version 0.1.0-beta</pre>
          <p className="mt-2 text-sm text-slate-600">El comando llega con la Historia 1.6.</p>
        </Card>
      </div>
    </>
  );
}
