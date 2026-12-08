---
id: 8
type: story
title: "Doble revisión con rúbrica y arbitraje"
parent: epic-data-studio
covers: [E01-REQ-18, E01-REQ-19, E01-REQ-20]
okrs: [OKR-3]
invariants: [INV-8, INV-E01-2]
context:
  - docs/initiative-beta-lsm/brief-lsm-data-studio/brief-lsm-data-studio.md
  - docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md
after: [5, 7]
refined: false
hitl: false
risk: medium
---

# Doble revisión con rúbrica y arbitraje

## Description

Intérpretes y validadores sordos califican tomas con la rúbrica de la Fase 1, para que solo se publiquen señas correctas; el Curador decide cuando no coinciden. En la beta se demuestra con cuentas y tomas `demo`.

## Requirements

- **Bandeja:** WHEN un validador abre su bandeja, el Studio shall mostrar la toma y el video maestro lado a lado con la rúbrica de cinco dimensiones (1 a 3).
- **E01-REQ-18 — Doble revisión:** WHEN una toma recibe una aprobación de `interpreter_validator` y una de `deaf_validator`, `review_sample` shall pasarla a Validado.
- **E01-REQ-19 — Rechazo:** IF ambas revisiones rechazan una toma, THEN `review_sample` shall pasarla a Rechazado con los comentarios.
- **E01-REQ-20 — Arbitraje:** IF una revisión aprueba y la otra rechaza, THEN `review_sample` shall pasar la toma a Arbitraje para el Curador.
- **Regla de aprobación:** WHEN un revisor aprueba, la función shall exigir 2 o más en cada dimensión y 3 en rasgos no manuales si la entrada los marca obligatorios.
- **INV-8:** IF un revisor intenta revisar una toma propia, THEN `review_sample` shall rechazar la revisión.
- **Calificaciones:** WHEN se guarda una revisión, la base shall conservar las cinco calificaciones y el comentario en `reviews`.

## Invariants & Boundaries

- Binding invariants: `INV-8`, `INV-E01-2`.
- Fuera de alcance: calibrar umbrales de retroalimentación con estas calificaciones (después del acuerdo con el DIF).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E01-REQ-18 | Aprueban intérprete y validador sordo | Estado Validado | pgTAP |
| E01-REQ-19 | Rechazan ambos | Estado Rechazado con 2 comentarios | pgTAP |
| E01-REQ-20 | Uno aprueba, otro rechaza | Estado Arbitraje, visible al Curador | pgTAP + Playwright |
| INV-8 | Validador revisa su toma | Error | pgTAP |
| Regla de aprobación | Aprobar con 1 en una dimensión | Error | pgTAP |

Verify: Con cuentas demo, una toma aprobada por ambos pasa a Validado y otra con decisiones opuestas aparece en Arbitraje; nadie puede revisar su propia toma.

## References

- parent — docs/initiative-beta-lsm/tickets/epic-data-studio/epic-data-studio.md, Requirements
- brief — docs/initiative-beta-lsm/brief-lsm-data-studio/brief-lsm-data-studio.md, "Flujo de validación" y "Rúbrica de revisión"
- architecture — docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md, `review_sample`, `arbitrate_sample`
- review — docs/initiative-beta-lsm/po-review-beta-lsm.md, H-07

## Notes

- Source conflict: El PRD (Historia 1.8, criterio 2) dice "con un rechazo pasa a Rechazado", y el criterio 3 manda a Arbitraje cuando no coinciden. Aquí se adopta la regla de la Fase 1: un rechazo y una aprobación van a Arbitraje (H-07).
