---
id: 3
type: story
title: "Vista de cámara con landmarks y verificación previa"
parent: epic-data-studio
covers: [E01-REQ-04, E01-REQ-05, E01-REQ-28]
invariants: [INV-10]
context:
  - docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md
  - docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/tickets/spike-pc-01-holistic-20-fps.md
  - docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/tickets/spike-pc-02-mediapipe-en-worker.md
after: [1]
refined: false
hitl: true
risk: medium
---

# Vista de cámara con landmarks y verificación previa

## Description

El autor ve en vivo lo que MediaPipe detecta, con un aviso por cada condición que falla, para grabar solo tomas útiles. Crea `packages/capture`, que reutilizan el Simulador y el Vocabulario.

## Requirements

- **E01-REQ-04 — Verificación previa:** WHILE la vista de cámara está abierta, el Studio shall mostrar en verde o rojo encuadre de cabeza a cadera, mano izquierda, mano derecha, rostro y fps, calculados sobre una ventana de 1 s.
- **E01-REQ-05 — Grabar solo en verde:** IF algún indicador está en rojo, THEN el Studio shall deshabilitar el botón de grabar.
- **E01-REQ-28 — Rendimiento:** WHILE la cámara está activa en la laptop de la demo, el Studio shall sostener al menos 20 fps de extracción.
- **Dibujo:** WHILE la cámara está activa, un `canvas` shall dibujar pose, manos y rostro sobre el video con un color fijo por capa.
- **Sin permiso:** IF el navegador niega la cámara, THEN el Studio shall explicar en texto cómo darla y no mostrar el botón de grabar.
- **Respaldo de resolución:** IF la cámara no da 1280 × 720, THEN el Studio shall usar 640 × 480 y anotarlo en `capture.device`.

## Invariants & Boundaries

- Binding invariants: `INV-10` (todo aviso en texto, sin audio).
- Must not change: dónde corre la detección según PC-02.
- Fuera de alcance: grabar y guardar (Historia 1.4).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E01-REQ-04 | Persona encuadrada, buena luz | Los cinco indicadores en verde | Manual con cámara real |
| E01-REQ-05 | Mano derecha fuera de cuadro | Indicador rojo, botón deshabilitado | Playwright con video falso |
| E01-REQ-28 | 60 s en la laptop de la demo | Media de 20 fps o más | Manual, contador en pantalla |
| Sin permiso | Permiso de cámara negado | Mensaje en texto, sin botón | Playwright |

Verify: Con una mano fuera de cuadro el indicador de esa mano se pone rojo y el botón de grabar se deshabilita; los fps se mantienen en 20 o más.

## References

- parent — docs/initiative-beta-lsm/tickets/epic-data-studio/epic-data-studio.md, Requirements
- architecture — docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md, "Pipeline de captura en el navegador", pasos 1 a 5
- spike — docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/tickets/spike-pc-01-holistic-20-fps.md
- spike — docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/tickets/spike-pc-02-mediapipe-en-worker.md

## Notes

- La persona: el autor prueba con su cámara en VS Code (`npm run dev`); la CI usa `--use-file-for-fake-video-capture`.
