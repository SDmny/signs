# PC-06 · Resultado: deletreo y números en el navegador

Estado: **en curso** (2026-12-09; ronda 1 de SD grabada y ajustes afinados). Prototipo en [`spikes/pc-06-deletreo/`](../../../../spikes/pc-06-deletreo/). Falta que SD grabe las ráfagas y haga los intentos en vivo; las secciones "Mediciones" y "Decisión" se llenan con su reporte.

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

### Ronda 1 de SD (2026-12-09)

Laptop de SD, Chrome, Intel UHD (Direct3D11), detector de manos con GPU: **14 a 17 fps en vivo**, clasificador **0.13 ms** por cuadro. 867 repeticiones grabadas en vivo (~15 fps): 358 de letras, 93 de dobles, 416 de números; una repetición dura 1.2 s de mediana (0.75 a 1.65 s). Sin ronda 2: se evalúa con 1 de cada 4 repeticiones (optimista).

| Medida | Ajustes iniciales | Ajustes tras la ronda 1 |
|---|---|---|
| Por repetición, letras | 93 % | 92 % |
| Por repetición, números | 96 % | 97 % |
| Punta a punta, letras sueltas | 76 % (61 de 80) | 86 % (69 de 80) |
| Punta a punta, dobles | 37 % (7 de 19) | 58 % (11 de 19) |
| Punta a punta, números | 70 % (65 de 93) | 87 % (81 de 93) |
| Palabras armadas con repeticiones de prueba (60 nombres) | 0 de 60 | 39 de 60 (65 %), 92 % de las letras |
| Intentos en vivo "HOLA" (4), decodificados de nuevo | 2 de 4 en vivo | 2 de 4 |

Confusiones (ajustes nuevos): D → C, H → R, I → Y, K → G/R, M → E, Ñ → N, U → R; en números 10 → 18, 17 → 18, 19 → 10, 50 → 14/90. Son pares de configuraciones parecidas (dedos extendidos, M y E cerradas, Ñ = N con movimiento).

Qué falló con los ajustes iniciales y qué se cambió (`spikes/pc-06-deletreo/src/decoder.ts`, `window.ts`, `dataset.ts`):

1. **Letras que nunca se aceptaban.** SD sostiene ~0.5 s; con ventana de 0.6 s y 0.3 s de sostener, la letra no alcanzaba a ganar. Ahora: ventana de **0.45 s** (4 instantes), sostener **0.15 s** con 50 % de probabilidad. Con 0.6 s las palabras armadas daban 23 de 60; con 0.3 s la Ñ perdía su movimiento.
2. **La clase "nada" se comía letras.** SD forma la letra mientras sube la mano, así que las ventanas de borde etiquetadas "nada" tenían la forma de la letra (la H de HOLA salía como "nada" con 90 %). Ahora un borde solo es "nada" si la forma ya cambió (> 0.4 palmas), y la probabilidad de "nada" se multiplica por 0.3 al decidir.
3. **Letras falsas al subir la mano** (7 antes de 12, 8 antes de 13): nada se acepta en los primeros **0.2 s** después de que aparece la mano.
4. **Dobles.** El arrastre de SD mide 1.2 a 2.4 palmas y una letra sencilla se mueve hasta 0.55 (p95): umbral de **0.8** palmas. El ancla del arrastre ahora es el último punto quieto con la misma forma en el último segundo (antes, si la letra se aceptaba ya arrastrando, el arrastre no contaba), y en J, Z... espera a que termine el trazo.

Pendiente: NN no se detecta (3 de 3 fallan), revisar con la ronda 2; ronda 2 y los intentos en vivo con los ajustes nuevos (nombre ×10, edad en sus dos formas ×10, doble no grabada, palabra con movimiento).

## Decisión (propuesta preliminar, se confirma con las mediciones)

- **Un tercer modelo, pequeño, solo de la mano dominante**, separado del modelo de señas sueltas (GRU de 381 rasgos de PC-04). Razones: otra segmentación (por sostener, no por pose neutra), otra entrada (63 valores por cuadro, sin rostro ni cuerpo) y otro ritmo (letras de 0.3 a 0.6 s). Corre sobre el `HandLandmarker` que el Simulador ya usa en el modo "separados" (AD-02), así que no agrega detección; el clasificador tarda ~0.06 ms por cuadro en el contenedor de desarrollo (sin GPU).
- **Segmentación:** ventana de 0.45 s, sostener 0.15 s, nada en los primeros 0.2 s tras aparecer la mano; la misma letra solo se repite si la mano sale del cuadro; doble = arrastre lateral de más de 0.8 palmas con la forma sostenida (calibrado con la ronda 1).
- **Un solo modelo para letras y números, con máscara por tipo de respuesta**: el diálogo declara `deletreo` o `numero` y el modelo solo puede elegir entre esas clases. Así no se confunde la O con el 0 ni la V con el 2.
- **Studio:** el paquete "Deletreo y números" se graba en ráfagas y se guarda solo con la mano.

## Aprobación

_Pendiente: comentario de SD en el PR._
