import assert from "node:assert/strict";
import { test } from "node:test";
import {
  accountsErrorMessage,
  createMockAccounts,
  defaultSignerProfile,
  filterAccounts,
  invitationMessage,
  invitationUrl,
  isLocalHost,
  toAccount,
  toAccountEvents,
  toInvitation,
} from "./accounts.ts";
import { createMockSource, type NewInvitation } from "./mock-source.ts";

const sofia = toAccount({ id: "1", email: "sofia@ejemplo.org", display_name: "Sofía Ruiz", role: "contributor", signer_profile: "sordo", institution: "Beta", is_demo: false, active: true });
const luis = toAccount({ id: "2", email: "luis@ejemplo.org", display_name: "Luis", role: "student", signer_profile: "aprendiz", institution: null, is_demo: true, active: false });

test("buscar y filtrar cuentas", () => {
  const ids = (query: string, role: "todos" | "student" = "todos", institution = "") => filterAccounts([sofia, luis], { query, role, institution }).map((a) => a.id);
  assert.deepEqual(ids(""), ["1", "2"]);
  assert.deepEqual(ids("SOFIA ruiz"), ["1"]); // sin acentos ni mayúsculas
  assert.deepEqual(ids("luis@"), ["2"]);
  assert.deepEqual(ids("", "student"), ["2"]);
  assert.deepEqual(ids("", "todos", "Beta"), ["1"]);
});

test("enlace y mensaje de invitación", () => {
  const url = invitationUrl("https://ejemplo.org", "abc");
  assert.equal(new URL(url).hash, "#abc"); // el código no llega al servidor
  assert.ok(invitationMessage("curator", url).includes(url));
  assert.match(invitationMessage("curator", url), /como Curador/);
  assert.ok(isLocalHost("localhost") && !isLocalHost("ejemplo.org"));
  assert.deepEqual((["deaf_validator", "interpreter_validator", "student"] as const).map(defaultSignerProfile), ["sordo", "interprete", "aprendiz"]);
});

test("filas de la base", () => {
  const row = { email: "a@b.mx", display_name: null, role: "student", signer_profile: "aprendiz", is_demo: true, expires_at: null, institutions: { name: "Beta" } } as const;
  assert.deepEqual(toInvitation(row), { email: "a@b.mx", displayName: "", role: "student", signerProfile: "aprendiz", institution: "Beta", isDemo: true, expiresAt: null });
  assert.equal(toInvitation({ ...row, institutions: null }).institution, null);
  const event = (action: string, detail = {}) => toAccountEvents([{ id: 1, action, detail, at: "" }])[0].text;
  assert.equal(event("role.granted", { role: "curator" }), "Creó su cuenta con invitación, como Curador");
  assert.equal(event("role.changed", { role: "raro" }), "Cambió de rol a raro");
  assert.equal(event("account.institution", { institution: "Beta" }), "Institución: Beta");
  assert.equal(event("account.institution", { institution: null }), "Quedó sin institución");
  assert.equal(event("account.disabled"), "Cuenta desactivada");
  assert.equal(event("account.enabled"), "Cuenta reactivada");
  assert.equal(event("otra"), "otra");
});

test("errores de cuentas en español", () => {
  assert.equal(accountsErrorMessage({ code: "P0001", message: "Debe quedar un Administrador." }), "Debe quedar un Administrador.");
  assert.match(accountsErrorMessage({ code: "42501", message: "permission denied" }), /no puede administrar/);
  assert.match(accountsErrorMessage({ message: "fetch failed" }), /conexión/);
});

test("invitar, aceptar y administrar con las cuentas de ejemplo", async () => {
  const source = createMockSource();
  const accounts = createMockAccounts(source);
  const input: NewInvitation = { displayName: "Ana", email: "ana@demo.local", role: "student", signerProfile: "aprendiz", institution: "Zeta", isDemo: true };
  const first = await accounts.invite(input);
  const second = await accounts.renew(input.email);
  assert.ok(first.ok && second.ok);
  if (!first.ok || !second.ok) return;
  assert.deepEqual(await accounts.preview(first.value), { ok: true, value: null }); // al renovar, el anterior ya no sirve
  const preview = await accounts.preview(second.value);
  assert.ok(preview.ok && preview.value?.email === input.email);
  assert.ok((await accounts.accept(second.value, input.email, "Ana", "")).ok);

  source.signInAs("u_autor");
  const loaded = await accounts.load();
  assert.ok(loaded.ok);
  if (!loaded.ok) return;
  assert.ok(loaded.value.institutions.includes("Zeta"));
  assert.equal(loaded.value.invitations.length, 0);
  const id = loaded.value.accounts.find((a) => a.email === input.email)?.id ?? "";
  assert.ok((await accounts.update(id, "contributor", "Zeta")).ok);
  assert.ok((await accounts.setActive(id, false)).ok);
  const history = await accounts.history(id);
  assert.ok(history.ok && history.value.length >= 2);
  assert.equal((await accounts.cancel(input.email)).ok, false);
});
