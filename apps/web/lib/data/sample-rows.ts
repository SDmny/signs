/** Traducción entre las filas de tomas, perfil y consentimiento de Supabase y los tipos de la app (Historia 1.4). */
import { parseQuality, serializeQuality } from "../capture/take-meta.ts";
import { trimText } from "../format.ts";
import type { SampleEvent } from "./mock-source.ts";
import type { DeviceTake } from "../capture/device-takes.ts";
import type { Consent, Profile, Provenance, Sample, SampleState, SignerProfile } from "../domain/types.ts";
import { catalogErrorMessage } from "./catalog-rows.ts";

export interface SampleRow {
  id: string;
  variant_id: string;
  consent_id: string;
  provenance: Provenance;
  state: SampleState;
  file_path: string;
  sha256: string;
  size_bytes: number;
  quality: Record<string, unknown>;
  created_at: string;
  derived_from: string | null;
}

/** Renglón de `audit_log` de una toma. */
export interface AuditRow {
  id: number;
  action: string;
  detail: Record<string, unknown>;
  at: string;
}

export interface ProfileRow {
  signer_profile: SignerProfile;
  region: string;
  dominant_hand: "left" | "right";
  is_demo: boolean;
}

export interface ConsentRow {
  id: string;
  text_version: string;
  scopes: Record<"training" | "open_publication" | "commercial" | "video", boolean>;
  signed_at: string;
  revoked_at: string | null;
}

/** Todo lo propio de la cuenta con sesión. `signerId` es el de Supabase. */
export interface OwnRecords {
  profile: Pick<Profile, "signerProfile" | "region" | "dominantHand" | "isDemo">;
  consents: Consent[];
  samples: Sample[];
}

export function toOwnRecords(userId: string, profile: ProfileRow, consents: ConsentRow[], samples: SampleRow[], entryOf: (variantId: string) => string): OwnRecords {
  return {
    profile: {
      signerProfile: profile.signer_profile,
      region: profile.region,
      dominantHand: profile.dominant_hand === "right" ? "derecha" : "izquierda",
      isDemo: profile.is_demo,
    },
    consents: consents.map((c) => ({
      id: c.id,
      profileId: userId,
      textVersion: c.text_version,
      scopes: {
        entrenamiento: c.scopes.training,
        publicacion_abierta: c.scopes.open_publication,
        uso_comercial: c.scopes.commercial,
        video: c.scopes.video,
      },
      signedAt: c.signed_at,
      revokedAt: c.revoked_at,
    })),
    samples: samples.map((s) => ({
      id: s.id,
      entryId: entryOf(s.variant_id),
      variantId: s.variant_id,
      signerId: userId,
      consentId: s.consent_id,
      provenance: s.provenance,
      state: s.state,
      createdAt: s.created_at,
      quality: parseQuality(s.quality, s.size_bytes),
      path: s.file_path,
      sha256: s.sha256,
      trim: null,
      ...(s.derived_from && { derivedFrom: s.derived_from }),
      file: s.state === "borrador" || s.state === "rechazado" || s.state === "retirado" ? "falta" : "nube",
    })),
  };
}

/** Argumentos de la función SQL `create_sample`. */
export function createSampleArgs({ id, sessionId, file, sample }: DeviceTake) {
  return {
    p_id: id,
    p_variant_id: sample.variantId,
    p_consent_id: sample.consentId,
    p_session_id: sessionId,
    p_sha256: file.sha256,
    p_size_bytes: file.bytes.length,
    p_frame_count: file.frameCount,
    p_extractor: file.extractor,
    p_quality: serializeQuality(sample.quality),
  };
}

/** Argumentos de `trim_sample`: lo demás lo copia la base de la toma original. */
export function trimSampleArgs({ id, file, sample }: DeviceTake) {
  return {
    p_id: id,
    p_source_id: sample.derivedFrom,
    p_sha256: file.sha256,
    p_size_bytes: file.bytes.length,
    p_frame_count: file.frameCount,
    p_quality: serializeQuality(sample.quality),
    p_start_ms: sample.trim?.startMs,
    p_end_ms: sample.trim?.endMs,
  };
}

const EVENT_TEXT: Record<string, (detail: Record<string, unknown>) => string> = {
  "sample.create": () => "Registrada en la base",
  "sample.trim": ({ start_ms, end_ms }) => trimText(Number(start_ms), Number(end_ms)),
  "sample.submit": () => "Enviada a revisión",
  "sample.author_validate": () => "Validada por el autor",
  "sample.discard": () => "Descartada",
  "sample.retire": () => "Retirada por su autor",
};

export const toSampleEvents = (rows: readonly AuditRow[]): SampleEvent[] =>
  rows.map(({ id, action, detail, at }) => ({ id: String(id), at, text: EVENT_TEXT[action]?.(detail) ?? action }));

/** Las funciones de tomas explican el problema en español con el código P0001 (o P0002 si falta algo). */
export function sampleErrorMessage(error: { code?: string; message?: string }): string {
  if ((error.code === "P0001" || error.code === "P0002") && error.message) return error.message;
  if (error.code === "42501") return "Tu cuenta no tiene permiso para grabar o enviar tomas.";
  return catalogErrorMessage(error);
}
