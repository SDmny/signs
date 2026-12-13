---
id: 12
type: story
title: "Grabación de deletreo y números"
parent: epic-data-studio
covers: [E01-REQ-32, E01-REQ-33]
okrs: [OKR-1]
invariants: [INV-2, INV-E01-1]
context:
  - docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md
  - docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/pc-06-resultado.md
after: [4]
refined: true
hitl: true
risk: medium
---

# Grabación de deletreo y números

## Description

El autor graba las letras, las letras dobles y los números en ráfagas, y además palabras deletreadas completas, solo con la mano dominante, para entrenar el modelo de deletreo de AD-12. Lleva al Studio lo que funcionó en PC-06 (`spikes/pc-06-deletreo/`): las ráfagas que se cortan solas y el guardado solo de la mano. Sin las palabras deletreadas el modelo no aprende las transiciones entre letras, que es donde falló en vivo.

## Requirements

- **E01-REQ-32 — Ráfagas:** WHEN el autor graba una letra o un número, el Studio shall grabar una ráfaga de ~30 s (unas 10 repeticiones bajando la mano) y cortarla sola en repeticiones; cada repetición es una toma `fingerspelling` con extractor `mediapipe-hand-tasks-vision`.
- **E01-REQ-33 — Palabras deletreadas:** WHEN el autor graba una palabra de la lista del paquete, el Studio shall grabar la palabra completa como una toma `fingerspelling` con la palabra esperada en `entry.segments` (una por letra, con su tramo aproximado).
- **Lista de palabras:** El paquete "Deletreo y números" shall traer unas 30 palabras: nombres comunes, palabras con Ñ, J, Z, LL y RR, y palabras con letras parecidas seguidas (N y Ñ, U y R, M y E).
- **Mano dominante:** La toma shall guardar solo la mano dominante de la cuenta y su máscara, sin cuerpo ni rostro (≈5.6 KB por repetición, ≈10 KB por palabra).
- **Mínimo de fps:** IF el detector de manos va por debajo de 15 fps, THEN el Studio shall deshabilitar la grabación de palabras deletreadas y pedir conectar la laptop a la corriente (AD-12).
- **Revisión:** WHEN el autor revisa una ráfaga, el Studio shall mostrar cada repetición cortada para descartar las malas antes de enviarlas.

## Invariants & Boundaries

- Binding invariants: `INV-2` (sin video), `INV-E01-1` (toma inmutable).
- Must not change: los ajustes de corte de PC-06 (ventana 0.45 s, sostener 0.15 s, nada en los primeros 0.2 s tras aparecer la mano, doble = arrastre de más de 0.8 palmas).
- Fuera de alcance: entrenar el modelo de deletreo (Historia 2.1) y verificar en el Simulador (Historia 2.7).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E01-REQ-32 | Ráfaga de 30 s con video falso de 10 repeticiones | 10 tomas cortadas que pasan el validador | Playwright + node:test |
| E01-REQ-33 | Palabra TUNA | Una toma con 4 segmentos T, U, N, A | node:test |
| Mínimo de fps | Detector a 10 fps | Botón de palabras deshabilitado con el aviso | Playwright |
| Peso | 30 palabras × 3 | Menos de 1 MB en total | Script de conteo |

Verify: El autor graba una ráfaga de la letra A y la palabra TUNA; el Studio muestra 10 repeticiones de A y una toma de TUNA con 4 segmentos, todas solo con la mano dominante.

## References

- parent — docs/initiative-beta-lsm/tickets/epic-data-studio/epic-data-studio.md, Requirements
- architecture — docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md, AD-12, "Formato del archivo de toma"
- result — docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/pc-06-resultado.md, "Decisión", puntos 4 a 6
- spike — `spikes/pc-06-deletreo/` (ráfagas, corte, decodificador)

## Notes

- Decision: 2026-12-13 — Nace de PC-06 (PR 9, fusionado por SD el 2026-12-13): grabar palabras deletreadas además de letras sueltas, como hacen los conjuntos de deletreo de la academia y la industria.
- La persona: el autor graba las ráfagas y las palabras en al menos 2 sesiones (Historia 1.11).
