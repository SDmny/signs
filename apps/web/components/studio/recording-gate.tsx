"use client";

import { Button, Notice } from "@/components/ui/primitives";
import { useAccount } from "@/lib/auth/account-provider";
import type { RecordingStatus } from "@/lib/data/mock-source.ts";
import { useSource } from "@/lib/data/provider";

/** Lo que se ve mientras cargan las tomas de la cuenta, o si no se pudieron cargar. */
export function RecordingGate({ status }: { status: Exclude<RecordingStatus, { status: "ready" }> }) {
  const source = useSource();
  const account = useAccount();
  if (status.status === "loading") return <p role="status" className="p-6 text-slate-600">Cargando tus tomas…</p>;
  return (
    <Notice kind="error">
      <p>{status.error}</p>
      <Button variant="secondary" className="mt-2" onClick={() => account.mode === "signed-in" && void source.loadSamples(account.account.userId)}>Reintentar</Button>
    </Notice>
  );
}
