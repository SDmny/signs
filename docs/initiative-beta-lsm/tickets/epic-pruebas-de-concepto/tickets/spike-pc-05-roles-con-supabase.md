---
id: 5
type: spike
title: "PC-05: Los roles viajan en el JWT y las políticas por fila los aplican"
parent: epic-pruebas-de-concepto
covers: [PC-REQ-05]
context:
  - docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md
after: []
refined: false
hitl: true
risk: medium
---

# PC-05: Los roles viajan en el JWT y las políticas por fila los aplican

## Description

AD-04 adopta el patrón RBAC de Supabase: tabla `user_roles`, _custom access token hook_ que agrega `user_role` al JWT y `authorize()` en las políticas. Es la base de NFR6 y de la Historia 1.7, y la Historia 1.1 crea tablas que ya necesitan políticas. Espera esta prueba: la Historia 1.1.

## Approach

1. Levantar Supabase local con la CLI (`supabase start`, requiere Docker) en `spikes/pc-05-roles/`.
2. Crear `user_roles`, `role_permissions`, el hook y `authorize()` según la guía oficial de Supabase.
3. Crear una tabla `samples` mínima con políticas: `contributor` ve solo sus filas, `curator` ve todas.
4. Escribir pruebas pgTAP para ambos roles, incluido un intento prohibido.
5. Probar invitación por correo con Inbucket local y que la primera cuenta quede como `admin`.
6. El autor crea el proyecto Supabase de la beta en la capa gratuita y anota sus límites (almacenamiento, pausa por inactividad).
7. Tiempo máximo: 1 día.

## Acceptance Criteria

1. **Prototipo:** El JWT decodificado de cada usuario de prueba lleva `user_role`.
   Verify: script `spikes/pc-05-roles/print-jwt.mjs`.
2. **Pruebas:** `supabase test db` pasa: `contributor` no lee tomas ajenas y `curator` sí.
   Verify: salida del comando copiada a `pc-05-resultado.md`.
3. **Decisión:** AD-04 "se sostiene" o cambia, y los límites de la capa gratuita que afectan la demo.
   Verify: sección "Decisión" de `docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/pc-05-resultado.md`.
4. **Aprobación:** SD confirma la decisión.
   Verify: comentario de SD en el PR de la prueba.

## References

- parent — docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/epic-pruebas-de-concepto.md
- architecture — docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md, AD-03, AD-04, "Modelo de datos y permisos"
- guía — https://supabase.com/docs/guides/database/postgres/custom-claims-and-role-based-access-control-rbac

## Notes

- Decision: 2026-12-08 — Prueba agregada por el PO; no estaba entre las cuatro de la arquitectura (ver revisión del PO, H-01).
- La parte local corre en la nube o en VS Code; crear el proyecto Supabase real requiere la cuenta del autor.
