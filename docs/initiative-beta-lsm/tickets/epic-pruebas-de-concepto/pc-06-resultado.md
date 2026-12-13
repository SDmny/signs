# PC-06 · Resultado: deletreo y números en el navegador

Estado: **decisión propuesta** (2026-12-13; rondas 1 y 2 de SD grabadas e intentos en vivo hechos; falta la aprobación de SD). Prototipo en [`spikes/pc-06-deletreo/`](../../../../spikes/pc-06-deletreo/). Falta que SD grabe las ráfagas y haga los intentos en vivo; las secciones "Mediciones" y "Decisión" se llenan con su reporte.

## Qué se construyó

- Página (Vite + TS, `@mediapipe/tasks-vision` 1.3.0, `hand_landmarker.task` float16/1, sha256 `fbc2a300…07cde1`, 7.8 MB) que:
  1. Graba **ráfagas** de ~30 s por letra o número (unas 10 repeticiones bajando la mano entre una y otra) y las corta solas. Dos modos: analizar en vivo, o grabar video y extraer después (AD-02).
  2. Entrena en el navegador un perceptrón 390 → 64 → 56 (27 letras, 28 números, "nada") sobre ventanas de 0.6 s de la mano dominante, con la ronda 1, y mide con la ronda 2.
  3. Deletrea en vivo con un decodificador "por sostener" (0.3 s), modificador doble por arrastre lateral, y números en sus dos formas.
  4. Reporte en Markdown con matriz de confusión, exactitud de punta a punta, umbral de doble sugerido e intentos en vivo; exportación `.pc06.json.gz` para reanalizar con `npm run analyze`.
- Cambio respecto al ticket: no se usa la página de PC-01 ni el `.lsm.json.gz` de Holistic. El deletreo solo necesita la mano dominante, y grabar letras sueltas de 5 s con Holistic serían 1,260 sesiones de grabación. Las ráfagas guardan solo la mano (int16 con las funciones del codec de PC-03).

## Comprobado en la CI y en el contenedor (datos inventados, sin persona)

- 44 pruebas de unidad (`node --test`); cobertura de líneas de la lógica de PC-06 entre 98.7 % y 100 % por archivo.
- Con manos inventadas (cada clase una forma al azar, letras con trazo, dobles arrastradas): 100 % por repetición, palabra "SALLZMMA" decodificada sin bajar la mano (incluye **MM**, una doble nunca grabada) y 31 en las dos formas. Esto solo prueba que el código funciona; no dice nada de la LSM real.
- Hallazgo ya visible con datos inventados: una **doble de letra con movimiento** (ZZ) no se detecta si el arrastre empieza justo al terminar el trazo, porque el ancla del arrastre exige que la mano esté quieta. En las instrucciones se pide una pausa breve antes de arrastrar.
- Prueba de humo en Chromium con cámara simulada: el detector de manos carga con CPU, una ráfaga de 20 s se graba en vivo (14.6 fps sin GPU) y con video (extracción 68 s), se entrena con datos importados y la exportación se vuelve a leer.

## Almacenamiento (pregunta de SD, 2026-12-09)

- Los videos nunca se suben: viven en memoria mientras se extraen los landmarks y se descartan (AD-02).
- Una repetición de letra o número guardada solo con la mano pesa **~5.6 KB** (1.7 s), contra ~155 KB si fuera una toma de Holistic de la misma duración y ~460 KB con 5 s (PC-03).
- Cuenta de la beta: 1,470 tomas de frases y vocabulario con Holistic (≈ 670 MB) + 1,260 de letras y números solo con la mano (≈ 7 MB) ≈ **0.68 GB**, dentro de 1 GB gratis de Supabase Storage. Si las letras se guardaran como tomas Holistic de 5 s serían ≈ 1.25 GB.

## Mediciones

### Ronda 1 de SD (2026-12-09)

