# Señas · Ecosistema de capacitación en LSM

Plataforma para capacitar a personal de salud, emergencias y DIF en **Lengua de Señas Mexicana (LSM) nivel intermedio**, evaluando frases completas y rasgos no manuales (expresión facial y postura) con visión por computadora que corre en el dispositivo.

> **Estado:** beta en desarrollo. El producto está completo en funciones; los datos de señas son de prueba (región `MX-BETA`) y aún no están validados por intérpretes ni por la comunidad sorda.

## Módulos

| Ruta      | Módulo                    | Qué hace                                                                                                                |
| --------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `/studio` | **LSM Data Studio**       | Captura web de landmarks (MediaPipe Holistic), etiquetado, doble revisión y versionado Borrador → Validado → Publicado. |
| `/sim`    | **Simulador de diálogos** | Situaciones de atención (urgencias, primer contacto) con retroalimentación sobre manos, rostro y postura.               |
| `/vocab`  | **Vocabulario**           | Tarjetas con repetición espaciada para reforzar señas.                                                                  |

Paquete inicial: _Urgencias y Primer Contacto_ (frases críticas).

## Stack

- **Web:** Next.js + TypeScript + Tailwind (PWA)
- **Visión:** MediaPipe tasks-vision (Holistic)
- **Inferencia:** ONNX Runtime Web, en el navegador; los videos no salen del dispositivo
- **Backend:** Supabase (Postgres, Auth con roles, RLS, Storage); FastAPI para entrenamiento más adelante
- **ML:** PyTorch → exportación a ONNX

## Privacidad

Solo se guardan coordenadas de landmarks (`.lsm.json.gz`). El Studio graba video en el dispositivo solo para extraer los puntos y luego lo borra (AD-02); el video no se sube. Cada toma requiere consentimiento registrado.

## Estructura

```
apps/web/        la app Next.js (Studio, Simulador, Vocabulario)
packages/schema  esquema 1.1.0 de las tomas, paquetes y modelos (JSON Schema)
packages/codec   leer y escribir .lsm.json.gz y validarlos contra el esquema
packages/norm    normalización v1 y rasgos f1 (mismos números que ml/, comprobado con tomas doradas)
packages/capture cámara, detección en vivo con MediaPipe, verificación previa y dibujo de landmarks
ml/              Python: lectura de tomas, normalización y exportación de paquetes (luego entrenamiento y ONNX)
supabase/        migraciones, semilla y pruebas pgTAP de la base
fixtures/golden  tomas doradas: el contrato entre TypeScript y Python
spikes/          pruebas de concepto PC-01 a PC-06 (cada una con su npm, fuera del monorepo)
docs/            PRD, arquitectura, épicas e historias (BMAD)
```

## Empezar

Necesitas Node 22.18 o más nuevo y pnpm (`corepack enable` lo activa con la versión de `package.json`).

```bash
git clone https://github.com/SDmny/signs.git
cd signs
pnpm install
pnpm --filter @signs/web exec playwright install chromium   # una vez: el navegador de las pruebas de humo
pnpm dev           # http://localhost:3000 en modo demostración (la primera vez descarga los modelos de MediaPipe, 31 MB)
pnpm test          # pruebas de unidad de packages/ y de la lógica de la app
pnpm smoke:dev     # con `pnpm dev` abierto: recorre la beta en Chromium (así se prueba en Windows)
```

Python (`ml/`): `pip install -r ml/requirements.txt` y luego `cd ml && python -m pytest`.

### Exportar un paquete para entrenar

Publica una versión en _Studio → Paquetes_. Luego, con las variables de Supabase en `apps/web/.env.local`:

```bash
cd ml
python -m lsm_ml.export --paquete urgencias-primer-contacto --version 0.0.1-beta
```

Pide tu correo y contraseña del Studio, verifica el sha256 de cada toma y escribe JSON y NumPy en `ml/datos/`, que git ignora.

### Con Supabase local (cuentas, roles y permisos)

Necesita Docker Desktop abierto.

```bash
pnpm db:start      # levanta Postgres, Auth y la API en Docker, aplica supabase/migrations y la semilla
pnpm db:test       # pruebas de permisos (pgTAP)
pnpm db:env        # muestra API_URL y PUBLISHABLE_KEY
```

Copia `apps/web/.env.example` como `apps/web/.env.local`, pon esos dos valores y reinicia `pnpm dev`. Ahora la app pide iniciar sesión en `/studio`, `/sim`, `/vocab` y `/admin`. La semilla invita a `autor@beta.local` (Administrador) y a cuentas demo (`estudiante@demo.local`, `curador@demo.local`, …): en `/ingresar` elige «Crear la primera cuenta de Administrador» y pon una contraseña. A las demás personas se les invita desde _Usuarios y roles_, que da un enlace de un solo uso con vigencia de 7 días. Un correo sin invitación, o sin el código de su enlace, recibe «Esta dirección no tiene invitación».

`pnpm db:reset` vuelve la base a cero (migraciones + semilla); `pnpm db:stop` la apaga.

### Desplegar la beta (una sola vez)

1. **Supabase:** crea un proyecto en supabase.com. En _Authentication → Hooks_ activa los dos hooks de Postgres: _Before User Created_ → `public.before_user_created_hook` y _Customize Access Token (JWT) Claims_ → `public.custom_access_token_hook`. En _Authentication → Sign In / Providers → Email_ apaga «Confirm email» mientras no haya SMTP propio (el correo integrado solo manda 2 por hora).
2. **Secretos en GitHub** (_Settings → Secrets and variables → Actions_): `SUPABASE_ACCESS_TOKEN` (tu token personal de Supabase), `SUPABASE_PROJECT_REF` (el id del proyecto, en su URL) y `SUPABASE_DB_PASSWORD`. Con ellos, cada fusión en `develop` aplica las migraciones nuevas (job «Desplegar migraciones a Supabase»).
3. **Primer administrador:** nadie puede registrarse sin invitación, así que en el _SQL Editor_ de Supabase corre `select public.bootstrap_admin('tu-correo@ejemplo.com', 'Tu nombre');` y luego crea tu cuenta en `/ingresar`, con «Crear la primera cuenta de Administrador». Las demás se invitan desde la app, en _Usuarios y roles_: el enlace que da se abre desde donde la app esté publicada. Tu correo queda solo en tu base, nunca en el repositorio.
4. **Vercel:** importa el repositorio con _Root Directory_ `apps/web` y agrega `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Vercel despliega solo en cada push.

## Metodología

Se desarrolla con **[BMAD Method](https://github.com/bmad-code-org/BMAD-METHOD)**: Analyst → PM (PRD) → Architect → PO → historias → Dev.
Documentos de planeación y tickets en [`docs/`](docs/README.md).

## Roadmap

- [x] Fase 1: Análisis
- [x] Fase 2: PRD
- [x] Fase 3: Arquitectura
- [x] Revisión del PO e historias
- [x] Pruebas de concepto PC-01 a PC-06 (PC-02 descartada)
- [ ] Épica 1: Data Studio
- [ ] Épica 2: Simulador
- [ ] Épica 3: Vocabulario
- [ ] Piloto con DIF e intérpretes

## Licencia

Por definir.
