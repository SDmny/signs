---
title: "Frases y vocabulario de la beta"
status: final
date: 2026-12-09
---

# Frases y vocabulario de la beta

Diez preguntas que el personal hace en el día a día o en una cita médica. Criterio de SD: preguntas comunes con respuestas de sentimientos (día a día), síntomas (médico) y datos que obligan a responder con letras y números variados. Es material de prueba, no un paquete validado.

SD confirmó las 10 frases el 2026-12-09. El 2026-12-10 cambió la frase 1 a "¿Cuál es tu nombre?" con la seña CUÁL al final (no QUÉ). También decidió que no se piden datos sensibles como domicilio o teléfono, aunque no se guarden, para que nadie piense que el proyecto recoge su información.

Las glosas son una propuesta de orden (pregunta al final, como en el ejemplo `TÚ DOLOR DÓNDE` de la Fase 1). SD las corrige según como las seña.

## Las 10 frases

| # | Español | Glosa propuesta | Rasgo no manual obligatorio | Tipo de respuesta |
| --- | --- | --- | --- | --- |
| 1 | ¿Cuál es tu nombre? | TU NOMBRE CUÁL | Pregunta qu (cejas fruncidas) | Deletreo |
| 2 | ¿Cuántos años tienes? | TU EDAD CUÁNTOS | Pregunta qu | Número |
| 3 | ¿Cómo te sientes? | TÚ SENTIR CÓMO | Pregunta qu | Sentimiento |
| 4 | ¿Dónde te duele? | TÚ DOLOR DÓNDE | Pregunta qu | Parte del cuerpo |
| 5 | ¿Desde cuándo te sientes así? | TÚ SENTIR ASÍ DESDE-CUÁNDO | Pregunta qu | Número y unidad de tiempo |
| 6 | ¿Tienes fiebre? | TÚ FIEBRE TENER | Pregunta sí/no (cejas arriba) | Sí o no |
| 7 | ¿Tomas algún medicamento? | TÚ MEDICINA TOMAR | Pregunta sí/no | Sí o no, y deletreo del medicamento |
| 8 | ¿Eres alérgico a algo? | TÚ ALERGIA TENER | Pregunta sí/no | Sí o no, y deletreo |
| 9 | Del 1 al 10, ¿cuánto te duele? | DOLOR UNO HASTA DIEZ CUÁNTO | Pregunta qu | Número del 1 al 10 |
| 10 | ¿Qué comiste hoy? | HOY TÚ COMER QUÉ | Pregunta qu | Vocabulario de comida o deletreo |

Reparto: 2 de datos personales no sensibles (1, 2), 1 de sentimientos (3), 6 médicas (4 a 9) y 1 del día a día con interés médico (10). Hay 7 preguntas qu y 3 de sí/no, así que la retroalimentación de cejas (OKR-6) se prueba en los dos sentidos.

## Letras y números: vocabulario reutilizable

El alfabeto manual y los números no pertenecen a una pregunta. Son entradas `sign` de un paquete propio, **"Deletreo y números"**, que cualquier frase o diálogo puede usar. En el guion de un diálogo, una respuesta se declara por tipo (`deletreo`, `numero`, `si_no` o una lista de entradas), no por pregunta. Así, una pregunta nueva que pida un número o un nombre no requiere grabar nada más.

Cómo se señan los números (SD, 2026-12-09):

- Del 1 al 19, cada número tiene su propia seña.
- Desde el 20 hay señas de decenas (20, 30, 40… 90).
- Un número de dos cifras se acepta de dos formas: decena más unidad (TREINTA UNO = 31) o dígitos seguidos (TRES UNO = 31).

El reconocedor convierte cualquiera de las dos formas al mismo número.

Cómo se deletrea (SD, 2026-12-09):

- El alfabeto tiene 27 letras.
- Una letra doble (LL, RR, CC, EE, OO, NN, ZZ como en "pizza", "leer", "acción") se seña con la configuración de la letra arrastrada hacia un lado.

El arrastre se modela como un **modificador "doble"**, no como 27 letras nuevas: el reconocedor identifica la letra por la forma de la mano y detecta aparte el desplazamiento lateral de la muñeca mientras la forma se sostiene. Así funciona con cualquier letra, aunque no se haya grabado doble. Para entrenar y calibrar el detector se graban dobles de las 8 letras que más se duplican en español y en nombres: L, R, C, E, O, N, S y Z.

## Vocabulario y tomas

| Grupo | Entradas | Cuántas | Tomas por entrada | Tomas |
| --- | --- | --- | --- | --- |
| Frases | Las 10 de arriba | 10 | 30 | 300 |
| Sentimientos | BIEN, MAL, CANSADO, TRISTE, CONTENTO, ENOJADO, PREOCUPADO, NERVIOSO | 8 | 30 | 240 |
| Partes del cuerpo | CABEZA, GARGANTA, PECHO, ESTÓMAGO, ESPALDA, BRAZO, PIERNA | 7 | 30 | 210 |
| Síntomas | DOLOR, FIEBRE, TOS, MAREO, VÓMITO | 5 | 30 | 150 |
| Respuestas | SÍ, NO, NO-SABER, NADA | 4 | 30 | 120 |
| Tiempo | HORA, DÍA, SEMANA, MES, AÑO, AYER, HOY | 7 | 30 | 210 |
| Comida | DESAYUNO, COMIDA, CENA, AGUA, PAN, FRUTA | 6 | 30 | 180 |
| Alfabeto manual | Las 27 letras de la LSM, incluidas las de movimiento (J, K, Ñ, Q, X, Z) | 27 | 20 | 540 |
| Letras dobles | LL, RR, CC, EE, OO, NN, SS, ZZ (letra arrastrada a un lado) | 8 | 20 | 160 |
| Números | 0 a 19 y decenas 20 a 90 | 28 | 20 | 560 |
| Otra cosa | Movimientos sin significado | 1 | 60 | 60 |
| **Total** | | **111** | | **2,730** |

**¿Es factible?** Sí. Una toma dura unos 5 s, y con la cuenta regresiva y la revisión son unos 15 s. 2,730 tomas son unas 11 horas y media de grabación, o 12 sesiones de una hora repartidas en varias semanas, cambiando ropa, luz y distancia entre sesiones, que es justo lo que pide el PRD. El código se puede construir en paralelo: la grabación empieza en cuanto la Historia 1.4 graba tomas y la 1.6 publica paquetes. Si hace falta recortar, bajar el vocabulario a 20 tomas ahorra unas 370.

## Escenario del simulador (Historia 2.4)

Primer contacto en urgencias de 4 turnos: frases 1, 2, 4 y 9. El estudiante elige su papel. Como personal hace las cuatro preguntas y el paciente contesta en video (Ana, 34 años, el estómago, 7). Como paciente deletrea su nombre, da su edad, señala dónde le duele y califica el dolor del 1 al 10. El nombre deletreado se muestra como texto y no se califica.

## Tres frases para PC-04

1, 3 y 6: una pregunta qu con respuesta deletreada, una qu con respuesta de vocabulario y una sí/no, para probar las dos expresiones de cejas.

## Pendiente de SD

- Corregir las glosas si tu orden de señas es otro; no bloquea nada hasta grabar los videos maestros.
- Si recuerdas otras letras que se dupliquen seguido, se agregan a "Letras dobles" con 20 tomas cada una.
