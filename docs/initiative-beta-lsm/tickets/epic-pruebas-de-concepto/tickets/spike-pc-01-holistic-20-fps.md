---
id: 1
type: spike
title: "PC-01: MediaPipe Holistic con blendshapes sostiene 20 fps en Chrome y Edge"
parent: epic-pruebas-de-concepto
covers: [PC-REQ-01, PC-REQ-07]
context:
  - docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md
  - docs/initiative-beta-lsm/brief-lsm-data-studio/brief-lsm-data-studio.md
after: []
refined: false
hitl: true
risk: high
---

# PC-01: MediaPipe Holistic con blendshapes sostiene 20 fps en Chrome y Edge

## Description

AD-02 elige Holistic Landmarker de `@mediapipe/tasks-vision` porque es la única tarea Web que da rostro, pose y manos juntos. Falta medirlo en la laptop de la demo con `outputFaceBlendshapes: true`. Esperan esta prueba: PC-02, PC-04 y las Historias 1.3 y 1.4.

## Approach

1. Fijar la versión más reciente de `@mediapipe/tasks-vision` y servir `holistic_landmarker.task` desde `spikes/pc-01-holistic/public/`.
2. Crear una página estática con `getUserMedia` a 1280 × 720 y 30 fps, y respaldo a 640 × 480.
3. Llamar `detectForVideo` por cuadro con `requestVideoFrameCallback`, delegado GPU y respaldo CPU.
4. Dibujar pose, manos y rostro en un `canvas`, y mostrar fps reales con media de 10 s.
5. Contar los puntos recibidos por cuadro (553 esperados, la demo oficial dice 543) y los 52 _blendshapes_.
6. Medir 60 s en Chrome y en Edge, con GPU y con CPU, con buena luz y con luz baja.
7. El autor corre la página en su laptop y anota modelo, CPU, GPU y versión del navegador. Tiempo máximo: 1 día.

## Acceptance Criteria

1. **Medición:** Tabla de fps por navegador, delegado y luz, con la media y el percentil 5.
   Verify: `docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/pc-01-resultado.md`, sección "Mediciones".
2. **Prototipo:** La página dibuja las tres capas y muestra los fps en vivo.
   Verify: `spikes/pc-01-holistic/` con instrucciones para correrla en su README.
3. **Decisión:** AD-02 "se sostiene" si la media es 20 fps o más en Chrome con GPU; si no, la nota propone la reducción y su efecto en FR6 (PC-REQ-07).
   Verify: sección "Decisión" de la nota, con la versión fijada del paquete.
4. **Aprobación:** SD confirma la decisión.
   Verify: comentario de SD en el PR de la prueba.

## References

- parent — docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/epic-pruebas-de-concepto.md
- architecture — docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md, AD-02 y "Pipeline de captura en el navegador"
- brief — docs/initiative-beta-lsm/brief-lsm-data-studio/brief-lsm-data-studio.md, "MediaPipe Holistic Landmarker" (S3, S7)

## Notes

- Requiere la cámara del autor: se corre en VS Code con `npm run dev` o abriendo la página local.
- Assumption: La laptop de la demo tiene GPU integrada con WebGL2.
