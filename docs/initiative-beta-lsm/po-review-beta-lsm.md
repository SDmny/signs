---
title: "Revisión del Product Owner: PRD v0.2 y arquitectura de la beta"
status: final
date: 2026-12-08
reviewer: Sofia (PO, BMAD Method)
inputs:
  - docs/initiative-beta-lsm/brief-lsm-data-studio/brief-lsm-data-studio.md
  - docs/initiative-beta-lsm/prd-beta-lsm/prd-beta-lsm.md
  - docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md
---

# Revisión del Product Owner: PRD v0.2 y arquitectura de la beta

## Veredicto

El PRD y la arquitectura están listos para construir: las decisiones están tomadas y justificadas, cada historia tiene criterios comprobables y la arquitectura cubre cada requisito con una pieza concreta. Hay tres contradicciones entre documentos que deben resolverse antes de las migraciones de la Historia 1.1, y dos huecos de datos que no bloquean el código pero sí la demo.

## Las tres correcciones que más importan

1. **Cerrar la lista de estados de una toma (H-03).** FR9, la Historia 1.8, la arquitectura y la Fase 1 nombran estados distintos. Es un `enum` en la base: cambiarlo después cuesta una migración. Bloquea la Historia 1.1.
2. **Decidir qué pasa cuando una revisión aprueba y la otra rechaza (H-07).** El PRD dice dos cosas a la vez. Se propone la regla de la Fase 1: va a Arbitraje.
3. **Poner políticas por fila desde la Historia 1.1 (H-04).** Las tablas de Supabase quedan expuestas por su API si no tienen RLS, y la matriz de permisos llega hasta la Historia 1.7. Ya quedó escrito en la Historia 1.1.

## Resultado por dimensión

| Dimensión | Calificación | Comentario |
| --- | --- | --- |
| Lista para decidir | Fuerte | Cada decisión de arquitectura tiene su porqué y su alternativa descartada (AD-01 a AD-10). |
| Sin relleno | Fuerte | Tablas en vez de prosa; sin personas ficticias ni visión genérica. |
| Comprobable | Adecuada | Los criterios de las historias son verificables; faltan rutas de fallo (permiso de cámara negado, subida fallida, hash distinto), que se agregaron en las historias. |
| Alcance honesto | Fuerte | La beta separa con claridad software completo y datos sin validar; `provenance` lo hace cumplir en los datos. |
| Útil para los agentes | Adecuada | Hay términos que cambian entre documentos (estados, `phrase` frente a `entry`, npm frente a pnpm). Ver H-03, H-08 y H-15. |

## Hallazgos

Severidad: **Alta** bloquea una historia; **Media** cambia un criterio o un riesgo; **Baja** es de consistencia.

