// PC-05 · Utilidades puras para leer JWT y correos de invitación (sin dependencias).

/** Claims que nos importan del JWT de Supabase. */
export interface LsmClaims {
  sub: string;
  email?: string;
  role: string; // rol de Postgres: "authenticated" o "anon"
  user_role: string | null; // rol de la app, lo agrega el custom access token hook
  is_demo: boolean;
  exp: number;
  [claim: string]: unknown;
}

/**
 * Decodifica la parte central (payload) de un JWT. NO verifica la firma: eso lo hace
 * Supabase en el servidor. Aquí solo queremos ver qué lleva el token.
 */
export function decodeJwtPayload(token: string): LsmClaims {
  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new Error("un JWT tiene tres partes separadas por punto");
  }
  const json = Buffer.from(parts[1], "base64url").toString("utf8");
  return JSON.parse(json) as LsmClaims;
}

/** Busca en el texto del correo de invitación el enlace de verificación de Supabase Auth. */
export function extractInviteLink(mailText: string): string {
  const match = /https?:\/\/\S+\/auth\/v1\/verify\?\S+/.exec(mailText);
  if (!match) {
    throw new Error("el correo no trae enlace de invitación");
  }
  return match[0].replace(/[)>\]]+$/, "");
}

/**
 * Arma la URL de verificación sobre NUESTRO servidor de Auth, tomando del correo solo el
 * token. Así ningún dato que llegó por correo decide a qué servidor se conecta el script
 * (evita SSRF: que un enlace manipulado nos haga pedir otra dirección).
 */
export function inviteVerifyUrl(mailText: string, apiUrl: string): string {
  const fromMail = new URL(extractInviteLink(mailText));
  const token = fromMail.searchParams.get("token");
  if (!token || !/^[\w-]+$/.test(token)) {
    throw new Error("el enlace de invitación no trae un token válido");
  }
  const url = new URL("/auth/v1/verify", apiUrl);
  url.searchParams.set("token", token);
  url.searchParams.set("type", "invite");
  return url.toString();
}

/** Los id de Mailpit son alfanuméricos; cualquier otra cosa se rechaza. */
export function safeMailId(id: unknown): string {
  if (typeof id !== "string" || !/^[A-Za-z0-9]+$/.test(id)) {
    throw new Error("id de correo inesperado");
  }
  return id;
}

/**
 * Al abrir el enlace, Auth redirige al sitio con los tokens en el fragmento (#):
 * https://sitio/#access_token=...&refresh_token=...&type=invite
 */
export function tokensFromRedirect(location: string): { accessToken: string; type: string | null } {
  const hash = location.split("#")[1] ?? "";
  const params = new URLSearchParams(hash);
  const accessToken = params.get("access_token");
  if (!accessToken) {
    throw new Error(`la redirección no trae access_token: ${params.get("error_description") ?? location}`);
  }
  return { accessToken, type: params.get("type") };
}

/** Compara lo que esperamos de cada cuenta con lo que trae su JWT. */
export function checkClaims(
  claims: LsmClaims,
  expected: { user_role: string | null; is_demo: boolean },
): string[] {
  const problems: string[] = [];
  if (claims.user_role !== expected.user_role) {
    problems.push(`user_role es ${String(claims.user_role)}, se esperaba ${String(expected.user_role)}`);
  }
  if (claims.is_demo !== expected.is_demo) {
    problems.push(`is_demo es ${String(claims.is_demo)}, se esperaba ${String(expected.is_demo)}`);
  }
  if (claims.role !== "authenticated") {
    problems.push(`role de Postgres es ${claims.role}, se esperaba authenticated`);
  }
  return problems;
}
