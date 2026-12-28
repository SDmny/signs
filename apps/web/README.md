# App web de la beta (`apps/web`)

Una sola app Next.js con los tres módulos (AD-01): **Data Studio** (`/studio`), **Simulador** (`/sim`) y **Vocabulario** (`/vocab`). Todas las pantallas del PRD están construidas; mientras no existan tomas grabadas, el proyecto de Supabase ni el modelo entrenado, funcionan con **datos de ejemplo** y **reconocimiento simulado**, siempre marcados así en la interfaz.

## Correr

Desde la raíz del repositorio (monorepo con pnpm, ver el [README principal](../../README.md)):

```bash
pnpm install
pnpm dev             # http://localhost:3000
pnpm test            # pruebas de unidad de la lógica (node --test)
pnpm smoke:dev       # con `pnpm dev` abierto: recorre los flujos en Chromium con cámara simulada
```

Antes de subir cambios: `pnpm lint`, `pnpm typecheck` y `pnpm build`. La CI hace lo mismo y además `pnpm smoke` sobre el build.

## Modo demostración y modo conectado

- **Sin** `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: modo demostración, como en el PR 7 (selector «Ver como», sin inicio de sesión).
- **Con** ellas (en `.env.local`, ver `.env.example`): `proxy.ts` pide sesión en `/studio`, `/sim`, `/vocab`, `/cuenta` y `/admin`, `/invitacion` crea la cuenta de quien trae un enlace y el encabezado muestra la cuenta, su rol y la marca «Cuenta demo». Prueba: `pnpm db:reset` en la raíz, `pnpm build` con las variables y `pnpm smoke:auth`.
- La identidad, el catálogo, las tomas y los paquetes de una cuenta de autor vienen de Supabase. Revisiones y simulador siguen con datos de ejemplo en `localStorage` hasta su historia.

## Cómo probar la demo

- Arriba a la derecha, **Ver como** cambia de cuenta para ver la app con cada uno de los seis roles. El menú del Studio muestra solo lo que ese rol puede hacer.
- Lo que hagas se guarda en el `localStorage` de tu navegador. **Acerca de la beta → Reiniciar** vuelve a los datos de ejemplo.
- Flujo completo de validación: graba como _Contribuidor demo_ → envía → revisa como _Intérprete demo_ y como _Validador sordo demo_ → si no coinciden, arbitra como _Curador demo_ → publica en **Paquetes**.
- En el simulador y las tarjetas, el panel **Simulación de la demo** elige qué devuelve el reconocedor (correcta, rostro incorrecto, mano dudosa, no reconocida).

## Estructura

```
app/           rutas: /studio/…, /sim/…, /vocab/…, /acerca
components/    pantallas y piezas de UI (studio/, sim/, vocab/, skeleton/, camera/, ui/)
lib/domain/    tipos, reglas de estado de una toma y matriz de permisos (copian las funciones SQL)
lib/data/      catálogo real (frases-beta.md) + datos de ejemplo, y la fuente de datos simulada
lib/capture/   sesión, cola de extracción, codificación en un worker y tomas en IndexedDB
lib/sim/       motor de diálogo, retroalimentación por capa, números y respuestas
lib/vocab/     mazos, opciones de reconocimiento y repetición espaciada (ts-fsrs)
lib/skeleton/  esqueleto sintético con los índices de MediaPipe
scripts/       pruebas de humo con Playwright (smoke.mjs: demostración; smoke-auth.mjs: cuentas)
proxy.ts       pide sesión en las rutas de los módulos cuando Supabase está configurado
lib/auth/      reglas de sesión (puras, con pruebas) y el proveedor de la cuenta
lib/supabase/  clientes de Supabase para el navegador
```

## Conceptos clave

- **Fuente de datos intercambiable.** Las pantallas solo conocen la interfaz `DataSource` (`lib/data/mock-source.ts`). Hoy la cumple una versión en memoria que aplica las mismas reglas que las funciones SQL de la arquitectura (`submit_sample`, `review_sample`, `arbitrate_sample`…). Con Supabase configurado, `lib/data/connected-source.ts` envuelve esa versión y cambia solo lo que ya está conectado (el catálogo, Historia 1.2; las tomas de la cuenta, Historia 1.4, y los paquetes, Historia 1.6); el resto sigue con datos de ejemplo y las pantallas no cambian.
- **Lógica pura separada de la UI.** Las reglas (estados, permisos, diálogo, tarjetas) son funciones sin React en `lib/`, con pruebas de unidad al 100 % de líneas. La UI solo las llama; así SonarQube mide la lógica y la prueba de humo cubre las pantallas.
- **Permisos en dos capas.** `lib/domain/permissions.ts` copia la matriz de la arquitectura para no mostrar botones que la base rechazaría, pero la seguridad real la ponen las políticas por fila (RLS) de Supabase (AD-04).
- **Cache Components de Next.js 16.** Las rutas dinámicas (`/studio/frases/[id]`) leen sus parámetros dentro de `<Suspense>` (`components/ui/route-param.tsx`): Next arma una cáscara estática en el build y llena el contenido al abrirla.
- **Verificación previa.** `components/camera/use-live-detection.ts` corre MediaPipe sobre cada cuadro que puede y mete el resultado en una ventana de 1 s; un indicador pasa a verde si la capa se vio en 70 % o más de esos cuadros, así no parpadea por una pérdida de un instante. Los umbrales están en `packages/capture/src/precheck.ts`.
- **De la cámara al archivo.** Al grabar, la cámara se guarda como video en memoria. Después `packages/capture/src/extract.ts` lo decodifica cuadro por cuadro, Holistic saca los puntos, un Web Worker los comprime y valida, y el video se suelta. `lib/capture/queue.ts` hace una toma a la vez y se detiene mientras grabas.
- **Una toma no se edita.** Recortar lee el archivo, copia los cuadros elegidos sin volver a detectar nada y escribe otro con su propio identificador y sha256; la original queda igual y la nueva la señala con `derivedFrom`. Así un sha256 siempre significa los mismos datos, y se puede saber con qué se entrenó un modelo.
- **Publicar es congelar.** Una versión de paquete guarda la lista de tomas con el sha256 de cada archivo, y la base rechaza cualquier cambio posterior. Para corregir algo se publica otra versión; así un modelo siempre puede decir con qué datos exactos se entrenó.
- **Nada sale del navegador.** MediaPipe 1.3.0 manda métricas de uso a Google (no video ni puntos) y no trae opción para apagarlas. La cabecera `Content-Security-Policy: connect-src` de `next.config.ts` solo permite conectarse a la app y a Supabase, así que el navegador las bloquea. En la consola verás un aviso rojo de `odml.pa.googleapis.com`: es ese bloqueo funcionando.
- **Datos del estudiante en su dispositivo.** Perfil, progreso y tarjetas viven en el navegador (`lib/device-store.ts`); nada sale del equipo (INV-1).

## Qué falta conectar (y en qué historia)

| Simulado hoy | Se reemplaza con | Historia |
| --- | --- | --- |
| Cuentas «Ver como» | Supabase Auth con invitación y rol en el JWT (hecho, con variables de entorno) | 1.1 |
| Usuarios y roles | `lib/data/accounts.ts` define `AccountsGateway`; con variables de entorno la cumple `lib/supabase/accounts-gateway.ts` con las funciones SQL de cuentas (hecho) | 1.7 |
| Catálogo, ficha y video maestro | Tablas y bucket `reference/` de Supabase (hecho, con variables de entorno) | 1.2 |
| Grabar, borradores y envío de tomas | Puntos reales con Holistic y codec `.lsm.json.gz` (hecho). Los borradores viven en IndexedDB; con variables de entorno, la fila va a la tabla `samples` y el archivo sube a Storage al enviarlo | 1.4 |
| Recortar, retirar e historial de una toma | El recorte es otra toma con su propio archivo (`lib/capture/trim.ts`); con variables de entorno, usa `trim_sample`, `retire_sample` y `audit_log` (hecho) | 1.5 |
| Publicar versiones de un paquete | `publish_package_version` elige las tomas y escribe el manifiesto; la app lo sube a `packages/` junto con `catalog.json` (hecho, con variables de entorno) | 1.6 |
| Revisiones, consentimiento y bitácora en `localStorage` | Cada historia agrega su parte a `connected-source.ts` | 1.8 y 1.9 |
| Verificación previa de encuadre | MediaPipe en vivo con indicadores por capa, en `packages/capture` (hecho) | 1.3 |
| Esqueleto sintético | Las tomas grabadas ya muestran sus puntos reales (hecho, 1.4); quedan sintéticas las de ejemplo y las del simulador | 2.x |
| Resultado del reconocedor (panel de simulación) | ONNX Runtime Web + DTW (PC-04) | 2.2, 2.3 |
| Descarga de paquetes | Service worker con caché por hash | 2.5, 2.6 |
