---
id: 11
type: story
title: "Grabar y publicar el paquete 0.1.0-beta"
parent: epic-data-studio
covers: [E01-REQ-29]
okrs: [OKR-1]
invariants: [INV-4]
context:
  - docs/initiative-beta-lsm/prd-beta-lsm/prd-beta-lsm.md
  - docs/initiative-beta-lsm/frases-beta.md
after: [6, 10]
refined: false
hitl: true
risk: medium
---

# Grabar y publicar el paquete 0.1.0-beta

## Description

El autor graba los datos de la beta y publica el paquete que entrena el modelo de la Épica 2. Es trabajo de datos, no de código; el PRD lo dejaba implícito en los criterios de éxito.

## Requirements

- **Catálogo beta:** WHEN empieza la grabación, el catálogo shall tener las 10 frases, el vocabulario, el alfabeto manual y los dígitos de [frases-beta.md](../../../frases-beta.md), con sus videos maestros.
- **E01-REQ-29 (OKR-1) — Paquete beta:** WHEN se publica `0.1.0-beta`, el manifiesto shall contener al menos 30 tomas `validado_autor` por cada una de las 10 frases.
- **Señas sueltas:** WHEN se publica `0.1.0-beta`, el manifiesto shall contener al menos 30 tomas por cada seña suelta del vocabulario.
- **Deletreo y números:** WHEN se publica el paquete "Deletreo y números", el manifiesto shall contener al menos 20 tomas por letra y por número.
- **Otra cosa:** WHEN se publica `0.1.0-beta`, el paquete shall incluir tomas de movimientos sin significado para la clase "otra cosa".
- **Variación:** WHILE el autor graba, las sesiones shall variar ropa, luz, distancia y velocidad, y cada toma shall registrar su sesión.

## Invariants & Boundaries

- Binding invariants: `INV-4` (`0.1.0-beta` nunca se mezcla con `1.0.0`).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E01-REQ-29 | Manifiesto de `0.1.0-beta` | 30 o más tomas por frase | Script de conteo en `ml/` |
| Señas sueltas | Manifiesto | 30 o más por seña | Script de conteo |
| Deletreo y números | Manifiesto del paquete | 20 o más por letra y número | Script de conteo |
| Variación | Tomas por sesión | Al menos 3 sesiones distintas | Script de conteo |

Verify: El manifiesto de `0.1.0-beta` lista al menos 30 tomas `validado_autor` por frase y el tablero no marca ninguna frase bajo la meta.

## References

- parent — docs/initiative-beta-lsm/tickets/epic-data-studio/epic-data-studio.md, Requirements
- prd — docs/initiative-beta-lsm/prd-beta-lsm/prd-beta-lsm.md, "Suposiciones técnicas" (riesgo de un solo señante) y "Criterios de éxito"
- review — docs/initiative-beta-lsm/po-review-beta-lsm.md, H-02, H-10

## Notes

- Decision: 2026-12-08 — Criterio de las frases fijado por SD; lista propuesta en frases-beta.md, pendiente de confirmar (H-02).
- Decision: 2026-12-09 — SD: 20 tomas por letra y por número. Total estimado: unas 2,570 tomas, unas 11 horas de grabación (H-20).
- Decision: 2026-12-09 — Letras y números van en un paquete propio "Deletreo y números", reutilizable por cualquier frase o diálogo.
- Assumption: Las tomas de "otra cosa" no necesitan 30 por clase; se fijan en la Historia 2.1.
- Assumption: El campo de sesión de grabación se agrega al esquema en la Historia 1.1 para poder partir la evaluación por sesión (Historia 2.1).
