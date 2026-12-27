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
  - docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/pc-01-resultado.md
  - docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/pc-04-resultado.md
after: [2, 3]
refined: false
hitl: true
risk: high
---

# Grabación guiada y archivo de toma

## Description

El autor graba una frase guiado por el video maestro y obtiene una toma en el formato de la arquitectura, sin subir video. Por AD-02 (PC-01), la cámara se graba como video en memoria y los landmarks se extraen después con Holistic y _blendshapes_, pausando el video en cada cuadro; luego el video se descarta. Usa `packages/codec` de la Historia 1.1.

## Requirements

- **E01-REQ-06 — Grabación guiada:** WHEN el autor inicia una toma, el Studio shall mostrar el video maestro, una cuenta regresiva de 3 s y señales de inicio y fin.
- **E01-REQ-07 — Extracción:** WHEN termina la grabación, el Studio shall reproducir el video pausándose en cada cuadro y guardar por cuadro 553 landmarks, 52 _blendshapes_, máscaras de detección y marca de tiempo, sin perder cuadros de la cámara; después shall descartar el video.
- **Extraer mientras se graba:** WHILE se extrae una toma, el Studio shall permitir grabar la siguiente y mostrar el avance de la cola (una toma de 5 s tarda ~30 s en la laptop de la demo).
- **Sesión y calibración:** WHEN el autor abre una sesión de grabación, el Studio shall crear un `session_id`, pedir 2 s de rostro neutral y guardar en cada toma `capture.session_id` y `capture.calibration` (distancia ceja-ojo media), para la regla de cejas de AD-08.
- **E01-REQ-08 — Archivo de toma:** WHEN termina una toma de 5 s, un Web Worker shall producir un `.lsm.json.gz` menor a 1 MB según el esquema 1.1.0, con su sha256.
- **E01-REQ-09 — Calidad:** WHEN termina una toma, el Studio shall mostrar el porcentaje de detección de rostro y de cada mano y los fps reales.
- **Fin de toma:** WHEN pasan 6 s, 0.5 s en pose neutra o el autor pulsa "Terminar", el Studio shall cerrar la toma. Las instrucciones piden empezar y terminar con las manos abajo (en PC-04, 49 de 80 tomas no lo hicieron).
- **Manos abajo:** IF la toma empieza o termina con las manos arriba, THEN el Studio shall avisarlo en el resultado de calidad para repetirla.
- **Borrador local:** WHEN termina la extracción, la toma shall quedar como borrador en IndexedDB del dispositivo, con la fila en `samples` (ruta y sha256) pero sin archivo en Storage (AD-11).
- **Subida:** WHEN el autor envía la toma a revisión o la valida como autor, el Studio shall subir solo el archivo a `samples/{signer_id}/{sample_id}.lsm.json.gz` con `Content-Type: application/gzip` y cambiar el estado con una llamada RPC.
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
| E01-REQ-07/08 | Toma de 5 s con video falso | Archivo menor a 1 MB que pasa el validador, con todos los cuadros del video | Playwright + node:test |
| AD-11 | Toma terminada sin enviar | Está en IndexedDB y no en Storage | Playwright |
| Sesión | Dos tomas en la misma sesión | Mismo `session_id` y `capture.calibration` presente | node:test |
| E01-REQ-09 | Fin de la toma | Porcentajes y fps en pantalla | Playwright |
| INV-2 | Red durante la grabación y la extracción | Ninguna petición sube video; el video no queda en IndexedDB | Playwright, registro de red |
| INV-7 | Cuenta sin consentimiento | Botón de grabar bloqueado | Playwright |

Verify: El autor graba una toma de 5 s y la envía; aparece en Storage un `.lsm.json.gz` menor a 1 MB que pasa el validador del esquema, y no hay ningún video subido.

## References

- parent — docs/initiative-beta-lsm/tickets/epic-data-studio/epic-data-studio.md, Requirements
- architecture — docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md, "Formato del archivo de toma", "Pipeline de captura en el navegador", pasos 6 a 8
- spike — docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/tickets/spike-pc-03-codec-de-toma.md

## Notes

- La persona: el autor graba tomas reales para la prueba manual, con la laptop conectada a la corriente.
- Decision: 2026-12-13 — Se ajusta a AD-02 (grabar video y extraer después, PC-01), AD-11 (borradores en el dispositivo) y AD-08 (sesión y calibración neutral). Peso medido en PC-04: ~290 KB por toma de 5 s a ~20 fps.
- Decision: 2026-12-27 — E01-REQ-07 se cumple decodificando el video cuadro por cuadro en vez de reproducirlo en pausas: en la prueba con cámara simulada, la reproducción perdía hasta la mitad de los cuadros mientras la cámara seguía encendida.
- Decision: 2026-12-27 — La extracción se detiene durante la cuenta regresiva y la grabación, y sigue el resto del tiempo. Descartar un borrador lo deja como `rechazado` en la base y borra su archivo del equipo.
- Hecho: 2026-12-27 — Grabación guiada, extracción con Holistic, archivo 1.1.0, borrador en IndexedDB y envío a Storage. Las letras y los números muestran un aviso: se graban en la Historia 1.12.
- Pendiente: la prueba manual del autor en su laptop (una toma de 5 s y cuánto tarda en extraerse).
