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
after: [epic-pruebas-de-concepto]
refined: false
hitl: true
risk: high
---

# Base del proyecto y esquema compartido

## Description

Deja el monorepo de la arquitectura desplegado, con el esquema de toma 1.1.0, las tablas de Supabase con políticas base y el inicio de sesión por invitación, para que las historias siguientes construyan encima sin rehacer la estructura.

## Requirements

- **E01-REQ-27 — Invitación:** WHEN alguien se registra, Supabase Auth shall aceptar solo cuentas invitadas y asignar Administrador a la primera (S13).
- **Monorepo:** El repositorio shall tener `apps/web`, `packages/schema`, `packages/capture`, `packages/codec`, `packages/norm`, `packages/ui`, `supabase/`, `ml/` y `fixtures/golden/` con pnpm workspaces (arquitectura, "Estructura del monorepo").
- **Esquema:** `packages/schema` shall definir los tipos TypeScript y el JSON Schema 1.1.0 de `sample`, `package` y `model`, con `provenance` y `entry.kind` y `capture.session_id` (H-10, H-15).
- **Tablas:** Las migraciones de `supabase/` shall crear las 15 tablas de la arquitectura, con `samples.state` con los valores `borrador`, `en_revision`, `arbitraje`, `validado`, `validado_autor`, `rechazado` y `retirado` (H-03).
- **Políticas base:** Cada tabla shall tener RLS activo con acceso solo para `admin` hasta la Historia 1.7 (INV-5).
- **Consentimiento del autor:** La semilla shall crear el perfil `autor_beta` del Administrador, región `MX-BETA`, y su consentimiento vigente.
- **Normalización:** `packages/norm` y `ml/lsm_ml/norm.py` shall implementar la normalización v1 y pasar la prueba de contrato sobre `fixtures/golden/` con tolerancia 1e-5 (INV-9).
- **README:** El README shall explicar cómo instalar y correr el proyecto con pnpm (H-08).
- **Despliegue:** WHEN se hace push a `develop`, la CI shall correr Vitest, pytest y el contrato, y desplegar una página que pide permiso de cámara.
- **Fallo de registro:** IF alguien intenta registrarse sin invitación, THEN Supabase Auth shall rechazar el alta.

## Invariants & Boundaries

- Binding invariants: `INV-5` (permisos en la base), `INV-9` (normalización idéntica).
- Must not change: las versiones fijadas que salieron de PC-01 a PC-06.
- Fuera de alcance: pantallas de catálogo, cámara o roles; solo la página de inicio de sesión y la de permiso de cámara.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E01-REQ-27 | Alta sin invitación | Error de Auth, ninguna fila nueva | pgTAP / prueba manual |
| E01-REQ-27 | Primera invitación aceptada | La cuenta tiene rol `admin` | pgTAP |
| Políticas base | Usuario sin rol lee `samples` | 0 filas | pgTAP |
| Esquema | Toma dorada de PC-03 | Pasa el validador de `packages/codec` y el de `ml/` | Vitest y pytest |
| INV-9 | `fixtures/golden/` | TS y Python iguales dentro de 1e-5 | CI |

Verify: En la URL desplegada, la cuenta invitada del autor inicia sesión como Administrador y ve la página que pide permiso de cámara.

## References

- parent — docs/initiative-beta-lsm/tickets/epic-data-studio/epic-data-studio.md, Requirements
- architecture — docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md, AD-01, AD-03, AD-04, AD-06, "Estructura del monorepo", "Tablas", "JSON Schema"
- prd — docs/initiative-beta-lsm/prd-beta-lsm/prd-beta-lsm.md, "Historia 1.1"
- review — docs/initiative-beta-lsm/po-review-beta-lsm.md, H-03, H-04, H-05, H-08

## Notes

- La persona: el autor crea el proyecto Supabase y la cuenta del hosting, y guarda las llaves en `.env.local` y en los secretos de la CI.
- Decision: 2026-12-08 — SD aprobó la lista de estados de H-03.
- Assumption: El hosting es Vercel en capa gratuita (S12).
