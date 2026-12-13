# PC-06 · Deletreo y números en el navegador

Prueba de concepto **desechable**. Responde: **¿se reconocen el alfabeto manual y los números en secuencia, en vivo, con la laptop de la demo?** y **¿cómo entra el deletreo a la arquitectura?** El resultado se anota en [`pc-06-resultado.md`](../../docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/pc-06-resultado.md).

## La idea en cuatro piezas

1. **Solo la mano dominante.** Para deletrear no hace falta cuerpo ni rostro, así que se usa `HandLandmarker` de MediaPipe (21 puntos, 63 valores por cuadro), que es más ligero que Holistic. La forma de la mano se mide respecto a la muñeca y en "palmas" (distancia de la muñeca al nudillo del medio): no importa dónde esté la mano ni qué tan cerca de la cámara.
2. **Ventanas de 0.45 s.** El modelo no ve un cuadro suelto sino los últimos 0.45 s remuestreados a 4 instantes (260 números). Una letra quieta se ve igual en los 4; una con movimiento (J, K, Ñ, Q, X, Z) deja su trayectoria. Como se remuestrea por tiempo, da igual si la cámara va a 30 fps al grabar y a 12 fps en vivo.
3. **Una red pequeña que se entrena en tu navegador.** Un perceptrón de una capa oculta (260 → 64 → 56 clases: 27 letras, 28 números y "nada"), escrito a mano en TypeScript. Se entrena en uno a tres minutos, sin Python. En la app se entrenaría en PyTorch y se exportaría a ONNX como en PC-04.
4. **Un decodificador que "sostiene".** Una letra se acepta cuando gana 0.15 s seguidos con al menos 50 % de probabilidad (y no en los primeros 0.2 s después de que aparece la mano, cuando todavía sube). La misma letra no se acepta dos veces seguidas salvo que bajes la mano; una letra repetida es el modificador **doble**: tras aceptar una letra, si la muñeca se desliza de lado más de 0.8 palmas sin cambiar la forma, se escribe dos veces (LL, RR... y también MM aunque nunca se grabó). Los números pasan por `parseNumber`: TREINTA UNO y TRES UNO dan 31.

Dos trucos de entrenamiento que vale la pena conocer:

- **Clase "nada"**: las ventanas de subir y bajar la mano se etiquetan como "nada", para que el modelo no invente letras en las transiciones; pero solo si la mano ya no tiene la forma de la letra (muchas personas forman la letra mientras suben la mano).
- **Empalmes (aumento de datos)**: se pegan dos repeticiones distintas (letra X, 150 ms de transición, letra Y) para que el modelo vea lo que pasa al deletrear de corrido, aunque solo grabaste letras sueltas.

## Cómo correrla en tu laptop (Windows)

Necesitas lo mismo que en PC-01: Node.js 22.18 o mayor, Git y VS Code.

### 1. Bajar el código

En la terminal de VS Code (_Terminal → Nueva terminal_), dentro de tu carpeta `signs`:

```powershell
git fetch origin
git checkout claude/project-thread-u8xi5v
git pull
cd spikes/pc-06-deletreo
npm install
npm run dev
```

La primera vez descarga el modelo de manos (7.8 MB) y verifica su huella. Se abre `http://localhost:5174/` (PC-01 usa 5173, pueden convivir). Usa **Chrome**, con la laptop conectada a la corriente.

> Cuando el PR se fusione, esto vive en `develop`: `git checkout develop` y `git pull`.

### 2. Preparar

1. **Mano dominante** y **GPU** → **Iniciar cámara**. Siéntate de modo que la cámara te vea de la cintura a la cabeza, con luz de frente.
2. Mira los **fps en vivo** debajo de los botones. Si son 15 o más, graba con **"Analizar en vivo"** (rápido). Si no, con **"Grabar video y extraer después"** (cada ráfaga de 30 s tarda uno o dos minutos más).
3. Levanta la mano dominante: debe dibujarse **naranja**.

### 3. Grabar la ronda 1 (unos 50 minutos)

Para cada letra, letra doble y número de la cuadrícula (empieza en A; al guardar pasa sola a la siguiente):

1. **Ronda 1**, **30 s** → **Grabar ráfaga de A**. Tras la cuenta de 3:
2. Repite la seña unas **10 veces**: sube la mano, haz la seña, **sostenla medio segundo** y **baja la mano fuera del cuadro** (que no se vea). Así la página sabe dónde empieza y termina cada repetición.
   - Letras con movimiento (J, K, Ñ, Q, X, Z) y números con movimiento: haz el movimiento completo y sostén el final.
   - **Dobles** (LL, RR, CC, EE, OO, NN, SS, ZZ): haz la letra, **sostenla medio segundo** y arrástrala hacia un lado. Después del trazo de la Z, haz una pausa antes de arrastrar.
