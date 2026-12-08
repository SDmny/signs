---
type: epic
title: "Modo vocabulario con tarjetas y repetición espaciada"
parent: initiative-beta-lsm
covers: [E03]
okrs: [OKR-2, OKR-5]
invariants: [INV-1, INV-10, INV-11]
sources:
  - docs/initiative-beta-lsm/prd-beta-lsm/prd-beta-lsm.md
companions:
  - docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md
after: [epic-simulador]
refined: false
risk: medium
---

# Modo vocabulario con tarjetas y repetición espaciada

## Description

El modo vocabulario (`/vocab`) enseña las señas sueltas que forman los diálogos con tarjetas de reconocimiento y de producción y repetición espaciada con ts-fsrs. Va después de la Épica 2 porque reutiliza su cámara, modelo y retroalimentación. Fuente: [PRD, Épica 3](../../prd-beta-lsm/prd-beta-lsm.md), Historias 3.1 a 3.3.

## Outcome

El estudiante repasa cada día las señas que necesita, sin conexión, y la app reconoce 8 de cada 10 señas sueltas que hace el autor frente a la cámara.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-2 | Intentos del autor reconocidos en señas sueltas | 0 | 8 de 10 | 9 de 10 | 10 de 10 | Prueba en vivo | 3.2 |
| OKR-5 | Mazo de vocabulario sin conexión | No | Funciona en modo avión | — | — | Prueba manual | 3.1 |

## Invariants

- Binding: INV-1, INV-10, INV-11 de la [iniciativa](../../initiative-beta-lsm.md).

## Done when

- OKR-2 (señas sueltas) y OKR-5 (mazo) en su banda Passable.
- El progreso de repaso vive solo en IndexedDB y no hay peticiones de red al calificar una tarjeta (INV-1).

## Boundaries

- Non-goal: mazos fuera del paquete de la beta.
- Touch point: `packages/inference` y el pipeline de `ml/` de la Épica 2; owner: epic-simulador.

## References

- prd — docs/initiative-beta-lsm/prd-beta-lsm/prd-beta-lsm.md, "Épica 3", FR20, FR25 a FR27
- architecture — docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md, AD-09, "Vocabulario"

## Notes

- Decision: 2026-12-08 — Épica sin refinar; sus historias se detallan al tomarla, después de la Épica 2.
