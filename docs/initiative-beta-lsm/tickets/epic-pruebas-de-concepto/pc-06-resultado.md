# PC-06 · Resultado: deletreo y números en el navegador

Estado: **en curso** (2026-12-09). Prototipo en [`spikes/pc-06-deletreo/`](../../../../spikes/pc-06-deletreo/). Falta que SD grabe las ráfagas y haga los intentos en vivo; las secciones "Mediciones" y "Decisión" se llenan con su reporte.

## Qué se construyó

- Página (Vite + TS, `@mediapipe/tasks-vision` 1.3.0, `hand_landmarker.task` float16/1, sha256 `fbc2a300…07cde1`, 7.8 MB) que:
  1. Graba **ráfagas** de ~30 s por letra o número (unas 10 repeticiones bajando la mano entre una y otra) y las corta solas. Dos modos: analizar en vivo, o grabar video y extraer después (AD-02).
  2. Entrena en el navegador un perceptrón 390 → 64 → 56 (27 letras, 28 números, "nada") sobre ventanas de 0.6 s de la mano dominante, con la ronda 1, y mide con la ronda 2.
  3. Deletrea en vivo con un decodificador "por sostener" (0.3 s), modificador doble por arrastre lateral, y números en sus dos formas.
  4. Reporte en Markdown con matriz de confusión, exactitud de punta a punta, umbral de doble sugerido e intentos en vivo; exportación `.pc06.json.gz` para reanalizar con `npm run analyze`.
- Cambio respecto al ticket: no se usa la página de PC-01 ni el `.lsm.json.gz` de Holistic. El deletreo solo necesita la mano dominante, y grabar letras sueltas de 5 s con Holistic serían 1,260 sesiones de grabación. Las ráfagas guardan solo la mano (int16 con las funciones del codec de PC-03).

## Comprobado en la CI y en el contenedor (datos inventados, sin persona)

- 36 pruebas de unidad (`node --test`); cobertura de líneas de la lógica de PC-06 entre 98.7 % y 100 % por archivo.
- Con manos inventadas (cada clase una forma al azar, letras con trazo, dobles arrastradas): 100 % por repetición, palabra "SALLZMMA" decodificada sin bajar la mano (incluye **MM**, una doble nunca grabada) y 31 en las dos formas. Esto solo prueba que el código funciona; no dice nada de la LSM real.
- Hallazgo ya visible con datos inventados: una **doble de letra con movimiento** (ZZ) no se detecta si el arrastre empieza justo al terminar el trazo, porque el ancla del arrastre exige que la mano esté quieta. En las instrucciones se pide una pausa breve antes de arrastrar.
- Prueba de humo en Chromium con cámara simulada: el detector de manos carga con CPU, una ráfaga de 20 s se graba en vivo (14.6 fps sin GPU) y con video (extracción 68 s), se entrena con datos importados y la exportación se vuelve a leer.

## Almacenamiento (pregunta de SD, 2026-12-09)

- Los videos nunca se suben: viven en memoria mientras se extraen los landmarks y se descartan (AD-02).
- Una repetición de letra o número guardada solo con la mano pesa **~5.6 KB** (1.7 s), contra ~155 KB si fuera una toma de Holistic de la misma duración y ~460 KB con 5 s (PC-03).
- Cuenta de la beta: 1,470 tomas de frases y vocabulario con Holistic (≈ 670 MB) + 1,260 de letras y números solo con la mano (≈ 7 MB) ≈ **0.68 GB**, dentro de 1 GB gratis de Supabase Storage. Si las letras se guardaran como tomas Holistic de 5 s serían ≈ 1.25 GB.

## Mediciones

_Pendiente: reporte de SD (fps en vivo, exactitud por letra y por número con la ronda 2, matriz de confusión, intentos de nombre y edad, MM y palabra con movimiento)._

## Decisión (propuesta preliminar, se confirma con las mediciones)

- **Un tercer modelo, pequeño, solo de la mano dominante**, separado del modelo de señas sueltas (GRU de 381 rasgos de PC-04). Razones: otra segmentación (por sostener, no por pose neutra), otra entrada (63 valores por cuadro, sin rostro ni cuerpo) y otro ritmo (letras de 0.3 a 0.6 s). Corre sobre el `HandLandmarker` que el Simulador ya usa en el modo "separados" (AD-02), así que no agrega detección; el clasificador tarda ~0.06 ms por cuadro en el contenedor de desarrollo (sin GPU).
- **Segmentación:** sostener 0.3 s; la misma letra solo se repite si la mano sale del cuadro; doble = arrastre lateral de más de ~1.2 palmas con la forma sostenida (umbral a calibrar con la ronda 2).
- **Un solo modelo para letras y números, con máscara por tipo de respuesta**: el diálogo declara `deletreo` o `numero` y el modelo solo puede elegir entre esas clases. Así no se confunde la O con el 0 ni la V con el 2.
- **Studio:** el paquete "Deletreo y números" se graba en ráfagas y se guarda solo con la mano.

## Aprobación

_Pendiente: comentario de SD en el PR._
