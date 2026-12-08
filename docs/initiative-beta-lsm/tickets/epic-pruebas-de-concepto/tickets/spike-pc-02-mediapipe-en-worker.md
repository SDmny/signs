---
id: 2
type: spike
title: "PC-02: La detección de MediaPipe corre en un Web Worker sin perder fps"
parent: epic-pruebas-de-concepto
covers: [PC-REQ-02]
context:
  - docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md
after: [1]
refined: false
hitl: true
risk: medium
---

# PC-02: La detección de MediaPipe corre en un Web Worker sin perder fps

## Description

La arquitectura arranca con la detección en el hilo principal y la codificación en un worker, porque no está claro que Holistic funcione en un worker de módulo. Si funciona, la interfaz queda más fluida durante la grabación. Espera esta prueba: la Historia 1.3.

## Approach

1. Partir del prototipo de PC-01 y mover `HolisticLandmarker` a un Web Worker de módulo.
2. Enviar cuadros con `createImageBitmap` o `VideoFrame` transferible y devolver los landmarks en `Float32Array` transferibles.
3. Medir fps de detección y fps de la interfaz (dibujo) en ambos modos, en Chrome y en Edge, 60 s cada uno.
4. Anotar si el delegado GPU funciona dentro del worker (OffscreenCanvas).
5. Tiempo máximo: 1 día. Si a medio día no carga el modelo en el worker, se cierra con "se queda en el hilo principal".

## Acceptance Criteria

1. **Comparación:** Tabla de fps de detección y de interfaz, hilo principal frente a worker.
   Verify: `docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/pc-02-resultado.md`, sección "Mediciones".
2. **Prototipo:** El modo worker corre o la nota explica el error exacto.
   Verify: `spikes/pc-02-worker/`.
3. **Decisión:** Dónde corre la detección en `packages/capture`.
   Verify: sección "Decisión" de la nota.
4. **Aprobación:** SD confirma la decisión.
   Verify: comentario de SD en el PR de la prueba.

## References

- parent — docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/epic-pruebas-de-concepto.md
- architecture — docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md, "Pipeline de captura en el navegador", "Punto a comprobar"
