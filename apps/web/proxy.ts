/**
 * Proxy de Next (antes "middleware"): corre antes de cada página.
 *
 * Con Supabase configurado: renueva la sesión (cookies) y manda a /ingresar a quien
 * abre /studio, /sim, /vocab o /admin sin sesión. `getClaims()` verifica la firma del
 * JWT; no basta con leer la cookie, porque la persona la puede editar.
 * En modo demostración no hace nada.
 *
 * Patrón de https://supabase.com/docs/guides/auth/server-side/nextjs
 */
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SIGN_IN_PATH, accountFromClaims, needsSession } from "./lib/auth/session.ts";
import { canEnterStudio, homePath } from "./lib/domain/permissions.ts";
import { supabaseConfig } from "./lib/supabase/config.ts";

export async function proxy(request: NextRequest) {
  if (!supabaseConfig) return NextResponse.next();

  let response = NextResponse.next({ request });
  const supabase = createServerClient(supabaseConfig.url, supabaseConfig.publishableKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookies) {
        cookies.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookies.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // No pongas código entre createServerClient y getClaims: la renovación depende de este orden.
  const { data } = await supabase.auth.getClaims();
  const { pathname, search } = request.nextUrl;

  if (!data?.claims && needsSession(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = SIGN_IN_PATH;
    url.search = `?siguiente=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  // El Estudiante no entra al Studio: va directo al Simulador (Historia 1.7).
  const role = accountFromClaims(data?.claims)?.role;
  if (role && !canEnterStudio(role) && (pathname === "/studio" || pathname.startsWith("/studio/"))) {
    const redirect = NextResponse.redirect(new URL(homePath(role), request.url));
    // Si getClaims renovó la sesión, sus cookies nuevas también van en la redirección.
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  }
  return response;
}

export const config = {
  // Todo menos archivos estáticos, imágenes, MediaPipe y el manifiesto de la PWA.
  matcher: ["/((?!_next/static|_next/image|mediapipe/|favicon.ico|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|task|wasm|onnx)$).*)"],
};
