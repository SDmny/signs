/**
 * Cuentas e invitaciones (Historia 1.7). La pantalla «Usuarios y roles» y la del enlace de invitación solo
 * conocen `AccountsGateway`: con Supabase la cumple `lib/supabase/accounts-gateway.ts` y sin él,
 * `createMockAccounts` con las cuentas de ejemplo.
 */
import { ROLE_LABEL } from "../domain/permissions.ts";
import type { Result } from "../domain/samples.ts";
import type { Invitation, Profile, Role, SignerProfile } from "../domain/types.ts";
import { normalizeText } from "../studio/catalog.ts";
import type { DataSource, NewInvitation, SampleEvent } from "./mock-source.ts";

export type AccountRecord = Pick<Profile, "id" | "email" | "displayName" | "role" | "signerProfile" | "institution" | "isDemo" | "active">;

export interface AccountsSnapshot {
  accounts: AccountRecord[];
  invitations: Invitation[];
  institutions: string[];
}

/** Lo que ve quien abre el enlace, antes de tener cuenta. */
export type InvitationPreview = Pick<Invitation, "email" | "displayName" | "role" | "isDemo">;

export interface AccountsGateway {
  load(): Promise<Result<AccountsSnapshot>>;
  /** Devuelve el código del enlace, que no se puede volver a leer. */
  invite(input: NewInvitation): Promise<Result<string>>;
  renew(email: string): Promise<Result<string>>;
  cancel(email: string): Promise<Result<null>>;
  update(id: string, role: Role, institution: string): Promise<Result<null>>;
  setActive(id: string, active: boolean): Promise<Result<null>>;
  /** Cambios de la cuenta, del más nuevo al más viejo. */
  history(id: string): Promise<Result<SampleEvent[]>>;
  /** `null`: el enlace venció, ya se usó o está incompleto. */
  preview(code: string): Promise<Result<InvitationPreview | null>>;
  accept(code: string, email: string, displayName: string, password: string): Promise<Result<null>>;
}

export interface AccountsFilter {
  query: string;
  role: Role | "todos";
  institution: string;
}

export function filterAccounts(accounts: readonly AccountRecord[], { query, role, institution }: AccountsFilter): AccountRecord[] {
  const words = normalizeText(query).split(/\s+/).filter(Boolean);
  return accounts.filter((a) => {
    const text = normalizeText(`${a.displayName} ${a.email}`);
    return (role === "todos" || a.role === role) && (institution === "" || a.institution === institution) && words.every((w) => text.includes(w));
  });
}

/** El perfil que casi siempre va con cada rol; se puede cambiar al invitar. */
export function defaultSignerProfile(role: Role): SignerProfile {
  if (role === "deaf_validator") return "sordo";
  return role === "interpreter_validator" ? "interprete" : "aprendiz";
}

/** El código va después de `#`: el navegador no manda esa parte al servidor y no queda en sus registros. */
export const invitationUrl = (origin: string, code: string) => `${origin}/invitacion#${code}`;

export const invitationMessage = (role: Role, url: string) =>
  `Hola. Te invito a Señas como ${ROLE_LABEL[role]}. Crea tu cuenta con este enlace:\n${url}\nEs solo para ti y vence en 7 días.`;

/** Una dirección que solo existe en esta computadora: nadie más puede abrir el enlace. */
export const isLocalHost = (hostname: string) => hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";

export interface AccountRow {
  id: string;
  email: string;
  display_name: string;
  role: Role;
  signer_profile: SignerProfile;
  institution: string | null;
  is_demo: boolean;
  active: boolean;
}

export interface InvitationRow {
  email: string;
  display_name: string | null;
  role: Role;
  signer_profile: SignerProfile;
  is_demo: boolean;
  expires_at: string | null;
  institutions: { name: string } | null;
}

export interface AccountEventRow {
  id: number;
  action: string;
  detail: Record<string, unknown>;
  at: string;
}

export const toAccount = (r: AccountRow): AccountRecord => ({
  id: r.id,
  email: r.email,
  displayName: r.display_name,
  role: r.role,
  signerProfile: r.signer_profile,
  institution: r.institution,
  isDemo: r.is_demo,
  active: r.active,
});

export const toInvitation = (r: InvitationRow): Invitation => ({
  email: r.email,
  displayName: r.display_name ?? "",
  role: r.role,
  signerProfile: r.signer_profile,
  institution: r.institutions?.name ?? null,
  isDemo: r.is_demo,
  expiresAt: r.expires_at,
});

const roleText = (role: unknown) => ROLE_LABEL[role as Role] ?? String(role);
const EVENT_TEXT: Record<string, (detail: Record<string, unknown>) => string> = {
  "role.granted": ({ role }) => `Creó su cuenta con invitación, como ${roleText(role)}`,
  "role.changed": ({ role }) => `Cambió de rol a ${roleText(role)}`,
  "account.institution": ({ institution }) => (institution ? `Institución: ${String(institution)}` : "Quedó sin institución"),
  "account.disabled": () => "Cuenta desactivada",
  "account.enabled": () => "Cuenta reactivada",
};

export const toAccountEvents = (rows: readonly AccountEventRow[]): SampleEvent[] =>
  rows.map(({ id, action, detail, at }) => ({ id: String(id), at, text: EVENT_TEXT[action]?.(detail) ?? action }));

/** Las funciones de cuentas explican el problema en español con el código P0001 (o P0002 si falta algo). */
export function accountsErrorMessage(error: { code?: string; message?: string }): string {
  if ((error.code === "P0001" || error.code === "P0002") && error.message) return error.message;
  if (error.code === "42501") return "Tu cuenta no puede administrar otras cuentas.";
  return "No hubo conexión con la base. Revisa tu internet y vuelve a intentarlo.";
}

export function createMockAccounts(source: DataSource): AccountsGateway {
  const db = () => source.getState().db;
  const ok = <T>(value: T): Result<T> => ({ ok: true, value });
  return {
    async load() {
      const { profiles, invitations } = db();
      const names = [...profiles, ...invitations].flatMap((p) => p.institution ?? []);
      return ok({ accounts: profiles, invitations, institutions: [...new Set(names)].sort((a, b) => a.localeCompare(b, "es")) });
    },
    invite: async (input) => source.invite(input),
    renew: async (email) => source.renewInvitation(email),
    cancel: async (email) => source.cancelInvitation(email),
    update: async (id, role, institution) => source.updateAccount(id, role, institution),
    setActive: async (id, active) => source.setActive(id, active),
    history: async (id) => ok(db().audit.filter((a) => a.entity === id).map(({ id, at, detail }) => ({ id, at, text: detail })).reverse()),
    preview: async (code) => ok(db().invitations.find((i) => i.code === code && Date.parse(i.expiresAt ?? "") > Date.now()) ?? null),
    // Las cuentas de ejemplo no tienen contraseña.
    accept: async (code, _email, displayName) => source.acceptInvitation(code, displayName),
  };
}
