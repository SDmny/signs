---
id: 4
type: story
title: "Grabación guiada y archivo de toma"
parent: epic-data-studio
covers: [E01-REQ-06, E01-REQ-07, E01-REQ-08, E01-REQ-09]
invariants: [INV-2, INV-7, INV-E01-1]
context:
  - docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md
  - docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/tickets/spike-pc-03-codec-de-toma.md
after: [2, 3]
refined: false
hitl: true
risk: high
---

# Grabación guiada y archivo de toma

## Description

El autor graba una frase guiado por el video maestro y obtiene una toma en el formato de la arquitectura, sin subir video. Crea `packages/codec`.

## Requirements

- **E01-REQ-06 — Grabación guiada:** WHEN el autor inicia una toma, el Studio shall mostrar el video maestro, una cuenta regresiva de 3 s y señales de inicio y fin.
- **E01-REQ-07 — Extracción:** WHILE se graba, el Studio shall guardar por cuadro 553 landmarks, 52 _blendshapes_, máscaras de detección y marca de tiempo.
- **E01-REQ-08 — Archivo de toma:** WHEN termina una toma de 5 s, un Web Worker shall producir un `.lsm.json.gz` menor a 1 MB según el esquema 1.1.0, con su sha256.
- **E01-REQ-09 — Calidad:** WHEN termina una toma, el Studio shall mostrar el porcentaje de detección de rostro y de cada mano y los fps reales.
- **Fin de toma:** WHEN pasan 0.5 s en pose neutra o el autor pulsa "Terminar", el Studio shall cerrar la toma.
- **Subida:** WHEN el autor envía la toma, el Studio shall subir solo el archivo a `samples/{signer_id}/{sample_id}.lsm.json.gz` y crear la fila con una llamada RPC.
- **Sin consentimiento:** IF la cuenta no tiene consentimiento vigente, THEN el Studio shall bloquear la grabación (INV-7).
- **Toma larga:** IF la toma pasa de 600 cuadros, THEN el Studio shall detenerla y avisar en texto.

## Invariants & Boundaries

- Binding invariants: `INV-2` (sin video de toma), `INV-7` (consentimiento previo), `INV-E01-1` (toma inmutable).
- Must not change: las reglas de codificación confirmadas por PC-03.
- Fuera de alcance: cola sin conexión (Historia 1.10); recorte (Historia 1.5).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E01-REQ-06 | Pulsar grabar | Video maestro, cuenta 3-2-1, señal de inicio | Playwright |
| E01-REQ-07/08 | Toma de 5 s con video falso | Archivo menor a 1 MB que pasa el validador | Playwright + Vitest |
| E01-REQ-09 | Fin de la toma | Porcentajes y fps en pantalla | Playwright |
| INV-2 | Red durante la grabación | Ninguna petición sube video | Playwright, registro de red |
| INV-7 | Cuenta sin consentimiento | Botón de grabar bloqueado | Playwright |

Verify: El autor graba una toma de 5 s; aparece en Storage un `.lsm.json.gz` menor a 1 MB que pasa el validador del esquema, y no hay ningún video subido.

## References

- parent — docs/initiative-beta-lsm/tickets/epic-data-studio/epic-data-studio.md, Requirements
- architecture — docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md, "Formato del archivo de toma", "Pipeline de captura en el navegador", pasos 6 a 8
- spike — docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/tickets/spike-pc-03-codec-de-toma.md

## Notes

- La persona: el autor graba tomas reales para la prueba manual.
