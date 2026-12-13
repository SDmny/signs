---
title: "PC-04 · Resultado: modelo de 3 frases con ONNX Runtime Web y DTW"
status: en_curso
date: 2026-12-09
---

# PC-04 · Resultado

Código: [`spikes/pc-04-onnx/`](../../../../spikes/pc-04-onnx/README.md). Ticket: [spike-pc-04-modelo-minimo-onnx.md](tickets/spike-pc-04-modelo-minimo-onnx.md).

**Estado:** el camino completo funciona con datos sintéticos en la CI y con las 80 tomas de SD (2026-12-12). Faltan el ensayo en vivo de 10 intentos y la medición con WASM y WebGPU en su laptop.

## Qué se construyó

1. **Python (`ml/`):** lectura de tomas `.lsm.json.gz`, normalización v1 y rasgos f1 (381 por cuadro), remuestreo a 64 cuadros, aumentos (incluida la reducción a 10 fps con el rostro cada 3 cuadros, como en vivo), GRU bidireccional (≈99 mil parámetros, 394 KB en ONNX), exportación ONNX opset 17 con entrada `[1, 64, 381]`, plantillas por DBA (promedio alineado con DTW) en float16, umbrales por capa y manifiesto de modelo.
2. **Navegador (`web/`):** los mismos rasgos y el mismo DTW en TypeScript, ONNX Runtime Web 1.31.1 (WASM y WebGPU), segmentación por pose neutra, y una página con tres partes: grabar tomas con la ruta del Studio (video y Holistic después), practicar en vivo con los modelos separados (~10 fps) y medir paridad y latencia.

## Con las tomas de SD (2026-12-12)

80 tomas con la ruta del Studio (video + Holistic después): 20 de cada frase y 20 de "otra cosa". La frase 1 ya es "¿Cuál es tu nombre?" (TU NOMBRE CUÁL).

| | Tomas | fps de la extracción | Tramo de la seña (mediana) | Peso medio |
|---|---|---|---|---|
| TU NOMBRE CUÁL | 20 | 10.2 | 3.8 s | 158 KB |
| TÚ SENTIR CÓMO | 20 | 21.4 | 3.7 s | 315 KB |
| TÚ FIEBRE TENER | 20 | 20.8 | 3.9 s | 292 KB |
| Otra cosa | 20 | 18.4 | 4.2 s | 264 KB |

- **Entrenamiento:** 64 tomas para entrenar y 16 para validar (las últimas 4 de cada clase). Exactitud de validación **16 de 16**, tanto simulando 10 fps como con la toma completa. Tardó 41 s en CPU.
- **Paridad con las tomas de SD:** PyTorch frente a ONNX Runtime 1.2e-7. TypeScript + ONNX Runtime Web (WASM, en Node) frente a PyTorch 1.2e-7. DTW TypeScript frente a Python 1.1e-16. Clasificar y dar la retroalimentación tardó de 2 a 19 ms (la primera, más lenta, es el calentamiento).
- **Cautela:** 16 de 16 con un solo señante y una sola sesión por frase dice poco. La frase 1 se grabó otro día y a 10 fps (las demás a ~20), así que el modelo podría separarla en parte por la sesión. La prueba de verdad son los 10 intentos en vivo.
- **Segmentación:** en 49 de 80 tomas la seña empieza en el primer cuadro o acaba en el último, es decir, las manos no estaban abajo al empezar o al terminar los 5 s. Para entrenar no importa, porque la seña queda dentro. En vivo sí importa: el fin se detecta al bajar las manos. Conviene grabar con 6 s y ajustar la sensibilidad.


| Comparación | Dónde | Diferencia máxima | Criterio |
|---|---|---|---|
| Rasgos f1, Python frente a TypeScript | Node (CI) | < 1e-6 | 1e-5 |
| PyTorch frente a ONNX Runtime (Python) | CI | 1.2e-7 | 1e-4 |
| PyTorch frente a ONNX Runtime Web, WASM, desde el archivo de toma | Node (CI) | < 1e-4 (prueba) | 1e-4 |
| PyTorch frente a ONNX Runtime Web, WASM | Chromium sin pantalla (CI) | 1.2e-7 · 10/10 misma clase | 1e-4 |
| Distancias DTW por capa, Python frente a TypeScript | Chromium (CI) | 1.1e-16 | 1e-4 |
| PyTorch frente a ONNX Runtime Web, WASM y WebGPU, modelo de SD | Laptop de SD (Chrome 159, Intel UHD) | 1.2e-7 en los dos · DTW 1.1e-16 · 10/10 misma clase | 1e-4 |

