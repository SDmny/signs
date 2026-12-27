/** Destinos permitidos para `fetch` y WebSocket (directiva CSP `connect-src`): la propia app y Supabase, si está configurado. */
export function connectSources(supabaseUrl: string | undefined): string {
  const sources = ["'self'", "blob:", "data:"]; // blob: y data: no salen del equipo
  if (supabaseUrl) {
    const { origin } = new URL(supabaseUrl);
    sources.push(origin, origin.replace(/^http/, "ws"));
  }
  return sources.join(" ");
}
