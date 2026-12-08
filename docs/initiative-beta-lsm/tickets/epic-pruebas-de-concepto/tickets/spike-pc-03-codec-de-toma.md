---
id: 3
type: spike
title: "PC-03: Una toma de 5 s cabe en menos de 1 MB con error menor a 0.0001"
parent: epic-pruebas-de-concepto
covers: [PC-REQ-03, PC-REQ-04]
context:
  - docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md
  - docs/initiative-beta-lsm/brief-lsm-data-studio/brief-lsm-data-studio.md
after: []
refined: false
hitl: false
risk: medium
---

# PC-03: Una toma de 5 s cabe en menos de 1 MB con error menor a 0.0001

## Description

AD-05 define la toma como JSON con arreglos int16 en base64 comprimido con gzip. La Fase 1 estimó 660 KB antes de gzip para 150 cuadros, pero no se ha medido con datos reales de rostro y _blendshapes_. Esperan esta prueba: las Historias 1.1 (esquema) y 1.4 (archivo de toma) y PC-04.

## Approach

1. Generar una toma sintética de 150 cuadros con 553 puntos, 52 _blendshapes_, máscaras y marcas de tiempo; si PC-01 ya terminó, usar una toma real exportada de su página.
2. Codificar con las reglas de la tabla "Reglas de codificación" de la arquitectura, en TypeScript, y comprimir con `CompressionStream('gzip')` en Node 20 o superior.
3. Decodificar en TypeScript y en Python, y calcular el error máximo por coordenada frente al original.
4. Medir tamaño con gzip y sin gzip, y el tiempo de codificar y calcular sha256.
5. Guardar la toma y su salida esperada como primera toma dorada en `spikes/pc-03-codec/golden/`.
6. Tiempo máximo: 1 día. No necesita cámara.

## Acceptance Criteria

1. **Medición:** Tamaño menor a 1 MB y error máximo menor a 0.0001 en coordenadas de 0 a 1.
   Verify: `node spikes/pc-03-codec/measure.mjs` imprime ambos números; se copian a `pc-03-resultado.md`.
2. **Paridad:** Python decodifica el mismo archivo con la misma salida dentro de 1e-5 (INV-9).
   Verify: `python -I spikes/pc-03-codec/decode.py` sobre la toma dorada.
3. **Decisión:** AD-05 "se sostiene" o se propone otro formato con datos.
   Verify: sección "Decisión" de `docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/pc-03-resultado.md`.
4. **Aprobación:** SD confirma la decisión.
   Verify: comentario de SD en el PR de la prueba.

## References

- parent — docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/epic-pruebas-de-concepto.md
- architecture — docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md, AD-05, "Formato del archivo de toma"
- brief — docs/initiative-beta-lsm/brief-lsm-data-studio/brief-lsm-data-studio.md, "Decisiones de diseño" (S10)

## Notes

- Se puede hacer en la nube, sin la laptop del autor.