| ID | Severidad | Dónde | Hallazgo | Propuesta | Estado |
| --- | --- | --- | --- | --- | --- |
| H-01 | Media | Arquitectura, "Riesgos técnicos"; plan comunicado | La arquitectura define PC-01 a PC-04 (Holistic, Web Worker, codec, ONNX). El plan que se te presentó mencionaba "roles con Supabase" entre las cuatro, y no está en la arquitectura. | Se conservan las cuatro de la arquitectura y se agrega **PC-05: roles con Supabase**, antes de la Historia 1.1. | Aplicado en `epic-pruebas-de-concepto` |
| H-02 | Alta (datos) | PRD, S11; Fase 1, S1 | Las 10 frases de la beta y sus señas sueltas no están listadas en ningún documento. No bloquea código, pero sí la Historia 1.11 y el guion del diálogo. | SD fijó el criterio; lista propuesta en [frases-beta.md](frases-beta.md). PC-04 usa las frases 1, 3 y 6. | Propuesta, falta confirmar |
| H-03 | Alta | PRD FR9; Historia 1.8; arquitectura "Funciones de transición"; Fase 1 "Flujo de validación" | FR9 lista Borrador, En revisión, Validado, Rechazado, Publicado, Retirado y `validado_autor`. La Historia 1.8 y la arquitectura usan además **Arbitraje**. La Fase 1 tiene **Control técnico** como paso. Además, "Publicado" no es estado de una toma en la arquitectura, sino pertenencia a una versión (`package_version_samples`). | Estados de la toma: `borrador`, `en_revision`, `arbitraje`, `validado`, `validado_autor`, `rechazado`, `retirado`. "Publicado" se deriva de `package_version_samples`. El control técnico es una validación de `submit_sample`, no un estado. | Aprobado por SD el 2026-12-08 |
| H-04 | Alta | PRD Historias 1.1 y 1.7; NFR6 | Las tablas se crean en la 1.1 y los permisos llegan en la 1.7. En Supabase, una tabla sin RLS se puede leer con la llave pública. | La 1.1 activa RLS en todas las tablas con acceso solo para `admin`; la 1.7 completa la matriz. | Aplicado en las Historias 1.1 y 1.7 |
| H-05 | Media | PRD Historias 1.4 y 1.9; arquitectura `submit_sample` | `submit_sample` exige consentimiento vigente, pero la pantalla de consentimiento llega en la 1.9, después de que el autor ya graba en la 1.4. | La 1.1 siembra el consentimiento del autor; la 1.9 agrega la pantalla para los demás. | Aplicado |
| H-06 | Media | PRD FR12 e Historia 1.6; arquitectura "Pipeline de entrenamiento", paso 1 | El PRD pide descargar NumPy desde el Studio; la arquitectura hace que `ml/` lea el manifiesto y baje las tomas. Generar `.npy` en el navegador no aporta nada. | La exportación NumPy es un comando de `ml/` que verifica cada sha256. | Propuesto en la Historia 1.6 |
| H-07 | Alta | PRD Historia 1.8, criterios 2 y 3; Fase 1 | "Con un rechazo pasa a Rechazado" contradice "si no coinciden va a Arbitraje". | Dos rechazos: Rechazado. Una aprobación y un rechazo: Arbitraje (regla de la Fase 1). | Aprobado por SD el 2026-12-08 |
| H-08 | Baja | README "Empezar"; arquitectura "Estructura del monorepo" | El README dice `npm install` y `npm run dev`; la arquitectura usa pnpm workspaces. | La Historia 1.1 actualiza el README a pnpm. | Anotado en la Historia 1.1 |
| H-09 | Media (contenido) | PRD FR16; Historia 1.9 | El consentimiento en video LSM y el texto en español son contenido que alguien debe producir; no hay historia para eso. | Queda como parte humana de la Historia 1.9 (`hitl`). | Aplicado |
| H-10 | Media | PRD Historia 2.1, criterio 2; arquitectura "JSON Schema" | La evaluación se parte "por sesión de grabación", pero el esquema de toma no tiene un campo de sesión. | Agregar `capture.session_id` al esquema 1.1.0 en la Historia 1.1. | Anotado en las Historias 1.1 y 1.11 |
| H-11 | Baja | PRD FR27 | FR27 junta repetición espaciada, progreso en el dispositivo y la pantalla "Acerca de la beta"; lo citan las Historias 2.5 y 3.3 por razones distintas. | Separar en FR27 (repetición espaciada y progreso) y FR28 (aviso de beta) en la próxima versión del PRD. | Pendiente para el PM |
| H-12 | Baja | PRD Historia 1.1 | BMAD recomienda no tener historias solo de base ("setup") y fundirlas en la primera historia con valor. | Se conserva la 1.1 porque toda la documentación la nombra y deja el despliegue probado; su verificación es de punta a punta (inicio de sesión real en la URL desplegada). | Decisión registrada |
| H-13 | Baja | Fase 1 RF-20; PRD FR14 | La Fase 1 tiene cinco roles con "Institución"; el PRD tiene seis distintos (sin Institución, con Validador sordo y Estudiante). | Manda el PRD; la Fase 1 queda como antecedente. | Sin cambio |
| H-14 | Media | PRD NFR7; arquitectura "Otros riesgos" | Los proyectos gratuitos de Supabase se pausan tras un periodo sin actividad; una demo después de semanas sin uso podría encontrar la base pausada. | PC-05 anota los límites vigentes de la capa gratuita; la lista de verificación de la demo incluye "abrir la app el día anterior". | Anotado en PC-05 |
| H-15 | Baja | Fase 1 "Esquema JSON"; arquitectura "Formato del archivo de toma"; PRD Historia 1.1 | La Historia 1.1 del PRD dice "tipos de la Fase 1", pero la arquitectura cambió el esquema a 1.1.0 (`entry` en vez de `phrase`, estados fuera del archivo). | La Historia 1.1 usa el esquema 1.1.0 de la arquitectura. | Aplicado |
| H-16 | Media | PRD "Criterios de éxito" | Grabar 30 tomas por frase, el vocabulario y la clase "otra cosa" es trabajo de días y no tenía ticket. | Nueva **Historia 1.11: Grabar y publicar el paquete 0.1.0-beta** (`hitl`). | Aplicado |
| H-17 | Baja | PRD "Objetivos de diseño de la interfaz" | No hay especificación de UX (pantallas con estados y flujos); el PRD lista pantallas. | Opcional: una sesión con Sally (UX) antes de la Historia 1.2. No bloquea. | Recomendación |
| H-19 | Alta | [frases-beta.md](frases-beta.md); arquitectura "Reconocimiento y retroalimentación" | Las respuestas a nombre, edad, escala de dolor y medicamentos necesitan reconocer el alfabeto manual y los números en secuencia. La arquitectura solo segmenta señas que vuelven a pose neutra, y varias letras llevan movimiento. | Nueva **PC-06: deletreo y números**. En el simulador, el texto deletreado se muestra sin calificarlo como correcto o incorrecto. | Aplicado en `epic-pruebas-de-concepto` |
| H-20 | Media (datos) | [frases-beta.md](frases-beta.md); Historia 1.11 | Con alfabeto, números y vocabulario, la grabación pasa de unas 300 tomas a unas 2,570. | SD aprobó 20 tomas por letra y número (2026-12-09). Unas 11 horas de grabación; letras y números van en un paquete reutilizable. | Decidido |
| H-18 | Media | PRD Historia 2.4 | Nadie tiene asignado grabar los videos del instructor del diálogo ni escribir el guion. | Queda como `unknown` en la entrada 2.4. | Pregunta abierta |

