---
type: initiative
title: "La beta completa del ecosistema LSM se presenta al DIF como producto terminado"
okrs: [OKR-1, OKR-2, OKR-3, OKR-4, OKR-5, OKR-6, OKR-7]
sources:
  - docs/initiative-beta-lsm/brief-lsm-data-studio/brief-lsm-data-studio.md
  - docs/initiative-beta-lsm/prd-beta-lsm/prd-beta-lsm.md
companions:
  - docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md
  - docs/initiative-beta-lsm/po-review-beta-lsm.md
  - docs/initiative-beta-lsm/frases-beta.md
risk: high
---

# La beta completa del ecosistema LSM se presenta al DIF como producto terminado

## Description

La beta es el producto completo (Data Studio con roles y doble revisión, Simulador de diálogos y modo vocabulario) y solo le faltan datos validados por la comunidad sorda. Sirve para conseguir la colaboración del DIF y de la universidad. Deriva del [PRD v0.2](prd-beta-lsm/prd-beta-lsm.md), del [análisis de la Fase 1](brief-lsm-data-studio/brief-lsm-data-studio.md) y de la [arquitectura](arch-spine-beta-lsm/arch-spine-beta-lsm.md); la [revisión del PO](po-review-beta-lsm.md) registra los ajustes pendientes.

## Outcome

El autor presenta ante el DIF, en una laptop y sin depender de internet, un producto que captura, revisa, publica y evalúa frases de LSM con rasgos no manuales, de modo que al firmarse el acuerdo solo falte cargar datos y cuentas reales.

## OKRs

Tomados de "Criterios de éxito" del PRD. Línea base: 0, no hay código todavía.

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Children |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 | Tomas `validado_autor` por frase y por seña suelta en el paquete `0.1.0-beta` publicado | 0 | 30 por entrada, 10 frases | 30 por entrada, 10 frases y todo su vocabulario | Más de 30 con variación de ropa, luz y distancia | Tablero de cobertura y manifiesto del paquete | epic-data-studio |
| OKR-2 | Intentos en vivo del autor reconocidos correctamente, en frases y en señas sueltas **[S14]** | 0 | 8 de 10 | 9 de 10 | 10 de 10 | Prueba en vivo en la laptop de la demo | epic-simulador, epic-vocabulario |
| OKR-3 | Flujo institucional recorrido en vivo con cuentas demo: invitación, consentimiento, toma, doble revisión, arbitraje, publicación y revocación | No | Completo una vez | Completo sin ayuda del guion | — | Ensayo de la demo | epic-data-studio |
| OKR-4 | Roles cuyas pruebas de permisos pasan | 0 de 6 | 6 de 6 | 6 de 6 con intentos prohibidos por cada función de transición | — | pgTAP en la CI | epic-data-studio |
| OKR-5 | Diálogo completo y mazo de vocabulario sin conexión | No | Ambos funcionan en modo avión | — | — | Prueba manual antes de la demo | epic-simulador, epic-vocabulario |
| OKR-6 | La retroalimentación detecta que se omitió la expresión facial de una pregunta | No | Detecta en la frase de prueba | Detecta en todas las frases con rasgo no manual obligatorio | — | Prueba en vivo | epic-simulador |
| OKR-7 | Personas distintas del autor que probaron la demo | 0 | 1 | 3 | — | Registro del ensayo | epic-simulador |

## Capabilities

| ID | Capability / Workstream | Owning Children | OKRs Moved |
| --- | --- | --- | --- |
| E04 | Pruebas de concepto PC-01 a PC-06: confirmar en el navegador real las decisiones AD-02, AD-04, AD-05, AD-07 y AD-08 y el reconocimiento de deletreo y números antes de la Historia 1.1 | epic-pruebas-de-concepto | OKR-2 |
| E01 | LSM Data Studio institucional: captura, revisión, publicación y exportación de tomas con roles y consentimiento (PRD Épica 1, FR1-FR20) | epic-data-studio | OKR-1, OKR-3, OKR-4 |
| E02 | Simulador de diálogos con reconocimiento y retroalimentación por capa en el dispositivo (PRD Épica 2, FR21-FR24) | epic-simulador | OKR-2, OKR-5, OKR-6, OKR-7 |
| E03 | Modo vocabulario con tarjetas y repetición espaciada (PRD Épica 3, FR25-FR27) | epic-vocabulario | OKR-2, OKR-5 |

## Invariants

