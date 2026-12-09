# PC-01 · Resultado: MediaPipe Holistic en el navegador

Estado: **en curso**. Prototipo listo en [`spikes/pc-01-holistic/`](../../../../spikes/pc-01-holistic/); falta la medición en la laptop de SD.

## Versión fijada

- `@mediapipe/tasks-vision` **1.3.0** (la última estable el 2026-12-09; hay builds nocturnos `1.3.1-rc`, descartados).
- Modelo `holistic_landmarker.task` float16 versión 1, sha256 `e2dab611…50c3f8` (13.7 MB).
- Opciones: `runningMode: "VIDEO"`, `outputFaceBlendshapes: true`, delegado GPU con respaldo CPU.

## Comprobado en la CI y en el contenedor (sin GPU real ni cámara)

- La página carga el modelo con delegado GPU (WebGL por software) y CPU, procesa cuadros y dibuja las capas.
- Con un video de prueba de una persona detecta cuerpo (33 puntos) y mano derecha (21); la toma de 5 s se guarda en `.lsm.json.gz`, se vuelve a leer con el codec de PC-03 y el error máximo es 5 × 10⁻⁵ (< 10⁻⁴).
- La API de 1.3.0 entrega 33 + 478 + 21 + 21 = 553 puntos y 52 _blendshapes_, como asume el formato de PC-03.
- Los fps de un CPU de servidor sin GPU (5–18 fps) **no** son representativos.

## Mediciones

### Ronda 1 · Holistic con blendshapes en vivo (2026-12-09)

Laptop de SD: Windows, 8 hilos, 8 GB, GPU Intel UHD integrada (0x9B41, Direct3D11). Chrome 158, 640 × 480, 60 s cada una.

| Delegado | Luz | fps media | fps p5 | fps cámara | latencia ms | latencia p95 | rostro | mano izq | mano der |
|---|---|---|---|---|---|---|---|---|---|
| GPU | baja | 8.1 | 7.0 | 27.5 | 117.4 | 134.9 | 100 % | 83 % | 85 % |
| GPU | baja | 8.1 | 7.0 | 26.3 | 116.7 | 147.5 | 100 % | 93 % | 92 % |
| GPU | buena | 8.1 | 7.0 | 29.3 | 119.3 | 157.1 | 100 % | 96 % | 90 % |
| CPU | buena | 6.4 | 5.0 | 29.8 | 146.6 | 175.6 | 100 % | 98 % | 96 % |

- **No pasa la meta de 20 fps.** La calidad sí: 553 puntos y 52 _blendshapes_, rostro al 100 % y manos entre 83 y 98 %.
- El cuello de botella es el modelo, no la cámara (que entrega 26–30 fps). Holistic encadena cuatro modelos por cuadro; la GPU integrada solo le gana a la CPU por 25 %.
- La luz baja no cambia los fps; baja un poco la detección de manos.
- Toma en vivo de SD: 29 cuadros en 5 s (5.7 fps), 94 KB, error 5 × 10⁻⁵, rostro y manos al 100 %. A 30 fps pesaría unos 490 KB, en línea con PC-03.

### Ronda 2 · alternativas (2026-12-09)

Misma laptop, Chrome 158, buena luz. La cámara quedó en 640 × 480 y entrega 21–24 fps.

| Modo | Delegado | fps media | fps p5 | latencia ms | latencia p95 | rostro | mano izq | mano der | blendshapes |
|---|---|---|---|---|---|---|---|---|---|
| Holistic sin blendshapes | GPU | 8.0 | 6.0 | 119.6 | 152.5 | 100 % | 99 % | 99 % | 0 |
| Separados (rostro cada 3) | GPU | **9.6** | 8.0 | 97.7 | 124.3 | 100 % | 98 % | 100 % | 52 |
| Separados (rostro cada 3) | CPU | 7.5 | 6.0 | 125.1 | 171.0 | 100 % | 100 % | 100 % | 52 |

- Quitar los _blendshapes_ no acelera Holistic: el costo está en los cuatro modelos encadenados.
- Los modelos separados ganan 20 % (9.6 fps) y asignan bien las manos: en la toma de SD la mano izquierda queda junto a la muñeca izquierda de la pose en todos los cuadros.
- **Ningún modo llega a 20 fps en vivo** en esta laptop.

Tomas grabando video y extrayendo después:

| Modo | Delegado | s | cuadros | fps de landmarks | extracción s |
|---|---|---|---|---|---|
| Separados | CPU | 5 | 98 de 99 | **19.6** (todo lo que dio la cámara) | 30.3 |
| Separados | CPU | 10 | 83 de 228 | 8.3 | 171.3 |

- La toma de 5 s conservó todos los cuadros de la cámara: 98 cuadros, 148 KB (a 30 fps serían unos 450 KB, en línea con PC-03), error 5 × 10⁻⁵, rostro y manos al 100 %.
- La de 10 s perdió cuadros: el video se reproducía en cámara lenta y, si el equipo se atrasaba (o la pestaña pasaba a segundo plano), Chrome saltaba cuadros. **Corregido:** ahora el video se pausa en cada cuadro mientras MediaPipe lo procesa y luego se reanuda. En el contenedor, tomas de 10 s con Holistic y con Separados conservaron 299 de 299 y 300 de 300 cuadros (unos 63 s de extracción).

## Decisión (propuesta, pendiente de SD)

- **AD-02 no se sostiene como captura en vivo** en la laptop de la demo (máximo 9.6 fps).
- **Studio (Épica 1):** grabar video y extraer los landmarks después con **Holistic con blendshapes**, `@mediapipe/tasks-vision` 1.3.0. Se conservan todos los cuadros que da la cámara (20–30 fps). Una toma de 5 s tarda unos 30 s en procesarse, y se puede extraer mientras se graba la siguiente. La vista previa en vivo a unos 8 fps alcanza para encuadrar. El video no sale del navegador y se descarta tras extraer.
- **Simulador y tarjetas (Épica 2 y 3):** reconocimiento en vivo con **modelos separados y GPU (~10 fps)**. El modelo de reconocimiento se entrena con las tomas reducidas a 10 fps para que vea lo mismo que en vivo. PC-02 (detección en un Web Worker) y PC-04 lo vuelven a medir.
- Las tomas guardan en `capture.extractor.name` qué motor las produjo (`mediapipe-holistic-tasks-vision` o `mediapipe-separados-tasks-vision`).
