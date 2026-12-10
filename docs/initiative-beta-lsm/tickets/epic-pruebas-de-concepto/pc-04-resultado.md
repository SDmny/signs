---
title: "PC-04 · Resultado: modelo de 3 frases con ONNX Runtime Web y DTW"
status: en_curso
date: 2026-12-09
---

# PC-04 · Resultado

Código: [`spikes/pc-04-onnx/`](../../../../spikes/pc-04-onnx/README.md). Ticket: [spike-pc-04-modelo-minimo-onnx.md](tickets/spike-pc-04-modelo-minimo-onnx.md).

**Estado:** el camino completo funciona con datos sintéticos en la CI. Faltan las tomas de SD (3 frases y "otra cosa", 20 de cada una), el ensayo en vivo de 10 intentos y la medición con WebGPU en su laptop.

## Qué se construyó

1. **Python (`ml/`):** lectura de tomas `.lsm.json.gz`, normalización v1 y rasgos f1 (381 por cuadro), remuestreo a 64 cuadros, aumentos (incluida la reducción a 10 fps con el rostro cada 3 cuadros, como en vivo), GRU bidireccional (≈99 mil parámetros, 394 KB en ONNX), exportación ONNX opset 17 con entrada `[1, 64, 381]`, plantillas por DBA (promedio alineado con DTW) en float16, umbrales por capa y manifiesto de modelo.
2. **Navegador (`web/`):** los mismos rasgos y el mismo DTW en TypeScript, ONNX Runtime Web 1.31.1 (WASM y WebGPU), segmentación por pose neutra, y una página con tres partes: grabar tomas con la ruta del Studio (video y Holistic después), practicar en vivo con los modelos separados (~10 fps) y medir paridad y latencia.

## Paridad

| Comparación | Dónde | Diferencia máxima | Criterio |
|---|---|---|---|
| Rasgos f1, Python frente a TypeScript | Node (CI) | < 1e-6 | 1e-5 |
| PyTorch frente a ONNX Runtime (Python) | CI | 1.2e-7 | 1e-4 |
| PyTorch frente a ONNX Runtime Web, WASM, desde el archivo de toma | Node (CI) | < 1e-4 (prueba) | 1e-4 |
| PyTorch frente a ONNX Runtime Web, WASM | Chromium sin pantalla (CI) | 1.2e-7 · 10/10 misma clase | 1e-4 |
| Distancias DTW por capa, Python frente a TypeScript | Chromium (CI) | 1.1e-16 | 1e-4 |
| PyTorch frente a ONNX Runtime Web, WASM y WebGPU, modelo de SD | Laptop de SD | pendiente | 1e-4 |

## Latencia

Rasgos + clasificación + DTW, después de que la seña termina (la regla de 0.5 s con las manos abajo se suma aparte, ver Decisión).

| Equipo | Backend | Rasgos | ONNX | DTW | Total p50 | Total p95 |
|---|---|---|---|---|---|---|
| Chromium de la CI (4 hilos, sin GPU) | WASM | 0.4 ms | 0.9 ms | 2.4 ms | 3.8 ms | 8.6 ms |
| Laptop de SD | WASM | pendiente | | | | |
| Laptop de SD | WebGPU | pendiente | | | | |

## Reconocimiento en vivo

Pendiente: 10 intentos de SD con su modelo (criterio: 8 de 10). Con datos sintéticos el modelo acierta 16 de 16 tomas de validación simulando 10 fps.

## Retroalimentación (AD-08)

En la toma sintética de ¿Tienes fiebre? (prueba automática):

- Quitar las cejas levantadas da el mensaje "Sube las cejas: es una pregunta de sí o no", pone el rostro en rojo y deja igual manos y trayectoria.
- Aplanar la mano dominante pone la capa **manos** en rojo con "Revisa la forma de la mano".

Pendiente comprobarlo con tomas reales de SD.

## Hallazgos

1. **La capa "rostro" detecta que algo cambió, pero no dice qué.** Sin cejas, la distancia del rostro sube de 0.017 a 0.135 (rojo), pero su mensaje solo puede ser "revisa la expresión". La **regla explícita por frase** (cejas arriba o fruncidas frente a la plantilla) es la que dice "Sube las cejas". Se quedan las dos, como proponía la arquitectura en el paso 4.
2. **El clasificador acepta la frase aunque falten las cejas** (0.9999 en la toma sintética sin cejas): las manos pesan mucho más que 3 de los 381 rasgos. Para el Simulador, "reconocida" debe combinar las dos cosas: si la regla de cejas falla, la frase cuenta como reconocida **con corrección** y no como correcta. Se confirma con las tomas reales.
3. **La orientación de la cabeza no está en el formato de toma.** La arquitectura la menciona en la capa no manual, pero la toma solo guarda puntos y _blendshapes_. FaceLandmarker puede dar la matriz de transformación facial; agregarla sería un cambio MENOR del esquema. No bloquea la beta.
4. **La normalización v1 necesita la relación de aspecto de la cámara.** Las coordenadas de MediaPipe van de 0 a 1 en ancho y en alto, así que en 640 × 480 una unidad horizontal no mide lo mismo que una vertical. La prueba fija 4:3; la v1 real debe leer el tamaño de la imagen de `capture.device` en la toma.
5. **ONNX Runtime Web con WebGPU pesa.** El WebAssembly con soporte WebGPU pesa 29.5 MB (7 MB con gzip); el de solo WASM, 14.8 MB (3.8 MB con gzip). Con un modelo de 400 KB que tarda ~1 ms, WebGPU difícilmente se nota. Si la laptop de SD lo confirma, el Simulador debería usar el paquete solo WASM (`onnxruntime-web/wasm`) y cargarse una vez en caché (PWA).
6. **Servir tomas `.gz`.** Un servidor que añade `Content-Encoding: gzip` hace que el navegador descomprima la toma antes de tiempo. El lector acepta ambos casos y Storage debe servirlas como `application/gzip`.
7. **Las tomas reales pesan menos de lo calculado.** La toma real de 5 s de PC-01 pesó 148 KB (unos 20 fps). Con eso, las 2,730 tomas serían ≈0.4 GB en lugar de 1.25 GB: AD-11 tiene margen.

## Decisión

Propuesta preliminar, a confirmar con las mediciones de SD:

- **AD-07 se sostiene** si la laptop de SD da paridad < 1e-4 y menos de 500 ms. Con WASM ya va sobrado en la CI (≈4 ms); WebGPU queda opcional.
- **AD-08 se sostiene** con la regla de cejas explícita, con "reconocida con corrección" cuando el clasificador acepta pero fallan las cejas, y con la orientación de la cabeza como pendiente del esquema.
- **NFR3:** el fin de la seña se detecta tras 0.5 s con las manos abajo; el cómputo agrega milisegundos, así que la respuesta llega ≈0.5 s después de bajar las manos. Si se siente lento, bajar `endHoldMs` a 0.3 s.

## Aprobación

Pendiente: SD confirma la decisión en el PR.
