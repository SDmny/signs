"use client";

import { useState } from "react";
import { NoAccess } from "@/components/layout/studio-nav";
import { Badge, Button, Card, Notice, PageHeader, SampleNote } from "@/components/ui/primitives";
import { packageSlugOf } from "@/lib/data/catalog-rows.ts";
import { useAppState, useMe, useSource } from "@/lib/data/provider";
import { can } from "@/lib/domain/permissions.ts";
import { nextBetaVersion, samplesForPackage } from "@/lib/domain/samples.ts";
import type { Package, PackageVersion } from "@/lib/domain/types.ts";
import { formatDate } from "@/lib/format.ts";
import { diffText, hasChanges, versionDiff } from "@/lib/studio/version-diff.ts";
import { CatalogGate } from "./catalog-gate";
import { RecordingGate } from "./recording-gate";

type Message = { kind: "success" | "error"; text: string };

const takesText = (n: number) => (n === 1 ? "1 toma" : `${n} tomas`);

function saveFile(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function Packages() {
  const me = useMe();
  if (!can(me.role, "package.publish")) return <NoAccess what="publicar paquetes" />;
  return (
    <CatalogGate>
      <PackageList />
    </CatalogGate>
  );
}

function PackageList() {
  const { db, catalog, recording, publishing } = useAppState();
  const source = useSource();
  const [message, setMessage] = useState<Message | null>(null);
  const [uploading, setUploading] = useState(false);
  if (recording.status !== "ready") return <RecordingGate status={recording} />;
  if (publishing.status === "loading") return <p role="status" className="p-6 text-slate-600">Cargando las versiones publicadas…</p>;
  if (publishing.status === "error") {
    return (
      <Notice kind="error">
        <p>{publishing.error}</p>
        <Button variant="secondary" className="mt-2" onClick={() => void source.loadVersions()}>Reintentar</Button>
      </Notice>
    );
  }

  const upload = async () => {
    setUploading(true);
    const r = await source.uploadVersions();
    setUploading(false);
    setMessage(r.ok ? { kind: "success", text: "Los archivos de tus versiones ya están en Storage." } : { kind: "error", text: r.error });
  };

  return (
    <>
      <PageHeader
        title="Paquetes"
        description="Una versión publicada es inmutable: congela qué tomas entraron, con su hash, para que cualquier modelo se pueda rastrear a sus datos."
        actions={catalog.origin === "ejemplo" && <SampleNote />}
      />
      {message && <Notice kind={message.kind} className="mb-4">{message.text}</Notice>}
      {publishing.pending && (
        <Notice kind="warn" className="mb-4">
          <p>Falta subir archivos de una versión publicada. Hasta entonces no se puede exportar.</p>
          <Button variant="secondary" className="mt-2" disabled={uploading} onClick={() => void upload()}>{uploading ? "Subiendo…" : "Subir archivos"}</Button>
        </Notice>
      )}
      <div className="flex flex-col gap-6">
        {db.packages.map((p) => <PackageCard key={p.id} pkg={p} onMessage={setMessage} />)}
        <Card>
          <h2 className="text-lg font-bold">Exportar para entrenar</h2>
          <p className="mt-1 text-slate-700">En tu equipo, desde la carpeta <code>ml/</code>, este comando descarga una versión publicada, verifica cada sha256 y la convierte a NumPy con particiones por señante:</p>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-3 text-sm text-slate-100">python -m lsm_ml.export --paquete {packageSlugOf(db.packages[0]?.id ?? "")} --version 0.1.0-beta</pre>
        </Card>
      </div>
    </>
  );
}

function PackageCard({ pkg, onMessage }: { pkg: Package; onMessage: (message: Message | null) => void }) {
  const { db } = useAppState();
  const source = useSource();
  const [bump, setBump] = useState<"minor" | "patch">("patch");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const entryIds = new Set(db.entries.filter((e) => e.packageId === pkg.id).map((e) => e.id));
  const eligibleIds = samplesForPackage(db.samples, db.consents, entryIds).map((s) => s.id);
  const eligible = eligibleIds.length;
  const versions = db.packageVersions.filter((v) => v.packageId === pkg.id).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  const latest = versions.at(0);
  const pendingDiff = latest && versionDiff(latest.sampleIds, eligibleIds);
  const repeated = eligible > 0 && pendingDiff !== undefined && !hasChanges(pendingDiff);
  const next = nextBetaVersion(versions.map((v) => v.version), bump);

  const publish = async () => {
    setBusy(true);
    onMessage(null);
    const r = await source.publishVersion(pkg.id, bump, notes);
    setBusy(false);
    onMessage(r.ok ? { kind: "success", text: `Publicaste ${pkg.name} ${r.value}.` } : { kind: "error", text: r.error });
    if (r.ok) setNotes("");
  };
  const download = async (v: PackageVersion) => {
    const r = await source.versionManifest(v.id);
    if (r.ok) saveFile(`${packageSlugOf(pkg.id)}-${v.version}.json`, r.value);
    else onMessage({ kind: "error", text: r.error });
  };

  return (
    <Card aria-label={pkg.name}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">{pkg.name}</h2>
          <p className="text-slate-700">{pkg.description}</p>
        </div>
        <Badge tone="teal">{takesText(eligible)} para publicar</Badge>
      </div>
      <div className="mt-4 grid gap-6 lg:grid-cols-2">
        <div>
          <h3 className="font-semibold">Versiones publicadas</h3>
          {versions.length === 0 ? (
            <p className="mt-2 text-slate-600">Ninguna todavía.</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-2">
              {versions.map((v, i) => (
                <li key={v.id} className="rounded-xl bg-slate-50 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="font-mono">{v.version}</strong>
                    <Badge>{takesText(v.sampleIds.length)}</Badge>
                    <Badge tone="slate">norm v{v.normVersion}</Badge>
                    <span className="ml-auto text-sm text-slate-600">{formatDate(v.publishedAt)}</span>
                  </div>
                  {i + 1 < versions.length && (
                    <p className="mt-1 text-sm text-slate-700">Cambios desde {versions[i + 1].version}: {diffText(versionDiff(versions[i + 1].sampleIds, v.sampleIds))}</p>
                  )}
                  {v.notes && <p className="mt-1 text-slate-700">{v.notes}</p>}
                  <p className="mt-1 break-all font-mono text-xs text-slate-500">manifiesto sha256 {v.manifestSha256}</p>
                  <Button variant="ghost" className="mt-1 px-2 py-1 text-sm" onClick={() => void download(v)}>Descargar manifiesto</Button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <form
          className="rounded-xl bg-teal-50/60 p-4 ring-1 ring-teal-200"
          onSubmit={(e) => {
            e.preventDefault();
            void publish();
          }}
        >
          <h3 className="font-semibold">Publicar nueva versión</h3>
          <fieldset className="mt-2 flex flex-wrap gap-4">
            <legend className="sr-only">Tipo de cambio</legend>
            <label className="inline-flex items-center gap-2"><input type="radio" className="size-4" checked={bump === "patch"} onChange={() => setBump("patch")} /> Más tomas (parche)</label>
            <label className="inline-flex items-center gap-2"><input type="radio" className="size-4" checked={bump === "minor"} onChange={() => setBump("minor")} /> Entradas nuevas (menor)</label>
          </fieldset>
          <label className="mt-3 block text-sm font-semibold">
            Notas de la versión
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base font-normal" />
          </label>
          <p id={`publicar-${pkg.id}`} className="mt-2 text-slate-700">
            {eligible === 0
              ? "Todavía no hay tomas validadas para publicar."
              : repeated
                ? `No hay cambios desde ${latest?.version}. Valida o retira una toma para publicar otra versión.`
                : `Se publicará ${next} con ${takesText(eligible)}. Las tomas demo nunca entran, y de una toma recortada entra solo el recorte.`}
          </p>
          {latest && pendingDiff && eligible > 0 && !repeated && (
            <p className="mt-2 font-semibold text-teal-900">Cambios desde {latest.version}: {diffText(pendingDiff)}</p>
          )}
          <Button type="submit" className="mt-3" aria-describedby={`publicar-${pkg.id}`} disabled={busy || eligible === 0 || repeated}>{busy ? "Publicando…" : `Publicar ${next}`}</Button>
        </form>
      </div>
    </Card>
  );
}
