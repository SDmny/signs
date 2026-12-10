---
id: 4
type: spike
title: "PC-04: Un modelo mínimo de 3 frases corre en el navegador igual que en PyTorch y en menos de 500 ms"
parent: epic-pruebas-de-concepto
covers: [PC-REQ-06]
context:
  - docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md
after: [1, 3]
refined: false
hitl: true
risk: high
---

# PC-04: Un modelo mínimo de 3 frases corre en el navegador igual que en PyTorch y en menos de 500 ms

## Description

AD-07 (PyTorch a ONNX con ONNX Runtime Web) y AD-08 (retroalimentación por plantillas con DTW) son la parte más incierta del Simulador. Esta prueba recorre el camino completo con datos mínimos. Esperan esta prueba: la Épica 2 completa y la Historia 3.2.

## Approach

1. El autor graba 3 frases con 20 tomas cada una, más 20 tomas de "otra cosa", con la página de PC-01 y el codec de PC-03.
2. En `spikes/pc-04-onnx/ml/`, aplicar la normalización v1 y los rasgos f1 (381 valores por cuadro), remuestrear a 64 cuadros y entrenar una GRU bidireccional pequeña.
3. Exportar a ONNX (opset 17) con entrada `[1, 64, 381]`.
4. Cargar el modelo con ONNX Runtime Web (WASM y WebGPU si existe) sobre landmarks en vivo, con segmentación por pose neutra.
5. Calcular la plantilla promedio con DTW por capa para una frase y comparar un intento.
6. Medir paridad con PyTorch sobre las mismas 10 tomas y la latencia de clasificación más DTW.
7. Tiempo máximo: 3 días, de los que 1 es grabación.

## Acceptance Criteria

1. **Paridad:** Diferencia máxima entre probabilidades de PyTorch y ONNX Runtime Web menor a 1e-4 en 10 tomas.
   Verify: tabla en `pc-04-resultado.md`, sección "Paridad".
2. **Latencia:** Clasificación más DTW en menos de 500 ms tras el fin de la frase (NFR3).
   Verify: tabla en `pc-04-resultado.md`, sección "Latencia", con WASM y WebGPU.
3. **Reconocimiento en vivo:** 8 de 10 intentos del autor reconocidos (OKR-2, banda Passable).
   Verify: video corto o registro del ensayo enlazado en la nota.
4. **Decisión:** AD-07 y AD-08 "se sostienen" o cambian; si DTW no explica la omisión de cejas, se dice.
   Verify: sección "Decisión" de `docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/pc-04-resultado.md`.
5. **Aprobación:** SD confirma la decisión.
   Verify: comentario de SD en el PR de la prueba.

## References

- parent — docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/epic-pruebas-de-concepto.md
- architecture — docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md, AD-06 a AD-08, "Pipeline de entrenamiento y exportación", "Reconocimiento y retroalimentación"

## Notes

- Las tomas de esta prueba son `provenance: beta` y no entran al paquete `0.1.0-beta`; sirven solo para la prueba.
- Assumption: Las 3 frases son la 1 (¿Cuál es tu nombre?), la 3 (¿Cómo te sientes?) y la 6 (¿Tienes fiebre?) de [frases-beta.md](../../../frases-beta.md): dos preguntas qu y una sí/no.
