---
id: 3
type: story
title: "Vista de cámara con landmarks y verificación previa"
parent: epic-data-studio
covers: [E01-REQ-04, E01-REQ-05, E01-REQ-28]
invariants: [INV-10]
context:
  - docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md
  - docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/tickets/spike-pc-01-holistic-20-fps.md
  - docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/pc-01-resultado.md
after: [1]
refined: false
hitl: true
risk: medium
---

# Vista de cámara con landmarks y verificación previa

## Description

El autor ve en vivo lo que MediaPipe detecta, con un aviso por cada condición que falla, para grabar solo tomas útiles. Crea `packages/capture`, que reutilizan el Simulador y el Vocabulario. Por AD-02 (PC-01), la vista previa en vivo solo sirve para encuadrar: corre con los modelos separados a ~8-10 fps en la laptop de la demo, y la toma de verdad se extrae después del video (Historia 1.4).

## Requirements

- **E01-REQ-04 — Verificación previa:** WHILE la vista de cámara está abierta, el Studio shall mostrar en verde o rojo encuadre de cabeza a cadera, mano izquierda, mano derecha, rostro y los fps que entrega la cámara, calculados sobre una ventana de 1 s.
- **E01-REQ-05 — Grabar solo en verde:** IF algún indicador está en rojo, THEN el Studio shall deshabilitar el botón de grabar.
- **E01-REQ-28 — Rendimiento:** WHILE la cámara está activa en la laptop de la demo, la cámara shall entregar al menos 20 fps (lo que se graba) y la vista previa al menos 6 fps de detección. Los 20 fps de landmarks se cumplen en la toma extraída (Historia 1.4), no en vivo (PC-01: Holistic en vivo da 8 fps).
- **Dibujo:** WHILE la cámara está activa, un `canvas` shall dibujar pose, manos y rostro sobre el video con un color fijo por capa.
- **Sin permiso:** IF el navegador niega la cámara, THEN el Studio shall explicar en texto cómo darla y no mostrar el botón de grabar.
- **Respaldo de resolución:** IF la cámara no da 1280 × 720, THEN el Studio shall usar 640 × 480 y anotar ancho y alto reales en `capture.device` (la normalización los necesita, PC-04).
- **Batería:** IF la cámara o la detección bajan de su mínimo, THEN el Studio shall sugerir conectar la laptop a la corriente (en PC-06, con batería la detección bajó de 15 a 10 fps).

## Invariants & Boundaries

- Binding invariants: `INV-10` (todo aviso en texto, sin audio).
- Must not change: la detección corre en el hilo principal (PC-02 no se hizo; con la extracción posterior no hace falta).
- Fuera de alcance: grabar y guardar (Historia 1.4).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E01-REQ-04 | Persona encuadrada, buena luz | Los cinco indicadores en verde | Manual con cámara real |
| E01-REQ-05 | Mano derecha fuera de cuadro | Indicador rojo, botón deshabilitado | Playwright con video falso |
| E01-REQ-28 | 60 s en la laptop de la demo, conectada a la corriente | Cámara ≥ 20 fps y vista previa ≥ 6 fps | Manual, contador en pantalla |
| Sin permiso | Permiso de cámara negado | Mensaje en texto, sin botón | Playwright |

Verify: Con una mano fuera de cuadro el indicador de esa mano se pone rojo y el botón de grabar se deshabilita; la cámara entrega 20 fps o más.

## References

- parent — docs/initiative-beta-lsm/tickets/epic-data-studio/epic-data-studio.md, Requirements
- architecture — docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md, "Pipeline de captura en el navegador", pasos 1 a 5
- spike — docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/tickets/spike-pc-01-holistic-20-fps.md
- result — docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/pc-01-resultado.md, "Decisión"

## Notes

- La persona: el autor prueba con su cámara (`pnpm dev` y `pnpm smoke:dev`); la CI usa `--use-file-for-fake-video-capture`.
- Decision: 2026-12-13 — E01-REQ-28 se reescribe por AD-02 (PC-01, aprobada por SD el 2026-12-09): en vivo no se llega a 20 fps en la laptop de la demo; los 20 fps se exigen a la toma extraída.
- Hecho: 2026-12-27 — `packages/capture` y la pantalla de grabar. Además de lo pedido: «Grabar con manos libres» (quien graba solo no puede tener las dos manos en cuadro y pulsar el botón), baja a 640 × 480 si a 1280 × 720 la cámara da menos de 20 fps por 3 s, y el rostro se busca en un recorte de la cabeza (de cabeza a cadera a 720p el detector no lo encontraba). La luz pasa de requisito a consejo.
- Pendiente: la prueba manual de E01-REQ-04 y E01-REQ-28 en la laptop de la demo.
