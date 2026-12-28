---
template: arch-spine
status: final
title: "Fase 3 Architect: arquitectura del ecosistema LSM"
date: 2026-12-07
author: SD
original: https://claude.ai/artifact/QdZAXCA5QgKZUezF7vxSQp
---

# Fase 3 Architect: arquitectura del ecosistema LSM

> Copia en Markdown del documento original ([Claude Doc](https://claude.ai/artifact/QdZAXCA5QgKZUezF7vxSQp), 2026-12-07), convertida el 2026-12-08 para que los agentes de BMAD la lean. Desde ahora esta copia en el repositorio es la versión de referencia: los cambios se hacen aquí, por PR.
>
> **Actualizada el 2026-12-13** con el resultado de las pruebas de concepto PC-01 a PC-06: AD-02, AD-07, AD-08 y AD-11 cambian, nace AD-12 (deletreo) y el esquema de toma 1.1.0 suma `capture.device`, `capture.session_id`, `capture.calibration` y `entry.kind = fingerspelling`.

## Resumen y decisiones clave

La arquitectura pone todo el cómputo de visión e inferencia en el navegador y usa Supabase solo para guardar, coordinar y aplicar permisos. Una única app Next.js sirve al Data Studio, al Simulador y al modo vocabulario; Python vive aparte y solo entrena. Este documento implementa el [PRD v0.2](../prd-beta-lsm/prd-beta-lsm.md) y el esquema de la [Fase 1](../brief-lsm-data-studio/brief-lsm-data-studio.md).

| ID | Decisión | Por qué | Alternativa descartada |
|---|---|---|---|
| AD-01 | Una app Next.js (App Router, TypeScript) con rutas `/studio`, `/sim` y `/vocab`, instalable como PWA | Un solo despliegue y un solo código de cámara para los tres módulos | Dos apps separadas |
| AD-02 | MediaPipe de `@mediapipe/tasks-vision` 1.3.0 en modo `VIDEO`. **Studio:** se graba video y los landmarks se extraen después, cuadro por cuadro, con Holistic Landmarker con _blendshapes_. **Simulador y tarjetas:** en vivo con PoseLandmarker lite + HandLandmarker en cada cuadro y FaceLandmarker cada 3 cuadros (~10 fps con GPU); el reconocedor se entrena con tomas reducidas a 10 fps. `capture.extractor.name` dice qué motor produjo cada toma (decisión de SD, 2026-12-09, [PC-01](../tickets/epic-pruebas-de-concepto/pc-01-resultado.md)) | Holistic en vivo dio 8 fps en la laptop de la demo (Intel UHD); extraer después conserva todos los cuadros de la cámara, y los modelos separados son los más rápidos en vivo | Holistic en vivo a 20 fps (no alcanza); exigir otra laptop |
| AD-03 | Supabase: Postgres, Auth, Storage; reglas de negocio en funciones SQL y políticas por fila | Los permisos viven en la base y no se pueden saltar desde el cliente | FastAPI como capa intermedia desde el inicio |
| AD-04 | Roles con el patrón oficial de Supabase: tabla `user_roles`, _custom access token hook_ que añade `user_role` al JWT y función `authorize()` en las políticas ([guía RBAC](https://supabase.com/docs/guides/database/postgres/custom-claims-and-role-based-access-control-rbac)) | Patrón documentado y probado | Roles solo en la interfaz |
| AD-05 | Archivo de toma: JSON con metadatos y arreglos int16 en base64, comprimido con gzip | Legible, autocontenido y menor a 1 MB por 5 s | Video, CSV, Protocol Buffers |
| AD-06 | Normalización como función versionada (`norm_version`), implementada idéntica en TypeScript y Python y probada con vectores dorados | El modelo y el cliente deben ver exactamente los mismos números | Normalizar solo en Python |
| AD-07 | PyTorch para entrenar, exportación a ONNX, ejecución con ONNX Runtime Web **solo WASM** (`onnxruntime-web/wasm`, 1.31.1) (decisión de SD, 2026-12-12, [PC-04](../tickets/epic-pruebas-de-concepto/pc-04-resultado.md)) | Modelos pequeños y sin servidor. En la laptop de la demo WASM tarda 5.7 ms p50 y WebGPU 21.3 ms (mover datos a la GPU cuesta más que el cálculo), y el paquete con WebGPU pesa el doble (29.5 MB contra 14.8 MB) | WebGPU si existe; TensorFlow.js o LiteRT |
| AD-08 | Retroalimentación por plantillas: distancia por capa contra la plantilla de referencia de cada frase, alineada con DTW. **Manos y trayectoria:** plantillas y umbrales calculados con tomas pasadas por la simulación en vivo (10 fps, rostro cada 3 cuadros), no con las tomas a ~20 fps. **Cejas:** regla explícita por frase con la distancia ceja-ojo medida con los puntos del rostro, relativa a una calibración neutral de cada persona al inicio de la sesión; no el valor crudo del _blendshape_. Una frase reconocida con la regla de cejas fallida cuenta como "reconocida con corrección" (decisión de SD, 2026-12-12, [PC-04](../tickets/epic-pruebas-de-concepto/pc-04-resultado.md)) | Explica qué falló aunque haya pocos datos. Con tomas reales, los _blendshapes_ de cejas no distinguen sí/no de qu, y los umbrales calculados con tomas grabadas pusieron en rojo casi todos los aciertos en vivo | Solo la probabilidad del clasificador |
| AD-09 | Repetición espaciada con [ts-fsrs](https://cdn.jsdelivr.net/npm/ts-fsrs@5.4.1/README.md) (algoritmo FSRS) y progreso en IndexedDB | Algoritmo abierto y moderno; el progreso no sale del dispositivo | SM-2 propio |
| AD-10 | Paquetes y modelos se publican como artefactos inmutables con manifiesto y hash, y se cachean en el dispositivo | Versionado rastreable y uso sin conexión | Leer siempre de la base en vivo |
| AD-12 | Deletreo y números con un modelo aparte, solo de la mano dominante (63 valores por cuadro, ventana de 0.45 s), con máscara por tipo de respuesta (`deletreo` o `numero`). El Simulador **verifica contra la respuesta esperada** letra por letra (alineación forzada) en vez de transcribir libre, y exige al menos 15 fps del detector de manos para deletrear. El Studio graba ráfagas de letras y números y además ~30 palabras deletreadas × 3 tomas, solo mano (decisión de SD, 2026-12-13, [PC-06](../tickets/epic-pruebas-de-concepto/pc-06-resultado.md)) | Transcribir libre dio 2 de 15 palabras exactas en vivo; verificar dio 8 de 15 con 3 % de letras al azar aceptadas. Las letras sueltas no enseñan las transiciones, que es donde están los errores | Transcribir libre y comparar el texto; usar el modelo de frases para letras |
| AD-11 | Beta en la capa gratuita: Supabase Storage guarda solo las tomas publicadas en un paquete (y, mientras dura, las que están en revisión); borradores, rechazadas y retiradas se quedan en el dispositivo del autor o se borran, y la fila conserva ruta y sha256. Si el DIF se suma y crece el volumen, los archivos pasan a Cloudflare R2 (10 GB gratis) y Supabase sigue con la base, Auth y los permisos (decisión de SD, 2026-12-09, [PC-05](../tickets/epic-pruebas-de-concepto/pc-05-resultado.md)) | Medido con tomas reales (PC-04 y PC-06): frases y vocabulario con Holistic ≈0.65 GB, letras y números solo mano < 0.01 GB, videos maestros 0.1 a 0.25 GB; total 0.75 a 0.9 GB de 1 GB. Cabe, pero justo; SD decidió el 2026-12-12 no aplicar delta ni R2 todavía | Supabase Pro (25 USD al mes) desde el inicio |

## Vista general

Los tres módulos comparten un núcleo en el navegador que ve la cámara, extrae landmarks e infiere; solo el Data Studio envía datos, y solo tomas de quien dio su consentimiento.

```mermaid
flowchart TB
  subgraph Modulos[" "]
    ST[Data Studio<br/>graba, revisa y publica tomas]
    SIM[Simulador<br/>diálogos con retroalimentación]
    VOC[Vocabulario<br/>tarjetas y repetición espaciada]
  end
  CORE[Núcleo en el navegador: los datos del estudiante no salen de aquí<br/>MediaPipe Holistic · ONNX Runtime Web y DTW · IndexedDB y service worker]
  ST --> CORE
  SIM --> CORE
  VOC --> CORE
  subgraph Supabase
    AUTH[Auth<br/>invitaciones y roles en el JWT]
    PG[Postgres<br/>tablas y funciones de estado<br/>políticas por fila por rol]
    STO[Storage<br/>tomas y videos maestros<br/>paquetes y modelos]
  end
  CORE -- inicia sesión --> AUTH
  CORE -- funciones de estado --> PG
  STO -- paquetes y modelos --> CORE
  CORE -- tomas --> STO
  STO -- paquete publicado --> ML[Entrenamiento ml/<br/>PyTorch, normalización v1<br/>exporta ONNX y plantillas]
  ML -- modelo --> STO
```

Python corre en el equipo del autor o en la CI, nunca en el navegador del estudiante.

_componentes y flujos de datos · 3 módulos, 3 servicios de Supabase, entrenamiento_

El Simulador y el Vocabulario solo descargan paquetes y modelos; el entrenamiento lee paquetes publicados y devuelve modelos, sin tocar tomas en borrador.

## Estructura del monorepo

Un repositorio con pnpm workspaces para TypeScript y un proyecto Python independiente en `ml/`. Los paquetes compartidos existen para que Studio, Simulador y vocabulario usen exactamente el mismo código de cámara, formato y normalización.

```
lsm/
├─ apps/
│  └─ web/                    Next.js: /studio, /sim, /vocab, /admin
│     ├─ app/                 rutas y layouts por módulo
│     ├─ features/            studio/, sim/, vocab/, auth/
│     └─ public/models/       holistic_landmarker.task (versión fijada)
├─ packages/
│  ├─ schema/                tipos TS + JSON Schema de sample, package, model
│  ├─ capture/               worker de MediaPipe, buffer de cuadros, verificación previa
│  ├─ codec/                 codificar y decodificar tomas (int16, base64, gzip)
│  ├─ norm/                  normalización v1 en TS + vectores dorados
│  ├─ inference/             ONNX Runtime Web (solo WASM), segmentación, DTW, retroalimentación, verificación de deletreo
│  └─ ui/                    (no se crea mientras haya una sola app: los componentes viven en apps/web/components)
├─ supabase/
│  ├─ migrations/            tablas, funciones, políticas por fila
│  ├─ seed/                  catálogo beta y cuentas demo
│  └─ tests/                 pruebas de políticas por rol (pgTAP)
├─ ml/                       Python: datos, normalización, entrenamiento, exportación
│  ├─ lsm_ml/norm.py         normalización v1 (misma salida que packages/norm)
│  ├─ train_phrases.py
│  ├─ train_signs.py
│  └─ export_onnx.py
├─ fixtures/golden/          tomas de prueba y salidas esperadas compartidas por TS y Python
└─ docs/                     PRD, arquitectura, historias
```

El directorio `fixtures/golden/` es el contrato entre TypeScript y Python: la CI falla si `packages/norm` y `ml/lsm_ml/norm.py` no producen la misma salida dentro de una tolerancia de 1e-5.

## Modelo de datos y permisos

La base guarda metadatos, estados y relaciones; los landmarks y videos viven en Storage y la base solo guarda su ruta y hash. Ningún cliente cambia un estado con un `UPDATE` directo: todas las transiciones pasan por funciones SQL que validan rol, consentimiento y reglas de revisión.

### Tablas

| Tabla | Contenido principal |
|---|---|
| `profiles` | Usuario: nombre visible, perfil de señante (sordo, intérprete, aprendiz, autor beta), región, mano dominante, institución, `is_demo`, activa o no |
| `institutions` | Nombre de cada institución. Solo se anota en la cuenta para filtrar y contar: no limita lo que se ve |
| `invitations` | Correo, rol, perfil, institución y `is_demo` de quien aún no tiene cuenta, con el sha256 del código de su enlace y su vencimiento (7 días) |
| `user_roles` | Usuario y rol: `admin`, `curator`, `interpreter_validator`, `deaf_validator`, `contributor`, `student` |
| `role_permissions` | Rol y permiso, por ejemplo `sample.review` o `package.publish` |
| `consents` | Versión del texto, alcances (entrenamiento, publicación abierta, uso comercial, video), firma y revocación |
| `packages` | Paquete temático: nombre, categoría, perfiles a los que aplica |
| `entries` | Frase o seña suelta (`kind`): glosa, español, categoría, notas, rasgos no manuales en JSON (por frase o por seña), tipo de respuesta, tomas que se piden |
| `entry_signs` | Señas sueltas que componen una frase, en orden |
| `variants` | Variante regional de una entrada y ruta de su video maestro |
| `samples` | Toma: variante, señante, consentimiento, ruta y sha256 del archivo, `provenance` (`beta`, `demo`, `real`), estado, calidad |
| `reviews` | Revisión: toma, revisor, tipo (intérprete o persona sorda), calificaciones de la rúbrica, decisión, comentario |
| `dialogs` | Guion de un escenario del simulador en JSON, por paquete y perfil |
| `package_versions` | Versión publicada: semver, `norm_version`, ruta del manifiesto, quién y cuándo |
| `package_version_samples` | Qué tomas entraron a cada versión |
| `models` | Modelo entrenado: tipo (frases o señas), versión, versión de paquete de origen, ruta ONNX, métricas |
| `audit_log` | Actor, acción, entidad, fecha y detalle; solo inserción |

### Funciones de transición

- `save_entry(...)`: crea o edita una entrada con su variante y sus señas en una transacción; corre con los permisos de quien llama, así que deciden las políticas RLS.
- `catalog_sample_counts()`: tomas por entrada y estado, sin exponer las filas de `samples`.
- `create_sample(…)`: registra un Borrador con su ruta y sha256, sin archivo en Storage (AD-11). La base decide la procedencia según la cuenta. Repetirla con el mismo id no duplica la fila. `discard_sample(sample_id)` pasa el borrador propio a Rechazado.
- `trim_sample(…)`: registra el recorte de una toma propia como un Borrador nuevo con `derived_from`; copia variante, sesión, consentimiento y procedencia de la original, que no cambia (INV-E01-1).
- `retire_sample(sample_id)`: el autor pasa su toma de `validado_autor` a Retirado. Devuelve si la app debe borrar el archivo de Storage: no se borra si la toma ya está en una versión publicada (INV-4).
- `submit_sample(sample_id)`: Borrador a En revisión; exige consentimiento vigente, el archivo en Storage y calidad mínima (20 fps; rostro y mano dominante en 80 % de los cuadros). Las tomas `beta` van a `validado_autor` con `author_validate_sample`.
- `review_sample(sample_id, scores, decision, comment)`: guarda la revisión; impide revisar tomas propias; con una aprobación de cada tipo pasa a Validado, con un rechazo a Rechazado, con decisiones opuestas a Arbitraje.
- `arbitrate_sample(sample_id, decision)`: solo `curator`.
- `publish_package_version(package_slug, version, notes)`: solo `curator` o `admin`, nunca una cuenta demo; toma las muestras elegibles, escribe el manifiesto y congela la versión. En la beta entran las `validado_autor` con procedencia `beta` y consentimiento vigente; si entra un recorte, su original no. La base guarda el texto exacto del manifiesto con su sha256 y la app lo sube a `packages/{paquete}/{versión}.json`; si la subida se corta, se repite sin publicar de nuevo. Los archivos publicados no se reemplazan ni se borran de Storage.
- `package_catalog()`: contenido de `packages/catalog.json`, con la última versión no obsoleta de cada paquete.
- `revoke_consent(consent_id)`: marca la revocación y pasa a Retirado todas las tomas ligadas.

Cada función escribe en `audit_log` dentro de la misma transacción.

### Matriz de permisos

| Capacidad | admin | curator | interpreter_validator | deaf_validator | contributor | student |
|---|---|---|---|---|---|---|
| Gestionar cuentas y roles | Sí | No | No | No | No | No |
| Editar catálogo y variantes | Sí | Sí | No | No | No | No |
| Grabar y enviar tomas propias | Sí | Sí | Sí | Sí | Sí | No |
| Ver tomas ajenas | Sí | Sí | Solo en su bandeja | Solo en su bandeja | No | No |
| Revisar tomas | No | No | Sí | Sí | No | No |
| Arbitrar y publicar paquetes | Sí | Sí | No | No | No | No |
| Ver bitácora | Sí | No | No | No | No | No |
| Descargar paquetes publicados y modelos | Sí | Sí | Sí | Sí | Sí | Sí |

Los videos maestros de paquetes publicados se sirven con URLs firmadas de vida corta y cada firma queda en la bitácora. Las cuentas `is_demo` solo ven y generan datos `demo`, que ninguna función de publicación acepta.

Desde la Historia 1.7 la matriz está completa en las políticas, con una prueba pgTAP por celda. «Solo en su bandeja» devuelve 0 filas hasta que la Historia 1.8 cree las asignaciones. Descargar un paquete publicado da acceso a su manifiesto y su modelo, no a los archivos de las tomas. Las cuentas se administran solo con funciones que dejan bitácora: `create_invitation`, `renew_invitation`, `cancel_invitation`, `update_account` y `set_account_active` (esta también cierra las sesiones y bloquea la cuenta en Auth). Siempre queda al menos un Administrador activo que no es demo.

## Formato del archivo de toma

Se adopta el esquema de la Fase 1 con reglas binarias cerradas: cada toma es un archivo `<sample_id>.lsm.json.gz` en Storage, inmutable una vez enviado a revisión. Un recorte genera una toma nueva; nunca se reescribe el archivo.

### Reglas de codificación

| Campo | Tipo | Forma | Escala y notas |
|---|---|---|---|
| `pose`, `face`, `left_hand`, `right_hand` | int16 little-endian, base64 | cuadros × puntos × 3 (x, y, z), orden por cuadro | valor = entero × 0.0001; cubre de −3.27 a 3.27, suficiente para puntos algo fuera del cuadro |
| `pose_world` | int16 little-endian, base64 | cuadros × 33 × 3 | metros = entero × 0.0001 |
| `pose_visibility` | uint8, base64 | cuadros × 33 | valor = entero / 255 |
| `face_blendshapes` | uint8, base64 | cuadros × 52, en el orden de MediaPipe | valor = entero / 255 |
| `mask.face`, `mask.left_hand`, `mask.right_hand` | bitset, base64 | ⌈cuadros / 8⌉ bytes | 1 = detectado; si es 0, los valores del cuadro son 0 |
| `timestamps_ms` | uint32 little-endian, base64 | cuadros | milisegundos desde el inicio de la toma |
| `normalization.per_frame` | float32 little-endian, base64 | cuadros × 3 | centro x, centro y y escala del cuerpo por cuadro |

Cambios frente a la Fase 1: se agregan `provenance` (`beta`, `demo`, `real`) y `entry.kind` (`phrase` o `sign`), la visibilidad de pose pasa a uint8 y los estados y revisiones salen del archivo hacia la base, porque cambian después de grabar.

Cambios que salieron de las pruebas de concepto (todos entran en 1.1.0, porque ninguna toma real se ha guardado todavía con el esquema final):

- `capture.device` es obligatorio con `width` y `height` de la imagen: la normalización v1 corrige la relación de aspecto con ellos (PC-04, hallazgo 4).
- `capture.session_id` es obligatorio: la evaluación se parte por sesión de grabación (Historia 2.1).
- `capture.extractor.name` dice qué motor produjo la toma: `mediapipe-holistic-tasks-vision`, `mediapipe-separados-tasks-vision` o `mediapipe-hand-tasks-vision` (PC-01, PC-06).
- `entry.kind` suma `fingerspelling` (letra, número o palabra deletreada). Esas tomas usan el extractor de mano y guardan solo `dominant_hand` y su máscara; las capas `pose`, `face` y `face_blendshapes` son obligatorias solo para `phrase` y `sign` (PC-06).
- `capture.calibration` (opcional): rostro neutral de la sesión (distancia ceja-ojo media) para la regla de cejas de AD-08.
- Storage sirve las tomas como `application/gzip` y sin `Content-Encoding`, y el lector acepta ambos casos (PC-04, hallazgo 7).
- La orientación de la cabeza (matriz de transformación facial) queda fuera de 1.1.0; agregarla será un cambio MENOR.

### JSON Schema (resumen)

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://lsm.example/schema/sample/1.1.0",
  "type": "object",
  "required": ["schema", "schema_version", "sample_id", "provenance", "entry", "signer", "capture", "landmarks", "normalization", "quality"],
  "properties": {
    "schema": { "const": "lsm-studio/sample" },
    "schema_version": { "type": "string", "pattern": "^1\\.\\d+\\.\\d+$" },
    "sample_id": { "type": "string" },
    "provenance": { "enum": ["beta", "demo", "real"] },
    "entry": {
      "type": "object",
      "required": ["entry_id", "variant_id", "kind", "gloss"],
      "properties": {
        "kind": { "enum": ["phrase", "sign", "fingerspelling"] },
        "segments": { "type": "array", "items": { "$ref": "#/$defs/segment" } }
      }
    },
    "signer": {
      "type": "object",
      "required": ["signer_id", "profile", "region", "dominant_hand", "consent_id"],
      "properties": {
        "profile": { "enum": ["sordo", "interprete", "aprendiz", "autor_beta"] },
        "dominant_hand": { "enum": ["left", "right"] }
      }
    },
    "capture": {
      "type": "object",
      "required": ["captured_at", "session_id", "device", "extractor", "frame_count", "timestamps_ms"],
      "properties": {
        "frame_count": { "type": "integer", "minimum": 5, "maximum": 600 },
        "device": { "type": "object", "required": ["width", "height"] }
      }
    },
    "landmarks": { "$ref": "#/$defs/landmarks" },
    "normalization": {
      "type": "object",
      "required": ["norm_version", "per_frame"]
    }
  },
  "$defs": {
    "segment": {
      "type": "object",
      "required": ["gloss", "start_frame", "end_frame"]
    },
    "landmarks": {
      "type": "object",
      "required": ["encoding", "pose", "face", "left_hand", "right_hand", "mask", "face_blendshapes"]
    }
  }
}
```

El esquema completo vive en `packages/schema` y se publica con cada versión; un validador en `packages/codec` y otro en `ml/` rechazan archivos que no lo cumplan. El límite de 600 cuadros equivale a 20 s a 30 fps; el mínimo baja a 5 cuadros porque una repetición de letra dura ~0.9 s a 10 fps (PC-06).

## Pipeline de captura en el navegador

El mismo módulo `packages/capture` sirve para grabar en el Studio y para practicar en el Simulador y en las tarjetas; solo cambia qué se hace con los cuadros al final.

1. **Cámara.** `getUserMedia` pide 1280 × 720 a 30 fps; si el equipo no lo da, se acepta 640 × 480 y se anota en `capture.device`.
2. **Detección por cuadro.** Con `requestVideoFrameCallback` (o `requestAnimationFrame` como respaldo) se llama `detectForVideo(video, timestamp)`, delegado GPU y respaldo CPU. En la vista previa y en el Simulador corre el motor de modelos separados (AD-02). Al grabar en el Studio, la cámara se guarda como video con `MediaRecorder` sin analizar; al terminar, el video se decodifica cuadro por cuadro (WebCodecs, con la biblioteca `mediabunny`) y Holistic con `outputFaceBlendshapes: true` extrae los landmarks. El video solo vive en memoria y se descarta tras extraer. Hasta la Historia 1.4 se reproducía en pausas: con la cámara encendida al mismo tiempo, un equipo lento se saltaba cuadros.
3. **Buffer.** Los resultados se copian a arreglos `Float32Array` preasignados (anillo de 20 s), sin crear objetos por cuadro, para no provocar pausas del recolector de basura.
4. **Dibujo.** Un `canvas` encima del video dibuja pose, manos y rostro con colores fijos por capa.
5. **Verificación previa.** Sobre una ventana de 1 s se calculan encuadre (hombros y caderas visibles), detección de cada mano y rostro, y fps real; el botón de grabar se habilita cuando todo pasa. La vista previa en vivo corre a ~8-10 fps en la laptop de la demo y alcanza para encuadrar; los 20 fps de NFR1 se exigen a la toma extraída, no a la vista previa (PC-01).
6. **Máquina de estados de la toma.** Inactivo, cuenta regresiva (3 s), grabando, extrayendo, fin. Una toma dura 6 s y pide empezar y terminar con las manos abajo: en PC-04, 49 de 80 tomas de 5 s empezaron o acabaron con las manos arriba. La extracción sigue mientras se prepara la siguiente toma y se detiene durante la cuenta regresiva y la grabación, para que la cámara no pierda cuadros. En esos segundos la vista previa solo busca la pose, hasta 5 veces por segundo, para saber si bajaron las manos.
7. **Codificación.** Un Web Worker cuantiza a int16, arma el JSON, lo comprime con `CompressionStream('gzip')` y calcula el sha256.
8. **Envío.** El archivo sube a `samples/{signer_id}/{sample_id}.lsm.json.gz` en Storage y una llamada RPC cambia el estado. Sin red, el archivo queda en IndexedDB y se reintenta al volver la conexión. Por AD-11, el borrador se queda en el dispositivo y el archivo sube al enviarlo a revisión; si la toma se rechaza o se retira, se borra de Storage y la fila guarda su sha256.

**Medidas de la toma (Historia 1.4).** El porcentaje de cada mano se cuenta entre la primera y la última vez que alguna está arriba: antes y después están abajo a propósito y contarían como perdidas. `capture.calibration.brow_eye` es la distancia del centro de la ceja al centro del ojo entre el ancho del rostro (de comisura externa a comisura externa de los ojos), promedio de los dos lados y de los 2 s; así no cambia al acercarse a la cámara.

En el Simulador y el vocabulario los pasos 7 y 8 se sustituyen por la normalización y la inferencia locales, y los cuadros se descartan al terminar (NFR4).

**Métricas de MediaPipe.** `@mediapipe/tasks-vision` 1.3.0 manda a Google métricas de rendimiento y uso (no imágenes ni puntos) y no permite apagarlas. La app las bloquea con la política `connect-src` de `apps/web/next.config.ts`, que solo permite la propia app y Supabase (Historia 1.3).

**Detección en un Web Worker (PC-02, no se hizo).** Con AD-02 el Studio ya no extrae en vivo, así que el hilo principal no compite con la grabación; la detección se queda en el hilo principal y la codificación va en worker. Si el Simulador necesita liberar el hilo principal, se mide en la Historia 2.2.

## Pipeline de entrenamiento y exportación

El entrenamiento parte siempre de una versión publicada de paquete y produce un artefacto de modelo con su propia versión; nunca se entrena con tomas sueltas de la base.

1. **Descarga.** `python -m lsm_ml.export` lee el manifiesto de la versión, baja las tomas con la cuenta de quien lo corre, verifica cada sha256 y escribe un JSON por toma, `X.npy`, `y.npy` y las particiones por señante y por sesión.
2. **Normalización v1.** La misma de la Fase 1: origen en el punto medio de los hombros y escala por ancho de hombros; manos además en marco local (muñeca, escala muñeca a nudillo medio).
3. **Rasgos por cuadro (****`feature_version`**** f1).** Pose de cintura arriba (25 puntos × 3 = 75), ambas manos en marco del cuerpo (126) y en marco local (126), 52 _blendshapes_ y 2 máscaras de mano: 381 valores. Del rostro se usan los _blendshapes_ y no los 478 puntos, que pesan mucho y dicen poco más para la gramática.
4. **Remuestreo.** Cada toma se lleva a 64 cuadros por interpolación lineal. La normalización usa `capture.device` para la relación de aspecto.
5. **Aumentos.** Espejo con intercambio de manos (para zurdos), escala y rotación ligeras, deformación temporal, caída aleatoria de cuadros y de una mano, y **reducción a 10 fps con el rostro cada 3 cuadros**, para que el modelo vea lo mismo que en vivo (PC-01, PC-04).
6. **Modelos.** Uno para frases y otro para señas sueltas: Transformer pequeño (4 capas, dimensión 128) frente a GRU bidireccional (2 × 128); se elige el de mejor F1 con menos de 2 MB. Cada modelo tiene una clase "otra cosa" entrenada con movimientos sin significado; en PC-04 fue la clase débil (20 tomas no bastan), así que el paquete beta lleva más y más variadas (señas sueltas ajenas, gestos, rascarse, acomodarse). Un tercer modelo, de deletreo y números, sigue AD-12.
7. **Evaluación.** En la beta, partición por sesión de grabación; con datos reales, dejando fuera un señante a la vez. Se guardan exactitud, F1 macro y matriz de confusión.
8. **Plantillas de retroalimentación.** Por cada entrada se calcula una trayectoria promedio alineada con DTW y su dispersión por capa (manos, trayectoria, rostro), con las tomas pasadas por la simulación en vivo; de ahí salen los umbrales verde, amarillo y rojo (AD-08).
9. **Exportación.** ONNX (opset 17) con entrada fija `[1, 64, 381]`, plantillas en un binario float16 y un manifiesto de modelo.
10. **Registro.** El artefacto sube a Storage en `models/{kind}/{version}/` y se crea la fila en `models`.

### Manifiesto de modelo

```json
{
  "schema": "lsm-studio/model",
  "model_id": "phrases",
  "version": "0.1.0",
  "package": { "slug": "urgencias-primer-contacto", "version": "0.1.0-beta" },
  "norm_version": "v1",
  "feature_version": "f1",
  "input": { "name": "x", "shape": [1, 64, 381], "dtype": "float32" },
  "labels": ["phr_urg_001", "phr_urg_002", "…", "other"],
  "files": {
    "onnx": { "path": "model.onnx", "sha256": "…" },
    "templates": { "path": "templates.f16.bin", "sha256": "…" },
    "thresholds": { "path": "thresholds.json", "sha256": "…" }
  },
  "metrics": { "split": "by_session", "accuracy": null, "f1_macro": null },
  "trained_on": { "signers": 1, "provenance": ["beta"] }
}
```

El campo `trained_on` se muestra en la pantalla "Acerca de la beta", para que la demo diga con datos reales cuántas personas entrenaron el modelo.

## Versionado de paquetes y modelos

Cuatro cosas llevan versión propia y cada artefacto declara con cuáles es compatible; el cliente se niega a combinar piezas incompatibles en lugar de dar resultados erróneos.

| Qué | Formato | Sube MAYOR cuando | Sube MENOR cuando | Sube PARCHE cuando |
|---|---|---|---|---|
| Esquema de toma | `1.1.0` | Un campo cambia de significado o se quita | Se agrega un campo opcional | Se corrige la documentación |
| Paquete | `0.1.0-beta`, luego `1.0.0` | Se quitan entradas o cambia una glosa | Se agregan entradas o variantes | Se agregan o retiran tomas |
| Normalización y rasgos | `v1`, `f1` | Cualquier cambio numérico (se crea `v2` o `f2`) | No aplica | No aplica |
| Modelo | `0.1.0` | Cambian las etiquetas o la forma de entrada | Reentrenamiento con más datos | Ajuste de umbrales |

Reglas:

1. Una versión publicada de paquete es inmutable: su manifiesto lista tomas y hashes. Retirar una toma por revocación crea un PARCHE y marca la versión anterior como obsoleta.
2. Un modelo apunta a la versión exacta de paquete con la que se entrenó y declara `norm_version` y `feature_version`.
3. El índice `catalog.json` en Storage lista, por perfil, la última versión de cada paquete y su modelo vigente. El cliente lo consulta al abrir y descarga solo lo que cambió.
4. Las versiones `-beta` y los datos `beta` nunca se mezclan con `1.0.0` y posteriores; el paquete 1.0.0 empieza de cero con datos validados por la comunidad.
5. La CI publica con la etiqueta de git correspondiente (`pkg/urgencias@0.1.0-beta`, `model/phrases@0.1.0`) para poder reconstruir cualquier artefacto.

## Simulador y vocabulario en el cliente

El Simulador y el modo vocabulario comparten `packages/inference`: segmentan la seña, la clasifican con ONNX y la comparan con la plantilla para explicar qué corregir, todo sin red.

### Reconocimiento y retroalimentación

1. **Segmentación.** Inicio cuando una mano sale de la pose neutra; fin tras 0.5 s de vuelta a ella. Una toma de menos de 0.4 s se ignora.
2. **Clasificación.** La secuencia se normaliza, se remuestrea a 64 cuadros y pasa por el modelo; se acepta si la clase esperada tiene la mayor probabilidad y supera `minProb` (0.6 de inicio, hasta ~0.9 si "otra cosa" sigue fallando), y se rechaza si gana "otra cosa". Para respuestas deletreadas o numéricas se usa la verificación de AD-12.
3. **Comparación con la plantilla.** Se alinea con DTW contra la plantilla de la entrada esperada y se calcula una distancia por capa: configuración de manos, trayectoria y ubicación, y rasgos no manuales (_blendshapes_ de cejas, ojos, boca y orientación de cabeza).
4. **Mensaje.** Cada capa queda en verde, amarillo o rojo según `thresholds.json`. Los mensajes se generan con reglas sobre los rasgos no manuales que la frase declara; por ejemplo, si la frase pide cejas arriba y la distancia ceja-ojo quedó por debajo de la calibración neutral, se muestra "Sube las cejas: es una pregunta de sí o no" y la frase cuenta como reconocida con corrección. La capa rostro solo se muestra junto con esa regla (AD-08).
5. **Rendimiento.** Clasificación y DTW deben terminar en menos de 500 ms (NFR3) en un worker, con ONNX Runtime Web en WASM (AD-07). En PC-04 tardaron 33 a 94 ms después de bajar las manos; la respuesta llega ≈0.5 s después por la regla de fin (bajar `endHoldMs` a 0.3 s si se siente lento).
6. **Calibración.** Al iniciar la sesión, la persona mira la cámara 2 s con el rostro neutral; de ahí sale su distancia ceja-ojo de referencia. Si el detector de manos va por debajo de 15 fps, la app pide deletrear más despacio (AD-12).

### Diálogos

Un guion en `dialogs` es una lista de turnos: pregunta del personal (video y entrada del catálogo), entradas aceptadas como respuesta, respuesta del paciente en video y siguiente turno. El mismo guion sirve para los dos papeles del estudiante, personal o paciente; solo cambia quién seña frente a la cámara y quién sale en video. El motor de diálogo es una máquina de estados que no depende del modelo, para poder agregar escenarios sin código.

### Vocabulario

- Mazo por paquete con las señas sueltas y las de sus frases (`entry_signs`).
- Tarjeta de reconocimiento: video maestro y cuatro opciones, distractores elegidos de la misma categoría.
- Tarjeta de producción: palabra en español y evaluación con el modelo de señas sueltas y la misma retroalimentación por capa.
- Programación con ts-fsrs: tarjetas y registros de repaso en IndexedDB; la calificación de la tarjeta de producción se sugiere a partir del resultado y el estudiante puede cambiarla.

### Funcionamiento sin conexión

Un service worker guarda la app (estrategia _cache first_ para archivos versionados), el modelo de MediaPipe, los modelos ONNX, las plantillas y los videos de los paquetes descargados. Los artefactos se identifican por hash, así que una versión nueva se descarga junto a la anterior y se cambia cuando está completa. El progreso del estudiante vive solo en IndexedDB.

## Seguridad, privacidad y pruebas

La regla de privacidad es simple: del estudiante nunca sale nada, y de quien contribuye solo sale lo que su consentimiento permite, con registro de cada acceso.

### Seguridad y privacidad

- Políticas por fila en todas las tablas; el rol de servicio solo se usa en la CI de publicación, nunca en el navegador.
- Buckets de Storage privados: `samples/` solo para su dueño y los revisores asignados, `reference/` con URLs firmadas de 10 minutos, `packages/` y `models/` de lectura para usuarios autenticados.
- El consentimiento se guarda con la versión exacta del texto y del video en LSM que la persona vio; un cambio de texto exige volver a firmar (como pide la nueva LFPDPPP para finalidades nuevas).
- La revocación es una función de un solo paso; el siguiente PARCHE del paquete ya no incluye esas tomas.
- La bitácora es solo de inserción y la lee únicamente `admin`.
- Registro por invitación, sin alta abierta; las cuentas demo no pueden tocar datos `beta` ni `real`.
- Cabeceras de seguridad (CSP que permite WASM, permisos de cámara solo en las rutas que la usan).

### Estrategia de pruebas

| Nivel | Qué se prueba | Herramienta |
|---|---|---|
| Unidad TS | Codec, normalización, segmentación, DTW, máquina de diálogo, programación de tarjetas | `node:test` (Node 22.18+ ejecuta TypeScript directo; así se hizo en las pruebas de concepto) |
| Unidad Python | Lectura de tomas, normalización, rasgos, exportación | pytest |
| Contrato TS y Python | Misma salida sobre `fixtures/golden/` con tolerancia 1e-5 | `node:test` y pytest en la CI |
| Base de datos | Una prueba por rol y por función de transición, incluidos los intentos prohibidos | pgTAP con la CLI de Supabase |
| Paridad de modelo | La salida de ONNX en el navegador coincide con PyTorch sobre las mismas tomas | Playwright con una toma grabada como entrada |
| Extremo a extremo | Grabar con una cámara simulada (video de prueba), revisar, publicar, descargar y practicar | Playwright con `--use-file-for-fake-video-capture` en Chromium |
| Manual | Cámara real, luz, distancia, zurdos, celular | Lista de verificación antes de cada demo |

## Riesgos técnicos y siguiente paso

Las pruebas de concepto se hicieron antes de la Historia 1.1, porque cada una podía cambiar una decisión de arriba. Todas están cerradas.

| ID | Prueba de concepto | Qué decide | Criterio de éxito |
|---|---|---|---|
| PC-01 | Holistic Landmarker en Chrome y Edge con la versión fijada, con _blendshapes_ activos | Si AD-02 se sostiene | **Cerrada 2026-12-09:** 8 fps en vivo; AD-02 cambia a extracción posterior en el Studio y modelos separados en vivo ([resultado](../tickets/epic-pruebas-de-concepto/pc-01-resultado.md)) |
| PC-02 | MediaPipe dentro de un Web Worker | Dónde corre la detección | **No se hizo (2026-12-13):** con la extracción posterior de AD-02 deja de ser urgente; la detección se queda en el hilo principal y se vuelve a ver en la Historia 2.2 si hace falta |
| PC-03 | Codec de toma de 5 s | AD-05 | **Cerrada 2026-12-09:** 457 KB y error 5e-5; AD-05 se sostiene ([resultado](../tickets/epic-pruebas-de-concepto/pc-03-resultado.md)) |
| PC-04 | Modelo mínimo con 3 frases y 20 tomas cada una, de punta a punta hasta ONNX en el navegador | AD-07 y AD-08 | **Cerrada 2026-12-13:** paridad 1.2e-7, 5.7 ms p50, 7 de 7 frases en vivo; AD-07 solo WASM y AD-08 con umbrales en vivo y medida ceja-ojo ([resultado](../tickets/epic-pruebas-de-concepto/pc-04-resultado.md)) |
| PC-05 | Roles en el JWT con Supabase local y pgTAP | AD-04 | **Cerrada 2026-12-09:** AD-04 se sostiene con rol desde `invitations` e `is_demo` en el JWT; nace AD-11 ([resultado](../tickets/epic-pruebas-de-concepto/pc-05-resultado.md)) |
| PC-06 | Alfabeto manual y números en secuencia | Deletreo | **Cerrada 2026-12-13:** letras 82 % por repetición entre sesiones; transcribir libre falla, verificar contra lo esperado funciona; nace AD-12 ([resultado](../tickets/epic-pruebas-de-concepto/pc-06-resultado.md)) |

Otros riesgos:

- **Un solo señante.** El modelo puede fallar con otra persona en la demo; mitigación en el PRD (30 tomas variadas por frase y ensayo con otra persona).
- **Equipos lentos.** En la laptop de la demo Holistic da 8 fps en vivo y los modelos separados ~10 fps; el Simulador trabaja a 10 fps y el Studio extrae después (una toma de 5 s tarda unos 30 s). En celulares de gama baja puede ser menos; la grabación del Studio se limita a laptop.
- **Límites de capa gratuita de Supabase.** 1 GB de Storage queda justo (0.75 a 0.9 GB medidos); se mitiga con AD-11 (solo tomas publicadas en la nube, R2 si crece). Además: pausa tras 7 días sin uso, sin respaldos automáticos y correo de Auth limitado a 2 por hora (hace falta SMTP propio para invitar al DIF). Ver [PC-05](../tickets/epic-pruebas-de-concepto/pc-05-resultado.md).
- **Cambios de API de MediaPipe.** Versión fijada y modelo servido desde la app, sin depender de la CDN.

**Siguiente paso.** Con las pruebas cerradas, sigue la Historia 1.1 (base del proyecto). Las historias de las Épicas 1 y 2 ya incorporan lo aprendido (2026-12-13).
