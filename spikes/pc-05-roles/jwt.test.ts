import { test } from "node:test";
import assert from "node:assert/strict";
import {
  checkClaims,
  decodeJwtPayload,
  extractInviteLink,
  inviteVerifyUrl,
  safeMailId,
  tokensFromRedirect,
} from "./jwt.ts";

function fakeJwt(payload: object): string {
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${enc({ alg: "HS256", typ: "JWT" })}.${enc(payload)}.firma`;
}

const base = { sub: "u1", role: "authenticated", user_role: "curator", is_demo: false, exp: 1 };

test("decodeJwtPayload lee los claims, incluidos user_role e is_demo", () => {
  const claims = decodeJwtPayload(fakeJwt({ ...base, email: "ñandú@beta.test" }));
  assert.equal(claims.user_role, "curator");
  assert.equal(claims.is_demo, false);
  assert.equal(claims.email, "ñandú@beta.test");
});

test("decodeJwtPayload rechaza algo que no es JWT", () => {
  assert.throws(() => decodeJwtPayload("no-es-un-token"), /tres partes/);
});

test("extractInviteLink encuentra el enlace de verificación en el correo", () => {
  const mail =
    "Has sido invitada.\n\nAcepta aquí (http://127.0.0.1:54321/auth/v1/verify?token=abc&type=invite&redirect_to=http://127.0.0.1:3000)\n";
  assert.equal(
    extractInviteLink(mail),
    "http://127.0.0.1:54321/auth/v1/verify?token=abc&type=invite&redirect_to=http://127.0.0.1:3000",
  );
  assert.throws(() => extractInviteLink("sin enlace"), /no trae enlace/);
});

test("tokensFromRedirect saca el access_token del fragmento", () => {
  const r = tokensFromRedirect("http://127.0.0.1:3000/#access_token=xyz&refresh_token=r&type=invite");
  assert.deepEqual(r, { accessToken: "xyz", type: "invite" });
  assert.throws(
    () => tokensFromRedirect("http://127.0.0.1:3000/#error=access_denied&error_description=Token+expirado"),
    /Token expirado/,
  );
  assert.throws(() => tokensFromRedirect("http://127.0.0.1:3000/"), /no trae access_token/);
});

test("checkClaims reporta cada diferencia", () => {
  assert.deepEqual(checkClaims(base as never, { user_role: "curator", is_demo: false }), []);
  const problems = checkClaims({ ...base, role: "anon", user_role: null, is_demo: true } as never, {
    user_role: "student",
    is_demo: false,
  });
  assert.equal(problems.length, 3);
});

test("inviteVerifyUrl usa nuestro servidor aunque el correo apunte a otro", () => {
  const mail = "Entra: https://malicioso.example/auth/v1/verify?token=abc-123&type=invite&redirect_to=x";
  assert.equal(
    inviteVerifyUrl(mail, "http://127.0.0.1:54321"),
    "http://127.0.0.1:54321/auth/v1/verify?token=abc-123&type=invite",
  );
  assert.throws(
    () => inviteVerifyUrl("http://h/auth/v1/verify?type=invite", "http://127.0.0.1:54321"),
    /token válido/,
  );
  assert.throws(
    () => inviteVerifyUrl("http://h/auth/v1/verify?token=a%2Fb", "http://127.0.0.1:54321"),
    /token válido/,
  );
});

test("safeMailId solo acepta id alfanuméricos", () => {
  assert.equal(safeMailId("Ab12"), "Ab12");
  assert.throws(() => safeMailId("../admin"), /inesperado/);
  assert.throws(() => safeMailId(42), /inesperado/);
});