Laptop de SD, Chrome, Intel UHD (Direct3D11), detector de manos con GPU: **14 a 17 fps en vivo**, clasificador **0.13 ms** por cuadro. 867 repeticiones grabadas en vivo (~15 fps): 358 de letras, 93 de dobles, 416 de números; una repetición dura 1.2 s de mediana (0.75 a 1.65 s). Sin ronda 2: se evalúa con 1 de cada 4 repeticiones (optimista).

| Medida | Ajustes iniciales | Ajustes tras la ronda 1 |
|---|---|---|
| Por repetición, letras | 93 % | 92 % |
| Por repetición, números | 96 % | 97 % |
| Punta a punta, letras sueltas | 76 % (61 de 80) | 86 % (69 de 80) |
| Punta a punta, dobles | 37 % (7 de 19) | 58 % (11 de 19) |
| Punta a punta, números | 70 % (65 de 93) | 87 % (81 de 93) |
| Palabras armadas con repeticiones de prueba (60 nombres) | 0 de 60 | 39 de 60 (65 %), 92 % de las letras |
| Intentos en vivo "HOLA" (4), decodificados de nuevo | 2 de 4 en vivo | 2 de 4 |

Confusiones (ajustes nuevos): D → C, H → R, I → Y, K → G/R, M → E, Ñ → N, U → R; en números 10 → 18, 17 → 18, 19 → 10, 50 → 14/90. Son pares de configuraciones parecidas (dedos extendidos, M y E cerradas, Ñ = N con movimiento).

Qué falló con los ajustes iniciales y qué se cambió (`spikes/pc-06-deletreo/src/decoder.ts`, `window.ts`, `dataset.ts`):

1. **Letras que nunca se aceptaban.** SD sostiene ~0.5 s; con ventana de 0.6 s y 0.3 s de sostener, la letra no alcanzaba a ganar. Ahora: ventana de **0.45 s** (4 instantes), sostener **0.15 s** con 50 % de probabilidad. Con 0.6 s las palabras armadas daban 23 de 60; con 0.3 s la Ñ perdía su movimiento.
2. **La clase "nada" se comía letras.** SD forma la letra mientras sube la mano, así que las ventanas de borde etiquetadas "nada" tenían la forma de la letra (la H de HOLA salía como "nada" con 90 %). Ahora un borde solo es "nada" si la forma ya cambió (> 0.4 palmas), y la probabilidad de "nada" se multiplica por 0.3 al decidir.
3. **Letras falsas al subir la mano** (7 antes de 12, 8 antes de 13): nada se acepta en los primeros **0.2 s** después de que aparece la mano.
4. **Dobles.** El arrastre de SD mide 1.2 a 2.4 palmas y una letra sencilla se mueve hasta 0.55 (p95): umbral de **0.8** palmas. El ancla del arrastre ahora es el último punto quieto con la misma forma en el último segundo (antes, si la letra se aceptaba ya arrastrando, el arrastre no contaba), y en J, Z... espera a que termine el trazo.

### Ronda 2 de SD (2026-12-12): otra sesión

1,012 repeticiones nuevas. Cambió la forma de señar: repeticiones más cortas (0.9 s de mediana contra 1.2 s), mano más cerca de la cámara (palma 0.16 contra 0.12 del alto de imagen) y el detector a **10 a 11 fps** (contra 15). Es justo lo que mide una segunda sesión: si el modelo generaliza.

Entrenando con una ronda y evaluando con la otra (lo honesto):

| Medida | Ronda 1 → 2, ajustes del día 9 (reporte de SD) | Ronda 1 → 2, ajustes nuevos | Ronda 2 → 1, ajustes nuevos |
|---|---|---|---|
| Por repetición, letras | 75 % | 82 % | 89 % |
| Por repetición, números | 76 % | 73 % | 88 % |
| Punta a punta, letras | 65 % | 75 % | 70 % |
| Punta a punta, dobles | 28 % | 49 % | 68 % |
| Punta a punta, números | 62 % | 59 % | 72 % |
| Palabras armadas | 0 de 60 (39 % de letras) | 0 de 60 (46 %) | 11 de 60 (74 %) |

