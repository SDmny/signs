---
template: prd
status: final
title: "Fase 2 PM: PRD del ecosistema LSM (beta) v0.2"
date: 2026-12-07
author: SD
original: https://claude.ai/artifact/GLj9TF92ADeXCGZEGFmcej
---

# Fase 2 PM: PRD del ecosistema LSM (beta)

> Copia en Markdown del documento original ([Claude Doc](https://claude.ai/artifact/GLj9TF92ADeXCGZEGFmcej), 2026-12-07), convertida el 2026-12-08 para que los agentes de BMAD la lean. Desde ahora esta copia en el repositorio es la versión de referencia: los cambios se hacen aquí, por PR.

## Objetivos y contexto

La beta es el producto completo, Data Studio con roles y doble revisión, Simulador de diálogos y modo vocabulario, con una sola diferencia frente a la versión final: los datos aún no están validados por la comunidad. Debe poder presentarse ante el DIF y la universidad como un producto terminado que solo espera sus datos y su validación.

### Objetivos

- Demostrar captura de landmarks (manos, cuerpo y rostro) en el navegador para las frases del paquete "Urgencias y Primer Contacto".
- Demostrar el flujo institucional completo: roles, consentimiento, doble revisión, publicación de paquetes versionados y bitácora.
- Demostrar un diálogo simulado donde la app reconoce la respuesta en LSM y da retroalimentación sobre manos, movimiento y expresión facial.
- Ofrecer un modo de vocabulario con tarjetas de estudio y repetición espaciada.
- Que al sumarse el DIF solo haya que cargar datos y cuentas reales, sin construir nada nuevo.

### Contexto

El personal de salud, emergencias y asistencia social carece de herramientas para comunicarse en LSM, y las apps existentes enseñan palabras sueltas sin rasgos no manuales. El análisis de la [Fase 1](../brief-lsm-data-studio/brief-lsm-data-studio.md) encontró que ningún dataset abierto de LSM revisado captura expresiones faciales. En la beta el autor es el único señante, responsable de la calidad de las señas y del tratamiento de sus propios datos, con una región ficticia `MX-BETA`.

### Historial de cambios

| Fecha | Versión | Cambio |
|---|---|---|
| 2026-12-07 | 0.2 | La beta pasa a producto completo: roles, doble revisión, consentimiento, tablero, perfiles y Épica 3 de vocabulario; solo los datos quedan sin validar |
| 2026-12-07 | 0.1 | Primer borrador del PRD con alcance beta |

## Alcance de la beta

Todo el software entra en la beta; lo que queda fuera son los datos y las personas reales. Las frases siguen siendo 10 porque grabarlas es trabajo de datos, no de programación, y el sistema acepta más sin cambios.

| Tema | Software en la beta | Datos y personas en la beta | Después del acuerdo con el DIF |
|---|---|---|---|
| Frases y vocabulario | Catálogo completo de frases y señas sueltas | 10 frases y su vocabulario, grabados por el autor | 15 a 20 frases y más paquetes |
| Roles | Seis roles con permisos (Administrador, Curador, Intérprete validador, Validador sordo, Contribuidor, Estudiante) | Cuentas de demostración marcadas como tales | Cuentas reales del DIF y la asociación |
| Validación | Doble revisión con rúbrica, rechazo, arbitraje | Tomas del autor en estado `validado_autor`; el flujo se muestra con tomas `demo` | Validación real por intérpretes y personas sordas |
| Consentimiento | Formulario por alcances en LSM y español, revocación | Solo el consentimiento del autor | Consentimiento de cada participante |
| Región | Variantes regionales hermanas | `MX-BETA` | Michoacán, Centro y otras |
| Studio extra | Bitácora, tablero de cobertura, sin conexión | Con datos beta | Con datos reales |
| Simulador | Diálogos, perfiles (Paramédico, Recepción, Trabajo Social), descarga por paquete | Un escenario de urgencias | Más escenarios |
| Vocabulario | Tarjetas de reconocimiento y de producción con repetición espaciada | Vocabulario de las 10 frases | Más mazos |
| Modelo | Pipeline de entrenamiento, ONNX y evaluación por señante | Entrenado solo con el autor | Multiseñante |

**[S11]** Suponemos 10 frases para la beta. **[S15]** Suponemos que las tomas `demo` las graba el autor con cuentas de demostración solo para mostrar el flujo, y nunca entran a un paquete ni al entrenamiento.

## Requisitos

Son 27 requisitos funcionales y 8 no funcionales; la columna "Origen" enlaza cada uno con el requisito de la Fase 1 o con el módulo que lo pide.

### Funcionales

| ID | Requisito | Origen |
|---|---|---|
| FR1 | Crear y editar frases con glosa, traducción, categoría, paquete y notas críticas | RF-01, RF-12 |
| FR2 | Cada frase declara sus rasgos no manuales obligatorios (tipo de pregunta, negación, cabeza, mirada, boca) | RF-02 |
| FR3 | Cada frase o variante tiene un video maestro | RF-04 |
| FR4 | Antes de grabar, el sistema verifica encuadre, manos visibles, rostro visible y fps | RF-05 |
| FR5 | La grabación muestra el video maestro, cuenta regresiva y marca inicio y fin | RF-06 |
| FR6 | El navegador extrae 553 landmarks y 52 _blendshapes_ por cuadro; el video de la toma no se sube | RF-07 |
| FR7 | Cada toma muestra su calidad: porcentaje de detección de rostro y manos, fps real | RF-08 |
| FR8 | Reproducir el esqueleto, recortar, repetir o descartar la toma | RF-09 |
| FR9 | Estados: Borrador, En revisión, Validado, Rechazado, Publicado, Retirado, más `validado_autor` para datos beta | RF-14 |
| FR10 | Toda toma guarda `provenance` (`beta`, `demo` o `real`), región y perfil de quien graba | RF-13 |
| FR11 | Publicar paquetes con versión semántica, manifiesto y hashes; un paquete publicado no cambia | RF-17 |
| FR12 | Exportar un paquete a JSON y a NumPy con particiones por señante | RF-22 |
| FR13 | Variantes regionales hermanas de una frase | RF-03 |
| FR14 | Seis roles con permisos: Administrador, Curador, Intérprete validador, Validador sordo, Contribuidor, Estudiante | RF-20 |
| FR15 | Doble revisión con rúbrica de cinco dimensiones; nadie valida sus propias tomas; arbitraje del Curador en desacuerdo | RF-15, RF-16 |
| FR16 | Consentimiento por alcances en LSM y español antes de la primera toma; revocación que retira las tomas de la siguiente versión | RF-18, RF-19 |
| FR17 | Bitácora de cambios de estado y de accesos a videos | RF-21 |
| FR18 | Tablero de cobertura: tomas por frase, región, perfil y estado | RF-23 |
| FR19 | Captura sin conexión con cola de sincronización | RF-10 |
| FR20 | Señas sueltas de vocabulario como entradas del catálogo, reutilizables en frases | Vocabulario |
| FR21 | El simulador reproduce un diálogo en el papel que elija el estudiante (personal o paciente): video de la otra persona, turno del estudiante, siguiente turno | Simulador |
| FR22 | El simulador reconoce la frase del estudiante en el dispositivo | Simulador |
| FR23 | Retroalimentación separada de manos, trayectoria y expresión facial | Simulador |
| FR24 | Perfiles de estudiante (Paramédico, Recepción, Trabajo Social) y descarga de paquetes por perfil | RF-24 |
| FR25 | Tarjetas de reconocimiento: ver la seña y elegir su significado | Vocabulario |
| FR26 | Tarjetas de producción: ver la palabra y hacer la seña frente a la cámara, con evaluación | Vocabulario |
| FR27 | Repetición espaciada y progreso del estudiante guardados en el dispositivo; pantalla "Acerca de la beta" | Vocabulario, Beta |

### No funcionales

| ID | Requisito |
|---|---|
| NFR1 | La extracción sostiene al menos 20 fps en una laptop de gama media con Chrome o Edge recientes |
| NFR2 | Una toma de 5 s ocupa menos de 1 MB |
| NFR3 | El reconocimiento responde en menos de 500 ms tras terminar la seña o frase |
| NFR4 | Ningún video ni landmark del estudiante sale del dispositivo |
| NFR5 | Toda la interfaz se usa sin audio; las instrucciones son texto y video |
| NFR6 | Los permisos se aplican en la base de datos (políticas por fila), no solo en la interfaz |
| NFR7 | Costo de infraestructura de la beta cercano a cero (capas gratuitas) **[S12]** |
| NFR8 | El simulador y el vocabulario funcionan sin conexión una vez descargado el paquete |

## Objetivos de diseño de la interfaz

La interfaz debe hacer visible lo que la cámara entiende: el esqueleto y la cara dibujados encima del video son el argumento de la demo.

- **Visual primero:** instrucciones en texto corto y video, nunca solo audio (NFR5); íconos y colores consistentes para manos, cuerpo y rostro.
- **Retroalimentación por capa:** el simulador colorea por separado manos, trayectoria y rostro, y muestra una frase corta de qué corregir.
- **Accesibilidad:** contraste AA, texto mínimo de 16 px, subtítulos en todos los videos.
- **Dispositivos:** laptop como objetivo principal de la demo; el simulador también debe abrir en celular, sin exigir rendimiento completo.
- **Marca beta visible:** una etiqueta "Beta, señas no validadas por la comunidad" en el Studio y en el simulador (FR27).

### Pantallas

| Pantalla | Módulo | Qué hace |
|---|---|---|
| Inicio de sesión y consentimiento | Studio | Cuenta, rol y consentimiento por alcances antes de la primera toma |
| Catálogo | Studio | Frases y señas sueltas con estado y número de tomas |
| Ficha de frase o seña | Studio | Glosa, traducción, rasgos no manuales, variantes y video maestro |
| Grabación guiada | Studio | Verificación previa, video maestro, cuenta regresiva, captura con esqueleto en vivo |
| Mis tomas | Studio | Reproducción del esqueleto, calidad, recorte, envío a revisión |
| Bandeja de revisión | Studio | Toma y video maestro lado a lado, rúbrica, aprobar o rechazar con comentario |
| Arbitraje | Studio | Tomas con revisiones en desacuerdo, para el Curador |
| Paquetes | Studio | Publicar versión, manifiesto, exportar |
| Tablero de cobertura | Studio | Tomas por frase, región, perfil y estado |
| Usuarios y bitácora | Studio | Alta de cuentas, roles y registro de acciones |
| Inicio del estudiante | Simulador | Elegir perfil, descargar paquetes, ver progreso |
| Diálogo | Simulador | Elegir papel, la otra persona en video, cámara del estudiante, retroalimentación por capa |
| Resumen del diálogo | Simulador | Frases logradas y qué practicar |
| Mazo de tarjetas | Vocabulario | Tarjetas pendientes de hoy, modo reconocimiento o producción |
| Tarjeta | Vocabulario | Video o palabra, respuesta del estudiante, evaluación y calificación de dificultad |

## Suposiciones técnicas

Para la beta recomiendo una sola aplicación Next.js con dos secciones (Studio y Simulador) sobre Supabase, y dejar FastAPI para cuando haya scripts de validación en el servidor. Menos piezas significa llegar antes a la demo.

| Tema | Decisión para la beta |
|---|---|
| Repositorio | Monorepo: `apps/web` (Next.js + TypeScript + Tailwind), `packages/schema` (tipos y JSON Schema compartidos), `ml/` (Python) |
| Visión | `@mediapipe/tasks-vision` Holistic Landmarker en el cliente, versión fijada; modelo `holistic_landmarker.task` servido desde la propia app |
| Backend | Supabase: Postgres con políticas por fila para los seis roles, Storage para videos maestros y tomas, Auth con invitaciones **[S13]** |
| Lógica de servidor | Funciones de base de datos para transiciones de estado, doble revisión y publicación; FastAPI solo si aparecen validaciones en Python que no quepan ahí |
| Entrenamiento | PyTorch con un modelo GRU o Transformer pequeño sobre secuencias normalizadas (normalización v1 de la Fase 1) |
| Inferencia | Exportación a ONNX y ejecución con ONNX Runtime Web; un modelo para frases y otro para señas sueltas |
| Retroalimentación | Comparación por capa contra el promedio de las tomas de referencia (manos, trayectoria y _blendshapes_), no solo la clase predicha |
| Repetición espaciada | Algoritmo abierto (FSRS o SM-2) en el cliente, con el progreso en IndexedDB |
| PWA | Service worker que guarda la app, modelos, videos y paquetes descargados (NFR8, FR19) |
| Pruebas | Unitarias para esquema, normalización y permisos (Vitest y pytest); pruebas de políticas por rol; la normalización en TypeScript y Python debe dar el mismo resultado; pruebas manuales de cámara con lista de verificación |
| Despliegue | Vercel o similar en capa gratuita **[S12]** |

**[S12]** Suponemos que la beta debe costar casi nada y usar capas gratuitas. **[S13]** Suponemos que las cuentas se crean por invitación del Administrador, sin registro abierto.

Riesgo técnico principal: con un solo señante, un clasificador de 10 frases puede verse perfecto contigo y fallar con cualquier otra persona en la demo. Mitigación: grabar al menos 30 tomas por frase variando ropa, luz, distancia y velocidad, y practicar la demo con alguien más antes de presentarla.

## Épica 1: LSM Data Studio

Objetivo: un Studio institucional completo donde se capturan, revisan, publican y exportan tomas con roles y consentimiento. Va primero porque sin datos no hay modelo ni simulador. Son diez historias: la 1.1 a la 1.6 dejan el ciclo de captura funcionando y la 1.7 a la 1.10 agregan el flujo institucional.

### Historia 1.1: Base del proyecto y esquema compartido

Como autor, quiero el proyecto base desplegado con el esquema de datos definido, para construir encima sin rehacer la estructura.

1. Existe el monorepo con `apps/web`, `packages/schema` y `ml/`, y una página desplegada que pide permiso de cámara.
2. `packages/schema` define los tipos `sample` y `package` de la Fase 1 con los campos beta (`provenance`, `MX-BETA`, `autor_beta`, `validado_autor`).
3. Las tablas de frases, tomas y paquetes existen en Supabase, con los campos de doble revisión y consentimiento que se activan en las Historias 1.7 a 1.9.
4. Hay inicio de sesión por invitación; la primera cuenta es Administrador.

### Historia 1.2: Catálogo y ficha de frase

Como autor, quiero registrar cada frase con su información lingüística, para que las tomas tengan contexto.

1. Puedo crear, editar y listar frases con glosa, traducción, categoría, paquete y notas críticas (FR1).
2. Puedo marcar rasgos no manuales obligatorios de una lista fija y por segmento (FR2).
3. Puedo subir un video maestro por frase y verlo en la ficha (FR3).
4. El catálogo muestra estado y número de tomas de cada frase.

### Historia 1.3: Vista de cámara con landmarks y verificación previa

Como autor, quiero ver en vivo lo que MediaPipe detecta y un aviso si algo falla, para grabar tomas útiles.

1. La vista dibuja pose, manos y rostro sobre el video en tiempo real.
2. Un panel indica en verde o rojo: encuadre de cabeza a cadera, mano izquierda, mano derecha, rostro y fps (FR4).
3. El botón de grabar se habilita solo cuando todo está en verde.
4. Se sostienen al menos 20 fps en la laptop de la demo (NFR1).

### Historia 1.4: Grabación guiada y archivo de toma

Como autor, quiero grabar una frase guiado por el video maestro, para obtener una toma en el formato de la Fase 1.

1. La pantalla muestra el video maestro, una cuenta regresiva de 3 s y una señal de inicio y fin (FR5).
2. Cada cuadro guarda 553 landmarks, 52 _blendshapes_, máscaras de detección y marca de tiempo (FR6).
3. La toma se codifica en int16 con los parámetros de normalización y pesa menos de 1 MB para 5 s (NFR2).
4. Al terminar se muestran las métricas de calidad (FR7) y solo se sube el archivo de landmarks, no el video.

### Historia 1.5: Revisión de toma y estados

Como autor, quiero revisar cada toma y decidir si sirve, para que solo datos buenos entren al paquete.

1. Puedo reproducir el esqueleto de la toma al lado del video maestro (FR8).
2. Puedo recortar inicio y fin, descartar o repetir la toma (FR8).
3. Puedo cambiar el estado entre Borrador, `validado_autor` y Retirado; cada cambio queda en el historial (FR9); una toma con datos reales va a la bandeja de revisión (Historia 1.8).
4. Toda toma guarda `provenance: beta`, `region: MX-BETA` y `profile: autor_beta` sin que yo los escriba (FR10).

### Historia 1.6: Publicación y exportación de paquetes

Como autor, quiero publicar y exportar un paquete versionado, para entrenar el modelo con un conjunto fijo y rastreable.

1. Puedo publicar el paquete con versión `0.x.y-beta`; solo entran tomas `validado_autor` (FR11).
2. El manifiesto lista frases, tomas con su hash sha256 y notas de cambio; un paquete publicado no se puede editar.
3. Retirar una toma solo afecta a la siguiente versión.
4. Puedo descargar el paquete como JSON y como arreglos NumPy listos para `ml/` (FR12).

### Historia 1.7: Roles y cuentas

Como Administrador, quiero invitar personas con un rol, para que cada quien vea y haga solo lo que le toca.

1. Existen los seis roles de FR14 y el Administrador puede invitar, cambiar rol y desactivar cuentas.
2. Los permisos se aplican con políticas por fila en la base de datos; una prueba por rol confirma que no puede leer ni escribir fuera de su alcance (NFR6).
3. Un Contribuidor solo ve sus tomas; un validador solo ve la bandeja de revisión; un Estudiante solo usa el Simulador.
4. Las cuentas de demostración llevan una marca visible y sus tomas quedan como `demo` **[S15]**.

### Historia 1.8: Doble revisión con rúbrica

Como Intérprete validador o Validador sordo, quiero calificar tomas con una rúbrica, para que solo se publiquen señas correctas.

1. La bandeja muestra la toma y el video maestro lado a lado, con la rúbrica de cinco dimensiones de la Fase 1 (FR15).
2. Una toma pasa a Validado con una aprobación de cada tipo de validador; con un rechazo pasa a Rechazado con comentario.
3. Si las revisiones no coinciden, la toma va a Arbitraje y el Curador decide.
4. Nadie puede revisar sus propias tomas, y las calificaciones quedan guardadas en la toma.

### Historia 1.9: Consentimiento y bitácora

Como Contribuidor, quiero entender y elegir cómo se usan mis datos, para confiar en el proyecto.

1. Antes de la primera toma se muestra el consentimiento en video LSM y en español, con alcances separados: entrenamiento, publicación abierta, uso comercial, uso del video (FR16).
2. Sin consentimiento firmado no se habilita la grabación.
3. Puedo revocar el consentimiento; mis tomas pasan a Retirado y no entran a la siguiente versión de ningún paquete.
4. La bitácora registra cambios de estado, revocaciones y cada acceso a un video, y solo la ve el Administrador (FR17).

### Historia 1.10: Variantes, vocabulario, tablero y captura sin conexión

Como Curador, quiero organizar el catálogo y ver qué falta, para planear las sesiones de grabación.

1. Una frase puede tener variantes regionales hermanas, cada una con su video maestro (FR13).
2. El catálogo acepta señas sueltas de vocabulario, que pueden enlazarse a los segmentos de una frase (FR20).
3. El tablero muestra tomas por frase, región, perfil y estado, y marca las frases bajo la meta (FR18).
4. Un Contribuidor puede grabar sin conexión y las tomas se sincronizan al volver la red (FR19).

## Épica 2: Simulador educativo de diálogos

Objetivo: que una persona del DIF practique un diálogo de urgencias en LSM y reciba retroalimentación en su propio navegador. Depende del paquete publicado en la Historia 1.6. Seis historias; la conversación es la función principal del producto.

### Historia 2.1: Entrenamiento y exportación del modelo

Como autor, quiero entrenar un modelo con el paquete exportado y llevarlo al navegador, para reconocer las 10 frases sin servidor.

1. Un script en `ml/` carga el paquete NumPy, aplica la normalización v1 y entrena un clasificador de 10 frases más una clase "otra cosa".
2. La evaluación separa tomas por sesión de grabación (no al azar) y reporta exactitud y matriz de confusión.
3. El modelo se exporta a ONNX con su versión y la del paquete que lo entrenó.
4. Una prueba confirma que la normalización en Python y en TypeScript da el mismo resultado.

### Historia 2.2: Reconocimiento en el navegador

Como estudiante, quiero que la app detecte cuándo hice una frase y cuál fue, para responder sin tocar el teclado.

1. ONNX Runtime Web carga el modelo y corre sobre los landmarks en vivo (FR22).
2. La app detecta inicio y fin de la frase por pausa en pose neutra.
3. El resultado llega en menos de 500 ms tras terminar (NFR3).
4. Ningún dato del estudiante sale del dispositivo (NFR4).

### Historia 2.3: Retroalimentación por capa

Como estudiante, quiero saber si fallé en las manos, en el movimiento o en la cara, para saber qué corregir.

1. La app compara la toma del estudiante con el promedio de referencia y califica por separado manos, trayectoria y expresión facial (FR23).
2. Cada capa se muestra en verde, amarillo o rojo con un mensaje corto, por ejemplo "Sube las cejas: es una pregunta de sí o no".
3. El estudiante puede ver su esqueleto al lado del video maestro.
4. Los umbrales están en un archivo de configuración, para ajustarlos con intérpretes después.

### Historia 2.4: Diálogo de urgencias

Como estudiante, quiero practicar una conversación completa, para entrenar una situación real y no frases sueltas.

1. Un escenario de 3 a 4 turnos con dos papeles a elegir (FR21). Como **personal**, el estudiante hace las preguntas en LSM y el paciente contesta en video. Como **paciente**, el personal pregunta en video y el estudiante contesta en LSM.
2. Si la seña no se reconoce, se muestra la retroalimentación y el estudiante puede repetirla.
3. Al final hay un resumen con frases logradas y qué practicar.
4. El guion del diálogo vive en un archivo JSON que sirve para los dos papeles, para agregar escenarios sin código.
5. El estudiante puede cambiar de papel durante el diálogo (empieza de nuevo desde el turno 1) o al terminar, y su progreso se guarda por papel.

### Historia 2.5: Modo demo sin conexión y aviso de beta

Como autor, quiero que la demo funcione aunque falle el internet de la sala y que deje claro su alcance, para presentarla con confianza.

1. Tras la primera carga, la app, el modelo y los videos del diálogo funcionan sin conexión (NFR8).
2. La pantalla "Acerca de la beta" explica que las señas son del autor y aún no están validadas por la comunidad (FR27).
3. Una etiqueta de beta aparece en todas las pantallas.

### Historia 2.6: Perfiles y descarga de paquetes

Como Estudiante, quiero elegir mi perfil de trabajo y descargar solo lo que necesito, para practicar situaciones de mi puesto.

1. Al entrar elijo perfil: Paramédico, Recepción hospitalaria o Trabajo Social (FR24).
2. La app muestra los paquetes y escenarios de mi perfil y los descarga al dispositivo con su versión.
3. Si hay una versión nueva del paquete, la app lo avisa y actualiza sin perder mi progreso.
4. Mi progreso por escenario se guarda en el dispositivo.

## Épica 3: Modo vocabulario con tarjetas de estudio

Objetivo: que el estudiante aprenda las señas sueltas que forman los diálogos, con tarjetas y repetición espaciada. Se construye después de la Épica 2 porque reutiliza su cámara, modelo y retroalimentación. Tres historias.

### Historia 3.1: Mazos y tarjetas de reconocimiento

Como Estudiante, quiero ver una seña y elegir qué significa, para empezar a reconocer vocabulario.

1. Cada paquete genera un mazo con las señas sueltas del catálogo (FR20) y las de sus frases.
2. La tarjeta muestra el video maestro y cuatro opciones de significado; al responder muestra la correcta (FR25).
3. Se puede repetir el video a media velocidad.
4. Funciona sin conexión con el paquete descargado (NFR8).

### Historia 3.2: Tarjetas de producción con cámara

Como Estudiante, quiero ver una palabra y hacer la seña frente a la cámara, para practicar mi producción y no solo reconocer.

1. La tarjeta muestra la palabra en español; el estudiante hace la seña y la app la evalúa con el modelo de señas sueltas (FR26).
2. La evaluación usa la misma retroalimentación por capa del simulador (manos, trayectoria, rostro).
3. Tras responder, el estudiante ve el video maestro y su esqueleto lado a lado.
4. El pipeline de `ml/` entrena y exporta el modelo de señas sueltas igual que el de frases (Historia 2.1).

### Historia 3.3: Repetición espaciada y progreso

Como Estudiante, quiero que la app me muestre cada día las tarjetas que necesito repasar, para recordar el vocabulario a largo plazo.

1. Después de cada tarjeta califico la dificultad y el algoritmo programa el siguiente repaso (FR27).
2. La pantalla del mazo muestra cuántas tarjetas tocan hoy y cuántas son nuevas.
3. El progreso vive en el dispositivo y no se envía a ningún servidor (NFR4).
4. Desde un diálogo fallido, el estudiante puede ir directo a las tarjetas de las señas que falló.

## Criterios de éxito y siguiente paso

La beta está lista para presentarse cuando cumple estos siete criterios en la laptop de la demo:

- [ ] Las 10 frases y su vocabulario tienen al menos 30 tomas `validado_autor` cada una y están en un paquete `0.1.0-beta` publicado.
- [ ] El modelo reconoce correctamente al menos 8 de cada 10 intentos del autor en vivo, en frases y en señas sueltas **[S14]**.
- [ ] Con cuentas de demostración se recorre en vivo el flujo institucional completo: invitación, consentimiento, toma, doble revisión, arbitraje, publicación y revocación.
- [ ] Las pruebas de permisos pasan para los seis roles.
- [ ] El diálogo completo y el mazo de vocabulario funcionan sin conexión.
- [ ] La retroalimentación detecta cuando se omite la expresión facial de una pregunta.
- [ ] Otra persona, distinta del autor, probó la demo al menos una vez para conocer sus límites.

**[S14]** El umbral de 8 de 10 es una meta de trabajo para la demo, no una métrica de validez lingüística.

**Siguiente paso: Fase 3 (Architect).** Con este PRD se define la arquitectura: estructura del monorepo, formato binario final del archivo de toma y su JSON Schema, tablas de Supabase, pipeline de entrenamiento a ONNX y versionado de paquetes. Después se puede empezar a construir la Historia 1.1.
