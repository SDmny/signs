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
after: [6, 10, 12]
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
- **Deletreo y números:** WHEN se publica el paquete "Deletreo y números", el manifiesto shall contener al menos 20 repeticiones por cada una de las 27 letras, las 8 letras dobles y los 28 números, grabadas en ráfagas en al menos 2 sesiones, y unas 30 palabras deletreadas con 3 tomas cada una (AD-12, PC-06).
- **Otra cosa:** WHEN se publica `0.1.0-beta`, el paquete shall incluir al menos 60 tomas variadas de "otra cosa": señas que no están en el paquete, gestos, rascarse, acomodarse el pelo o la ropa, y movimientos que tapan la cara (PC-04, hallazgo 10: con 20 tomas el modelo tomó un movimiento cualquiera por FIEBRE con 0.87).
- **Variación:** WHILE el autor graba, las sesiones shall variar ropa, luz, distancia y velocidad, y cada toma shall registrar su sesión y su calibración neutral. Las 30 tomas de cada frase se reparten en al menos 3 sesiones de días distintos, para que la evaluación por sesión diga algo (en PC-04 cada frase tuvo una sola sesión).
- **Corriente:** WHILE el autor graba, la laptop shall estar conectada a la corriente (con batería la detección baja ~30 %, PC-06).

## Invariants & Boundaries

- Binding invariants: `INV-4` (`0.1.0-beta` nunca se mezcla con `1.0.0`).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E01-REQ-29 | Manifiesto de `0.1.0-beta` | 30 o más tomas por frase | Script de conteo en `ml/` |
| Señas sueltas | Manifiesto | 30 o más por seña | Script de conteo |
| Deletreo y números | Manifiesto del paquete | 20 o más por letra y número, 30 palabras × 3 | Script de conteo |
| Otra cosa | Manifiesto | 60 o más tomas, en 3 sesiones o más | Script de conteo |
| Variación | Tomas por sesión | Al menos 3 sesiones distintas por frase | Script de conteo |

Verify: El manifiesto de `0.1.0-beta` lista al menos 30 tomas `validado_autor` por frase y el tablero no marca ninguna frase bajo la meta.

## References

- parent — docs/initiative-beta-lsm/tickets/epic-data-studio/epic-data-studio.md, Requirements
- prd — docs/initiative-beta-lsm/prd-beta-lsm/prd-beta-lsm.md, "Suposiciones técnicas" (riesgo de un solo señante) y "Criterios de éxito"
- review — docs/initiative-beta-lsm/po-review-beta-lsm.md, H-02, H-10

## Notes

- Decision: 2026-12-09 — SD confirmó las 10 frases de frases-beta.md (H-02).
- Decision: 2026-12-09 — SD: 20 tomas por letra y por número. Total: 2,730 tomas, unas 11 horas y media de grabación (H-20).
- Decision: 2026-12-09 — Letras y números van en un paquete propio "Deletreo y números", reutilizable por cualquier frase o diálogo.
- Decision: 2026-12-13 — Con lo aprendido en PC-04 y PC-06: 60 o más tomas de "otra cosa", 3 sesiones por frase, palabras deletreadas además de las ráfagas, y grabar conectado a la corriente. El campo de sesión ya está en el esquema 1.1.0 (Historia 1.1).
- Note: Peso esperado (PC-04 y PC-06): ≈0.65 GB de frases y vocabulario, < 0.01 GB de deletreo; con videos maestros, 0.75 a 0.9 GB de 1 GB (AD-11).
