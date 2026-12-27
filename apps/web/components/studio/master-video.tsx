"use client";

import { useEffect, useId, useRef, useState } from "react";
import { SkeletonPlayer } from "@/components/skeleton/skeleton-player";
import { Badge, Button, Card, EmptyState, Notice, ProgressBar, SampleNote } from "@/components/ui/primitives";
import { useAppState, useSource } from "@/lib/data/provider";
import { formatMegabytes, videoProblem } from "@/lib/domain/entry-rules.ts";
import type { Entry } from "@/lib/domain/types.ts";
import { framesForEntry } from "@/lib/skeleton/for-entry.ts";

type Message = { kind: "error" | "success"; text: string };

/** Video de referencia de la entrada: verlo, subirlo y reemplazarlo (E01-REQ-03). */
export function MasterVideo({ entry, path, canEdit }: { entry: Entry; path: string | null; canEdit: boolean }) {
  const { catalog } = useAppState();
  const source = useSource();
  const inputRef = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const [upload, setUpload] = useState<{ label: string; fraction: number } | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const real = catalog.origin === "supabase";

  const send = async (file: File) => {
    const problem = videoProblem(file);
    if (problem) return setMessage({ kind: "error", text: problem });
    const label = `${file.name} (${formatMegabytes(file.size)})`;
    setMessage(null);
    setUpload({ label, fraction: 0 });
    const result = await source.setMasterVideo(entry.id, file, (fraction) => setUpload({ label, fraction }));
    setUpload(null);
    setMessage(result.ok ? { kind: "success", text: "Video maestro guardado." } : { kind: "error", text: result.error });
  };

  return (
    <Card>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-bold">Video maestro</h2>
        {!path ? <Badge tone="amber">Falta</Badge> : !real && <SampleNote />}
      </div>
      {!path && (
        <EmptyState title="Esta entrada aún no tiene video maestro">
          <p>Es la referencia que se ve al grabar y al revisar. Grábalo con buena luz, fondo liso y las manos siempre dentro del cuadro.</p>
        </EmptyState>
      )}
      {path && real && <SignedVideo key={path} path={path} entry={entry} />}
      {path && !real && (
        <>
          <SkeletonPlayer frames={framesForEntry(entry)} label={`Esqueleto del video maestro de ${entry.spanish}`} caption={entry.spanish} />
          <p className="mt-2 text-sm text-slate-600">En modo demostración se muestra un esqueleto sintético en lugar del video.</p>
        </>
      )}

      {canEdit && !upload && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button variant={path ? "secondary" : "primary"} onClick={() => inputRef.current?.click()} aria-describedby={hintId}>
            {path ? "Reemplazar video" : "Subir video maestro"}
          </Button>
          <span id={hintId} className="text-sm text-slate-600">MP4 o WebM, hasta 50 MB. Se reproduce sin sonido.</span>
          <input
            ref={inputRef}
            type="file"
            accept="video/mp4,video/webm"
            aria-label="Archivo del video maestro"
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = ""; // permite volver a elegir el mismo archivo
              if (file) void send(file);
            }}
          />
        </div>
      )}
      {upload && (
        <div className="mt-4">
          <p className="mb-1 flex justify-between gap-3 text-sm text-slate-700">
            <span className="truncate">Subiendo {upload.label}</span>
            <span className="tabular-nums">{Math.round(upload.fraction * 100)} %</span>
          </p>
          <ProgressBar value={upload.fraction} label="Avance de la subida" />
          <p className="mt-1 text-sm text-slate-600">No cierres esta página hasta que termine.</p>
        </div>
      )}
      {message && <Notice kind={message.kind} className="mt-3">{message.text}</Notice>}
    </Card>
  );
}

/** Reproduce el archivo privado con una URL que vence a los 10 minutos; si vence, pide otra una vez. */
function SignedVideo({ path, entry }: { path: string; entry: Entry }) {
  const source = useSource();
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const renewed = useRef(false);

  useEffect(() => {
    let current = true;
    void source.masterVideoUrl(path).then((r) => {
      if (!current) return;
      if (r.ok) setUrl(r.value);
      else setError(r.error);
    });
    return () => {
      current = false;
    };
  }, [source, path, attempt]);

  const retry = () => {
    setError(null);
    setUrl(null);
    setAttempt((n) => n + 1);
  };

  if (error) {
    return (
      <Notice kind="error">
        <p>{error}</p>
        <Button variant="secondary" className="mt-2" onClick={retry}>Reintentar</Button>
      </Notice>
    );
  }
  return (
    <figure>
      {url ? (
        <video
          src={url}
          controls
          muted
          loop
          playsInline
          preload="metadata"
          aria-label={`Video maestro de ${entry.spanish}`}
          className="aspect-video w-full rounded-xl bg-slate-900 object-contain"
          onLoadedData={() => {
            renewed.current = false;
          }}
          onError={() => {
            if (renewed.current) setError("No se pudo reproducir el video. Puede estar dañado o en un formato que este navegador no abre.");
            else {
              renewed.current = true;
              retry();
            }
          }}
        />
      ) : (
        <div role="status" className="grid aspect-video w-full place-items-center rounded-xl bg-slate-200 text-slate-700">Cargando video…</div>
      )}
      <figcaption className="mt-2 text-center">
        <span className="block font-semibold">{entry.spanish}</span>
        <span className="font-mono text-sm text-slate-600">{entry.gloss}</span>
      </figcaption>
    </figure>
  );
}
