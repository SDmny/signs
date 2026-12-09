# PC-05 · Resultado: roles en el JWT y políticas por fila

- **Fecha:** 2026-12-09
- **Código:** [`spikes/pc-05-roles/`](../../../../spikes/pc-05-roles/) (desechable, INV-PC-1)
- **Entorno:** Supabase CLI 3.5.0 con Postgres 17 en Docker, Linux x64 en la nube; la CI repite todo en cada PR (job "PC-05 · roles y RLS en Supabase local")

## Qué se construyó

| Pieza | Qué hace |
|---|---|
| `user_roles` | Un rol por cuenta (la matriz supone uno). Nadie la escribe directo: solo `set_user_role()` y el alta de cuentas |
| `role_permissions` | La matriz de la arquitectura como datos: 9 permisos (`users.manage`, `catalog.edit`, `sample.record`, `sample.read_all`, `sample.assign`, `sample.review`, `package.publish`, `audit.read`, `package.download`) |
| `custom_access_token_hook` | Antes de emitir cada JWT, Auth le pregunta el rol y la marca demo; agrega `user_role` e `is_demo` |
| `authorize(permiso)` | Lee `user_role` del JWT y busca el permiso en la matriz; todas las políticas lo usan |
| `invitations` | El admin decide rol y `is_demo` antes de que exista la cuenta |
| Alta de cuentas (trigger) | La primera cuenta es `admin`; las demás toman el rol de su invitación; sin invitación no hay rol |
| `samples`, `sample_assignments`, `entries` | Tablas mínimas para probar la matriz: tomas propias, bandeja de revisión y catálogo |
| Política restrictiva "demo aislada" | Una cuenta demo solo ve y crea tomas `demo`, aunque otra política la deje pasar |
| `submit_sample()` | Ejemplo de función de transición: valida dueño, permiso y estado, y escribe la bitácora en la misma transacción |

## Criterio 1 · Cada JWT lleva `user_role`

`node spikes/pc-05-roles/print-jwt.mjs` crea las cuentas por la API de Auth, inicia sesión como lo hará el navegador y decodifica cada token. La intérprete entra con un **correo de invitación real** que Auth envía a Mailpit y el script abre:

```
┌────────────────────────┬────────────────────────────────┬─────────────────┬─────────────────────────┬─────────┬──────┐
│ cuenta                 │ via                            │ role            │ user_role               │ is_demo │ ok   │
├────────────────────────┼────────────────────────────────┼─────────────────┼─────────────────────────┼─────────┼──────┤
│ 'autor@beta.test'      │ 'primera cuenta'               │ 'authenticated' │ 'admin'                 │ false   │ 'sí' │
│ 'curador@beta.test'    │ 'contraseña'                   │ 'authenticated' │ 'curator'               │ false   │ 'sí' │
│ 'sorda@beta.test'      │ 'contraseña'                   │ 'authenticated' │ 'deaf_validator'        │ false   │ 'sí' │
│ 'contrib@beta.test'    │ 'contraseña'                   │ 'authenticated' │ 'contributor'           │ false   │ 'sí' │
│ 'alumno@beta.test'     │ 'contraseña'                   │ 'authenticated' │ 'student'               │ false   │ 'sí' │
│ 'demo@beta.test'       │ 'contraseña'                   │ 'authenticated' │ 'contributor'           │ true    │ 'sí' │
│ 'interprete@beta.test' │ `correo "You've been invited"` │ 'authenticated' │ 'interpreter_validator' │ false   │ 'sí' │
└────────────────────────┴────────────────────────────────┴─────────────────┴─────────────────────────┴─────────┴──────┘

RLS por la API REST
✔ contributor no ve la toma del autor (filas/resultado: 0, esperado: 0)
✔ curator ve la toma del autor (filas/resultado: 1, esperado: 1)
✔ demo no ve tomas beta (filas/resultado: 0, esperado: 0)
✔ student no puede grabar (403) (filas/resultado: 1, esperado: 1)
```

## Criterio 2 · `supabase test db` pasa

```
supabase/tests/01_cuentas_y_hook.test.sql .. ok
supabase/tests/02_matriz_tomas.test.sql .... ok
All tests successful.
Files=2, Tests=56
Result: PASS
```