## Latencia

Rasgos + clasificación + DTW, después de que la seña termina (la regla de 0.5 s con las manos abajo se suma aparte, ver Decisión).

| Equipo | Backend | Rasgos | ONNX | DTW | Total p50 | Total p95 |
|---|---|---|---|---|---|---|
| Chromium de la CI (4 hilos, sin GPU) | WASM | 0.4 ms | 0.9 ms | 2.4 ms | 3.8 ms | 8.6 ms |
| Laptop de SD (8 hilos, Intel UHD) | WASM | 0.5 ms | 1.4 ms | 4.0 ms | 5.7 ms | 17.9 ms |
| Laptop de SD (8 hilos, Intel UHD) | WebGPU | 0.3 ms | 18.1 ms | 2.7 ms | 21.3 ms | 130.2 ms |

En la laptop de SD, WebGPU es **más lento** que WASM: con un modelo tan pequeño, mandar los datos a la GPU y traerlos de vuelta cuesta más que el cálculo.

## Reconocimiento en vivo

SD, 2026-12-12, en su laptop con modelos separados (6.9 a 9.0 fps): **7 de 8** intentos.

| Frase | Reconocidas | Probabilidad |
|---|---|---|
| TU NOMBRE CUÁL | 2 de 2 | 0.98 · 1.00 |
| TÚ SENTIR CÓMO | 3 de 3 | 0.67 · 0.99 · 0.85 |
| TÚ FIEBRE TENER | 2 de 2 | 1.00 · 1.00 |
| Otra cosa | 0 de 1 (la tomó como FIEBRE, 0.87) | |

Las tres frases: 7 de 7. El error es aceptar una seña que no era ninguna de ellas. Fueron 8 intentos en lugar de 10; el criterio de 8 de 10 (80 %) se cumple en proporción (88 %), con pocas muestras. El tiempo después de bajar las manos fue de 33 a 94 ms (el primero, 512 ms, es el calentamiento).

## Retroalimentación (AD-08)

En la toma sintética de ¿Tienes fiebre? (prueba automática):

- Quitar las cejas levantadas da el mensaje "Sube las cejas: es una pregunta de sí o no", pone el rostro en rojo y deja igual manos y trayectoria.
- Aplanar la mano dominante pone la capa **manos** en rojo con "Revisa la forma de la mano".

**Con las tomas de SD, las cejas no se ven en los _blendshapes_.** Promedio durante la seña:

| | Cejas arriba (browInnerUp + browOuterUp) | Cejas fruncidas (browDown) |
|---|---|---|
| TU NOMBRE CUÁL (qu, fruncidas) | 0.10 | 0.05 |
| TÚ SENTIR CÓMO (qu, fruncidas) | 0.14 | 0.06 |
| TÚ FIEBRE TENER (sí/no, arriba) | 0.06 | 0.10 |
| Otra cosa | 0.19 | 0.01 |

Es lo contrario de lo esperado: ¿Tienes fiebre? tiene las cejas "arriba" más bajas, y "otra cosa", las más altas. Las plantillas quedan con valores de 0.04 a 0.06, así que la regla de cejas casi nunca se activa. SD confirmó el 2026-12-12 que en FIEBRE la mano tapa las cejas; eso explica esa frase. Otras causas posibles: la expresión fue sutil; y los valores de MediaPipe son bajos y cambian de persona a persona. **AD-08 no se sostiene para las cejas tal como está.

## Hallazgos

