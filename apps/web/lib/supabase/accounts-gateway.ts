/** Cuentas e invitaciones en Supabase (Historia 1.7). Las funciones SQL revisan el permiso y escriben la bitácora. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { accountsErrorMessage, toAccount, toAccountEvents, toInvitation, type AccountEventRow, type AccountRow, type AccountsGateway, type InvitationPreview, type InvitationRow } from "../data/accounts.ts";
import { authErrorMessage } from "../auth/session.ts";
import type { Result } from "../domain/samples.ts";
import type { Role } from "../domain/types.ts";

const failure = (error: { code?: string; message?: string }) => ({ ok: false as const, error: accountsErrorMessage(error) });

export function createAccountsGateway(supabase: SupabaseClient): AccountsGateway {
  const call = async <T>(name: string, args: Record<string, unknown>): Promise<Result<T>> => {
    const { data, error } = await supabase.rpc(name, args);
    return error ? failure(error) : { ok: true, value: data as T };
  };
  return {
    async load() {
      const [accounts, invitations, institutions] = await Promise.all([
        supabase.rpc("list_accounts"),
        supabase
          .from("invitations")
          .select("email, display_name, role, signer_profile, is_demo, expires_at, institutions(name)")
          .is("accepted_at", null)
          .order("created_at", { ascending: false })
          .overrideTypes<InvitationRow[], { merge: false }>(),
        supabase.from("institutions").select("name").order("name"),
      ]);
      const error = accounts.error ?? invitations.error ?? institutions.error;
      if (error) return failure(error);
      return {
        ok: true,
        value: {
          accounts: (accounts.data as AccountRow[]).map(toAccount),
          invitations: (invitations.data ?? []).map(toInvitation),
          institutions: (institutions.data ?? []).map((i) => i.name as string),
        },
      };
    },

    invite: (i) =>
      call<string>("create_invitation", {
        p_email: i.email,
        p_display_name: i.displayName,
        p_role: i.role,
        p_signer_profile: i.signerProfile,
        p_institution: i.institution,
        p_is_demo: i.isDemo,
      }),
    renew: (email) => call<string>("renew_invitation", { p_email: email }),
    cancel: (email) => call<null>("cancel_invitation", { p_email: email }),
    update: (id, role, institution) => call<null>("update_account", { p_user: id, p_role: role, p_institution: institution }),
    setActive: (id, active) => call<null>("set_account_active", { p_user: id, p_active: active }),

    async history(id) {
      const { data, error } = await supabase
        .from("audit_log")
        .select("id, action, detail, at")
        .eq("entity", "user")
        .eq("entity_id", id)
        .order("id", { ascending: false })
        .limit(5)
        .overrideTypes<AccountEventRow[], { merge: false }>();
      return error ? failure(error) : { ok: true, value: toAccountEvents(data) };
    },

    async preview(code) {
      const { data, error } = await supabase.rpc("invitation_by_code", { p_code: code });
      if (error) return failure(error);
      const [row] = data as { email: string; display_name: string | null; role: Role; is_demo: boolean }[];
      const found: InvitationPreview | null = row ? { email: row.email, displayName: row.display_name ?? "", role: row.role, isDemo: row.is_demo } : null;
      return { ok: true, value: found };
    },

    async accept(code, email, displayName, password) {
      // El código viaja en los datos del alta; el hook before_user_created lo compara con su huella.
      const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { invite_code: code, display_name: displayName.trim() } } });
      if (error) return { ok: false, error: authErrorMessage(error) ?? "" };
      // Pasa si en Supabase quedó encendido «Confirm email».
      if (!data.session) return { ok: false, error: "Tu cuenta quedó creada. Abre el correo de confirmación que te enviamos y luego inicia sesión." };
      return { ok: true, value: null };
    },
  };
}
