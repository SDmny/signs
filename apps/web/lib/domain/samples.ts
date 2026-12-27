/**
 * Reglas de estado de una toma. Copian las funciones SQL de la arquitectura
 * (submit_sample, author_validate_sample, review_sample, arbitrate_sample,
 * revoke_consent) para que la demo se comporte igual que la base real.
 *
 * Son funciones puras: reciben datos y devuelven el resultado o un error en
 * español, sin tocar el almacenamiento. Así se prueban sin navegador.
 */
import type { Consent, Decision, Profile, Provenance, QualityMetrics, Review, Role, Sample, SampleState } from "./types.ts";

export const STATE_LABEL: Record<SampleState, string> = {
  borrador: "Borrador",
  en_revision: "En revisión",
  arbitraje: "Arbitraje",
  validado: "Validado",
  validado_autor: "Validado por el autor",
  rechazado: "Rechazado",
  retirado: "Retirado",
};

export const STATE_HELP: Record<SampleState, string> = {
  borrador: "Solo la ve quien la grabó. Se queda en su dispositivo hasta enviarla.",
  en_revision: "Espera la revisión de un intérprete y de una persona sorda.",
  arbitraje: "Las dos revisiones no coinciden; decide el Curador.",
  validado: "Aprobada por intérprete y persona sorda. Puede entrar a un paquete.",
  validado_autor: "Beta: el autor la revisó. Puede entrar a un paquete beta, no a uno real.",
  rechazado: "No entra a ningún paquete. Se borra de Storage.",
  retirado: "La retiró su autor o se revocó el consentimiento. No entra a nuevos paquetes.",
};

/** Calidad mínima para enviar una toma (PRD: verificación previa y métricas). */
export const MIN_QUALITY = { fps: 20, hand: 0.8, face: 0.8 } as const;

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = <T>(error: string): Result<T> => ({ ok: false, error });

export function consentIsValid(consent: Consent | undefined): boolean {
  return consent !== undefined && consent.revokedAt === null && consent.scopes.entrenamiento;
}

/** Problemas de calidad que impiden enviar la toma, en texto para la persona. */
export function qualityProblems(sample: Sample, dominantHand: "derecha" | "izquierda"): string[] {
  const q = sample.quality;
  const problems: string[] = [];
  if (q.fps < MIN_QUALITY.fps) problems.push(`Pocos cuadros por segundo (${Math.floor(q.fps)} de ${MIN_QUALITY.fps}).`);
  const dominant = dominantHand === "derecha" ? q.rightHand : q.leftHand;
  if (dominant < MIN_QUALITY.hand) problems.push(`La mano dominante se perdió en ${pct(1 - dominant)} de los cuadros.`);
  if (q.face < MIN_QUALITY.face) problems.push(`El rostro se perdió en ${pct(1 - q.face)} de los cuadros.`);
  return problems;
}

/** Avisos que no impiden enviar la toma, pero conviene repetirla. */
export function qualityWarnings({ startsHandsUp, endsHandsUp }: QualityMetrics): string[] {
  const warnings: string[] = [];
  if (startsHandsUp || endsHandsUp) {
    const when = startsHandsUp && endsHandsUp ? "empezó y terminó" : startsHandsUp ? "empezó" : "terminó";
    warnings.push(`La toma ${when} con las manos arriba y la seña puede estar cortada. Repítela con las manos abajo al inicio y al final.`);
  }
  return warnings;
}

/** De quién es la toma decide qué tipo de dato es; la base aplica la misma regla en create_sample. */
export function provenanceFor(profile: Pick<Profile, "isDemo" | "signerProfile">): Provenance {
  if (profile.isDemo) return "demo";
  return profile.signerProfile === "autor_beta" ? "beta" : "real";
}

function pct(x: number): string {
  return `${Math.round(x * 100)} %`;
}

/**
 * Borrador → En revisión, o → Validado por el autor si la toma es de la beta.
 * Exige consentimiento vigente y calidad mínima.
 */
export function submitSample(
  sample: Sample,
  consent: Consent | undefined,
  dominantHand: "derecha" | "izquierda",
): Result<SampleState> {
  if (sample.state !== "borrador") return fail("Solo se envían tomas en borrador.");
  if (!consentIsValid(consent)) return fail("Necesitas un consentimiento vigente con el alcance de entrenamiento.");
  const problems = qualityProblems(sample, dominantHand);
  if (problems.length > 0) return fail(problems.join(" "));
  return ok(sample.provenance === "beta" ? "validado_autor" : "en_revision");
}

const REVIEWER_ROLE: Partial<Record<Role, Review["reviewerType"]>> = {
  interpreter_validator: "interprete",
  deaf_validator: "sordo",
};

export function reviewerTypeFor(role: Role): Review["reviewerType"] | undefined {
  return REVIEWER_ROLE[role];
}

/**
 * Guarda una revisión y decide el estado:
 * - una aprobación de cada tipo → Validado
 * - dos rechazos → Rechazado
 * - una aprueba y otra rechaza → Arbitraje
 * - con una sola revisión la toma sigue En revisión.
 */