## Comprobaciones de BMAD sobre el árbol de tickets

Corridas con `tickets.py status` y `tickets.py trace` sobre `docs/initiative-beta-lsm`.

| Comprobación | Resultado |
| --- | --- |
| Cada capacidad de la iniciativa (E01-E04) tiene épica dueña | Sí, sin `uncovered_ids` ni `dangling_covers` |
| Cada requisito de las épicas refinadas está cubierto por una historia | Sí: 29+2 en la Épica 1 y 7 en las pruebas de concepto |
| Cada OKR tiene requisito de medición | Sí en las épicas refinadas; las Épicas 2 y 3 quedan sin refinar a propósito |
| Rutas de `context:` existentes | Sí, `missing_context` vacío |
| Dependencias sin ciclos ni conflictos de orden | Sí, `order_conflict` y `unpinned_after` vacíos |
| Cadena crítica | 1.1 → 1.2 → 1.4 → 1.5 → 1.6 → 1.11 → 2.1 → … → 3.3 |

## División en épicas e historias

| Orden | Épica | Historias | Estado |
| --- | --- | --- | --- |
| 1 | [Pruebas de concepto](tickets/epic-pruebas-de-concepto/epic-pruebas-de-concepto.md) | PC-01 a PC-06 (6 spikes con archivo) | Refinada; spikes en espera de tu aprobación |
| 2 | [Épica 1: LSM Data Studio](tickets/epic-data-studio/epic-data-studio.md) | 1.1 a 1.11 (11 historias con archivo) | Refinada; historias en espera de tu aprobación |
| 3 | [Épica 2: Simulador](tickets/epic-simulador/epic-simulador.md) | 2.1 a 2.6 (entradas) | Sin refinar hasta terminar PC-04 |
| 4 | [Épica 3: Vocabulario](tickets/epic-vocabulario/epic-vocabulario.md) | 3.1 a 3.3 (entradas) | Sin refinar hasta terminar la Épica 2 |

Las Épicas 2 y 3 quedan como entradas porque PC-04 puede cambiar AD-07 y AD-08; escribir sus criterios ahora obligaría a reescribirlos.

Trabajo en paralelo posible: PC-01, PC-03 y PC-05 no dependen entre sí. Dentro de la Épica 1, la 1.7 (roles) puede ir en paralelo a la 1.2 a 1.6 después de la 1.1.

## Qué necesito de ti

1. ~~H-03 y H-07~~: aprobados por SD el 2026-12-08.
2. Confirmar las frases 9 y 10 y las glosas de [frases-beta.md](frases-beta.md) (H-02). Los números y las 20 tomas por letra ya están decididos.
3. Aprobar las historias de la Épica 1 y los spikes; un sí los marca `refined: true`.
