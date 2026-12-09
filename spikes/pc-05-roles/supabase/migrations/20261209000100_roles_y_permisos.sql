-- PC-05 · Roles y permisos (RBAC) con el patrón oficial de Supabase.
--
-- Idea central: el rol de cada persona vive en una tabla (`user_roles`). Cada vez que
-- Supabase Auth emite un JWT, llama a `custom_access_token_hook`, que copia el rol al
-- token como `user_role`. Las políticas por fila (RLS) preguntan `authorize('permiso')`,
-- que lee el rol del JWT y busca el permiso en `role_permissions`.
--
-- Guía: https://supabase.com/docs/guides/database/postgres/custom-claims-and-role-based-access-control-rbac

-- ---------------------------------------------------------------------------
-- 1. Roles y permisos
-- ---------------------------------------------------------------------------

create type public.app_role as enum (
  'admin',
  'curator',
  'interpreter_validator',
  'deaf_validator',
  'contributor',
  'student'
);

-- Un permiso por renglón de la matriz de la arquitectura.
create type public.app_permission as enum (
  'users.manage',       -- Gestionar cuentas y roles
  'catalog.edit',       -- Editar catálogo y variantes
  'sample.record',      -- Grabar y enviar tomas propias
  'sample.read_all',    -- Ver todas las tomas ajenas
  'sample.assign',      -- Asignar tomas a la bandeja de un revisor
  'sample.review',      -- Revisar tomas (solo las de su bandeja)
  'package.publish',    -- Arbitrar y publicar paquetes
  'audit.read',         -- Ver bitácora
  'package.download'    -- Descargar paquetes publicados y modelos
);

-- Una persona tiene un solo rol (la matriz así lo supone). Por eso user_id es la llave.
create table public.user_roles (
  user_id uuid primary key references auth.users on delete cascade,
  role public.app_role not null,
  updated_at timestamptz not null default now()
);
comment on table public.user_roles is 'Rol de cada cuenta. Solo se cambia con set_user_role().';

create table public.role_permissions (
  role public.app_role not null,
  permission public.app_permission not null,
  primary key (role, permission)
);
comment on table public.role_permissions is 'Matriz de permisos de la arquitectura (AD-04).';

insert into public.role_permissions (role, permission) values
  ('admin', 'users.manage'), ('admin', 'catalog.edit'), ('admin', 'sample.record'),
  ('admin', 'sample.read_all'), ('admin', 'sample.assign'), ('admin', 'package.publish'),
  ('admin', 'audit.read'), ('admin', 'package.download'),
  ('curator', 'catalog.edit'), ('curator', 'sample.record'), ('curator', 'sample.read_all'),
  ('curator', 'sample.assign'), ('curator', 'package.publish'), ('curator', 'package.download'),
  ('interpreter_validator', 'sample.record'), ('interpreter_validator', 'sample.review'),
  ('interpreter_validator', 'package.download'),
  ('deaf_validator', 'sample.record'), ('deaf_validator', 'sample.review'),
  ('deaf_validator', 'package.download'),
  ('contributor', 'sample.record'), ('contributor', 'package.download'),
  ('student', 'package.download');

-- Perfil visible y la marca de cuenta demo.
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text,
  is_demo boolean not null default false
);

-- Invitaciones: el admin decide el rol ANTES de que exista la cuenta. Así el rol nunca
-- viene de datos que la propia persona puede editar (user_metadata).
create table public.invitations (
  email text primary key check (email = lower(email)),
  role public.app_role not null,
  is_demo boolean not null default false,
  invited_by uuid not null default auth.uid() references auth.users,
  created_at timestamptz not null default now(),
  accepted_at timestamptz
);

-- Bitácora: solo inserción y solo desde funciones del servidor.
create table public.audit_log (
  id bigint generated always as identity primary key,
  actor uuid,
  action text not null,
  entity text not null,
  entity_id text,
  detail jsonb not null default '{}',
  at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 2. El hook: agrega user_role e is_demo a cada JWT
-- ---------------------------------------------------------------------------

create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  claims jsonb := event -> 'claims';
  v_role public.app_role;
  v_demo boolean;
begin
  select ur.role into v_role from public.user_roles ur where ur.user_id = (event ->> 'user_id')::uuid;
  select p.is_demo into v_demo from public.profiles p where p.id = (event ->> 'user_id')::uuid;

  claims := jsonb_set(claims, '{user_role}', coalesce(to_jsonb(v_role), 'null'::jsonb));
  claims := jsonb_set(claims, '{is_demo}', to_jsonb(coalesce(v_demo, false)));
  return jsonb_set(event, '{claims}', claims);
end;
$$;

-- Solo Auth (rol supabase_auth_admin) puede llamar al hook y leer lo que necesita.
grant usage on schema public to supabase_auth_admin;
grant execute on function public.custom_access_token_hook to supabase_auth_admin;
revoke execute on function public.custom_access_token_hook from authenticated, anon, public;
grant select on table public.user_roles, public.profiles to supabase_auth_admin;

-- ---------------------------------------------------------------------------
-- 3. authorize(): la pregunta que hacen todas las políticas
-- ---------------------------------------------------------------------------

create or replace function public.authorize(requested public.app_permission)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.role_permissions rp
    where rp.permission = requested
      and rp.role::text = (select auth.jwt() ->> 'user_role')
  );
