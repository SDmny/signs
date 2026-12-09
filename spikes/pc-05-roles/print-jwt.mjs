// PC-05 · Prueba de punta a punta contra Supabase local (Auth + API REST + correo).
//
// 1. Crea la primera cuenta (autor) y comprueba que su JWT dice user_role = admin.
// 2. El autor invita a una persona por rol (por la API REST, pasando por RLS).
// 3. Cuatro cuentas se crean con contraseña; la intérprete llega por un correo de
//    invitación real que se lee en Mailpit y se abre como lo haría ella.
// 4. Imprime los claims de cada JWT y prueba la RLS por la API: contributor no ve tomas
//    ajenas, curator sí.
//
// Requiere una base recién reiniciada (`supabase db reset`) y las variables de
// `supabase status -o env`: API_URL, PUBLISHABLE_KEY, SECRET_KEY, MAILPIT_URL.
//
//   set -a; eval "$(supabase status -o env)"; set +a
//   node print-jwt.mjs

import { randomUUID } from "node:crypto";
import { checkClaims, decodeJwtPayload, inviteVerifyUrl, safeMailId, tokensFromRedirect } from "./jwt.ts";

const { API_URL, PUBLISHABLE_KEY, SECRET_KEY, MAILPIT_URL } = process.env;
if (!API_URL || !PUBLISHABLE_KEY || !SECRET_KEY || !MAILPIT_URL) {
  console.error("Faltan variables. Corre: set -a; eval \"$(supabase status -o env)\"; set +a");
  process.exit(2);
}

// Contraseña aleatoria en cada corrida: nada de secretos escritos en el código.
const PASSWORD = randomUUID();
const ADMIN = { email: "autor@beta.test", user_role: "admin", is_demo: false };
const BY_PASSWORD = [
  { email: "curador@beta.test", user_role: "curator", is_demo: false },
  { email: "sorda@beta.test", user_role: "deaf_validator", is_demo: false },
  { email: "contrib@beta.test", user_role: "contributor", is_demo: false },
  { email: "alumno@beta.test", user_role: "student", is_demo: false },
  { email: "demo@beta.test", user_role: "contributor", is_demo: true },
];
const BY_EMAIL = { email: "interprete@beta.test", user_role: "interpreter_validator", is_demo: false };

async function call(path, { method = "GET", key = PUBLISHABLE_KEY, token, body, headers = {} } = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    redirect: "manual",
    headers: {
      apikey: key,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (res.status >= 400) {
    throw new Error(`${method} ${path} -> ${res.status}: ${text}`);
  }
  return { res, data: text ? JSON.parse(text) : null };
}

// Con la llave secreta (solo servidor) se crean cuentas ya confirmadas.
async function createUser(email) {
  await call("/auth/v1/admin/users", {
    method: "POST",
    key: SECRET_KEY,
    body: { email, password: PASSWORD, email_confirm: true },
  });
}

// Inicio de sesión normal, con la llave pública: así lo hará el navegador.
async function signIn(email) {
  const { data } = await call("/auth/v1/token?grant_type=password", {
    method: "POST",
    body: { email, password: PASSWORD },
  });
  return data.access_token;
}

async function acceptInviteFromMailpit(email) {
  for (let i = 0; i < 20; i++) {
    const search = await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
    const { messages = [] } = await search.json();
    if (messages.length > 0) {
      const msg = await (await fetch(`${MAILPIT_URL}/api/v1/message/${safeMailId(messages[0].ID)}`)).json();
      const res = await fetch(inviteVerifyUrl(msg.Text || msg.HTML, API_URL), { redirect: "manual" });
      return { subject: msg.Subject, ...tokensFromRedirect(res.headers.get("location") ?? "") };
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no llegó el correo de invitación a ${email}`);
}

const rows = [];
let failures = 0;
function record(account, token, via) {
  const claims = decodeJwtPayload(token);
  const problems = checkClaims(claims, account);
  failures += problems.length;
  rows.push({
    cuenta: account.email,
    via,
    role: claims.role,
    user_role: claims.user_role,
    is_demo: claims.is_demo,
    ok: problems.length === 0 ? "sí" : problems.join("; "),
  });
  return claims;
}

// 1. Primera cuenta = admin
await createUser(ADMIN.email);
const adminToken = await signIn(ADMIN.email);
const adminClaims = record(ADMIN, adminToken, "primera cuenta");

// 2. El admin invita (INSERT por la API REST con SU token: la RLS decide si puede)
await call("/rest/v1/invitations", {
  method: "POST",
  token: adminToken,
  body: [...BY_PASSWORD, BY_EMAIL].map(({ email, user_role, is_demo }) => ({ email, role: user_role, is_demo })),
  headers: { Prefer: "return=minimal" },
});

// 3a. Cuentas con contraseña
for (const account of BY_PASSWORD) {
  await createUser(account.email);
  record(account, await signIn(account.email), "contraseña");
}

// 3b. Invitación por correo real (Auth la manda, Mailpit la atrapa)
await call("/auth/v1/invite", { method: "POST", key: SECRET_KEY, body: { email: BY_EMAIL.email } });
const invite = await acceptInviteFromMailpit(BY_EMAIL.email);
record(BY_EMAIL, invite.accessToken, `correo "${invite.subject}"`);

console.log("\nPC-05 · claims de cada JWT emitido por Supabase Auth\n");
console.table(rows);
console.log("\nJWT completo del autor (payload):");
console.log(JSON.stringify(adminClaims, null, 2));

// 4. RLS a través de la API REST
const { data: entry } = await call("/rest/v1/entries?select=id", {
  method: "POST",
  token: adminToken,
  body: { gloss: "HOLA", spanish: "Hola" },
  headers: { Prefer: "return=representation" },
});
await call("/rest/v1/samples", {
  method: "POST",
  token: adminToken,
  body: { entry_id: entry[0].id, provenance: "beta" },
  headers: { Prefer: "return=minimal" },
});
const visible = async (email) =>
  (await call("/rest/v1/samples?select=id", { token: await signIn(email) })).data.length;

const checks = [
  ["contributor no ve la toma del autor", await visible("contrib@beta.test"), 0],
  ["curator ve la toma del autor", await visible("curador@beta.test"), 1],
  ["demo no ve tomas beta", await visible("demo@beta.test"), 0],
];
let forbidden = "";
try {
  await call("/rest/v1/samples", {
    method: "POST",
    token: await signIn("alumno@beta.test"),
    body: { entry_id: entry[0].id, provenance: "real" },
  });
} catch (e) {
  forbidden = String(e.message);
}
checks.push(["student no puede grabar (403)", forbidden.includes("-> 403") ? 1 : 0, 1]);

console.log("\nRLS por la API REST\n");
for (const [name, got, want] of checks) {
  const ok = got === want;
  if (!ok) failures++;
  console.log(`${ok ? "✔" : "✘"} ${name} (filas/resultado: ${got}, esperado: ${want})`);
}

if (failures > 0) {
  console.error(`\n${failures} problema(s).`);
  process.exit(1);
}
console.log("\nTodo en orden.");
