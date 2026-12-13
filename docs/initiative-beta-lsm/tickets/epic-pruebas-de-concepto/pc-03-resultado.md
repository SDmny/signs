# PC-03 · Resultado: archivo de toma `.lsm.json.gz`

- **Fecha:** 2026-12-09
- **Código:** [`spikes/pc-03-codec/`](../../../../spikes/pc-03-codec/) (desechable, INV-PC-1)
- **Entorno de medición:** Node 22.23, Python 3.13, Linux x64 en la nube; sin cámara
- **Datos:** toma sintética de 150 cuadros (5 s a 30 fps) con 553 puntos, 52 _blendshapes_, máscaras y marcas de tiempo. PC-01 aún no termina, así que no hay toma real.

## Qué se midió

`node spikes/pc-03-codec/measure.mjs`

| Caso | JSON sin gzip | `.lsm.json.gz` | Error máx. coordenada | Error máx. uint8 | Codificar + gzip | sha256 | Leer |
|---|---|---|---|---|---|---|---|
| 5 s realista (150 cuadros) | 707.4 KB | **456.5 KB** | **5.0e-5** | 2.0e-3 | 82 ms | 3 ms | 14 ms |
| 5 s ruido, peor caso | 707.4 KB | 520.1 KB | 5.0e-5 | 2.0e-3 | 48 ms | 1 ms | 16 ms |
| 20 s realista (máximo del esquema) | 2,827 KB | 1,827 KB | 5.0e-5 | 2.0e-3 | 216 ms | 3 ms | 58 ms |

- "Realista": cuerpo y cabeza casi quietos, manos en movimiento, temblor de detección de ±0.002 y manos sin detectar en los primeros y últimos 12 cuadros.
- "Ruido": cada valor es aleatorio; gzip no encuentra patrones. Es el límite superior de tamaño para 5 s.
- El error de coordenada es exactamente media escala (0.00005), como predijo S10. Ningún valor salió del rango de int16.
- El error de 0.002 en visibilidad y _blendshapes_ es el esperado de uint8 (1/510); no entra en el criterio.

### Paridad TypeScript y Python (INV-9)

`python -I spikes/pc-03-codec/decode.py` lee la toma dorada solo con la biblioteca estándar y la compara con `golden/expected.json`, que escribió el codec de TypeScript: **diferencia máxima 0.0** (tolerancia 1e-5).

### Variantes comparadas

`node spikes/pc-03-codec/compare.mjs` (solo coordenadas, 5 s):

| Variante | Realista | Ruido |
|---|---|---|
| AD-05: int16, base64, gzip | 442 KB | 505 KB |
| int16 con delta en el tiempo, base64, gzip | 314 KB | 508 KB |
| int16 binario con gzip, sin base64 | 434 KB | 482 KB |
| delta binario con gzip, sin base64 | 263 KB | 488 KB |

Guardar cada cuadro como diferencia contra el anterior ahorra cerca de 30 % con datos suaves y no ayuda con ruido. Quitar base64 ahorra poco por sí solo.

## Decisión

**AD-05 se sostiene.** Una toma de 5 s pesa 457 KB (peor caso 520 KB), menos de la mitad del límite de 1 MB de NFR2, con error de 0.00005 por coordenada. El formato queda tal como está en la arquitectura.

Notas para la Historia 1.1:

1. **Delta en el tiempo, no ahora.** Ahorra 30 % pero agrega complejidad y no hace falta para cumplir NFR2. Si las tomas reales de PC-01 pesan más de lo esperado, se agrega como `encoding.coords = "int16le-delta-base64"`, que sería un cambio MENOR del esquema.
2. **Tomas largas.** El esquema permite hasta 600 cuadros (20 s) y una toma así pesa 1.8 MB. NFR2 habla de 5 s, así que no es una falla, pero la Historia 1.4 debe esperar archivos de hasta ~2 MB al subir a Storage.
3. **Volver a medir con datos reales.** Cuando PC-01 exporte una toma real, se corre `measure.mjs` sobre ella y se anota aquí. El temblor real de MediaPipe puede ser mayor que el sintético.
4. **Toma dorada.** `spikes/pc-03-codec/golden/` tiene la primera toma dorada y su salida esperada; la Historia 1.1 la mueve a `fixtures/golden/`.
5. **Codificar en el navegador.** 82 ms para 5 s en Node; en el Web Worker de la laptop de la demo debería ser parecido y no bloquea la interfaz.

## Aprobación

SD fusionó el PR 2 en `develop` el 2026-12-09, lo que se toma como aprobación de AD-05. Peso real medido después en PC-04: ~290 KB por toma de 5 s a ~20 fps.