$$;

create or replace function public.jwt_is_demo()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((select auth.jwt() ->> 'is_demo')::boolean, false);
$$;

-- ---------------------------------------------------------------------------
-- 4. Alta de cuentas: la primera es admin; las demás toman el rol de su invitación
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.invitations;
  v_role public.app_role;
begin
  -- Candado: si dos cuentas se crean al mismo tiempo, solo una puede ser "la primera".
  perform pg_advisory_xact_lock(hashtext('lsm.first_admin'));

  select * into inv from public.invitations i where i.email = lower(new.email) and i.accepted_at is null;

  if not exists (select 1 from public.user_roles where role = 'admin') then
    v_role := 'admin';
  elsif inv.email is not null then
    v_role := inv.role;
  end if;

  insert into public.profiles (id, display_name, is_demo)
  values (new.id, split_part(new.email, '@', 1), coalesce(inv.is_demo, false));

  if v_role is not null then
    insert into public.user_roles (user_id, role) values (new.id, v_role);
    insert into public.audit_log (actor, action, entity, entity_id, detail)
    values (inv.invited_by, 'role.granted', 'user', new.id::text,
            jsonb_build_object('role', v_role, 'via', case when inv.email is null then 'first_account' else 'invitation' end));
  end if;

  if inv.email is not null then
    update public.invitations set accepted_at = now() where email = inv.email;
  end if;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Cambiar el rol: solo admin, y queda en la bitácora. Aplica en el siguiente token.
create or replace function public.set_user_role(target uuid, new_role public.app_role)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.authorize('users.manage') then
    raise exception 'permiso denegado: users.manage' using errcode = '42501';
  end if;
  insert into public.user_roles (user_id, role) values (target, new_role)
  on conflict (user_id) do update set role = excluded.role, updated_at = now();
  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (auth.uid(), 'role.changed', 'user', target::text, jsonb_build_object('role', new_role));
end;
$$;
revoke execute on function public.set_user_role from anon, public;
grant execute on function public.set_user_role to authenticated;

-- ---------------------------------------------------------------------------
-- 5. RLS de las tablas de cuentas
-- ---------------------------------------------------------------------------

alter table public.user_roles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.profiles enable row level security;
alter table public.invitations enable row level security;
alter table public.audit_log enable row level security;

-- Auth necesita leer roles y perfiles para el hook (RLS también aplica a ese rol).
create policy "auth lee roles para el hook" on public.user_roles
  for select to supabase_auth_admin using (true);
create policy "auth lee perfiles para el hook" on public.profiles
  for select to supabase_auth_admin using (true);

create policy "cada quien ve su rol; admin ve todos" on public.user_roles
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.authorize('users.manage')));

create policy "la matriz es pública para usuarios con sesión" on public.role_permissions
  for select to authenticated using (true);

create policy "cada quien ve su perfil; admin ve todos" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.authorize('users.manage')));

create policy "admin gestiona invitaciones" on public.invitations
  for all to authenticated
  using ((select public.authorize('users.manage')))
  with check ((select public.authorize('users.manage')));

create policy "solo admin lee la bitácora" on public.audit_log
  for select to authenticated using ((select public.authorize('audit.read')));

-- Nadie escribe roles ni bitácora directamente: solo las funciones de arriba.
revoke insert, update, delete on public.user_roles, public.role_permissions, public.audit_log
  from authenticated, anon;
-- En perfiles, la persona solo puede cambiar su nombre visible; is_demo lo decide el admin.
revoke insert, update, delete on public.profiles from authenticated;
grant update (display_name) on public.profiles to authenticated;
create policy "cada quien edita su nombre" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
revoke all on public.user_roles, public.role_permissions, public.profiles, public.invitations,
  public.audit_log from anon;
