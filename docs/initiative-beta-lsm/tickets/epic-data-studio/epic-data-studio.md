---
type: epic
title: "LSM Data Studio institucional con roles, consentimiento y doble revisión"
parent: initiative-beta-lsm
covers: [E01]
okrs: [OKR-1, OKR-3, OKR-4]
invariants: [INV-2, INV-3, INV-4, INV-5, INV-6, INV-7, INV-8, INV-9, INV-10, INV-11]
sources:
  - docs/initiative-beta-lsm/prd-beta-lsm/prd-beta-lsm.md
  - docs/initiative-beta-lsm/brief-lsm-data-studio/brief-lsm-data-studio.md
companions:
  - docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md
  - docs/initiative-beta-lsm/po-review-beta-lsm.md
after: [epic-pruebas-de-concepto]
refined: true
risk: high
---

# LSM Data Studio institucional con roles, consentimiento y doble revisión

## Description

El Studio (`/studio`) es donde se capturan, revisan, publican y exportan las tomas. Va primero porque sin datos no hay modelo ni simulador. Las Historias 1.1 a 1.6 dejan el ciclo de captura funcionando para el autor; las 1.7 a 1.10 agregan el flujo institucional; la 1.12 graba deletreo y números; la 1.11 es el trabajo de datos que produce el paquete `0.1.0-beta`. Fuente: [PRD, Épica 1](../../prd-beta-lsm/prd-beta-lsm.md).

## Outcome

El autor graba y publica las 10 frases de la beta con 30 tomas cada una, y con cuentas demo recorre en vivo el flujo completo de invitación, consentimiento, doble revisión, arbitraje, publicación y revocación, con permisos probados para los seis roles.

## OKRs

| ID | Measure | Baseline | Passable | Good | Excellent | How Measured | Owning Stories |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OKR-1 | Tomas `validado_autor` por entrada en `0.1.0-beta` | 0 | 30 por frase, 10 frases | Más su vocabulario | Variación de ropa, luz y distancia | Tablero y manifiesto | 1.11 |
| OKR-3 | Flujo institucional en vivo con cuentas demo | No | Completo una vez | Sin guion | — | Ensayo | 1.7, 1.8, 1.9 |
| OKR-4 | Roles con pruebas de permisos que pasan | 0 de 6 | 6 de 6 | Con intentos prohibidos por función | — | pgTAP en la CI | 1.7 |

## Invariants

- Binding: INV-2 a INV-11 de la [iniciativa](../../initiative-beta-lsm.md).
- **INV-E01-1 — Toma inmutable:** Un archivo de toma shall quedar sin cambios después de enviarse; un recorte crea una toma nueva (arquitectura, "Formato del archivo de toma").
- **INV-E01-2 — Bitácora en la transacción:** Cada función de transición shall escribir en `audit_log` dentro de la misma transacción (arquitectura, "Funciones de transición").

## Requirements