1. **La capa "rostro" detecta que algo cambió, pero no dice qué.** Sin cejas, la distancia del rostro sube de 0.017 a 0.135 (rojo), pero su mensaje solo puede ser "revisa la expresión". La **regla explícita por frase** (cejas arriba o fruncidas frente a la plantilla) es la que dice "Sube las cejas". Se quedan las dos, como proponía la arquitectura en el paso 4.
2. **El clasificador acepta la frase aunque falten las cejas** (0.9999 en la toma sintética sin cejas): las manos pesan mucho más que 3 de los 381 rasgos. Para el Simulador, "reconocida" debe combinar las dos cosas: si la regla de cejas falla, la frase cuenta como reconocida **con corrección** y no como correcta. Se confirma con las tomas reales.
3. **La orientación de la cabeza no está en el formato de toma.** La arquitectura la menciona en la capa no manual, pero la toma solo guarda puntos y _blendshapes_. FaceLandmarker puede dar la matriz de transformación facial; agregarla sería un cambio MENOR del esquema. No bloquea la beta.
4. **La normalización v1 necesita la relación de aspecto de la cámara.** Las coordenadas de MediaPipe van de 0 a 1 en ancho y en alto, así que en 640 × 480 una unidad horizontal no mide lo mismo que una vertical. La prueba fija 4:3; la v1 real debe leer el tamaño de la imagen de `capture.device` en la toma.
5. **ONNX Runtime Web con WebGPU pesa.** El WebAssembly con soporte WebGPU pesa 29.5 MB (7 MB con gzip); el de solo WASM, 14.8 MB (3.8 MB con gzip). Con un modelo de 400 KB que tarda ~1 ms, WebGPU difícilmente se nota. Si la laptop de SD lo confirma, el Simulador debería usar el paquete solo WASM (`onnxruntime-web/wasm`) y cargarse una vez en caché (PWA).
6. **Las cejas necesitan otra medida.** Ver la tabla de arriba. Propuesta: medir la distancia ceja-ojo con los puntos del rostro (FaceLandmarker ya los da) relativa a una calibración neutral de cada persona, al inicio de la sesión, y no el valor crudo del _blendshape_. Sin esto, OKR-6 (retroalimentación de cejas) está en riesgo.
7. **Servir tomas `.gz`.** Un servidor que añade `Content-Encoding: gzip` hace que el navegador descomprima la toma antes de tiempo. El lector acepta ambos casos y Storage debe servirlas como `application/gzip`.
8. **Peso real de las tomas (corrige la estimación del 2026-12-09).** Las tomas de 5 s a ~20 fps pesan unos 290 KB, el doble de los 148 KB de la toma de PC-01, que tenía menos cuadros. Si las frases y el vocabulario duran 5 s (1,470 tomas) y las letras y números unos 3 s (1,260), el total es ≈0.65 GB, más 0.1 a 0.25 GB de videos maestros: **0.75 a 0.9 GB de 1 GB**. Cabe, pero justo. Si hace falta, el delta en el tiempo de PC-03 ahorra ~30 %, o se pasa a R2 (AD-11). SD decidió el 2026-12-12 dejarlo como está por ahora.
9. **En vivo, la retroalimentación sale roja casi siempre, aunque la frase sea correcta.** Rostro en rojo en 6 de 7 aciertos; manos en rojo en 4. Los umbrales verde/amarillo se calcularon con las tomas grabadas (Holistic a ~20 fps, rostro en cada cuadro), y en vivo el rostro se calcula cada 3 cuadros a ~8 fps. Propuesta: calcular plantillas y umbrales con las tomas pasadas por la simulación en vivo (10 fps, rostro cada 3 cuadros) o con intentos en vivo, y mostrar la capa rostro solo junto con la regla de cejas.
10. **"Otra cosa" es la clase débil.** Con 20 tomas de "otra cosa" el modelo no aprende todo lo que *no* es una frase. Para la beta: más tomas variadas de "otra cosa" (señas sueltas, gestos, rascarse, acomodarse) y subir `minProb` a ~0.9 si hace falta. En el Simulador el estudiante sabe qué frase intenta, así que un falso positivo se puede comparar con la frase esperada.

## Decisión

Propuesta con las mediciones de SD (2026-12-12):

- **AD-07 se sostiene, solo con WASM.** Paridad 1.2e-7 y 5.7 ms p50 en la laptop de SD (el límite era 500 ms). WebGPU es 4 veces más lento y su paquete pesa el doble, así que el Simulador usa `onnxruntime-web/wasm`.
- **El clasificador sirve para la beta** (7 de 7 frases en vivo), con más tomas de "otra cosa" (hallazgo 10).
- **AD-08 se sostiene para manos y trayectoria (con umbrales calibrados para el modo en vivo, hallazgo 9), pero no para las cejas:** con tomas reales, los _blendshapes_ de cejas no distinguen sí/no de qu. Se propone medir la distancia ceja-ojo con calibración por persona (hallazgo 6). La orientación de la cabeza queda pendiente del esquema.
- **NFR3:** el fin de la seña se detecta tras 0.5 s con las manos abajo; el cómputo agrega milisegundos, así que la respuesta llega ≈0.5 s después de bajar las manos. Si se siente lento, bajar `endHoldMs` a 0.3 s.

## Aprobación

SD aprobó la decisión el 2026-12-12 en el hilo del proyecto: AD-07 solo con WASM, AD-08 con umbrales para el modo en vivo y medida ceja-ojo para las cejas, y más tomas de "otra cosa".
