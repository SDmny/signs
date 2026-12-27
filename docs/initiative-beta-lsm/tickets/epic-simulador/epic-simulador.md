---
type: epic
title: "Simulador de diálogos con retroalimentación por capa en el dispositivo"
parent: initiative-beta-lsm
covers: [E02]
okrs: [OKR-2, OKR-5, OKR-6, OKR-7]
invariants: [INV-1, INV-9, INV-10, INV-11]
sources:
  - docs/initiative-beta-lsm/prd-beta-lsm/prd-beta-lsm.md
companions:
  - docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md
after: [epic-data-studio, epic-pruebas-de-concepto]
refined: false
risk: high
---

# Simulador de diálogos con retroalimentación por capa en el dispositivo

## Description

El Simulador (`/sim`) deja que una persona del DIF practique un diálogo de urgencias en LSM y reciba retroalimentación de manos, trayectoria y expresión facial en su propio navegador, sin conexión. Es la función principal del producto. Fuente: [PRD, Épica 2](../../prd-beta-lsm/prd-beta-lsm.md), Historias 2.1 a 2.6.

## Outcome

En la laptop de la demo, el autor recorre en modo avión un diálogo de urgencias de 3 a 4 turnos, la app reconoce 8 de cada 10 respuestas y señala cuando falta la expresión facial de una pregunta.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-2 | Intentos del autor reconocidos en frases | 0 | 8 de 10 | 9 de 10 | 10 de 10 | Prueba en vivo | 2.1, 2.2 |
| OKR-5 | Diálogo sin conexión | No | Funciona en modo avión | — | — | Prueba manual | 2.5 |
| OKR-6 | Detecta omisión de expresión facial de pregunta | No | En la frase de prueba | En todas las frases con rasgo obligatorio | — | Prueba en vivo | 2.3 |
| OKR-7 | Personas distintas del autor que probaron la demo | 0 | 1 | 3 | — | Registro del ensayo | 2.4 |

## Invariants

- Binding: INV-1, INV-9, INV-10, INV-11 de la [iniciativa](../../initiative-beta-lsm.md).

## Done when

- OKR-2, OKR-5, OKR-6 y OKR-7 en su banda Passable en la laptop de la demo.
- La prueba Playwright de paridad confirma que ONNX en el navegador coincide con PyTorch sobre las mismas tomas.
- La pantalla "Acerca de la beta" muestra `trained_on` del modelo publicado.

## Boundaries

- Non-goal: tarjetas de vocabulario (Épica 3), aunque reutilizan `packages/inference`.
- Non-goal: más de un escenario de diálogo en la beta.
- Touch point: `packages/capture` y el comando de exportación de `ml/` de la Épica 1; owner: epic-data-studio.
- Touch point: `packages/inference` nace aquí y lo reutiliza la Épica 3; owner: epic-simulador.

## References

- prd — docs/initiative-beta-lsm/prd-beta-lsm/prd-beta-lsm.md, "Épica 2", FR21 a FR24, NFR3, NFR4, NFR8
- architecture — docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md, AD-07, AD-08, AD-10, "Pipeline de entrenamiento", "Simulador y vocabulario en el cliente"
- spike — docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/tickets/spike-pc-04-modelo-minimo-onnx.md

## Notes

- Decision: 2026-12-08 — La épica queda sin refinar (`refined: false`) y sus historias como entradas: PC-04 puede cambiar AD-07 y AD-08, así que los criterios detallados se escriben al tomarla.
- Decision: 2026-12-13 — Entradas ajustadas con PC-04 y PC-06: solo WASM (AD-07); plantillas y umbrales para el modo en vivo y cejas con distancia ceja-ojo calibrada (AD-08); más "otra cosa"; deletreo verificado contra lo esperado en una historia nueva, la 2.7, que va antes del diálogo (AD-12).
- Note: La Historia 2.4 ya no muestra nombre y edad como texto libre: los verifica contra la respuesta esperada del guion (2.7).
- Assumption: El guion del escenario es el de [frases-beta.md](../../frases-beta.md): frases 1, 2, 4 y 9. ~~Las respuestas abiertas (nombre, edad) se muestran como texto reconocido, sin calificarlas.~~ Cambia el 2026-12-13 por PC-06: la persona escribe su nombre y edad antes de empezar, y el Simulador verifica el deletreo contra eso.
- Decision: 2026-12-27 — SD pide dos papeles en el diálogo (Historia 2.4): personal (hace las preguntas) y paciente (contesta), con cambio de papel cuando quiera. La interfaz con reconocimiento simulado ya los tiene.
- Note: El papel de personal solo necesita reconocer las 10 frases (2.1 a 2.3). El de paciente necesita además deletreo y números (2.7) y las señas de partes del cuerpo, que el modelo de 2.1 todavía no incluye; hay que resolverlo al refinar 2.1 o 2.4.
- Open question: FR27 mezcla "Acerca de la beta" (Historia 2.5) con la repetición espaciada (Historia 3.3); conviene separarlo (H-11).
