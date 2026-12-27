---
id: 5
type: story
title: "Revisión de toma y estados"
parent: epic-data-studio
covers: [E01-REQ-10, E01-REQ-11, E01-REQ-12]
invariants: [INV-3, INV-E01-1, INV-E01-2]
context:
  - docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md
after: [4]
refined: false
hitl: false
risk: medium
---

# Revisión de toma y estados

## Description

El autor revisa cada toma junto al video maestro y decide si sirve, para que solo datos buenos entren al paquete. Reutiliza el visor de esqueleto de `apps/web` (PR 7) y crea las primeras funciones de transición.

## Requirements

- **E01-REQ-10 — Revisar toma:** WHEN el autor abre una toma en "Mis tomas", el Studio shall reproducir el esqueleto junto al video maestro y permitir recortar, repetir o descartar.
- **E01-REQ-11 — Estados:** WHEN una toma cambia de estado, una función SQL shall validar la transición y guardar el cambio en el historial y en `audit_log`.
- **E01-REQ-12 — Procedencia:** WHEN se crea una toma, el Studio shall asignar `provenance`, región y perfil a partir de la cuenta, sin captura manual.
- **Validación del autor:** WHEN el autor marca una toma `beta`, `author_validate_sample` shall pasarla a `validado_autor`.
- **Recorte:** WHEN el autor recorta una toma enviada, el Studio shall crear una toma nueva y dejar la original sin cambios (INV-E01-1).
- **Toma real:** WHEN una toma `real` se envía, `submit_sample` shall pasarla a En revisión, no a `validado_autor`.
- **Transición inválida:** IF el cliente intenta un `UPDATE` directo del estado, THEN la política de la tabla shall rechazarlo.
- **Almacenamiento (AD-11):** WHEN una toma se descarta, se rechaza o se retira, el Studio shall borrar su archivo de Storage (si lo había) y la fila shall conservar ruta y sha256.

## Invariants & Boundaries

- Binding invariants: `INV-3`, `INV-E01-1`, `INV-E01-2`.
- Fuera de alcance: bandeja de revisión de terceros (Historia 1.8).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E01-REQ-10 | Abrir una toma | Esqueleto y video maestro lado a lado | Playwright |
| E01-REQ-11 | Borrador a `validado_autor` | Fila en historial y en `audit_log` | pgTAP |
| E01-REQ-12 | Toma del autor | `beta`, `MX-BETA`, `autor_beta` sin escribirlos | Vitest + pgTAP |
| Recorte | Recortar 10 cuadros | Nuevo `sample_id`, original intacto | pgTAP + Vitest |
| Transición inválida | `UPDATE samples SET state` | Error de política | pgTAP |

Verify: El autor recorta una toma, la marca `validado_autor` y ve los dos cambios en su historial; la toma recortada es un archivo nuevo.

## References

- parent — docs/initiative-beta-lsm/tickets/epic-data-studio/epic-data-studio.md, Requirements
- prd — docs/initiative-beta-lsm/prd-beta-lsm/prd-beta-lsm.md, "Historia 1.5", pantalla "Mis tomas"
- architecture — docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md, "Funciones de transición"

## Notes

- Decision: 2026-12-27 — Se puede recortar un borrador o una toma ya enviada. El recorte siempre es un borrador nuevo; la original conserva su archivo y su estado.
- Decision: 2026-12-27 — «Enviar borradores» salta las originales que ya tienen recorte, para no mandar la misma seña dos veces. Una por una sí se pueden enviar.
- Decision: 2026-12-27 — Se agrega «Retirar» (`retire_sample`, `validado_autor` a `retirado`), que pide el criterio 3 del PRD. No se deshace, porque borra el archivo.
- Decision: 2026-12-27 — La original debe estar registrada en la base antes de recortarla; el recorte sí puede quedar pendiente si se corta la conexión.
- Hecho: 2026-12-27 — Recorte, retiro e historial leído de `audit_log`. E01-REQ-12 y el envío a revisión ya venían de la 1.4. El borrado al rechazar llega con la 1.8 y el retiro por consentimiento con la 1.9.
- Para la 1.6: decidir si un paquete excluye una original cuando su recorte también está validado.