- **INV-1 — Datos del estudiante en el dispositivo:** El Simulador y el Vocabulario shall procesar video y landmarks del estudiante solo en el navegador, sin enviarlos a ningún servidor (NFR4).
- **INV-2 — Sin video de práctica:** El Data Studio shall subir solo archivos de landmarks de cada toma; solo el video maestro se sube como video (FR6).
- **INV-3 — Procedencia separada:** IF una toma tiene `provenance` `demo`, THEN las funciones de publicación shall excluirla de todo paquete.
- **INV-4 — Beta aparte:** IF una toma tiene `provenance` `beta`, THEN las funciones de publicación shall excluirla de paquetes `1.0.0` y posteriores.
- **INV-5 — Permisos en la base:** Postgres shall aplicar cada permiso de rol con políticas por fila, y el cliente shall cambiar estados solo mediante funciones SQL (NFR6, AD-03).
- **INV-6 — Paquete inmutable:** Una versión publicada de paquete shall conservar su manifiesto y sus hashes sin cambios; retirar una toma crea otra versión (FR11).
- **INV-7 — Consentimiento previo:** IF quien graba no tiene un consentimiento vigente, THEN el Data Studio shall bloquear la grabación y el envío de tomas (FR16).
- **INV-8 — Nadie revisa lo propio:** IF un revisor intenta revisar una toma propia, THEN `review_sample` shall rechazar la revisión (FR15).
- **INV-9 — Normalización idéntica:** La normalización en TypeScript y en Python shall producir la misma salida sobre `fixtures/golden/` con tolerancia 1e-5 (AD-06).
- **INV-10 — Sin audio:** Toda instrucción de la interfaz shall presentarse en texto o video, nunca solo en audio (NFR5).
- **INV-11 — Beta visible:** Cada pantalla del Studio, Simulador y Vocabulario shall mostrar la etiqueta "Beta, señas no validadas por la comunidad" (FR27).

## Done when

- Los siete criterios de éxito del PRD se cumplen en la laptop de la demo (OKR-1 a OKR-7 en su banda Passable).
- `tickets.py status docs/initiative-beta-lsm` muestra las cuatro épicas en `done`, con su retrospectiva.
- Las pruebas de la CI (Vitest, pytest, contrato TS-Python, pgTAP y Playwright con cámara simulada) pasan en `develop` (INV-5, INV-9).
- La pantalla "Acerca de la beta" muestra `trained_on` con datos reales del modelo publicado (INV-11).

## Boundaries

- Non-goal: datos validados por intérpretes o personas sordas; el paquete `1.0.0` empieza desde cero después del acuerdo con el DIF.
- Non-goal: regiones reales (Michoacán, Centro); la beta usa solo `MX-BETA`.
- Non-goal: FastAPI; solo se agrega si aparece una validación en Python que no quepa en funciones SQL.
- Non-goal: registro abierto de cuentas; todo es por invitación **[S13]**.
- Touch point: Supabase (Auth, Postgres, Storage) en capa gratuita — se configura, no se construye; owner: epic-data-studio.
- Touch point: hosting de la app (Vercel o similar) en capa gratuita **[S12]**; owner: epic-data-studio.
- Touch point: `@mediapipe/tasks-vision` y `holistic_landmarker.task` con versión fijada; owner: epic-pruebas-de-concepto.

## References

- brief — docs/initiative-beta-lsm/brief-lsm-data-studio/brief-lsm-data-studio.md, secciones "Alcance de la versión beta" y "Esquema JSON"
- prd — docs/initiative-beta-lsm/prd-beta-lsm/prd-beta-lsm.md, secciones "Requisitos", "Épica 1" a "Épica 3" y "Criterios de éxito"
- architecture — docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md, AD-01 a AD-10 y "Riesgos técnicos"
- review — docs/initiative-beta-lsm/po-review-beta-lsm.md

## Notes

- Decision: 2026-12-07 — La beta es el producto completo; lo único que falta son datos validados (PRD v0.2).
- Decision: 2026-12-08 — Las épicas y las historias adoptan tal cual el mapa del PRD (Épicas 1-3, Historias 1.1 a 3.3) y conservan su numeración; las pruebas de concepto forman una épica aparte que va primero en el orden de construcción. Ver la revisión del PO.
- Decision: 2026-12-08 — Se agrega PC-05 (roles con Supabase) a las cuatro pruebas de la arquitectura, porque el plan comunicado al autor la incluía y la Historia 1.1 ya crea tablas con políticas por fila.
- Decision: 2026-12-08 — SD aprueba los estados de toma de H-03 y la regla de arbitraje de H-07; se ajustarán si hace falta.
- Decision: 2026-12-08 — SD fija el criterio de las 10 frases: preguntas del día a día y de cita médica con respuestas de sentimientos, síntomas y datos personales que usen letras y números variados. Propuesta en [frases-beta.md](frases-beta.md), pendiente de confirmar.
- Decision: 2026-12-09 — SD confirma las 10 frases y el alfabeto de 27 letras; las letras dobles se señan arrastrando la letra y se modelan como modificador "doble".
- Decision: 2026-12-09 — SD: sin preguntas de datos sensibles (domicilio, teléfono); 20 tomas por letra y número; letras y números son un paquete reutilizable "Deletreo y números"; los números de dos cifras se aceptan como decena más unidad o dígitos seguidos.
- Decision: 2026-12-08 — Se agrega PC-06 (deletreo y números) porque las respuestas abiertas necesitan reconocer el alfabeto manual y los números (H-19).
- Open question: ¿Cuál es el guion del escenario de urgencias de 3 a 4 turnos (Historia 2.4)? Dueño: SD.
- Parked: Preguntas abiertas de la Fase 1 sobre el DIF (responsable legal, intérpretes, asociación, regiones, glosas, licencia, CICESE) hasta que haya acuerdo con el DIF.
