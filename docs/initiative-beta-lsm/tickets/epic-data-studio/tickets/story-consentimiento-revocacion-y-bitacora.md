---
id: 9
type: story
title: "Consentimiento, revocación y bitácora"
parent: epic-data-studio
covers: [E01-REQ-21, E01-REQ-22, E01-REQ-23, E01-REQ-31]
okrs: [OKR-3]
invariants: [INV-6, INV-7, INV-E01-2]
context:
  - docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md
  - docs/initiative-beta-lsm/brief-lsm-data-studio/brief-lsm-data-studio.md
after: [6, 7]
refined: false
hitl: true
risk: medium
---

# Consentimiento, revocación y bitácora

## Description

Cada Contribuidor entiende y elige cómo se usan sus datos, para confiar en el proyecto, y todo acceso sensible queda registrado.

## Requirements

- **E01-REQ-21 — Consentimiento:** WHEN una persona graba por primera vez, el Studio shall mostrar el consentimiento en video LSM y en español, con alcances separados: entrenamiento, publicación abierta, uso comercial y uso del video.
- **Versión del texto:** WHEN alguien firma, la base shall guardar la versión exacta del texto y del video que vio.
- **Nueva versión:** IF cambia la versión del consentimiento, THEN el Studio shall pedir firmar de nuevo antes de grabar.
- **INV-7:** IF no hay consentimiento firmado y vigente, THEN el Studio shall bloquear la grabación.
- **E01-REQ-22 — Revocación:** WHEN una persona revoca su consentimiento, `revoke_consent` shall pasar sus tomas a Retirado y la siguiente versión PARCHE de cada paquete shall excluirlas.
- **Versión obsoleta:** WHEN se publica esa versión PARCHE, el sistema shall marcar la versión anterior como obsoleta (INV-6).
- **E01-REQ-23 — Bitácora:** WHEN ocurre un cambio de estado, una revocación o una firma de URL de video, el sistema shall registrarlo en `audit_log`, legible solo por `admin`.
- **E01-REQ-31 (OKR-3) — Flujo demo:** WHEN se ensaya la demo, la semilla de cuentas demo shall permitir recorrer invitación, consentimiento, toma, doble revisión, arbitraje, publicación y revocación.
- **URL firmada:** WHEN alguien abre un video maestro, el sistema shall entregar una URL firmada de 10 minutos.

## Invariants & Boundaries

- Binding invariants: `INV-6`, `INV-7`, `INV-E01-2`.
- Must not change: el consentimiento sembrado del autor (Historia 1.1) sigue vigente con la versión 1 del texto.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E01-REQ-21 | Primera visita de un Contribuidor demo | Pantalla de consentimiento con 4 alcances | Playwright |
| INV-7 | Sin firmar | Grabación bloqueada | Playwright |
| E01-REQ-22 | Revocar | Tomas en Retirado; siguiente PARCHE sin ellas | pgTAP |
| E01-REQ-23 | Abrir video maestro | Fila en `audit_log` | pgTAP |
| E01-REQ-31 (OKR-3) | Guion de la demo con cuentas demo | Los siete pasos sin errores | Playwright de punta a punta |
| Solo admin | `curator` lee `audit_log` | 0 filas | pgTAP |

Verify: Una cuenta demo sin consentimiento no puede grabar; tras firmar graba; al revocar sus tomas pasan a Retirado y la bitácora muestra los tres eventos.

## References

- parent — docs/initiative-beta-lsm/tickets/epic-data-studio/epic-data-studio.md, Requirements
- architecture — docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md, `revoke_consent`, "Seguridad y privacidad"
- brief — docs/initiative-beta-lsm/brief-lsm-data-studio/brief-lsm-data-studio.md, RF-18, RF-19, R-07, R-08

## Notes

- La persona: el autor graba el video del consentimiento en LSM y redacta el texto en español (H-09).
- Assumption: El texto del consentimiento de la beta no sustituye una revisión legal; esa revisión va con el acuerdo del DIF (R-08).
