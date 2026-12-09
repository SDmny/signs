---
id: 10
type: story
title: "Variantes, señas sueltas, tablero y captura sin conexión"
parent: epic-data-studio
covers: [E01-REQ-15, E01-REQ-24, E01-REQ-25, E01-REQ-26]
invariants: [INV-2]
context:
  - docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md
after: [4, 7]
refined: false
hitl: false
risk: medium
---

# Variantes, señas sueltas, tablero y captura sin conexión

## Description

El Curador organiza el catálogo y ve qué falta, para planear las sesiones de grabación; un Contribuidor puede grabar sin red. Deja listo lo que necesita la Historia 1.11.

## Requirements

- **E01-REQ-15 — Variantes:** WHEN el Curador agrega una variante regional, el Studio shall ligarla como hermana con su propio video maestro.
- **E01-REQ-26 — Señas sueltas:** WHEN el Curador crea una entrada `sign`, el Studio shall permitir enlazarla en orden a los segmentos de una frase (`entry_signs`).
- **E01-REQ-24 — Tablero:** WHEN el Curador abre el tablero, el Studio shall mostrar tomas por entrada, región, perfil y estado, y marcar las entradas bajo la meta de 30.
- **E01-REQ-25 — Sin conexión:** IF la subida de una toma falla por falta de red, THEN el Studio shall guardarla en IndexedDB y reintentar al volver la conexión.
- **Duplicado:** IF una toma de la cola ya existe en el servidor (mismo sha256), THEN el Studio shall descartarla de la cola sin crear otra fila.

## Invariants & Boundaries

- Binding invariants: `INV-2` (la cola guarda solo archivos de landmarks).
- Fuera de alcance: service worker del Simulador (Historia 2.5).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E01-REQ-15 | Variante `MX-BETA-2` | Dos variantes hermanas con su video | Playwright |
| E01-REQ-26 | Seña DOLOR enlazada a TÚ DOLOR DÓNDE | Orden visible en la ficha | Playwright |
| E01-REQ-24 | Frase con 12 tomas | Marcada bajo la meta | Playwright |
| E01-REQ-25 | Grabar con la red apagada | Toma en cola; sube al volver la red | Playwright, modo sin conexión |
| Duplicado | Reintento de una toma ya subida | Una sola fila | Vitest + pgTAP |

Verify: Con la red apagada se graba una toma que sube sola al volver la red; el tablero marca en rojo las frases con menos de 30 tomas.

## References

- parent — docs/initiative-beta-lsm/tickets/epic-data-studio/epic-data-studio.md, Requirements
- prd — docs/initiative-beta-lsm/prd-beta-lsm/prd-beta-lsm.md, "Historia 1.10", pantalla "Tablero de cobertura"
- architecture — docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md, tablas `variants`, `entry_signs`; "Pipeline de captura", paso 8