3. La página dice cuántas repeticiones encontró (debería ser unas 10). Si son menos de 5 o algo salió mal, **Descartar** y repetir; si no, **Guardar repeticiones**.

El cuadrito de cada entrada muestra `ronda 1 · ronda 2` y se pone verde con 10. Todo se guarda solo en el navegador (IndexedDB): puedes cerrar y seguir otro día. **Exporta** de vez en cuando como respaldo.

### 4. Grabar la ronda 2 (otro día, o cambiando de ropa, luz o lugar)

Lo mismo con **Ronda 2**. Esta ronda no se usa para entrenar sino para **medir** con repeticiones que el modelo nunca vio, que es lo honesto. Si solo hay ronda 1, la página aparta 1 de cada 4 repeticiones, pero el resultado sale optimista.

### 5. Entrenar y evaluar

**Entrenar y evaluar** (deja la pestaña abierta 2 a 5 minutos). Entrena dos veces: una con la ronda 1 para medir con la ronda 2, y otra con todo para usarla en vivo.

### 6. Intentos en vivo (lo que pide la prueba)

> Si ya entrenaste con la versión anterior, vuelve a pulsar **Entrenar y evaluar**: los ajustes cambiaron (ventana de 0.45 s) y el modelo guardado ya no sirve.

En **4 · Probar en vivo**, escribe lo que vas a señar, **Empezar intento**, seña de corrido sin bajar la mano entre letras y baja la mano al final (el intento termina solo tras 1.5 s).

1. **Deletreo:** tu nombre, 10 intentos.
2. **Número:** una edad de dos cifras (por ejemplo 31), 5 intentos con decena + unidad (TREINTA UNO) y 5 con dígitos (TRES UNO).
3. **Doble no grabada:** "EMMA" o "ANNA"... cualquier palabra con una doble que no esté en la lista (MM, PP, TT), 3 intentos.
4. **Movimiento:** una palabra con J, Ñ, Q, X o Z (por ejemplo "JUÁREZ" o "PEÑA"), 3 intentos.

Al terminar cada intento se muestran dos resultados:

- **Reconocido:** lo que el decodificador escribió solo, sin saber qué esperabas (transcripción libre).
- **Verificación:** compara contra lo que escribiste en "Esperado", letra por letra ("3/4 · N parece Ñ"). Es lo que usará el Simulador, porque ahí siempre se sabe la respuesta. El reporte trae una columna con la verificación de todos los intentos, también los que ya hiciste.

### 7. Qué mandar

- **Copiar reporte** y pégalo en el hilo del proyecto.
- **Exportar datos** y sube el archivo `pc06-....pc06.json.gz` (solo trae los puntos de tu mano, sin imagen; unos 7 MB). Con él puedo probar otros ajustes (ventana más larga, otro umbral de doble) sin que vuelvas a grabar.

## Para quien desarrolla

```bash
npm install
npm run dev          # http://localhost:5174
npm run typecheck
npm run build && npm run smoke     # Chromium sin pantalla con cámara simulada
node --test 'src/*.test.ts'        # pruebas de unidad
npm run analyze -- archivo.pc06.json.gz --ventana=600 --instantes=6 --sostener=300 --umbral-doble=1.2   # el archivo va en data/
```

| Archivo | Qué hace |
|---|---|
| `src/vocab.ts` | Las 27 letras, 8 dobles, 28 números y la clase "nada"; qué clases valen en cada modo |
| `src/hand.ts` | Elegir la mano dominante, corregir el aspecto 16:9, reflejar para zurdos, forma normalizada |
| `src/window.ts` | Ventana de 0.45 s → 260 rasgos, remuestreada por tiempo |
| `src/mlp.ts` | Perceptrón con Adam, estandarización y JSON |
| `src/dataset.ts` | Cortar ráfagas en repeticiones, ventanas de entrenamiento, empalmes, archivo `.pc06.json.gz` (int16 con el codec de PC-03) |
| `src/decoder.ts` | Decodificador en vivo: sostener, no repetir, modificador doble |
| `src/numbers.ts` | Secuencia de señas → número (dos formas) |
| `src/verify.ts` | Verificar contra la respuesta esperada: alineación forzada y calificación por letra |
| `src/evaluate.ts` | Entrenar con la ronda 1, medir con la ronda 2, matriz de confusión, umbral de doble sugerido |
| `src/report.ts` | Reporte en Markdown |
| `src/synthetic.ts` | Manos inventadas para pruebas y CI |
| `src/main.ts`, `detector.ts`, `video.ts`, `store.ts` | Pegamento con la cámara, MediaPipe e IndexedDB |
| `scripts/analyze.mjs` | Reanaliza un archivo exportado en Node con otros ajustes |
