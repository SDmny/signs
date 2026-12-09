# PC-05 · Roles en el JWT y políticas por fila (Supabase local)

Prueba de concepto **desechable**: comprueba que el patrón de AD-04 funciona con los seis roles. El rol vive en `user_roles`, un _custom access token hook_ lo copia al JWT como `user_role`, y las políticas por fila (RLS) lo aplican con `authorize('permiso')`. El resultado está en [`pc-05-resultado.md`](../../docs/initiative-beta-lsm/tickets/epic-pruebas-de-concepto/pc-05-resultado.md).

Requiere Docker y Node 22.18 o superior. La CLI de Supabase se instala con npm (versión fija en `package-lock.json`).

```bash
cd spikes/pc-05-roles
npm ci                 # instala la CLI de Supabase
npm run start          # levanta Postgres, Auth, API y Mailpit en Docker y aplica migraciones
npm run test:db        # 56 pruebas pgTAP de permisos (supabase test db)
npm run lint:db        # revisa las funciones SQL
npm run reset          # base limpia (borra cuentas y datos)
set -a; eval "$(npx supabase status -o env)"; set +a
npm run jwt            # JWT de cada rol, invitación por correo y RLS por la API
npm test               # pruebas de las utilidades de TypeScript
npm run stop
```

`npm run jwt` necesita una base recién reiniciada, porque la primera cuenta se vuelve admin. Mailpit muestra los correos en http://127.0.0.1:54324.

| Archivo | Qué hace |
|---|---|
| `supabase/config.jsonc` | Configuración local; activa el hook `custom_access_token` |
| `supabase/migrations/…_roles_y_permisos.sql` | Roles, permisos, hook, `authorize()`, invitaciones, bitácora y sus políticas |
| `supabase/migrations/…_catalogo_y_tomas.sql` | `entries`, `samples`, bandeja de revisión, políticas y `submit_sample()` |
| `supabase/tests/01_cuentas_y_hook.test.sql` | Primera cuenta admin, invitaciones, claims del JWT, cambios de rol |
| `supabase/tests/02_matriz_tomas.test.sql` | La matriz de permisos para los seis roles, con intentos prohibidos |
| `jwt.ts` | Decodifica el JWT y lee el enlace del correo de invitación |
| `print-jwt.mjs` | Prueba de punta a punta contra Auth, la API REST y Mailpit |
