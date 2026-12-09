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

_Pendiente: tabla de la laptop de SD (Chrome y Edge × GPU y CPU × buena y baja luz, 60 s cada una), con media y percentil 5._

## Decisión

_Pendiente. AD-02 se sostiene si la media es 20 fps o más en Chrome con GPU._