- **E01-REQ-01 — Catálogo:** WHEN el Curador guarda una entrada, el Studio shall guardar glosa, traducción, categoría, paquete y notas críticas (FR1).
- **E01-REQ-02 — Rasgos no manuales:** WHEN el Curador edita una entrada, el Studio shall permitir marcar rasgos no manuales obligatorios de una lista fija, por frase y por segmento (FR2).
- **E01-REQ-03 — Video maestro:** WHEN el Curador sube un video maestro, el Studio shall asociarlo a la variante y mostrarlo en la ficha (FR3).
- **E01-REQ-04 — Verificación previa:** WHILE la vista de cámara está abierta, el Studio shall mostrar en verde o rojo encuadre, cada mano, rostro y fps (FR4).
- **E01-REQ-05 — Grabar solo en verde:** IF algún indicador de la verificación previa está en rojo, THEN el Studio shall deshabilitar el botón de grabar (FR4).
- **E01-REQ-06 — Grabación guiada:** WHEN el autor inicia una toma, el Studio shall mostrar el video maestro, una cuenta regresiva de 3 s y señales de inicio y fin (FR5).
- **E01-REQ-07 — Extracción:** WHEN termina la grabación del video, el Studio shall extraer y guardar por cuadro 553 landmarks, 52 _blendshapes_, máscaras de detección y marca de tiempo, y descartar el video (FR6, AD-02).
- **E01-REQ-08 — Archivo de toma:** WHEN termina una toma de 5 s, el Studio shall producir un `.lsm.json.gz` menor a 1 MB según el esquema 1.1.0 (NFR2, AD-05).
- **E01-REQ-09 — Calidad:** WHEN termina una toma, el Studio shall mostrar el porcentaje de detección de rostro y de cada mano y los fps reales (FR7).
- **E01-REQ-10 — Revisar toma:** WHEN el autor abre una toma, el Studio shall reproducir el esqueleto junto al video maestro y permitir recortar, repetir o descartar (FR8).
- **E01-REQ-11 — Estados:** WHEN una toma cambia de estado, una función SQL shall validar la transición y guardar el cambio en el historial (FR9, AD-03).
- **E01-REQ-12 — Procedencia:** WHEN se crea una toma, el Studio shall asignar `provenance`, región y perfil a partir de la cuenta, sin captura manual (FR10).
- **E01-REQ-13 — Publicación:** WHEN el Curador publica un paquete, `publish_package_version` shall escribir el manifiesto con hashes sha256 y congelar la versión (FR11).
- **E01-REQ-14 — Exportación:** WHEN se pide exportar una versión publicada, el sistema shall entregar JSON por toma y arreglos NumPy con particiones por señante (FR12).
- **E01-REQ-15 — Variantes:** WHEN el Curador agrega una variante regional, el Studio shall ligarla como hermana con su propio video maestro (FR13).
- **E01-REQ-16 — Roles:** WHEN el Administrador invita a una persona, el sistema shall asignarle uno de los seis roles y aplicar su alcance en la base (FR14, NFR6).
- **E01-REQ-17 — Cuentas demo:** WHEN una cuenta tiene `is_demo`, el Studio shall mostrar una marca visible y crear sus tomas como `demo` (S15).
- **E01-REQ-18 — Doble revisión:** WHEN una toma recibe una aprobación de intérprete y una de validador sordo, `review_sample` shall pasarla a Validado (FR15).
- **E01-REQ-19 — Rechazo:** IF ambas revisiones rechazan una toma, THEN `review_sample` shall pasarla a Rechazado con los comentarios (FR15).
- **E01-REQ-20 — Arbitraje:** IF las dos revisiones no coinciden, THEN `review_sample` shall pasar la toma a Arbitraje para que el Curador decida (FR15).
- **E01-REQ-21 — Consentimiento:** WHEN una persona graba por primera vez, el Studio shall pedir el consentimiento por alcances en video LSM y en español (FR16).
- **E01-REQ-22 — Revocación:** WHEN una persona revoca su consentimiento, `revoke_consent` shall pasar sus tomas a Retirado y excluirlas de la siguiente versión (FR16, RF-18).
- **E01-REQ-23 — Bitácora:** WHEN ocurre un cambio de estado, una revocación o una firma de URL de video, el sistema shall registrarlo en `audit_log`, legible solo por `admin` (FR17).
- **E01-REQ-24 — Tablero:** WHEN el Curador abre el tablero, el Studio shall mostrar tomas por frase, región, perfil y estado, y marcar las entradas bajo la meta (FR18).
- **E01-REQ-25 — Sin conexión:** IF la subida de una toma falla por falta de red, THEN el Studio shall guardarla en IndexedDB y reintentar al volver la conexión (FR19).
- **E01-REQ-26 — Señas sueltas:** WHEN el Curador crea una entrada `sign`, el Studio shall permitir enlazarla a los segmentos de una frase (FR20).
- **E01-REQ-27 — Invitación:** WHEN alguien se registra, Supabase Auth shall aceptar solo cuentas invitadas y asignar Administrador a la primera (S13).
- **E01-REQ-28 — Rendimiento:** WHILE la cámara está activa en la laptop de la demo, la cámara shall entregar al menos 20 fps y la toma extraída shall conservar todos sus cuadros (NFR1, AD-02).
- **E01-REQ-29 (OKR-1) — Paquete beta:** WHEN se publica `0.1.0-beta`, el manifiesto shall contener al menos 30 tomas `validado_autor` por cada una de las 10 frases.
- **E01-REQ-30 (OKR-4) — Pruebas de permisos:** WHEN corre la CI, `supabase test db` shall probar los seis roles y cada función de transición con al menos un intento prohibido.
- **E01-REQ-32 — Ráfagas de deletreo:** WHEN el autor graba una letra o un número, el Studio shall grabar una ráfaga y cortarla en repeticiones, guardando solo la mano dominante (AD-12).
- **E01-REQ-33 — Palabras deletreadas:** WHEN el autor graba una palabra de la lista, el Studio shall guardarla completa con sus letras como segmentos (AD-12).
- **E01-REQ-31 (OKR-3) — Flujo demo:** WHEN se ensaya la demo, la semilla de cuentas demo shall permitir recorrer invitación, consentimiento, toma, doble revisión, arbitraje, publicación y revocación.

## Story Coverage Matrix

