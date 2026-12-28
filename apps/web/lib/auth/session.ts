/**
 * Reglas de sesión sin dependencias (las prueba `node --test` y las usan el proxy y la app).
 *
 * Modo demostración: sin las variables de Supabase la app funciona como en el PR 7,
 * con el selector «Ver como» y datos de ejemplo. Con ellas, la identidad y el rol
 * vienen de Supabase Auth (Historia 1.1).
 */
import type { Role } from "../domain/types.ts";

export interface SupabaseConfig {
  url: string;
  publishableKey: string;
}

/** Lee la configuración pública. Next reemplaza `process.env.NEXT_PUBLIC_*` al compilar. */
export function readSupabaseConfig(env: Record<string, string | undefined>): SupabaseConfig | null {
  const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const publishableKey = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !publishableKey) return null;
  if (!/^https?:\/\//.test(url)) throw new Error("NEXT_PUBLIC_SUPABASE_URL debe empezar con http:// o https://");
  return { url, publishableKey };
}

const ROLES: readonly Role[] = ["admin", "curator", "interpreter_validator", "deaf_validator", "contributor", "student"];

export interface Account {
  userId: string;
  email: string;
  /** null = cuenta sin rol (desactivada): no entra a ningún módulo. */
  role: Role | null;
  isDemo: boolean;
  /** Nombre visible. No viene en el JWT: se lee del perfil después de entrar. */
  displayName?: string;
}

/** Cuenta a partir de los claims del JWT que arma `custom_access_token_hook`. */
export function accountFromClaims(claims: Record<string, unknown> | null | undefined): Account | null {
  if (!claims || typeof claims.sub !== "string") return null;
  const role = typeof claims.user_role === "string" && (ROLES as readonly string[]).includes(claims.user_role) ? (claims.user_role as Role) : null;
  return {
    userId: claims.sub,
    email: typeof claims.email === "string" ? claims.email : "",
    role,
    isDemo: claims.is_demo === true,
  };
}

/** Rutas que piden sesión cuando Supabase está configurado. */
export const PROTECTED_PREFIXES = ["/studio", "/sim", "/vocab", "/admin", "/cuenta"] as const;
export const SIGN_IN_PATH = "/ingresar";

export function needsSession(pathname: string): boolean {
  return PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** A dónde volver después de iniciar sesión: solo rutas internas (evita redirecciones abiertas). */
export function safeNext(next: string | null | undefined, fallback = "/studio"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}

/** Mensajes de Auth en español, para no mostrar textos en inglés a la persona. */
export function authErrorMessage(error: { message?: string; status?: number; code?: string } | null): string | null {
  if (!error) return null;
  const msg = error.message ?? "";
  if (/invitaci[oó]n/i.test(msg)) return "Esta dirección no tiene invitación, o su enlace venció. Pide uno nuevo a quien administra la beta.";
  if (error.code === "invalid_credentials" || /invalid login credentials/i.test(msg)) return "Correo o contraseña incorrectos.";
  if (error.code === "user_banned") return "Tu cuenta está desactivada. Habla con quien administra la beta.";
  if (error.code === "user_already_exists" || /already registered/i.test(msg)) return "Esa cuenta ya existe: inicia sesión.";
  if (error.code === "weak_password" || /password should be/i.test(msg)) return "La contraseña es muy corta: usa al menos 8 caracteres.";
  if (error.code === "over_email_send_rate_limit" || error.status === 429) return "Demasiados intentos. Espera unos minutos y vuelve a probar.";
  return "No se pudo completar. Revisa tu conexión y vuelve a intentarlo.";
}
