# PC-04 · Reconocer 3 frases en el navegador con ONNX y DTW

Prueba de concepto **desechable** (la versión de la app será `packages/inference` y `ml/`). Responde dos preguntas de la arquitectura:

- **AD-07:** ¿un modelo entrenado en PyTorch, exportado a ONNX, corre en el navegador con ONNX Runtime Web, da **los mismos números** que en PyTorch (diferencia < 1e-4) y responde en **menos de 500 ms**?
- **AD-08:** ¿comparar el intento contra una plantilla con DTW **explica qué falló** (forma de la mano, movimiento, cara, cejas)?

El resultado se anota en [`pc-04-resultado.md`](../../docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/pc-04-resultado.md).

## Las piezas

```
pc-04-onnx/
├─ ml/                 Python: rasgos f1, aumentos, GRU, exportación ONNX, plantillas DTW
│  └─ lsm_pc04/train.py   python -m lsm_pc04.train [--synthetic]
├─ web/                Página (Vite + TypeScript)
│  └─ src/
│     ├─ features.ts   normalización v1 y 381 rasgos por cuadro (igual que features.py)
│     ├─ segment.ts    dónde empieza y acaba la seña (manos abajo = pose neutra)
│     ├─ model.ts      ONNX Runtime Web: carga, verifica sha256 y clasifica
│     ├─ dtw.ts        DTW por capa, semáforo y regla de cejas (igual que dtw.py)
│     └─ main.ts       la página: grabar, practicar, paridad y latencia
├─ fixtures/model-sintetico/   modelo de prueba entrenado con tomas inventadas (lo usa la CI)
└─ data/takes/         TUS tomas (no se suben a git: el repositorio es público)
```

La cámara y el grabador vienen de PC-01 (Holistic para grabar, "modelos separados" para practicar, como decidió AD-02) y el archivo de toma es el de PC-03.

## Conceptos, en corto

**Inferencia.** Entrenar es enseñarle al modelo con ejemplos (pesado, una vez, en Python). Inferir es usar el modelo ya entrenado para responder sobre un dato nuevo (ligero, cada vez que alguien seña). En la industria casi siempre se entrena en un lado (servidores, Python) y se infiere en otro (teléfono, navegador, servidor de producción).

**ONNX.** Un formato de archivo estándar para modelos, como el PDF para documentos: PyTorch, TensorFlow y otros exportan a `.onnx`, y cualquier "motor" compatible lo ejecuta. Lo impulsan Microsoft, Meta y otros; lo usan Office, Windows y Transformers.js de Hugging Face. Así el modelo no depende de Python para correr.

**ONNX Runtime Web.** El motor de Microsoft que ejecuta `.onnx` dentro del navegador. Tiene dos "backends": **WASM** (WebAssembly: código compilado que corre en el procesador, funciona en todos lados) y **WebGPU** (usa la tarjeta gráfica; más rápido con modelos grandes, no siempre disponible). Si una operación no existe en WebGPU, esa parte corre en WASM.

**Rasgos (features) y normalización.** El modelo no ve la imagen, ve números: 381 por cuadro (cuerpo, manos en dos "marcos" y 52 gestos de la cara). Se normalizan para que no importe si estás cerca o lejos de la cámara ni a qué lado del cuadro: todo se mide desde el centro de tus hombros y en "anchos de hombro". La misma función existe en Python y en TypeScript, y una prueba verifica que den lo mismo (AD-06). Si no coincidieran, el modelo vería en el navegador algo distinto de lo que vio al entrenar, y fallaría sin que nadie supiera por qué; es un error clásico en producción ("training-serving skew").

**Remuestreo.** Cada seña dura distinto (1.5 s o 3 s, a 10 o a 25 cuadros por segundo). Se estira o encoge a 64 cuadros para que el modelo siempre reciba `[1, 64, 381]`.

**GRU bidireccional.** Una red neuronal para secuencias: lee los 64 cuadros de ida y de vuelta y resume el movimiento. Es pequeña (≈100 mil números, 400 KB), adecuada para pocos datos y para correr en una laptop modesta.

**Softmax y umbral.** El modelo da una probabilidad por frase (suman 1). Se acepta si la frase esperada gana con al menos 0.6, y se rechaza si gana "otra cosa" (una clase entrenada con movimientos sin significado para que el modelo pueda decir "eso no es ninguna").

**DTW (dynamic time warping).** Compara dos movimientos aunque uno sea más lento o haga pausas: encuentra qué cuadro de tu intento corresponde a cuál de la plantilla. Se inventó para reconocimiento de voz en los años 70 y hoy se usa en firmas, gestos y relojes deportivos. Aquí se alinea una vez y luego se mide cada capa por separado (manos, trayectoria, rostro) para decir cuál falló.

