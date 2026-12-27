---
id: 2
type: story
title: "Catálogo y ficha de frase"
parent: epic-data-studio
covers: [E01-REQ-01, E01-REQ-02, E01-REQ-03]
invariants: [INV-5, INV-10]
context:
  - docs/initiative-beta-lsm/prd-beta-lsm/prd-beta-lsm.md
  - docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md
after: [1]
refined: true
hitl: false
risk: low
---

# Catálogo y ficha de frase

## Description

El autor registra cada frase con su información lingüística, para que cada toma tenga contexto y la retroalimentación sepa qué rasgos no manuales exigir.

## Requirements

- **E01-REQ-01 — Catálogo:** WHEN el Curador guarda una entrada, el Studio shall guardar glosa, traducción, categoría, paquete y notas críticas.
- **E01-REQ-02 — Rasgos no manuales:** WHEN el Curador edita una entrada, el Studio shall permitir marcar rasgos no manuales obligatorios de una lista fija, por frase y por segmento.
- **E01-REQ-03 — Video maestro:** WHEN el Curador sube un video maestro, el Studio shall guardarlo en el bucket privado `reference/` y mostrarlo en la ficha.
- **Lista del catálogo:** WHEN el Curador abre el catálogo, el Studio shall listar cada entrada con su estado y su número de tomas.
- **Glosa vacía:** IF la glosa o la traducción están vacías, THEN el Studio shall impedir guardar y señalar el campo.
- **Video inválido:** IF el archivo no es video o pasa de 50 MB, THEN el Studio shall rechazarlo con un mensaje en texto.

## Invariants & Boundaries

- Binding invariants: `INV-5` (solo `admin` y `curator` editan el catálogo), `INV-10` (sin audio: los videos maestros llevan subtítulos o ninguno depende del audio).
- Fuera de alcance: variantes regionales y señas sueltas (Historia 1.10).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E01-REQ-01 | Frase completa | Aparece en el catálogo con 0 tomas | Playwright |
| E01-REQ-02 | Marcar "pregunta sí/no" en la frase | Se guarda en `entries.non_manual` | node:test + pgTAP |
| E01-REQ-03 | Subir MP4 de 10 MB | La ficha reproduce el video | Playwright |
| Glosa vacía | Guardar sin glosa | No se guarda, campo señalado | Playwright |
| INV-5 | `contributor` intenta crear entrada | Error de política | pgTAP |

Verify: El autor crea una frase con glosa, rasgo "pregunta sí/no" y video maestro, y la ve en el catálogo con 0 tomas.

## References

- parent — docs/initiative-beta-lsm/tickets/epic-data-studio/epic-data-studio.md, Requirements
- prd — docs/initiative-beta-lsm/prd-beta-lsm/prd-beta-lsm.md, "Historia 1.2", pantallas "Catálogo" y "Ficha de frase o seña"
- architecture — docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md, tablas `entries`, `variants`, `packages`

## Notes

- Decision: 2026-12-27 — El catálogo aprobado (10 frases, vocabulario, letras y números) se carga con la migración, para que la base de la beta no empiece vacía.
- Decision: 2026-12-27 — Leen el catálogo los roles que graban o lo editan; el Estudiante recibirá las frases desde los paquetes publicados (Historia 1.6). Las cuentas `is_demo` lo leen y no lo cambian (AD-04).
- Decision: 2026-12-27 — "Por segmento" significa por seña de la glosa: `{"type", "scope": "segment", "segment": posición, "gloss"}` en `entries.non_manual`.
- Decision: 2026-12-27 — El estado de una entrada se calcula: Falta video maestro, Lista para grabar, Grabando, Completa. No se guarda.

- Assumption: El límite de 50 MB por video maestro cabe en la capa gratuita de Storage; se ajusta si PC-05 dice otra cosa.
- Assumption: La lista fija de rasgos no manuales es la de la Fase 1 (pregunta qu, pregunta sí/no, negación, intensidad, inclinación de cabeza o torso, mirada, gestos de boca).
