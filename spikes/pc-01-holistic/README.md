# PC-01 · MediaPipe Holistic en el navegador

Prueba de concepto **desechable** (la versión de la app será `packages/capture`). Responde una pregunta: **¿la laptop de la demo sostiene 20 cuadros por segundo detectando cuerpo, rostro y manos con MediaPipe Holistic?** Si sí, AD-02 se sostiene. El resultado se anota en [`pc-01-resultado.md`](../../docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/pc-01-resultado.md).

La página:

1. Abre la cámara a 1280 × 720 (o 640 × 480) y 30 fps.
2. Corre en cada cuadro uno de tres **modelos** de `@mediapipe/tasks-vision` **1.3.0**, con GPU (si falla, cae a CPU y lo avisa):
   - **Holistic con blendshapes** (AD-02 tal cual).
   - **Holistic sin blendshapes**.
   - **Separados**: PoseLandmarker lite + HandLandmarker en cada cuadro y FaceLandmarker solo cada 3 cuadros.
3. Dibuja cuerpo (verde), rostro (blanco), mano izquierda (azul) y mano derecha (naranja).
4. Muestra en vivo fps, latencia, puntos por cuadro (553 con todo a la vista) y _blendshapes_ (52).
5. **Medir 60 s:** guarda la media de fps y el percentil 5 en un reporte en Markdown.
6. **Grabar toma**, de dos formas:
   - **Grabar video y extraer después:** graba la cámara como video sin analizar, luego lo reproduce en cámara lenta y saca los landmarks de cada cuadro. El video solo vive en memoria y se descarta.
   - **Analizar en vivo:** guarda los landmarks mientras graba (salen a los fps que alcance el equipo).

   La toma se guarda en `.lsm.json.gz` con el codec de PC-03, se vuelve a leer y se anota en el reporte.

## Cómo correrla en tu laptop (Windows, paso a paso)

### 0. Lo que necesitas una sola vez

1. **Node.js 22 o superior.** Abre _PowerShell_ y escribe `node -v`. Si dice `v22.18` o mayor (o `v24...`), ya está. Si no, descarga la versión **LTS** de <https://nodejs.org> e instálala con las opciones por defecto; cierra y vuelve a abrir PowerShell.
2. **Git.** `git -v` en PowerShell. Si no lo tienes: <https://git-scm.com/download/win>.
3. **VS Code** (ya lo tienes).

### 1. Bajar el código

Primera vez (en PowerShell, en la carpeta donde guardas tus proyectos):

```powershell
git clone https://github.com/SDmny/signs.git
cd signs
git checkout claude/project-thread-5xseuy
```

Si ya tenías el repositorio clonado:

```powershell
cd signs
git fetch origin
git checkout claude/project-thread-5xseuy
git pull
```

> Cuando el PR se fusione, esto vive en `develop`: `git checkout develop` y `git pull`.

### 2. Abrir en VS Code e instalar

1. En VS Code: _Archivo → Abrir carpeta..._ y elige `signs`.
2. Abre la terminal integrada: _Terminal → Nueva terminal_ (o `Ctrl + ñ`).
3. Escribe:

```powershell
cd spikes/pc-01-holistic
npm install
```

`npm install` baja las librerías que dice `package.json` (MediaPipe, Vite, TypeScript) a la carpeta `node_modules`. Tarda uno o dos minutos la primera vez.

### 3. Arrancar el servidor local

```powershell
npm run dev
```

La primera vez descarga el modelo `holistic_landmarker.task` (13.7 MB) y comprueba su huella sha256. Luego verás algo como `Local: http://localhost:5173/` y se abrirá el navegador. Si no se abre, copia esa dirección en **Chrome**.

- Para detener el servidor: en la terminal, `Ctrl + C`.
- Si usas Claude Code dentro de VS Code, puedes pedirle "corre `npm run dev` en `spikes/pc-01-holistic`".

### 4. Medir

En la página:

1. Escribe la marca y modelo de tu laptop en **5 · Reporte** (se guarda solo).
2. **Delegado GPU**, resolución 1280 × 720 → **Iniciar cámara** → acepta el permiso de cámara.
3. Colócate a 1–1.5 m, con cabeza, hombros y manos a la vista. Revisa:
   - ¿Ves las cuatro capas dibujadas? ¿"puntos en el cuadro" llega a **553**? ¿_blendshapes_ **52**?
   - Levanta **solo tu mano derecha**: debe pintarse **naranja** y marcarse "mano der". (Así comprobamos que MediaPipe nombra las manos desde tu punto de vista y no al revés.)
4. Con **buena luz**, pulsa **Medir 60 s** y durante el minuto mueve las manos como si señaras.
5. Cambia a **Delegado CPU**, pulsa **Reiniciar con estas opciones** y mide otros 60 s.
6. Baja la luz (apaga la luz del techo o ponte de espaldas a la ventana), elige **Luz: baja** y repite GPU y CPU.
7. Repite los pasos 2–6 en **Edge** (abre `http://localhost:5173/` en Edge). Cada navegador guarda su propio reporte.
8. **Grabar una toma:** en Chrome con GPU, elige 5 s, pulsa **Grabar**, haz una seña tras la cuenta de 3 y pulsa **Descargar**.

Mientras mides, deja cerrados otros programas pesados (juegos, videollamadas) y la laptop **conectada a la corriente**: en batería Windows baja la velocidad del procesador y la GPU.

### 4 bis. Segunda ronda (después de la primera medición)

La primera ronda dio 8 fps con Holistic, así que medimos las alternativas. En **Chrome**, conectada a la corriente, con buena luz y resolución 1280 × 720:

1. **Modelo: Holistic sin blendshapes**, GPU → Iniciar → **Medir 60 s**.
2. **Modelo: Separados**, GPU → Reiniciar → **Medir 60 s**. Levanta solo la mano derecha: debe verse naranja.
3. **Separados** con CPU → **Medir 60 s**.
4. **Modelo: Holistic con blendshapes**, GPU, **Cómo: Grabar video y extraer después**, 5 s → Grabar. Espera a que termine la extracción (unos 30 s) y descarga la toma.
5. Lo mismo con **10 s**.

### 5. Qué reportar

- En cada navegador: **Copiar reporte** y pega el texto en el hilo del proyecto (son dos bloques, uno de Chrome y uno de Edge).
- Sube el archivo `pc01-....lsm.json.gz` que descargaste (queda en tu carpeta _Descargas_).
- Si algo falla, una captura de pantalla de la página y lo que diga la terminal.

## Para quien desarrolla

```bash
npm install
npm run dev         # servidor local con recarga en caliente (http://localhost:5173)
npm run typecheck   # revisión de tipos con tsc
npm run build       # versión de producción en dist/
npm run smoke       # tras build: Chromium sin pantalla con cámara simulada
node --test 'src/*.test.ts'   # pruebas de unidad (desde esta carpeta)
```

| Archivo | Qué hace |
|---|---|
| `index.html`, `src/style.css` | La página |
| `src/main.ts` | Cámara, bucle por cuadro, dibujo, botones (pegamento con el DOM) |
| `src/stats.ts` | Medidor: fps por segundo, media, percentil 5, latencia, detecciones |
| `src/engines.ts` | Los tres modelos (Holistic, sin blendshapes, separados) detrás de una misma interfaz |
| `src/combine.ts` | Junta pose, manos y rostro del modo separado en la forma de Holistic; asigna manos por cercanía a las muñecas |
| `src/offline.ts` | Graba video con MediaRecorder y extrae los landmarks después en cámara lenta |
| `src/take.ts` | Copia los resultados a arreglos preasignados y arma la toma con el codec de PC-03 |
| `src/report.ts` | Reporte en Markdown |
| `scripts/fetch-assets.mjs` | Copia el WebAssembly de MediaPipe y descarga el modelo (con sha256) a `public/mediapipe/` |
| `scripts/smoke.mjs` | Prueba de humo de la CI |

Notas:

- La normalización por cuadro (centro y ancho de hombros, `norm_version: "0.0.0-pc01"`) es provisional; la v1 es AD-06.
- La detección corre en el hilo principal. Moverla a un Web Worker es PC-02.
- La CI no tiene cámara ni GPU: comprueba que todo carga y que la toma se lee, pero los fps reales solo salen de la laptop.
