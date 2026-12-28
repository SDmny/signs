---
id: 7
type: story
title: "Roles y cuentas"
parent: epic-data-studio
covers: [E01-REQ-16, E01-REQ-17, E01-REQ-30]
okrs: [OKR-4]
invariants: [INV-3, INV-5]
context:
  - docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md
  - docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/tickets/spike-pc-05-roles-con-supabase.md
after: [1]
refined: true
hitl: false
risk: high
---

# Roles y cuentas

## Description

El Administrador invita personas con un rol, para que cada quien vea y haga solo lo que le toca. Completa la matriz de permisos que la Historia 1.1 dejó en "solo admin".

## Requirements

- **E01-REQ-16 — Roles:** WHEN el Administrador invita a una persona, el sistema shall asignarle uno de los seis roles y aplicar su alcance con políticas por fila.
- **E01-REQ-17 — Cuentas demo:** WHEN una cuenta tiene `is_demo`, el Studio shall mostrar una marca visible y crear sus tomas como `demo`.
- **Gestión:** WHEN el Administrador cambia el rol o desactiva una cuenta, el sistema shall aplicarlo en el siguiente token y registrarlo en `audit_log`.
- **Matriz:** La base shall aplicar la matriz de permisos de la arquitectura para los seis roles.
- **E01-REQ-30 (OKR-4) — Pruebas de permisos:** WHEN corre la CI, `supabase test db` shall probar los seis roles y cada función de transición con al menos un intento prohibido.
- **Fuera de alcance de rol:** IF un rol intenta leer o escribir fuera de su alcance, THEN la política shall devolver 0 filas o un error.
- **Demo aislada:** IF una cuenta demo intenta leer tomas `beta` o `real`, THEN la política shall devolver 0 filas.
- **Navegación por rol:** WHEN inicia sesión un `student`, la app shall llevarlo a `/sim` y ocultar `/studio`.

## Invariants & Boundaries

- Binding invariants: `INV-3`, `INV-5`.
- Must not change: el patrón del hook confirmado en PC-05.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E01-REQ-16 | Invitar como `deaf_validator` | JWT con `user_role` = `deaf_validator` | pgTAP |
| E01-REQ-30 (OKR-4) | Cada celda "No" de la matriz | Intento prohibido falla | pgTAP, una prueba por celda |
| E01-REQ-17 | Cuenta demo graba | Marca visible y toma `demo` | Playwright + pgTAP |
| Demo aislada | Demo lee `samples` del autor | 0 filas | pgTAP |
| Navegación | `student` abre `/studio` | Redirige a `/sim` | Playwright |

Verify: `supabase test db` pasa una prueba por rol con intentos prohibidos; una cuenta demo muestra su marca y sus tomas quedan como `demo`.

## References

- parent — docs/initiative-beta-lsm/tickets/epic-data-studio/epic-data-studio.md, Requirements
- architecture — docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md, AD-04, "Matriz de permisos"
- spike — docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/tickets/spike-pc-05-roles-con-supabase.md
- prd — docs/initiative-beta-lsm/prd-beta-lsm/prd-beta-lsm.md, "Historia 1.7", pantalla "Usuarios y bitácora"
- result — docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/pc-05-resultado.md, "Decisión"

## Notes

- Decision: 2026-12-09 — PC-05: el rol sale de `invitations` (nunca de `user_metadata`), un rol por cuenta, `is_demo` viaja en el JWT con una política restrictiva. Desactivar una cuenta también la bloquea en Auth (`ban_duration`) para que no renueve su token; quitar el rol no basta.
- Decision: 2026-12-28 — (SD) Usuarios y roles es una lista con pestañas (Personas, Invitaciones pendientes, Qué puede cada rol) y cada persona se abre en su ficha.
- Decision: 2026-12-28 — (SD) La app da un enlace personal y SD lo envía; no hay correo automático. Es de un solo uso, vence en 7 días y la base guarda solo el sha256 de su código. Con «Confirm email» apagado, esto evita que alguien se registre con un correo invitado que no es suyo.
- Decision: 2026-12-28 — (SD) La institución solo se anota en la cuenta, para filtrar y contar; no separa datos.
- Decision: 2026-12-28 — Las cuentas nuevas son demo salvo que se elija «Real», y eso no cambia después. Desactivar corta el acceso de inmediato; un rol nuevo aplica al renovarse el token (una hora como máximo).
- Límite conocido: una cuenta invitada todavía no puede grabar con Supabase, porque la pantalla para firmar el consentimiento llega con la Historia 1.9. La toma `demo` se prueba con pgTAP.
