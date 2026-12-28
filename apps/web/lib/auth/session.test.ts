import assert from "node:assert/strict";
import { test } from "node:test";
import { accountFromClaims, authErrorMessage, needsSession, readSupabaseConfig, safeNext } from "./session.ts";

test("sin variables de Supabase la app queda en modo demostración", () => {
  assert.equal(readSupabaseConfig({}), null);
  assert.equal(readSupabaseConfig({ NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321" }), null);
  assert.deepEqual(readSupabaseConfig({ NEXT_PUBLIC_SUPABASE_URL: " https://x.supabase.co ", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x" }), {
    url: "https://x.supabase.co",
    publishableKey: "sb_publishable_x",
  });
  assert.throws(() => readSupabaseConfig({ NEXT_PUBLIC_SUPABASE_URL: "x.supabase.co", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "k" }), /http/);
});

test("la cuenta sale de los claims del hook; un rol desconocido o null no da permisos", () => {
  assert.deepEqual(accountFromClaims({ sub: "u1", email: "a@b.mx", user_role: "admin", is_demo: false }), {
    userId: "u1",
    email: "a@b.mx",
    role: "admin",
    isDemo: false,
  });
  assert.equal(accountFromClaims({ sub: "u1", user_role: "superadmin" })?.role, null);
  assert.equal(accountFromClaims({ sub: "u1", user_role: null, is_demo: true })?.isDemo, true);
  assert.equal(accountFromClaims({}), null);
  assert.equal(accountFromClaims(null), null);
});

test("rutas que piden sesión", () => {
  for (const p of ["/studio", "/studio/grabar/x", "/sim", "/vocab/mazo", "/admin", "/cuenta"]) assert.ok(needsSession(p), p);
  for (const p of ["/", "/ingresar", "/invitacion", "/acerca", "/studioso"]) assert.ok(!needsSession(p), p);
});

test("solo se vuelve a rutas internas después de iniciar sesión", () => {
  assert.equal(safeNext("/studio/tomas"), "/studio/tomas");
  assert.equal(safeNext(null), "/studio");
  assert.equal(safeNext("https://malo.example"), "/studio");
  assert.equal(safeNext("//malo.example"), "/studio");
  assert.equal(safeNext("/\\malo.example"), "/studio");
});

test("errores de Auth en español", () => {
  assert.equal(authErrorMessage(null), null);
  assert.match(authErrorMessage({ message: "Esta dirección no tiene invitación", status: 403 }) ?? "", /no tiene invitación/);
  assert.equal(authErrorMessage({ message: "Invalid login credentials", code: "invalid_credentials" }), "Correo o contraseña incorrectos.");
  assert.match(authErrorMessage({ code: "user_already_exists" }) ?? "", /ya existe/);
  assert.match(authErrorMessage({ code: "weak_password" }) ?? "", /8 caracteres/);
  assert.match(authErrorMessage({ code: "user_banned" }) ?? "", /desactivada/);
  assert.match(authErrorMessage({ status: 429 }) ?? "", /Espera/);
  assert.match(authErrorMessage({ message: "fetch failed" }) ?? "", /conexión/);
});