| Story | Chunky Vertical Slice | Requirements Covered | Binding Invariants | OKRs Moved |
| --- | --- | --- | --- | --- |
| **1.1** | Monorepo pnpm, esquema 1.1.0, tablas con políticas base, inicio de sesión por invitación, app conectada a Supabase, despliegue | E01-REQ-27 | INV-5, INV-9 | — |
| **1.2** | Catálogo y ficha de frase con rasgos no manuales y video maestro | E01-REQ-01, E01-REQ-02, E01-REQ-03 | INV-5, INV-10 | — |
| **1.3** | Vista de cámara con landmarks y verificación previa | E01-REQ-04, E01-REQ-05, E01-REQ-28 | INV-10 | — |
| **1.4** | Grabación guiada y archivo de toma | E01-REQ-06, E01-REQ-07, E01-REQ-08, E01-REQ-09 | INV-2, INV-7, INV-E01-1 | — |
| **1.5** | Revisión de toma y estados | E01-REQ-10, E01-REQ-11, E01-REQ-12 | INV-3, INV-E01-1, INV-E01-2 | — |
| **1.6** | Publicación y exportación de paquetes | E01-REQ-13, E01-REQ-14 | INV-3, INV-4, INV-6, INV-9 | — |
| **1.7** | Roles, cuentas y cuentas demo | E01-REQ-16, E01-REQ-17, E01-REQ-30 | INV-3, INV-5 | OKR-4 |
| **1.8** | Doble revisión con rúbrica y arbitraje | E01-REQ-18, E01-REQ-19, E01-REQ-20 | INV-8, INV-E01-2 | OKR-3 |
| **1.9** | Consentimiento, revocación y bitácora | E01-REQ-21, E01-REQ-22, E01-REQ-23, E01-REQ-31 | INV-6, INV-7, INV-E01-2 | OKR-3 |
| **1.10** | Variantes, señas sueltas, tablero y captura sin conexión | E01-REQ-15, E01-REQ-24, E01-REQ-25, E01-REQ-26 | INV-2 | — |
| **1.12** | Grabación de deletreo y números: ráfagas y palabras deletreadas, solo mano | E01-REQ-32, E01-REQ-33 | INV-2, INV-E01-1 | OKR-1 |
| **1.11** | Grabar y publicar el paquete `0.1.0-beta` (trabajo de datos) | E01-REQ-29 | INV-4 | OKR-1 |

## Done when

- El paquete `0.1.0-beta` está publicado con 30 tomas `validado_autor` por frase (OKR-1) y exportado a `ml/`.
- Con cuentas demo se recorre en vivo invitación, consentimiento, toma, doble revisión, arbitraje, publicación y revocación (OKR-3).
- `supabase test db` pasa para los seis roles y cada función de transición, con intentos prohibidos (OKR-4, INV-5).
- La prueba Playwright con cámara simulada graba, revisa y publica una toma de punta a punta.

## Boundaries

- Non-goal: entrenamiento del modelo y todo lo de `/sim` y `/vocab` (Épicas 2 y 3).
- Non-goal: validación real por intérpretes y personas sordas; el flujo se muestra con tomas `demo`.
- Touch point: `packages/capture`, `packages/codec`, `packages/norm` y `packages/ui` nacen aquí y los reutilizan las Épicas 2 y 3; owner: epic-data-studio.
- Touch point: el script de exportación en `ml/` nace en la Historia 1.6 y lo extiende la Historia 2.1; owner: epic-data-studio.

## References

- prd — docs/initiative-beta-lsm/prd-beta-lsm/prd-beta-lsm.md, "Épica 1: LSM Data Studio", FR1 a FR20, NFR1, NFR2, NFR5, NFR6
- architecture — docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md, "Modelo de datos y permisos", "Formato del archivo de toma", "Pipeline de captura en el navegador"
- brief — docs/initiative-beta-lsm/brief-lsm-data-studio/brief-lsm-data-studio.md, "Flujo de validación con intérpretes del DIF" y "Rúbrica de revisión"
- review — docs/initiative-beta-lsm/po-review-beta-lsm.md

## Notes

- Decision: 2026-12-08 — Se adopta tal cual la división del PRD en diez historias y se agrega la 1.11 (grabar el paquete), que el PRD dejaba implícita en los criterios de éxito.
- Decision: 2026-12-08 — La Historia 1.1 crea las tablas con políticas por fila "solo admin" desde el primer día; la 1.7 completa la matriz de permisos (revisión del PO, H-04).
- Decision: 2026-12-08 — La Historia 1.1 siembra el consentimiento del autor para que pueda grabar desde la 1.4; la 1.9 agrega la pantalla de consentimiento (revisión del PO, H-05).
- Decision: 2026-12-08 — Estados de una toma (SD, H-03): `borrador`, `en_revision`, `arbitraje`, `validado`, `validado_autor`, `rechazado`, `retirado`. "Publicado" se deriva de `package_version_samples`; el control técnico es una validación de `submit_sample`.
- Decision: 2026-12-08 — Arbitraje (SD, H-07): una aprobación y un rechazo van a Arbitraje; dos rechazos, a Rechazado.
- Source conflict (propuesta sin respuesta): FR12 pide exportar a NumPy desde el Studio; la arquitectura hace que `ml/` descargue el manifiesto y las tomas. Propuesta: la exportación NumPy es un comando de `ml/` (revisión del PO, H-06).
- Decision: 2026-12-09 — La laptop de la demo es la de SD: Windows, 8 hilos, 8 GB, Intel UHD integrada (PC-01).
- Decision: 2026-12-13 — Las historias incorporan lo aprendido en PC-01 a PC-06: grabar video y extraer después (1.3, 1.4), borradores en el dispositivo (1.4, 1.5, AD-11), sesión y calibración neutral en cada toma (1.4), esquema 1.1.0 ampliado (1.1), más "otra cosa" y 3 sesiones por frase (1.11), y una historia nueva, la 1.12, para grabar deletreo y números (AD-12). La 1.12 va antes de la 1.11.