**Plantilla (DBA).** El "movimiento promedio" de tus tomas de cada frase, promediadas ya alineadas con DTW. Los umbrales verde y amarillo salen de cuánto varían tus propias tomas.

**Paridad.** Que dos implementaciones den los mismos números. Aquí se revisan tres: rasgos Python = TypeScript (< 1e-5), PyTorch = ONNX Runtime Web (< 1e-4) y DTW Python = TypeScript.

**Aumentos de datos.** Con 20 tomas por frase, el entrenamiento inventa variaciones: giros y escalas pequeñas, inicio y fin corridos, una mano que se pierde, y sobre todo reducir la toma a 10 fps con el rostro cada 3 cuadros, que es lo que la laptop ve en vivo (AD-02).

## Cómo correrla en tu laptop (Windows, VS Code)

### 1. Bajar el código e instalar

En la terminal de VS Code (`Ctrl + ñ`), dentro de la carpeta `signs`:

```powershell
git fetch origin
git checkout claude/project-thread-1bqrl2
git pull
cd spikes/pc-04-onnx/web
npm install
npm run dev
```

Se abre Chrome o Edge en `http://localhost:5174`. La primera vez descarga los modelos de MediaPipe (unos 40 MB).

### 2. Grabar 80 tomas (unos 30 minutos)

1. Pulsa **Cargar modelo** (carga el sintético, solo para tener la lista de frases).
2. Abre **1 · Grabar tomas** y pulsa **Elegir carpeta de tomas**. Elige `signs\spikes\pc-04-onnx\data\takes` (créala si no existe). Ahí se guardan tus tomas y git las ignora.
3. Para cada una de las 4 opciones (¿Cuál es tu nombre?, ¿Cómo te sientes?, ¿Tienes fiebre? y **otra cosa**), graba **20 tomas**:
   - Manos abajo, cuenta 3-2-1, haz la frase con su expresión (cejas fruncidas en las qu, cejas arriba en ¿Tienes fiebre?) y vuelve a bajar las manos antes de que acabe el tiempo.
   - "Otra cosa": movimientos sin significado (rascarte, acomodarte el cabello, gestos al azar).
   - Varía un poco: distancia, luz, ropa, velocidad. Si puedes, graba en dos sesiones distintas.
   - El contador muestra cuántas llevas. Si sale "No encontré la frase", repite la toma.

### 3. Entrenar con tus tomas

**Opción A (recomendada):** avísame en el hilo. Con tu permiso leo la carpeta `data\takes` desde Claude, entreno aquí y dejo el modelo en `web\public\model\`. Nada se sube a GitHub.

**Opción B (tú mismo):** necesitas Python 3.12 (<https://www.python.org/downloads/>, marca "Add python.exe to PATH").

```powershell
cd spikes/pc-04-onnx/ml
py -3.12 -m venv .venv
.venv\Scripts\activate
pip install --index-url https://download.pytorch.org/whl/cpu torch==2.15.0
pip install -r requirements.txt
python -m lsm_pc04.train
```

Tarda unos minutos y escribe el modelo en `web\public\model\`.

### 4. Practicar y medir

Recarga la página y pulsa **Cargar modelo**: ahora dice "Modelo tuyo".

1. **3 · Paridad y latencia:** pulsa **Probar paridad** y **Medir latencia** (prueba WASM y, si tu navegador lo permite, WebGPU).
2. **2 · Practicar en vivo:** elige la frase, pulsa **Empezar a practicar**, baja las manos, seña y baja las manos. Haz **10 intentos** variados (incluye alguno sin cejas para ver si lo detecta). Si no detecta el inicio o el fin, mueve la barra de sensibilidad o usa la barra espaciadora para terminar.
3. Pulsa **Copiar reporte** y pégalo en el hilo.

## Pruebas automáticas

- `node --test 'spikes/**/*.test.ts'` (raíz del repo, tras `npm ci --prefix spikes/pc-04-onnx/web`): rasgos, DTW, segmentación, reporte y paridad de punta a punta contra `fixtures/`.
- `python -m pytest spikes`: lectura de tomas, rasgos, aumentos, DTW y un entrenamiento corto con exportación.
- Job `pc-04-onnx` de la CI: `tsc`, build y prueba de humo en Chromium (paridad y latencia con WASM, práctica con modelos separados, grabación con Holistic).
- Para regenerar el modelo sintético: `cd ml && python -m lsm_pc04.train --synthetic`.