export function reviewSample(
  sample: Sample,
  existing: readonly Review[],
  reviewerId: string,
  reviewerRole: Role,
): Result<{ reviewerType: Review["reviewerType"]; nextState: (decision: Decision) => SampleState }> {
  const reviewerType = reviewerTypeFor(reviewerRole);
  if (!reviewerType) return fail("Solo intérpretes validadores y validadores sordos revisan tomas.");
  if (sample.state !== "en_revision") return fail("Esta toma no está en revisión.");
  if (sample.signerId === reviewerId) return fail("No puedes revisar tus propias tomas.");
  const mine = existing.filter((r) => r.sampleId === sample.id);
  if (mine.some((r) => r.reviewerId === reviewerId)) return fail("Ya revisaste esta toma.");
  if (mine.some((r) => r.reviewerType === reviewerType)) return fail("Esta toma ya tiene la revisión de ese tipo.");

  const other = mine.find((r) => r.reviewerType !== reviewerType);
  return ok({
    reviewerType,
    nextState: (decision: Decision): SampleState => {
      if (!other) return "en_revision";
      if (other.decision !== decision) return "arbitraje";
      return decision === "aprobar" ? "validado" : "rechazado";
    },
  });
}

export function arbitrateSample(sample: Sample, role: Role, decision: Decision): Result<SampleState> {
  if (role !== "curator" && role !== "admin") return fail("Solo el Curador arbitra.");
  if (sample.state !== "arbitraje") return fail("Esta toma no está en arbitraje.");
  return ok(decision === "aprobar" ? "validado" : "rechazado");
}

/** Lo mínimo que dura un recorte: una seña corta. */
export const MIN_TRIM_MS = 400;

const isDiscarded = (sample: Sample) => sample.state === "rechazado" || sample.state === "retirado";

/** Se recorta en cualquier estado mientras exista el archivo: la original no cambia (INV-E01-1). */
export const canTrim = (sample: Sample) => !isDiscarded(sample) && sample.file !== "falta";

/** Por qué no se puede recortar así, o null si se puede. */
export function trimProblem(sample: Sample, startMs: number, endMs: number): string | null {
  if (!canTrim(sample)) return "El archivo de esta toma ya no está disponible para recortarlo.";
  const total = sample.quality.durationMs;
  if (!(startMs >= 0 && endMs <= total && endMs - startMs >= MIN_TRIM_MS)) return "El recorte debe durar al menos 0.4 s y quedar dentro de la toma.";
  if (endMs - startMs >= total) return "Mueve el inicio o el fin para recortar.";
  return null;
}

/** Recorte vigente de una toma. Mientras exista, la original no se envía junto con los demás borradores: sería la misma seña dos veces. */
export function trimOf(samples: readonly Sample[], sampleId: string): Sample | undefined {
  return samples.find((s) => s.derivedFrom === sampleId && !isDiscarded(s));
}

/** Validado por el autor → Retirado. */
export function retireSample(sample: Sample): Result<SampleState> {
  if (sample.state !== "validado_autor") return fail("Solo se retiran tomas validadas por su autor.");
  return ok("retirado");
}

/** Al revocar un consentimiento, todas sus tomas pasan a Retirado. */
export function samplesToRetire(samples: readonly Sample[], consentId: string): string[] {
  return samples.filter((s) => s.consentId === consentId && s.state !== "retirado").map((s) => s.id);
}

/** Tomas que pueden entrar a un paquete: nunca demo, y según si el paquete es beta o real. */
export function eligibleForPackage(sample: Sample, kind: "beta" | "real"): boolean {
  if (sample.provenance === "demo") return false;
  if (kind === "beta") return sample.state === "validado_autor" && sample.provenance === "beta";
  return sample.state === "validado" && sample.provenance === "real";
}

/**
 * Tomas que entrarían a la siguiente versión beta (la base decide con la misma regla en `beta_package_samples`).
 * Si un recorte entra, la toma de la que salió no: sería la misma seña dos veces.
 */
export function samplesForPackage(samples: readonly Sample[], consents: readonly Consent[], entryIds: ReadonlySet<string>): Sample[] {
  const candidates = samples.filter(
    (s) => entryIds.has(s.entryId) && eligibleForPackage(s, "beta") && consentIsValid(consents.find((c) => c.id === s.consentId)),
  );
  const parents = new Map(samples.map((s) => [s.id, s.derivedFrom]));
  const trimmed = new Set<string>();
  for (const { derivedFrom } of candidates) {
    for (let id = derivedFrom; id && !trimmed.has(id); id = parents.get(id)) trimmed.add(id);
  }
  return candidates.filter((s) => !trimmed.has(s.id));
}

/** Siguiente versión semver beta: 0.1.0-beta → 0.1.1-beta, o 0.0.1-beta si no hay. */
export function nextBetaVersion(versions: readonly string[], bump: "minor" | "patch" = "patch"): string {
  const parsed = versions
    .map((v) => /^(\d+)\.(\d+)\.(\d+)/.exec(v))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => [Number(m[1]), Number(m[2]), Number(m[3])] as const)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  const last = parsed.at(-1);
  if (!last) return bump === "minor" ? "0.1.0-beta" : "0.0.1-beta";
  const [major, minor, patch] = last;
  return bump === "minor" ? `${major}.${minor + 1}.0-beta` : `${major}.${minor}.${patch + 1}-beta`;
}
