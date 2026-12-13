import { STATE_HELP, STATE_LABEL } from "@/lib/domain/samples.ts";
import type { Provenance, SampleState } from "@/lib/domain/types.ts";
import { Badge, type Tone } from "./primitives";

const TONE: Record<SampleState, Tone> = {
  borrador: "slate",
  en_revision: "sky",
  arbitraje: "amber",
  validado: "emerald",
  validado_autor: "teal",
  rechazado: "rose",
  retirado: "slate",
};

export function StateBadge({ state }: { state: SampleState }) {
  return (
    <span title={STATE_HELP[state]}>
      <Badge tone={TONE[state]}>{STATE_LABEL[state]}</Badge>
    </span>
  );
}

export function ProvenanceBadge({ provenance }: { provenance: Provenance }) {
  if (provenance === "demo") return <Badge tone="violet">Demo</Badge>;
  if (provenance === "beta") return <Badge tone="teal">Beta</Badge>;
  return <Badge tone="emerald">Real</Badge>;
}
