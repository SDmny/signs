---
template: brief
status: final
title: "Fase 1 Analyst: LSM Data Studio"
date: 2026-12-08
author: SD
original: https://claude.ai/artifact/PEBnQpKcpLChHjfEn9P6Bq
---

# Fase 1 Analyst: LSM Data Studio

> Copia en Markdown del documento original ([Claude Doc](https://claude.ai/artifact/PEBnQpKcpLChHjfEn9P6Bq), 2026-12-08), convertida el 2026-12-08 para que los agentes de BMAD la lean. Desde ahora esta copia en el repositorio es la versión de referencia: los cambios se hacen aquí, por PR.

## Resumen

El LSM Data Studio debe tratar cada muestra como un dato lingüístico con autoría, consentimiento y región, no solo como una serie de coordenadas. Este análisis (Fase 1 del BMAD Method) define qué debe hacer el Studio, qué riesgos lingüísticos y éticos condicionan el diseño, un esquema JSON para las secuencias de landmarks y el flujo de validación con intérpretes del DIF. Es la entrada para el PRD (Fase 2).

### Suposiciones de este análisis

Cada suposición está marcada como **[S#]** en el texto y debe confirmarse antes o durante el PRD.

- **[S1]** El MVP cubre 15 a 20 frases del paquete "Urgencias y Primer Contacto", como dice la propuesta.
- **[S2]** El DIF participa con al menos 2 intérpretes certificados y existe un contacto con una asociación de personas sordas de Michoacán.
- **[S3]** La captura ocurre en laptops o celulares de gama media con cámara de 720p a 30 fps y buena iluminación.
- **[S4]** Solo el video maestro de referencia por frase se sube a la nube; las muestras de práctica guardan únicamente landmarks.
- **[S5]** El proyecto se ubica en México y queda sujeto a la Ley Federal de Protección de Datos Personales en Posesión de los Particulares (o a la ley para sujetos obligados si el DIF es responsable del tratamiento).
- **[S6]** Una frase se registra con glosa en mayúsculas al estilo de la lingüística de lenguas de señas (por ejemplo `TÚ DOLOR DÓNDE`), sin un estándar de glosa de LSM ya acordado con el DIF.

## Alcance de la versión beta (prueba de concepto)

La beta demuestra que la tecnología funciona de punta a punta (captura, etiquetado, versionado y evaluación) con un solo señante: el autor del proyecto. Su objetivo es convencer al DIF y a la universidad de colaborar, no producir un dataset válido de LSM.

| Tema | Versión completa | Beta |
|---|---|---|
| Quién graba | Personas sordas, intérpretes y aprendices | Solo el autor |
| Calidad de las señas | Doble revisión: intérprete DIF y persona sorda (RF-16) | Revisión del autor; estado `validado_autor` |
| Datos personales | Consentimiento por alcances de terceros (RF-19) | Solo datos del autor, que consiente sobre sí mismo; no se graba a nadie más |
| Región | Variantes regionales hermanas (RF-03) | Una región ficticia `MX-BETA` |
| Paquete | Urgencias y Primer Contacto v1.0.0 | El mismo paquete como `0.x.y-beta` |

Reglas para que la beta no contamine el producto real:

1. Toda muestra beta lleva `signer.profile: "autor_beta"`, `signer.region: "MX-BETA"` y `provenance: "beta"`; nunca se mezcla con muestras validadas por el DIF.
2. El flujo de doble revisión y el consentimiento de terceros quedan modelados en los datos pero desactivados en la interfaz, para activarlos sin migrar el esquema.
3. La demo afirma que el sistema captura, versiona y evalúa frases con rasgos no manuales. No afirma que las señas estén validadas ni que el modelo funcione con otras personas: con un solo señante el modelo se ajusta a su cuerpo y estilo.
4. La beta termina cuando hay un acuerdo con el DIF; en ese momento se activan RF-16 y RF-19 y empieza el paquete 1.0.0 desde cero con datos de la comunidad.

Riesgo que sigue abierto: si el autor no es señante fluido, los rasgos no manuales de la beta pueden ser imprecisos (R-01). Una revisión informal de los videos por una persona sorda o un intérprete, sin guardar sus datos, reduciría ese riesgo y daría un aval para la presentación; es opcional.

## Estado del arte: MediaPipe y datasets de LSM

Ninguno de los datasets abiertos de LSM revisados combina frases completas, rasgos no manuales y variación regional; ese hueco justifica el Studio.

### MediaPipe Holistic Landmarker

- Está disponible para Web en `@mediapipe/tasks-vision`, además de Android, iOS, Python y Flutter ([guía Web](https://developers.google.com/edge/mediapipe/solutions/vision/holistic_landmarker/web_js)).
- Entrega 553 puntos por cuadro: 33 de pose, 478 de rostro (incluye 10 de iris) y 21 por mano. La propia página de demo dice 543, una errata a tener en cuenta en la documentación ([visión general](https://developers.google.com/edge/mediapipe/solutions/vision/holistic_landmarker)).
- Opcionalmente entrega 52 coeficientes de _blendshapes_ faciales (cejas, ojos, boca). Son la vía más compacta para medir rasgos no manuales y vienen apagados por defecto (`outputFaceBlendshapes`).
- Da coordenadas normalizadas de imagen y coordenadas de mundo en metros para pose y manos, no para rostro.
- En Web, el modo en vivo usa `runningMode: "VIDEO"` con `requestAnimationFrame`; el modelo se distribuye como `holistic_landmarker.task` (float16).
- El README del paquete no tiene documentación completa del Holistic y su ejemplo apunta al modelo de manos ([README](https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/README.md)). **[S7]** Suponemos que la API Web es estable; hay que fijar la versión del paquete y probarla en los navegadores objetivo antes del PRD técnico.

### Datasets y trabajos de LSM relevantes

| Recurso | Año | Contenido | Señantes | Rasgos no manuales | Licencia |
|---|---|---|---|---|---|
| [Señas dinámicas de emergencias médicas (CICESE)](https://zenodo.org/records/18330565) y [artículo](https://www.frontiersin.org/journals/artificial-intelligence/articles/10.3389/frai.2026.1794923/xml) | 2026 | 121 señas aisladas de emergencias médicas y accidentes, video HD | 12 (1 intérprete, 1 sordo, 10 no señantes) | Excluidos: los no señantes no producían expresiones consistentes | CC BY 4.0 |
| [22 señas de vocabulario cotidiano (UdeG)](https://zenodo.org/records/23019289) | 2026 | 22 señas aisladas, solo landmarks de manos y pose (150 cuadros × 153 valores) | 5 | Mínimos (solo puntos de pose de cara) | CC BY 4.0 |
| [Alfabeto LSM estático y dinámico (CICESE)](https://www.sciencedirect.com/science/article/pii/S2352340926004397) | 2026 | 27 letras, imágenes y 1,200 videos | 40 | No | CC BY 4.0 o BY-NC (verificar) |
| [MSL-150, servicios de salud](https://www.mdpi.com/1424-8220/26/1/27) | 2025 | 150 señas médicas y funcionales, CSV de manos y pose | 1 señante sordo nativo | No | Público en Zenodo |
| [LSM Prensa curado](https://github.com/jairock282/lsm_prensa_curated) | 2025 | 1,000 segmentos continuos de conferencias con intérprete, sin glosas, sin videos | Intérpretes de TV | No anotados | CC0 (verificar) |
| [Dactilología y números (Electronics)](https://www.mdpi.com/2079-9292/14/7/1423) | 2025 | 29 letras y números 1 a 10, landmarks de manos | 11 | No | Mendeley Data |
| [Dataset LSM (Zenodo)](https://zenodo.org/records/6554337) | 2022 | Alfabeto, números y palabras comunes en pickle | No indicado | No | CC BY 4.0 |

Lecciones para el diseño:

- El dataset de CICESE es el más cercano en dominio (emergencias médicas) y podría servir como vocabulario semilla o comparación; conviene contactar a sus autores. **[S8]** Suponemos que su licencia permite reutilizarlo con atribución.
- Todos los trabajos descartan el rostro o no lo capturan. El Studio debe guardar rostro y _blendshapes_ desde el inicio y pedir explícitamente la marca no manual en el etiquetado.
- Muestras de no señantes degradan los rasgos no manuales. El Studio debe registrar el perfil de fluidez de quien graba y separar muestras de referencia (personas sordas e intérpretes) de muestras de aprendices.

## Requisitos funcionales del LSM Data Studio

Son 24 requisitos en seis grupos; los marcados **MVP** bastan para capturar y publicar el paquete v1.0 de 15 a 20 frases. La prioridad sigue el método MoSCoW (M = debe, S = debería, C = podría).

| ID | Requisito | Prioridad | MVP |
|---|---|---|---|
| **Catálogo de frases** |  |  |  |
| RF-01 | Crear una frase con glosa LSM, traducción al español, categoría (Médico, Emergencia, Trámite), contexto de diálogo y paquete temático | M | Sí |
| RF-02 | Marcar rasgos no manuales obligatorios por frase y por segmento: tipo de pregunta (cejas arriba o abajo), negación, intensidad, inclinación de cabeza o torso, mirada, gestos de boca | M | Sí |
| RF-03 | Registrar variantes regionales de una misma frase como hermanas, con región y comunidad de origen | M | Sí |
| RF-04 | Asociar un video maestro de referencia por variante, grabado por una persona sorda o intérprete validado | M | Sí |
| **Captura guiada** |  |  |  |
| RF-05 | Verificar antes de grabar: encuadre de cabeza a cadera, ambas manos visibles, iluminación y fps mínimos **[S3]** | M | Sí |
| RF-06 | Mostrar el video maestro y una cuenta regresiva; grabar con inicio y fin claros (pose neutra) | M | Sí |
| RF-07 | Extraer 553 landmarks y 52 _blendshapes_ por cuadro en el navegador, sin subir video de práctica **[S4]** | M | Sí |
| RF-08 | Reportar calidad por toma: porcentaje de cuadros con cada mano y rostro detectados, fps real, jitter | M | Sí |
| RF-09 | Permitir repetir, recortar inicio y fin, y descartar una toma antes de enviarla | M | Sí |
| RF-10 | Funcionar sin conexión y sincronizar después (PWA con cola local) | S | No |
| **Etiquetado y anotación** |  |  |  |
| RF-11 | Segmentar la toma en señas (límites temporales por glosa) sobre una línea de tiempo con la reproducción del esqueleto | S | No |
| RF-12 | Anotar notas críticas en texto libre (ej. "requiere expresión facial de pregunta") | M | Sí |
| RF-13 | Registrar perfil de quien graba: sordo, intérprete certificado, aprendiz; región de aprendizaje de la LSM; mano dominante | M | Sí |
| **Validación y versionado** |  |  |  |
| RF-14 | Ciclo de estados de cada muestra: Borrador, En revisión, Validado, Rechazado, Publicado, Retirado | M | Sí |
| RF-15 | Pantalla de revisión para intérpretes: ver esqueleto y video maestro lado a lado, calificar con rúbrica y comentar | M | Sí |
| RF-16 | Exigir dos validaciones, al menos una de persona sorda o intérprete del DIF, antes de publicar | M | Sí |
| RF-17 | Generar paquetes con versión semántica (v1.0.0), manifiesto, sumas de verificación y notas de cambio; un paquete publicado es inmutable | M | Sí |
| RF-18 | Retirar una muestra de futuras versiones si quien la grabó revoca su consentimiento | M | Sí |
| **Consentimiento y cuentas** |  |  |  |
| RF-19 | Consentimiento informado en LSM (video) y español, con alcances separables: entrenamiento, publicación abierta, uso comercial, uso del video | M | Sí |
| RF-20 | Roles: Administrador, Curador, Intérprete validador, Contribuidor, Institución | M | Sí |
| RF-21 | Bitácora de auditoría de cambios de estado y accesos a videos | S | Sí |
| **Exportación y MLOps** |  |  |  |
| RF-22 | Exportar un paquete a JSON por muestra y a formatos de entrenamiento (NumPy, Parquet) con particiones por señante | M | Sí |
| RF-23 | Tablero de cobertura: muestras por frase, región, perfil y estado | S | No |
| RF-24 | API de lectura para que la App Educativa descargue paquetes por perfil (Paramédico, Recepción, Trabajo Social) | S | No |

Requisitos no funcionales que condicionan el diseño: la extracción debe sostener al menos 20 fps en un equipo de gama media **[S3]**; una toma de 5 s debe pesar menos de 1 MB comprimida; ningún dato biométrico sale del dispositivo sin consentimiento registrado; la interfaz debe ser usable por personas sordas sin depender de audio.

## Riesgos lingüísticos, éticos y de privacidad

El riesgo mayor es enseñar LSM incorrecta con apariencia de autoridad: un modelo que aprueba frases sin la expresión facial correcta o una variante regional ajena. Le sigue la pérdida de confianza de la comunidad sorda si sus datos se usan sin control.

| ID | Riesgo | Tipo | Impacto | Mitigación en el Studio |
|---|---|---|---|---|
| R-01 | Los rasgos no manuales (cejas, cabeza, boca, mirada) distinguen pregunta, negación y modalidad; si no se capturan o etiquetan, el modelo evalúa solo manos ([González Puerto et al., 2026](https://zenodo.org/records/20649658)) | Lingüístico | Alto | Guardar rostro completo y _blendshapes_; RF-02 obliga a marcarlos por segmento; la rúbrica del validador los califica aparte |
| R-02 | Variación regional: una frase válida en Michoacán puede marcarse como error frente a la variante de CDMX | Lingüístico | Alto | Variantes hermanas (RF-03); el modelo acepta cualquier variante validada; la App indica la región de cada variante |
| R-03 | Glosas inconsistentes entre capturistas (mismo signo, glosas distintas) | Lingüístico | Medio | Diccionario controlado de glosas por paquete, editable solo por Curador **[S6]** |
| R-04 | Sintaxis espacial y referencias en el espacio (señalar lugares o personas) dependen del contexto del diálogo | Lingüístico | Medio | Guardar el contexto (pregunta del instructor) junto a la respuesta; limitar el MVP a frases con referentes fijos |
| R-05 | Muestras de aprendices sin fluidez contaminan la referencia; CICESE descartó el rostro por esto ([Navarrete-López et al., 2026](https://www.frontiersin.org/journals/artificial-intelligence/articles/10.3389/frai.2026.1794923/xml)) | Datos | Alto | Perfil de quien graba (RF-13); solo personas sordas e intérpretes alimentan la referencia; muestras de aprendices sirven como negativos o para calibrar |
| R-06 | Pocos señantes: un modelo de 1 a 5 personas no generaliza a otras manos, ritmos o cuerpos | Datos | Alto | Meta mínima de 10 señantes de referencia por frase **[S9]**; particiones por señante en la exportación (RF-22) |
| R-07 | El rostro no se puede anonimizar sin perder la lengua; video y landmarks faciales pueden identificar a la persona ([BU Deaf Center](https://deafcenter.bu.edu/post/who-owns-sign-language-data)) | Privacidad | Alto | Video solo para el maestro; landmarks de práctica sin video; consentimiento por alcance (RF-19); acceso a video con bitácora (RF-21) |
| R-08 | Marco legal: la nueva LFPDPPP rige desde el 21 de marzo de 2025 y pide nuevo consentimiento para finalidades distintas a las del aviso ([Garrigues](https://www.garrigues.com/es_ES/noticia/mexico-nueva-ley-federal-proteccion-datos-personales-posesion-particulares-introduce)). Si el DIF es responsable, aplica la ley para sujetos obligados **[S5]** | Legal | Alto | Aviso de privacidad en LSM y español; separar finalidades (investigación, capacitación, licenciamiento B2G); revisión legal antes de la primera captura |
| R-09 | Uso comercial (Fase 2 B2G/B2B) de datos donados por la comunidad sin retorno | Ético | Alto | Consentimiento separado para uso comercial; acuerdo de gobernanza con la asociación de personas sordas; reconocimiento o compensación a señantes ([Bragg et al., FATE](https://microsoft.com/en-us/research/?p=778993)) |
| R-10 | La comunidad sorda queda como fuente de datos y no como autoridad del contenido | Ético | Alto | Persona sorda con voto en la validación (RF-16) y en el comité del paquete |
| R-11 | El feedback automático puede contradecir a un intérprete humano | Pedagógico | Medio | La App muestra el feedback como sugerencia; umbrales calibrados con las calificaciones de los validadores |
| R-12 | La captura en navegador falla con poca luz, fondos cargados o manos fuera de cuadro | Técnico | Medio | Verificación previa (RF-05) y métricas de calidad por toma (RF-08) |

**[S9]** El mínimo de 10 señantes por frase es una cifra de trabajo, no un estándar; debe ajustarse con los primeros resultados de entrenamiento.

## Esquema JSON de secuencias de landmarks

Propuesta: un archivo JSON por toma con metadatos legibles y los landmarks en arreglos binarios compactos, guardando las coordenadas crudas de MediaPipe más los parámetros de normalización. Así la normalización puede cambiar de versión sin volver a grabar a nadie.

### Decisiones de diseño

1. **Crudo más parámetros, no solo normalizado.** Se guardan las coordenadas normalizadas de imagen (x, y en 0 a 1; z relativa) tal como las da MediaPipe, y por cuadro el centro y la escala del cuerpo. La normalización final es una función versionada (`norm_version`) que se aplica al exportar.
2. **Normalización propuesta v1.** Origen en el punto medio de los hombros (pose 11 y 12); escala = distancia entre hombros; manos además en marco local con origen en la muñeca (punto 0) y escala muñeca a nudillo medio (0 a 9); rostro relativo a la nariz (punto 1). Esto quita la posición en cámara y el tamaño de la persona sin perder la ubicación de las manos respecto al cuerpo, que es parte de la seña.
3. **Ausencias explícitas.** Si MediaPipe no detecta una mano en un cuadro, su máscara es 0 y sus valores se rellenan con 0; nunca se interpola en el archivo fuente.
4. **Tamaño.** Una toma de 5 s a 30 fps tiene 150 cuadros × 553 puntos × 3 = 248,850 valores. En texto JSON son unos 2 MB; cuantizados a int16 en base64 quedan cerca de 660 KB antes de gzip, dentro del límite de 1 MB.
5. **Rostro completo en la fuente.** Se guardan los 478 puntos y los 52 _blendshapes_; el entrenamiento puede usar un subconjunto (cejas, ojos, boca, contorno), pero la fuente no debe perder información no manual.
6. **Mano izquierda y derecha anatómicas, más dominancia.** Se registra la mano dominante del señante para poder reflejar la toma y comparar zurdos con diestros.

### Ejemplo de toma (`sample`)

```json
{
  "schema": "lsm-studio/sample",
  "schema_version": "1.0.0",
  "sample_id": "smp_01J9Z6Q4K2",
  "phrase": {
    "phrase_id": "phr_urg_007",
    "variant_id": "var_mich_01",
    "gloss": "TÚ DOLOR DÓNDE",
    "spanish": "¿Dónde te duele?",
    "category": "medico",
    "package": "urgencias-primer-contacto",
    "non_manual": [
      { "type": "pregunta_qu", "features": ["cejas_fruncidas", "cabeza_adelante"], "scope": "phrase" }
    ],
    "segments": [
      { "gloss": "TÚ", "start_frame": 12, "end_frame": 30 },
      { "gloss": "DOLOR", "start_frame": 31, "end_frame": 78 },
      { "gloss": "DÓNDE", "start_frame": 79, "end_frame": 120, "non_manual": ["cejas_fruncidas"] }
    ]
  },
  "signer": {
    "signer_id": "sgn_8f3a",
    "profile": "sordo",
    "region": "MX-MIC",
    "dominant_hand": "right",
    "consent_id": "cns_2026_0042"
  },
  "capture": {
    "captured_at": "2026-12-08T10:15:00-06:00",
    "device": { "class": "laptop", "browser": "Chrome 131", "camera": "1280x720" },
    "extractor": { "name": "mediapipe-holistic-web", "package": "@mediapipe/tasks-vision", "version": "x.y.z", "model": "holistic_landmarker.task", "blendshapes": true },
    "fps_nominal": 30,
    "frame_count": 150,
    "timestamps_ms": "<base64 uint32[150]>"
  },
  "landmarks": {
    "encoding": { "dtype": "int16", "scale": 0.0001, "layout": "frame,point,xyz" },
    "pose":       { "points": 33,  "data": "<base64>", "visibility": "<base64 uint8[150x33]>" },
    "face":       { "points": 478, "data": "<base64>" },
    "left_hand":  { "points": 21,  "data": "<base64>" },
    "right_hand": { "points": 21,  "data": "<base64>" },
    "mask": { "face": "<bitset[150]>", "left_hand": "<bitset[150]>", "right_hand": "<bitset[150]>" },
    "pose_world": { "points": 33, "data": "<base64>", "units": "m" },
    "face_blendshapes": { "count": 52, "dtype": "uint8", "scale": 0.004, "data": "<base64>" }
  },
  "normalization": {
    "norm_version": "v1",
    "body_origin": "pose_mid_shoulders",
    "body_scale": "shoulder_width",
    "per_frame": "<base64 float32[150x3]>"
  },
  "quality": {
    "face_detected_pct": 0.99,
    "left_hand_detected_pct": 0.91,
    "right_hand_detected_pct": 0.97,
    "fps_measured": 28.4,
    "jitter_score": 0.012
  },
  "status": {
    "state": "en_revision",
    "reviews": [],
    "history": [ { "state": "borrador", "by": "usr_12", "at": "2026-12-08T10:16:02-06:00" } ]
  }
}
```

### Manifiesto de paquete (`package`)

Un paquete publicado es inmutable y referencia cada toma por su hash; retirar una toma crea una versión nueva (RF-17, RF-18).

```json
{
  "schema": "lsm-studio/package",
  "package": "urgencias-primer-contacto",
  "version": "1.0.0",
  "published_at": "2027-03-01",
  "norm_version": "v1",
  "license": "por definir",
  "phrases": [
    { "phrase_id": "phr_urg_007", "variants": ["var_mich_01", "var_cdmx_01"], "reference_video": "s3://.../phr_urg_007/var_mich_01.mp4" }
  ],
  "samples": [
    { "sample_id": "smp_01J9Z6Q4K2", "sha256": "…", "split": "train", "signer_id": "sgn_8f3a" }
  ],
  "changelog": "Primera publicación: 18 frases, 2 variantes regionales."
}
```

Los valores marcados `<base64 …>` y `x.y.z` son marcadores de este ejemplo. **[S10]** Suponemos int16 con escala 0.0001 como precisión suficiente (error máximo de 0.00005 en coordenadas de 0 a 1); debe comprobarse comparando modelos entrenados con datos cuantizados y sin cuantizar. La Fase 3 (Architect) debe cerrar el formato binario definitivo y su JSON Schema formal.

## Flujo de validación con intérpretes del DIF

Cada toma pasa un control técnico automático y dos revisiones humanas independientes, una de un intérprete del DIF y otra de una persona sorda, antes de entrar a un paquete publicado.

```mermaid
flowchart LR
  B[Borrador<br/>contribuidor graba] --> C[Control técnico<br/>calidad RF-08]
  C -- no pasa: repetir toma --> B
  C -- pasa --> I[Intérprete DIF<br/>revisión 1, rúbrica]
  I -- aprueba --> S[Persona sorda<br/>revisión 2, rúbrica]
  I -- rechaza --> R[Rechazado<br/>con comentarios]
  S -- rechaza --> R
  R -- nueva toma --> B
  S -- aprueba --> V[Validado<br/>2 aprobaciones]
  V -- curador arma el paquete --> P[Publicado<br/>paquete vX.Y.Z]
  P -- si revoca su consentimiento --> X[Retirado<br/>excluido en v+1]
```

_flujo de validación · 8 estados, 2 revisiones humanas_

La revisión 2 puede correr en paralelo a la 1; el dibujo las pone en serie por claridad. Si una revisión aprueba y la otra rechaza, decide el curador junto con el comité de la asociación de personas sordas **[S2]**.

### Rúbrica de revisión

Cada revisor califica de 1 a 3 cinco dimensiones; una toma se aprueba con 2 o más en todas y 3 en rasgos no manuales cuando la frase los marca como obligatorios.

| Dimensión | Qué se revisa |
|---|---|
| Configuración manual | Forma de la mano en cada seña |
| Ubicación y orientación | Dónde se hace la seña respecto al cuerpo y hacia dónde apunta la palma |
| Movimiento y trayectoria | Dirección, repetición y velocidad |
| Rasgos no manuales | Cejas, cabeza, mirada y boca según lo marcado en RF-02 |
| Naturalidad y variante | Si una persona sorda de esa región la reconocería como correcta |

Reglas operativas propuestas:

1. El video maestro de cada variante lo graba una persona sorda o un intérprete y lo aprueban los dos tipos de revisores antes de abrir la captura de esa frase.
2. Un revisor no puede validar sus propias tomas.
3. Las calificaciones se guardan en la toma (`status.reviews`) y sirven después para calibrar los umbrales del feedback de la App (R-11).
4. Un paquete se publica cuando cada frase tiene al menos su meta de tomas validadas por región **[S9]**; el curador genera el manifiesto y la versión.
5. Si alguien revoca su consentimiento, sus tomas pasan a Retirado y la siguiente versión del paquete ya no las incluye; las versiones anteriores se marcan como obsoletas.

## Preguntas abiertas y siguiente paso

Estas preguntas deben responderse con el DIF y la comunidad antes de cerrar el PRD; cada una cambia un requisito o un riesgo de arriba.

- [ ] ¿Quién es el responsable legal del tratamiento de datos: el proyecto universitario, el DIF o ambos? (R-08, **[S5]**)
- [ ] ¿Cuántos intérpretes certificados y personas sordas validadoras puede comprometer el DIF, y con qué horas por semana? (**[S2]**)
- [ ] ¿Qué asociación de personas sordas de Michoacán participa en la gobernanza de los datos y cómo se reconoce o compensa a los señantes? (R-09, R-10)
- [ ] ¿Cuáles son exactamente las 15 a 20 frases del paquete "Urgencias y Primer Contacto" y en qué diálogos se usan? (**[S1]**)
- [ ] ¿Qué regiones entran en la v1.0: solo Michoacán, o Michoacán y Centro? (R-02)
- [ ] ¿Existe una convención de glosas que el DIF ya use? (**[S6]**)
- [ ] ¿Bajo qué licencia se publicará el dataset abierto y qué parte queda reservada para el licenciamiento B2G? (R-09)
- [ ] ¿Se puede colaborar con CICESE para reutilizar su corpus de 121 señas de emergencias médicas? (**[S8]**)

**Siguiente paso: Fase 2 (Product Manager).** Con este análisis se puede escribir el PRD con dos épicas, priorizando la Épica 1 (LSM Data Studio) y usando RF-01 a RF-24 como base de sus historias de usuario.