Confusiones de la ronda 2 (ajustes del día 9): U → R (8), S → A (7), I → Y (6), N ↔ Ñ (11), O → F (6), V → U (6), Z → R/U (11); números 8 → 13 (10), 12 → 13 (8), 20 → 70 (7), 17 ↔ 18 (9). Son pares de forma parecida; las de movimiento (Ñ, Z, 10, 12) además dependen de la velocidad.

Cambios tras la ronda 2:

1. **Aumento de datos con giros** de ±0.15 rad (≈ 9°) alrededor de la muñeca: letras por repetición 75 % → 82-84 %. La inclinación de la mano cambia de una sesión a otra y la forma normalizada no la corrige (a propósito: en LSM la orientación distingue letras).
2. **Doble con seña rápida:** a 10 fps el arrastre cabe en 1 o 2 cuadros y la letra se aceptaba ya arrastrada, sin ancla. Ahora el ancla puede ser el primer cuadro reciente con la misma forma, y el arrastre se mide en el momento de aceptar: dobles 28 % → 49-68 %.
3. Probabilidad de "nada" × 0.1 al decidir (antes 0.3); 25 épocas (antes 40) para que entrenar con giros no tarde el triple.

Lo que no se resolvió: las palabras armadas con la ronda 2 casi no salen, porque cada letra queda con 0.3 s y 3 cuadros a 10 fps. Si la persona deletrea así de rápido, el decodificador necesita más cuadros por segundo o letras sostenidas un poco más. Esto se decide con los intentos en vivo.

### Intentos en vivo de SD (2026-12-13)

Modelo entrenado con las dos rondas. Chrome, detector de manos con CPU. Durante los intentos el detector dio **8 a 13 fps** (los 4 intentos de HOLA del día 9 iban a 15-17 fps).

| Esperado | Intentos | Exactos | Verificados (sección siguiente) | Qué escribió |
|---|---|---|---|---|
| MARIPOSA | 4 | 0 | 1 | ARIPCSA, MARIPOTSA ✓, MARIJ, MARIPCSA (O parece C) |
| MANO | 2 | 0 | 0 | ÑMAVUO, MAÑDCO (N parece Ñ) |
| DIA | 1 | 1 | 1 | DIA ✓ |
| TUNA | 8 | 1 | 6 | TUNÑA ✓, TUNÑ ✓, TUÑA ✓, UÑ, TUAÑNA, TUQNA ✓, TUMNA ✓, TUNA ✓ |
| 31 | 3 | 2 | 2 | 80 80 0, 3 1 ✓, 30 1 ✓ |

Deletreo libre: **2 de 15** palabras exactas, lejos de la meta de 8 de 10. Los números salieron 2 de 3, en sus dos formas. Los errores tienen un patrón claro:

- **Letras de más en las transiciones.** Al pasar de una letra a otra la mano se mueve, y el modelo (que solo vio letras sueltas) lo lee como una letra con movimiento: de N a A sale Ñ (TUNÑA, MAÑDCO), de O a S sale una T, de una forma a otra pasa por C (MARIPCSA).
- **Letras que se pierden** cuando duran 2 o 3 cuadros (a 10 fps).
- 8 de 15 quedan a una letra de lo esperado.

### Verificar contra la respuesta esperada

En el simulador siempre se sabe qué se debía señar. En vez de transcribir libre y comparar el texto, la página ahora **alinea la respuesta esperada con las probabilidades de cada cuadro** (alineación forzada, como en las apps que califican la pronunciación) y califica cada letra en su tramo: bien si es la más probable del tramo o pasa de 30 %; si no, dice qué parece ("N parece Ñ"). Las dobles además deben arrastrarse; los números prueban sus dos formas (`spikes/pc-06-deletreo/src/verify.ts`, columna "Verificación" del reporte).

