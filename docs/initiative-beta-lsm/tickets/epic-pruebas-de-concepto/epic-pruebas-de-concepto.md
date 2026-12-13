---
type: epic
title: "Pruebas de concepto antes de la Historia 1.1"
parent: initiative-beta-lsm
covers: [E04]
okrs: [OKR-2]
invariants: [INV-1, INV-2, INV-5, INV-9]
sources:
  - docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md
companions:
  - docs/initiative-beta-lsm/po-review-beta-lsm.md
refined: true
risk: high
---

# Pruebas de concepto antes de la Historia 1.1

## Description

Seis pruebas cortas confirman en el navegador real las decisiones de la [arquitectura](../../arch-spine-beta-lsm/arch-spine-beta-lsm.md) que, si fallan, cambian la base del proyecto. Cada prueba deja código desechable en `spikes/` y una nota de resultado que la Historia 1.1 enlaza. Ninguna prueba escribe código de la app.

## Outcome

El autor sabe, con mediciones en su propia laptop, si MediaPipe Holistic, el formato de toma, los roles de Supabase y la inferencia ONNX cumplen los números del PRD, y la arquitectura queda confirmada o corregida antes de la Historia 1.1.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-2 | Reconocimiento en vivo del autor | 0 | El modelo mínimo de 3 frases reconoce 8 de 10 intentos | 9 de 10 | 10 de 10 | Prueba en vivo de PC-04 | PC-04 |

## Invariants

- Binding: INV-1, INV-2, INV-5, INV-9 de la [iniciativa](../../initiative-beta-lsm.md).
- **INV-PC-1 — Código desechable:** Cada prueba shall vivir solo en `spikes/pc-0N-<slug>/`, fuera de `apps/` y `packages/`.
- **INV-PC-2 — Resultado escrito:** Cada prueba shall terminar con una nota `pc-0N-resultado.md` en esta carpeta que diga "se sostiene" o "cambia" para cada decisión AD que toca.

## Requirements

- **PC-REQ-01 — Captura Holistic:** WHEN el autor abre la página de PC-01 en Chrome y Edge, el prototipo shall medir fps con Holistic y _blendshapes_ activos (AD-02, NFR1).
- **PC-REQ-02 — Worker:** WHEN la detección corre en un Web Worker, el prototipo shall reportar los fps comparados con el hilo principal (AD-02, PC-02).
- **PC-REQ-03 — Codec:** WHEN se codifica una toma de 5 s, el codec shall producir un archivo `.lsm.json.gz` menor a 1 MB (AD-05, NFR2).
- **PC-REQ-04 — Precisión del codec:** WHEN se decodifica la toma, el error de cuantización shall ser menor a 0.0001 por coordenada (AD-05, S10).
- **PC-REQ-05 — Roles:** WHEN un usuario con rol inicia sesión, el custom access token hook shall agregar `user_role` al JWT que leen las políticas por fila (AD-04, NFR6).
- **PC-REQ-06 (OKR-2) — Inferencia:** WHEN el modelo mínimo corre en ONNX Runtime Web, el prototipo shall igualar a PyTorch y clasificar con DTW en menos de 500 ms (AD-07, AD-08).
- **PC-REQ-08 — Deletreo y números:** WHEN el autor deletrea una palabra o seña un número con pausas cortas, el prototipo shall mostrar el texto o el valor reconocido.
- **PC-REQ-07 — Fallo de captura:** IF PC-01 no llega a 20 fps en la laptop de la demo, THEN la nota de resultado shall proponer una reducción y su efecto en FR6.

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **PC-01** (4.1) | Holistic con _blendshapes_ en Chrome y Edge, fps medidos | PC-REQ-01, PC-REQ-07 | INV-PC-1, INV-PC-2 | — |
| **PC-02** (4.2) | Detección en Web Worker frente a hilo principal | PC-REQ-02 | INV-PC-1, INV-PC-2 | — |
| **PC-03** (4.3) | Codec de toma de 5 s, tamaño y error | PC-REQ-03, PC-REQ-04 | INV-2, INV-9 | — |
| **PC-05** (4.5) | Roles en el JWT y políticas por fila con pgTAP | PC-REQ-05 | INV-5 | — |
| **PC-06** (4.6) | Alfabeto manual y números reconocidos en secuencia | PC-REQ-08 | INV-1 | OKR-2 |
| **PC-04** (4.4) | Modelo mínimo de 3 frases de punta a punta hasta ONNX en el navegador | PC-REQ-06 | INV-1, INV-9 | OKR-2 |

## Done when

- Existen las notas `pc-0N-resultado.md` (cinco; PC-02 se descartó) con mediciones y la decisión "se sostiene" o "cambia" para AD-02, AD-04, AD-05, AD-07 y AD-08, y para el deletreo.
- Si alguna decisión cambia, la arquitectura en `docs/` se actualiza en el mismo PR que la nota.
- La Historia 1.1 enlaza las versiones fijadas de `@mediapipe/tasks-vision`, ONNX Runtime Web y Supabase CLI que salieron de las pruebas.

## Boundaries

- Non-goal: interfaz pulida, pruebas automatizadas de la app o despliegue; eso empieza en la Historia 1.1.
- Non-goal: entrenar el modelo de 10 frases; PC-04 usa 3 frases y 20 tomas cada una.
- Touch point: `fixtures/golden/` — PC-03 deja la primera toma dorada que la Historia 1.1 adopta; owner: epic-data-studio.

## References

- architecture — docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md, "Riesgos técnicos y siguiente paso" (PC-01 a PC-04), AD-02, AD-04, AD-05, AD-07, AD-08
- prd — docs/initiative-beta-lsm/prd-beta-lsm/prd-beta-lsm.md, NFR1 a NFR3 y NFR6
- review — docs/initiative-beta-lsm/po-review-beta-lsm.md, hallazgo H-01

## Notes

- Decision: 2026-12-08 — PC-05 (roles con Supabase) se suma a las cuatro pruebas de la arquitectura. Va antes de la Historia 1.1 porque esa historia crea las tablas con políticas por fila.
- Decision: 2026-12-08 — Se agrega PC-06 (deletreo y números): las frases de la beta piden nombre, edad y escala de dolor, y la arquitectura no cubre reconocer secuencias de letras (revisión del PO, H-19).
- Decision: 2026-12-08 — Orden: PC-01, PC-02 y PC-03 primero (no dependen entre sí salvo PC-02 de PC-01), PC-05 en paralelo, PC-04 y PC-06 al final porque necesitan la captura y el codec.
- Assumption: La "laptop de la demo" es la laptop del autor; sus datos (modelo, CPU, GPU, navegador) se anotan en la nota de PC-01.
- Decision: 2026-12-13 — Épica cerrada. PC-01, PC-03, PC-04, PC-05 y PC-06 tienen nota de resultado y están fusionadas. **PC-02 no se hizo:** con la extracción posterior de AD-02 (PC-01) el Studio ya no detecta en vivo mientras graba, y en el Simulador la inferencia tarda ~6 ms; si hiciera falta liberar el hilo principal, se mide en la Historia 2.2. Lo aprendido quedó en la arquitectura (AD-02, AD-07, AD-08, AD-11, AD-12) y en las historias de las Épicas 1 y 2.
