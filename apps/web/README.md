# App web de la beta (`apps/web`)

Una sola app Next.js con los tres módulos (AD-01): **Data Studio** (`/studio`), **Simulador** (`/sim`) y **Vocabulario** (`/vocab`). Todas las pantallas del PRD están construidas; mientras no existan tomas grabadas, el proyecto de Supabase ni el modelo entrenado, funcionan con **datos de ejemplo** y **reconocimiento simulado**, siempre marcados así en la interfaz.

## Correr

```bash
npm install
npm run dev          # http://localhost:3000
npm test             # pruebas de unidad de la lógica (node --test)
npm run smoke:dev    # con `npm run dev` abierto: recorre los flujos en Chromium con cámara simulada
```

Antes de subir cambios: `npm run lint`, `npm run typecheck` y `npm run build`. La CI hace lo mismo y además `npm run smoke` sobre el build.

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
lib/sim/       motor de diálogo, retroalimentación por capa, números y respuestas
lib/vocab/     mazos, opciones de reconocimiento y repetición espaciada (ts-fsrs)
lib/skeleton/  esqueleto sintético con los índices de MediaPipe
scripts/       prueba de humo con Playwright
```

## Conceptos clave

- **Fuente de datos intercambiable.** Las pantallas solo conocen la interfaz `DataSource` (`lib/data/mock-source.ts`). Hoy la cumple una versión en memoria que aplica las mismas reglas que las funciones SQL de la arquitectura (`submit_sample`, `review_sample`, `arbitrate_sample`…). En la Historia 1.1 se escribe un adaptador de Supabase con la misma interfaz y las pantallas no cambian.
- **Lógica pura separada de la UI.** Las reglas (estados, permisos, diálogo, tarjetas) son funciones sin React en `lib/`, con pruebas de unidad al 100 % de líneas. La UI solo las llama; así SonarQube mide la lógica y la prueba de humo cubre las pantallas.
- **Permisos en dos capas.** `lib/domain/permissions.ts` copia la matriz de la arquitectura para no mostrar botones que la base rechazaría, pero la seguridad real la ponen las políticas por fila (RLS) de Supabase (AD-04).
- **Cache Components de Next.js 16.** Las rutas dinámicas (`/studio/frases/[id]`) leen sus parámetros dentro de `<Suspense>` (`components/ui/route-param.tsx`): Next arma una cáscara estática en el build y llena el contenido al abrirla.
- **Datos del estudiante en su dispositivo.** Perfil, progreso y tarjetas viven en el navegador (`lib/device-store.ts`); nada sale del equipo (INV-1).

## Qué falta conectar (y en qué historia)

| Simulado hoy | Se reemplaza con | Historia |
| --- | --- | --- |
| Datos en `localStorage` | Supabase: tablas, RLS, invitaciones, Storage | 1.1, 1.7 |
| Verificación previa de encuadre (casilla) | MediaPipe en vivo con indicadores por capa | 1.3 |
| Extracción de puntos (barra de progreso) | Holistic cuadro por cuadro sobre el video grabado (PC-01) y codec `.lsm.json.gz` (PC-03) | 1.4 |
| Esqueleto sintético | Toma real decodificada y video maestro | 1.2, 1.4 |
| Resultado del reconocedor (panel de simulación) | ONNX Runtime Web + DTW (PC-04) | 2.2, 2.3 |
| Descarga de paquetes | Service worker con caché por hash | 2.5, 2.6 |
