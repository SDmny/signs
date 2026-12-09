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

### Ronda 2 · alternativas (pendiente)

Se agregaron a la página: Holistic sin blendshapes, modelos separados (pose lite + manos, rostro cada 3 cuadros) y "grabar video y extraer después". En el contenedor (CPU de servidor, sin GPU) la extracción posterior de una toma de 5 s dio **148 de 149 cuadros (29.6 fps de landmarks) en 35.6 s**.

## Decisión (propuesta, falta confirmar con la ronda 2)

- **AD-02 no se sostiene como captura en vivo** en la laptop de la demo.
- **Studio (Épica 1):** grabar video a 30 fps y extraer los landmarks después con Holistic (misma versión fijada). La vista previa en vivo a ~8 fps basta para encuadre y verificación previa. El video no sale del navegador y se descarta tras extraer.
- **Simulador (Épica 2):** necesita reconocimiento en vivo; se decide con la ronda 2 entre Holistic sin blendshapes y modelos separados, con meta de 15 fps o más y midiendo la diferencia contra los landmarks de entrenamiento.
