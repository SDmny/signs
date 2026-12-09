---
id: 6
type: spike
title: "PC-06: El alfabeto manual y los números se reconocen en secuencia en el navegador"
parent: epic-pruebas-de-concepto
covers: [PC-REQ-08]
context:
  - docs/initiative-beta-lsm/frases-beta.md
  - docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md
after: [1, 3]
refined: false
hitl: true
risk: high
---

# PC-06: El alfabeto manual y los números se reconocen en secuencia en el navegador

## Description

Las frases de la beta piden nombre, edad, escala de dolor y medicamentos, así que el estudiante responde deletreando y con números. La arquitectura solo segmenta señas que vuelven a pose neutra; el deletreo encadena letras sin volver a ella, y varias letras (J, K, Ñ, Q, X, Z) llevan movimiento. Esperan esta prueba: las Historias 1.11, 2.2 y 2.4.

## Approach

1. El autor graba cada letra del alfabeto manual y los números 0 a 19 y las decenas 20 a 90, 20 tomas cada uno, con la página de PC-01 y el codec de PC-03.
2. Entrenar un clasificador pequeño solo con la mano dominante en marco local (63 valores por cuadro) sobre ventanas cortas.
3. Segmentar en vivo por pausa: una letra se acepta cuando la mano se sostiene 0.3 s; las letras con movimiento usan una ventana de 0.6 s.
4. Mostrar el texto reconocido en pantalla mientras el autor deletrea.
5. Detectar el modificador "doble": desplazamiento lateral de la muñeca mientras se sostiene la forma de la letra; probarlo con las 8 letras dobles grabadas (LL, RR, CC, EE, OO, NN, SS, ZZ) y con una letra doble no grabada.
6. Convertir una secuencia de números a su valor con las dos formas que usa SD: decena más unidad (TREINTA UNO) y dígitos seguidos (TRES UNO); ambas dan 31.
7. Medir exactitud por letra y por palabra completa, y latencia por letra.
8. Tiempo máximo: 3 días, de los que 1 es grabación.

## Acceptance Criteria

1. **Reconocimiento:** El autor deletrea su nombre y seña una edad de dos cifras en sus dos formas; la página muestra el texto y el número correctos en 8 de 10 intentos.
   Verify: tabla en `pc-06-resultado.md`, sección "Mediciones", con exactitud por letra.
2. **Letras con movimiento y dobles:** La nota dice qué letras se confunden, si las de movimiento necesitan otro modelo, y si el detector de "doble" acierta con una letra doble que no se grabó (por ejemplo MM).
   Verify: matriz de confusión en la nota.
3. **Decisión:** Cómo entra el deletreo a la arquitectura: un tercer modelo, o letras dentro del modelo de señas sueltas, y qué segmentación usa.
   Verify: sección "Decisión" de `docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/pc-06-resultado.md`.
4. **Aprobación:** SD confirma la decisión.
   Verify: comentario de SD en el PR de la prueba.

## References

- parent — docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/epic-pruebas-de-concepto.md
- frases — docs/initiative-beta-lsm/frases-beta.md
- architecture — docs/initiative-beta-lsm/arch-spine-beta-lsm/arch-spine-beta-lsm.md, "Reconocimiento y retroalimentación"
- review — docs/initiative-beta-lsm/po-review-beta-lsm.md, H-19

## Notes

- Decision: 2026-12-08 — Prueba agregada tras el criterio de frases de SD (respuestas con letras y números variados).
- Decision: 2026-12-09 — SD: 27 letras; una letra doble se seña arrastrando la letra a un lado. Se modela como modificador "doble" sobre cualquier letra, entrenado con 8 letras dobles grabadas.
- Decision: 2026-12-09 — Letras y números son entradas `sign` de un paquete propio "Deletreo y números"; un diálogo declara la respuesta por tipo (`deletreo`, `numero`), así que cualquier pregunta nueva los reutiliza.
- Decision: 2026-12-09 — Prototipo en `spikes/pc-06-deletreo/`: en lugar de la página de PC-01 y tomas Holistic, una página propia con HandLandmarker que graba ráfagas (10 repeticiones por grabación, 2 rondas = 20 tomas) y guarda solo la mano; se entrena en el navegador. Resultado en `pc-06-resultado.md`.
- Assumption: En el simulador, una respuesta deletreada se muestra como texto reconocido y no se califica como correcta o incorrecta, porque cada estudiante tiene su propio nombre.