Las 56 pruebas cubren los seis roles y cada renglón de la matriz, con más de 20 intentos prohibidos: `contributor` no lee tomas ajenas y `curator` sí; `student` no graba; nadie graba a nombre de otro, crea tomas ya validadas, cambia estados con `UPDATE`, borra tomas, escribe roles o bitácora, ni se marca demo; un revisor solo ve su bandeja y no se asigna tomas; solo el admin invita, cambia roles y lee la bitácora; `anon` no lee nada. Para comprobar que las pruebas sí detectan errores, se dio a `student` el permiso de grabar y a `contributor` el de ver todo: fallaron exactamente las dos pruebas que debían.

`supabase db lint` no encontró errores en las funciones SQL.

## Decisión

**AD-04 se sostiene**, con cinco precisiones para la Historia 1.7:

1. **Un rol por cuenta** (`user_roles.user_id` es la llave). La guía de Supabase permite varios; la matriz no los necesita y un rol simplifica el JWT.
2. **El rol viene de una invitación en la base**, nunca de `user_metadata`: la persona puede editar sus propios metadatos, así que un rol guardado ahí sería un hueco de seguridad. El alta de cuentas lee `invitations`; el admin la escribe bajo RLS.
3. **`is_demo` también viaja en el JWT** y la aislamos con una política **restrictiva**, que se suma con AND encima de las demás.
4. **Un cambio de rol aplica en el siguiente token**, como pide la Historia 1.7. Con `jwt_expiry` de 1 hora, el peor caso es una hora con el rol anterior. Para **desactivar** una cuenta no basta quitar el rol: hay que bloquearla en Auth (`ban_duration`) para que no renueve el token. Se agrega a la Historia 1.7.
5. **Las tablas nuevas habilitan RLS y revocan `UPDATE`/`DELETE`** desde la migración que las crea; los cambios de estado van por funciones `security definer` con `set search_path = ''`.

### Capa gratuita de Supabase y la demo

Datos de la [página de precios](https://supabase.com/pricing) y la [guía de SMTP](https://supabase.com/docs/guides/auth/auth-smtp), consultadas el 2026-12-09:

| Límite (plan Free) | Valor | Efecto en la beta |
|---|---|---|
| Base de datos | 500 MB | Sobra: la base solo guarda metadatos |
| **Almacenamiento de archivos** | **1 GB** | **No alcanza.** 2,730 tomas × 457 KB (PC-03) ≈ 1.25 GB, más videos maestros |
| Archivo máximo | 50 MB | Sobra: una toma de 20 s pesa 1.8 MB |
| Pausa por inactividad | 7 días | Antes de una presentación, abrir el proyecto para despertarlo |
| Respaldos automáticos | No incluidos | Exportar los paquetes publicados también fuera de Supabase |
| Proyectos activos | 2 | Uno para la beta; el otro libre para pruebas |
| Correo de Auth integrado | 2 por hora y solo a miembros del equipo | Para invitar al DIF hace falta SMTP propio (también gratuito con Brevo, Resend, etc.) |
| Hook de token | Incluido | AD-04 funciona sin pagar |
| Usuarios activos al mes | 50,000 | Sobra |

**Almacenamiento: decisión de SD (2026-12-09), registrada como AD-11 en la arquitectura.**

- **Beta:** Supabase Storage guarda solo las tomas que forman parte de un paquete publicado y, mientras dura su revisión, las que están en revisión. Borradores, rechazadas y retiradas se quedan en el dispositivo del autor o se borran; la fila en `samples` conserva la ruta y el sha256 para rastrearlas. Así el total queda por debajo de 1 GB.
- **Si el DIF se suma y crece el volumen:** los archivos pasan a Cloudflare R2 (10 GB gratis) y Supabase sigue con la base de datos, Auth y los permisos.
- Descartadas por ahora: guardar con delta en el tiempo (≈0.87 GB, demasiado justo) y Supabase Pro (25 USD al mes).

## Pendiente del autor

- Crear el proyecto Supabase de la beta en la capa gratuita (paso 6 del ticket). No hace falta para la Historia 1.1, que corre en local; sí para la demo en línea.
- Confirmar la decisión sobre AD-04 con un comentario en el PR (criterio 4). La de almacenamiento ya quedó confirmada en el chat del proyecto.