Con las palabras armadas de la ronda 2 (modelo de la ronda 1, lo más difícil):

| Medida | Transcribir libre | Verificar contra lo esperado |
|---|---|---|
| Palabras con todas las letras bien | 1 de 60 (2 %) | 20 de 60 (33 %) |
| Letras bien | 48 % | 79 % |
| Letra equivocada dada por buena (se esperaba otra letra al azar) | – | 2 de 60 (3 %) |
| Letra equivocada pero parecida (N por Ñ, U por Z) dada por buena | – | ~25 % |

Con el modelo de la ronda 2 y las palabras de la ronda 1: 72 % de palabras y 94 % de letras. Los 4 intentos de HOLA del día 9: 2 de 4 exactos, 2 de 4 verificados (en los otros, la H se seña mientras sube la mano).

**Con los intentos en vivo del 13** (export de SD, mismo modelo de las dos rondas): deletreo **8 de 15 verificados** contra 2 de 15 exactos; números 2 de 3 en los dos casos. Lo que todavía no pasa: letras que no se vieron porque el intento se cortó o la mano iba subiendo (MARIJ, UÑ), O → C y N → Ñ/A. Límite conocido: la verificación no castiga letras de más (TUNÑA cuenta como TUNA). Eso es lo que queremos mientras las letras de más vengan de las transiciones, pero no detecta a alguien que de verdad señe una letra extra; el modelo entrenado con palabras deletreadas (punto 4) debe quitar esas letras falsas y entonces sí se pueden castigar.

## Decisión (propuesta, 2026-12-13)

1. **Un tercer modelo, pequeño, solo de la mano dominante**, separado del modelo de señas sueltas (GRU de 381 rasgos de PC-04). Razones: otra segmentación, otra entrada (63 valores por cuadro, sin rostro ni cuerpo) y otro ritmo (letras de 0.3 a 0.6 s). Corre sobre el `HandLandmarker` que el Simulador ya usa en el modo "separados" (AD-02); el clasificador tarda 0.05 ms por cuadro en la laptop de SD.
2. **Un solo modelo para letras y números, con máscara por tipo de respuesta** (`deletreo` o `numero`), para no confundir la O con el 0 ni la V con el 2.
3. **El Simulador verifica contra la respuesta esperada, letra por letra; no transcribe libre.** El feedback es "3 de 4 letras: la N parece Ñ". La transcripción libre del decodificador se queda solo como texto en pantalla mientras se seña. Esto cambia la meta de la historia: en vez de "8 de 10 palabras exactas", "8 de 10 palabras verificadas" (hoy 8 de 15) y menos de 5 % de letras equivocadas dadas por buenas.
4. **Studio: además de letras sueltas, grabar palabras deletreadas.** Las letras sueltas no enseñan las transiciones, que es donde están los errores en vivo. Los sistemas de deletreo de la industria y la academia (por ejemplo ChicagoFSWild o el concurso de deletreo de Google en Kaggle, 2023) se entrenan con palabras completas. Propuesta: unas 30 palabras o nombres × 3 tomas, solo mano (~10 KB cada una, < 1 MB en total). Siguen las ráfagas de letras sueltas para tener todas las clases.
5. **Mínimo de 15 fps para deletrear.** A 10 fps una letra rápida tiene 2 o 3 cuadros. Con batería la laptop de SD baja a 10 fps; el Simulador debe avisar si el detector va por debajo de 15 fps y pedir deletrear más despacio.
6. **Segmentación y doble** como quedaron tras la ronda 2: ventana de 0.45 s, sostener 0.15 s, nada en los primeros 0.2 s tras aparecer la mano; doble = arrastre lateral de más de 0.8 palmas.

## Aprobación

_Pendiente: comentario de SD en el PR._
