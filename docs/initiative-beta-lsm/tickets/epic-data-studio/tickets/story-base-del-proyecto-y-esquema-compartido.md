---
id: 1
type: story
title: "Base del proyecto y esquema compartido"
parent: epic-data-studio
covers: [E01-REQ-27]
okrs: []
invariants: [INV-5, INV-9]
context:
  - docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md
  - docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/epic-pruebas-de-concepto.md
  - docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/pc-03-resultado.md
  - docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/pc-04-resultado.md
  - docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/pc-05-resultado.md
after: [epic-pruebas-de-concepto]
refined: true
hitl: true
risk: high
---

# Base del proyecto y esquema compartido

## Description

Convierte el repositorio en el monorepo de la arquitectura y conecta la app de la beta (`apps/web`, hoy con datos de ejemplo) a Supabase de verdad para cuentas, roles y sesión, con el esquema de toma 1.1.0, las tablas con políticas base y el inicio de sesión por invitación. Las pantallas que todavía no tienen historia siguen con los datos de ejemplo; cada historia siguiente cambia su parte del adaptador.

## Requirements

- **E01-REQ-27 — Invitación:** WHEN alguien se registra, Supabase Auth shall aceptar solo correos con invitación pendiente y darle el rol de la invitación. La primera cuenta de Administrador se crea con un comando documentado que solo puede correr quien tiene acceso a la base (S13).
- **Monorepo:** El repositorio shall usar pnpm workspaces con `apps/web`, `packages/schema`, `packages/codec`, `packages/norm`, `supabase/`, `ml/` y `fixtures/golden/`. `packages/capture` nace en la Historia 1.3 y `packages/inference` en la 2.2; `packages/ui` no se crea mientras haya una sola app (los componentes siguen en `apps/web/components`).
- **Migración de npm a pnpm:** `apps/web` shall pasar a pnpm sin cambiar su comportamiento: `pnpm dev`, `pnpm build`, `pnpm smoke` y `pnpm smoke:dev` funcionan igual que hoy, también en Windows.
- **Esquema:** `packages/schema` shall definir los tipos TypeScript y el JSON Schema 1.1.0 de `sample`, `package` y `model`, con los cambios de las pruebas de concepto: `provenance`, `entry.kind` (`phrase`, `sign`, `fingerspelling`), `capture.session_id`, `capture.device` con `width` y `height`, `capture.extractor.name` y `capture.calibration` opcional (arquitectura, "Formato del archivo de toma").
- **Codec y validador:** `packages/codec` shall leer y escribir tomas con las reglas de PC-03 y validarlas contra el esquema; `ml/lsm_ml` shall tener un lector y un validador equivalentes en Python. Ambos aceptan una toma servida ya descomprimida (PC-04, hallazgo 7).
- **Tablas:** Las migraciones de `supabase/` shall crear las 15 tablas de la arquitectura más `invitations` (PC-05), con `samples.state` con los valores `borrador`, `en_revision`, `arbitraje`, `validado`, `validado_autor`, `rechazado` y `retirado` (H-03) y `samples.provenance` con `beta`, `demo` y `real`.
- **Roles en el JWT:** La base shall tener el patrón de PC-05: `user_roles`, `role_permissions` con la matriz completa, `authorize()`, `custom_access_token_hook` que agrega `user_role` e `is_demo`, y el alta que lee el rol de `invitations`, nunca de `user_metadata`.
- **Políticas base:** Cada tabla shall tener RLS activo con acceso solo para `admin` hasta la Historia 1.7 (INV-5), y `UPDATE` y `DELETE` revocados donde los cambios van por funciones (PC-05, decisión 5). Las cuentas `is_demo` quedan aisladas con una política restrictiva desde el inicio.
- **Semilla:** `supabase/seed.sql` shall crear, solo en local, una invitación de Administrador para `autor@beta.local`, el perfil `autor_beta` en la región `MX-BETA`, su consentimiento vigente (H-05) y las seis cuentas demo de la app.
- **Normalización:** `packages/norm` y `ml/lsm_ml/norm.py` shall implementar la normalización v1 y los rasgos f1 de PC-04, con la relación de aspecto leída de `capture.device`, y pasar la prueba de contrato sobre `fixtures/golden/` con tolerancia 1e-5 (INV-9). Las tomas doradas de PC-03 y PC-04 se mueven a `fixtures/golden/` con `-text` en `.gitattributes`.
- **App conectada:** WHEN están definidas `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `apps/web` shall iniciar sesión con Supabase Auth, leer el rol y la marca demo del JWT, y proteger `/studio`, `/sim`, `/vocab` y `/admin` para cuentas sin sesión. Sin esas variables, la app sigue en modo demostración con el selector «Ver como» y los datos de ejemplo.
- **Camino de cuentas:** WHEN el Administrador inicia sesión, la app shall llevarlo al Studio y mostrar la página que pide permiso de cámara.
- **CI:** WHEN hay un push o un PR, la CI shall instalar con pnpm, correr lint, tipos, pruebas de TypeScript y de Python, el contrato TS-Python, `supabase db lint` y `supabase test db`, el build y la prueba de humo, y mantener el quality gate de SonarQube Cloud.
- **Despliegue:** WHEN se hace push a `develop` y existen los secretos del proyecto Supabase, la CI shall aplicar las migraciones al proyecto de la beta; Vercel despliega `apps/web` desde `develop`.
- **README:** El README shall explicar cómo instalar y correr el proyecto con pnpm, con y sin Supabase local, y cómo crear la primera cuenta de Administrador (H-08).
- **Fallo de registro:** IF alguien intenta registrarse sin invitación, THEN Supabase Auth shall rechazar el alta y la app shall mostrar «Esta dirección no tiene invitación».

## Invariants & Boundaries

- Binding invariants: `INV-5` (permisos en la base), `INV-9` (normalización idéntica).
- Must not change: las versiones fijadas de las pruebas de concepto: `@mediapipe/tasks-vision` 1.3.0, `onnxruntime-web` 1.31.1 (solo WASM), Supabase CLI 3.5.0, Playwright 1.63.0, Next.js 16.5.1.
- Must not change: el código de `spikes/`, que queda como referencia (INV-PC-1); la 1.1 copia y adapta, no mueve.
- Fuera de alcance: pantallas de catálogo, cámara, grabación o gestión de roles (Historias 1.2, 1.3, 1.4 y 1.7); el adaptador Supabase de esas pantallas lo hace cada historia.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E01-REQ-27 | Alta sin invitación | Error de Auth, ninguna fila nueva en `auth.users` | pgTAP |
| E01-REQ-27 | Alta con invitación de `admin` | La cuenta tiene rol `admin` en el JWT y la invitación queda aceptada | pgTAP |
| Políticas base | Usuario `curator` lee `samples` | 0 filas (solo admin hasta la 1.7) | pgTAP |
| Políticas base | `authenticated` intenta `UPDATE samples set state` | Error de permiso | pgTAP |
| Esquema | Tomas doradas de PC-03 y PC-04 | Pasan el validador de `packages/codec` y el de `ml/` | node:test y pytest |
| Esquema | Toma sin `capture.device` | La rechazan los dos validadores | node:test y pytest |
| INV-9 | `fixtures/golden/` | Rasgos f1 de TS y Python iguales dentro de 1e-5 | CI |
| App conectada | Supabase local, `autor@beta.local` inicia sesión | Llega a `/studio` y ve el aviso de cámara; el menú muestra «Administrador» | Playwright |
| Fallo de registro | Registro con correo sin invitación | Mensaje «Esta dirección no tiene invitación» | Playwright |
| Modo demostración | Sin variables de Supabase | Las 15 pantallas siguen funcionando con el selector «Ver como» | `pnpm smoke` |

Verify: En la URL desplegada, la cuenta invitada del autor inicia sesión como Administrador y ve la página que pide permiso de cámara.

## References

- parent — docs/initiative-beta-lsm/tickets/epic-data-studio/epic-data-studio.md, Requirements
- architecture — docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md, AD-01, AD-03, AD-04, AD-06, AD-11, "Estructura del monorepo", "Tablas", "Formato del archivo de toma"
- spikes — `spikes/pc-03-codec/`, `spikes/pc-04-onnx/` (rasgos f1, lector de tomas), `spikes/pc-05-roles/` (migraciones, hook, pgTAP)
- prd — docs/initiative-beta-lsm/prd-beta-lsm/prd-beta-lsm.md, "Historia 1.1"
- review — docs/initiative-beta-lsm/po-review-beta-lsm.md, H-03, H-04, H-05, H-08

## Notes

- La persona (HITL): el autor crea el proyecto Supabase de la beta y la cuenta de Vercel, conecta Vercel al repositorio con `apps/web` como raíz, guarda las llaves en `.env.local` y en los secretos de GitHub (`SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`, `SUPABASE_DB_PASSWORD`), activa el hook de token y el de alta en el panel de Supabase, y corre el comando de la primera cuenta de Administrador con su correo. Su correo nunca va al repositorio (es público).
- Decision: 2026-12-08 — SD aprobó la lista de estados de H-03.
- Decision: 2026-12-13 — Se refina con lo aprendido en las pruebas de concepto: la app ya existe (PR 7) y se migra en vez de crearse; `packages/capture`, `packages/inference` y `packages/ui` nacen cuando los usa alguien; las pruebas de TypeScript siguen con `node:test` (Node 22.18+ ejecuta TypeScript sin compilar), como en las pruebas de concepto, en lugar de Vitest.
- Assumption: El hosting es Vercel en capa gratuita (S12).
- Assumption: Inicio de sesión con correo y contraseña. El enlace mágico gasta un correo en cada inicio de sesión y la capa gratuita manda 2 por hora (PC-05).
