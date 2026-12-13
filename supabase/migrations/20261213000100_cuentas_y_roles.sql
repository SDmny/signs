-- Historia 1.1 · Cuentas, invitaciones, roles en el JWT y bitácora.
--
-- Patrón probado en PC-05 (spikes/pc-05-roles) y guía oficial de Supabase:
-- https://supabase.com/docs/guides/database/postgres/custom-claims-and-role-based-access-control-rbac
--
-- 1. Nadie se registra sin invitación: el hook before_user_created lo rechaza (E01-REQ-27).
-- 2. El rol sale de la invitación, nunca de user_metadata (la persona puede editar sus metadatos).
-- 3. custom_access_token_hook copia user_role e is_demo al JWT; las políticas preguntan authorize().
-- 4. La primera cuenta de Administrador se crea con bootstrap_admin(), que solo puede correr
--    quien tiene acceso directo a la base (SQL Editor del panel o la CLI). Ver README.

-- ---------------------------------------------------------------------------
-- 1. Roles, permisos y la matriz de la arquitectura
-- ---------------------------------------------------------------------------

create type public.app_role as enum (
  'admin', 'curator', 'interpreter_validator', 'deaf_validator', 'contributor', 'student'
);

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

create type public.signer_profile as enum ('sordo', 'interprete', 'aprendiz', 'autor_beta');
create type public.hand as enum ('left', 'right');

-- Un rol por cuenta (PC-05, decisión 1): user_id es la llave.
create table public.user_roles (
  user_id uuid primary key references auth.users on delete cascade,
  role public.app_role not null,
  updated_at timestamptz not null default now()
);
comment on table public.user_roles is 'Rol de cada cuenta. Solo cambia con set_user_role().';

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

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null,
  signer_profile public.signer_profile not null default 'aprendiz',
  region text not null default 'MX-BETA',
  dominant_hand public.hand not null default 'right',
  is_demo boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
comment on table public.profiles is 'Perfil visible y de señante. is_demo y active los decide el admin.';

create table public.invitations (
  email text primary key check (email = lower(email) and position('@' in email) > 1),
  role public.app_role not null,
  is_demo boolean not null default false,
  signer_profile public.signer_profile not null default 'aprendiz',
  region text not null default 'MX-BETA',
  display_name text,
  invited_by uuid default auth.uid() references auth.users on delete set null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz
);
comment on table public.invitations is 'El admin decide el rol antes de que exista la cuenta (PC-05, decisión 2).';

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor uuid,
  action text not null,
  entity text not null,
  entity_id text,
  detail jsonb not null default '{}',
  at timestamptz not null default now()
);
comment on table public.audit_log is 'Bitácora: solo inserción, desde funciones del servidor; la lee admin (FR17).';

-- ---------------------------------------------------------------------------
-- 2. Hooks de Auth
-- ---------------------------------------------------------------------------

-- Antes de crear una cuenta: solo correos con invitación pendiente (E01-REQ-27).
-- Devolver {"error": ...} hace que Auth rechace el alta con ese mensaje y código.
create or replace function public.before_user_created_hook(event jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_email text := lower(event -> 'user' ->> 'email');
begin
  if v_email is null or not exists (
    select 1 from public.invitations i where i.email = v_email and i.accepted_at is null
  ) then
    return jsonb_build_object('error', jsonb_build_object(
      'http_code', 403,
      'message', 'Esta dirección no tiene invitación'
    ));
  end if;
  return '{}'::jsonb;
end;
$$;

-- Antes de emitir cada JWT: agrega user_role e is_demo (una cuenta desactivada no lleva rol).
create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  claims jsonb := event -> 'claims';
  v_user uuid := (event ->> 'user_id')::uuid;
  v_role public.app_role;
  v_demo boolean;
  v_active boolean;
begin
  select ur.role into v_role from public.user_roles ur where ur.user_id = v_user;
  select p.is_demo, p.active into v_demo, v_active from public.profiles p where p.id = v_user;
  if not coalesce(v_active, false) then
    v_role := null;
  end if;
  claims := jsonb_set(claims, '{user_role}', coalesce(to_jsonb(v_role), 'null'::jsonb));
  claims := jsonb_set(claims, '{is_demo}', to_jsonb(coalesce(v_demo, false)));
  return jsonb_set(event, '{claims}', claims);
end;
$$;

grant usage on schema public to supabase_auth_admin;
grant execute on function public.before_user_created_hook to supabase_auth_admin;
grant execute on function public.custom_access_token_hook to supabase_auth_admin;
revoke execute on function public.before_user_created_hook from authenticated, anon, public;
revoke execute on function public.custom_access_token_hook from authenticated, anon, public;
grant select on table public.user_roles, public.profiles, public.invitations to supabase_auth_admin;

-- ---------------------------------------------------------------------------
-- 3. authorize(): la pregunta de todas las políticas
-- ---------------------------------------------------------------------------

create or replace function public.authorize(requested public.app_permission)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.role_permissions rp
    where rp.permission = requested
      and rp.role::text = (select auth.jwt() ->> 'user_role')
  );
$$;

create or replace function public.jwt_is_admin()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((select auth.jwt() ->> 'user_role') = 'admin', false);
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
-- 4. Alta de cuentas y primera cuenta de Administrador
-- ---------------------------------------------------------------------------

-- Al crearse la cuenta: perfil y rol desde la invitación, en la misma transacción.
-- El hook ya rechazó a quien no tiene invitación; este chequeo es una segunda barrera.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.invitations;
begin
  select * into inv from public.invitations i
  where i.email = lower(new.email) and i.accepted_at is null
  for update;
  if inv.email is null then
    raise exception 'Esta dirección no tiene invitación' using errcode = '42501';
  end if;

  insert into public.profiles (id, display_name, signer_profile, region, is_demo)
  values (new.id, coalesce(inv.display_name, split_part(new.email, '@', 1)), inv.signer_profile, inv.region, inv.is_demo);
  insert into public.user_roles (user_id, role) values (new.id, inv.role);
  update public.invitations set accepted_at = now() where email = inv.email;

  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (inv.invited_by, 'role.granted', 'user', new.id::text,
          jsonb_build_object('role', inv.role, 'is_demo', inv.is_demo, 'via', 'invitation'));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Primera cuenta de Administrador (el autor). Solo la corre quien tiene acceso directo a
-- la base: postgres o service_role. Crea la invitación; luego la persona se registra en la app.
create or replace function public.bootstrap_admin(p_email text, p_display_name text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.user_roles where role = 'admin')
     or exists (select 1 from public.invitations where role = 'admin' and accepted_at is null) then
    raise exception 'Ya hay un Administrador o una invitación de Administrador pendiente' using errcode = '23505';
  end if;
  insert into public.invitations (email, role, signer_profile, region, display_name, invited_by)
  values (lower(trim(p_email)), 'admin', 'autor_beta', 'MX-BETA', p_display_name, null);
  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (null, 'admin.bootstrap', 'invitation', lower(trim(p_email)), '{}'::jsonb);
end;
$$;
revoke execute on function public.bootstrap_admin from public, anon, authenticated;
grant execute on function public.bootstrap_admin to service_role;

-- Cambiar el rol: solo admin, queda en la bitácora y aplica en el siguiente token.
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

-- Auth lee lo que necesitan los hooks (RLS también aplica a ese rol).
create policy "auth lee roles para el hook" on public.user_roles
  for select to supabase_auth_admin using (true);
create policy "auth lee perfiles para el hook" on public.profiles
  for select to supabase_auth_admin using (true);
create policy "auth lee invitaciones para el hook" on public.invitations
  for select to supabase_auth_admin using (true);

-- Cada quien ve su propio rol y perfil (la app los muestra); el admin ve todos.
create policy "cada quien ve su rol; admin ve todos" on public.user_roles
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.jwt_is_admin()));
create policy "cada quien ve su perfil; admin ve todos" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.jwt_is_admin()));
create policy "la matriz la lee quien tiene sesión" on public.role_permissions
  for select to authenticated using (true);
create policy "solo admin gestiona invitaciones" on public.invitations
  for all to authenticated
  using ((select public.jwt_is_admin())) with check ((select public.jwt_is_admin()));
create policy "solo admin lee la bitácora" on public.audit_log
  for select to authenticated using ((select public.authorize('audit.read')));

-- Nadie escribe roles, matriz ni bitácora directamente: solo las funciones de arriba.
revoke insert, update, delete on public.user_roles, public.role_permissions, public.audit_log
  from authenticated, anon;
-- En perfiles, la persona solo cambia su nombre visible; lo demás lo decide el admin.
revoke insert, update, delete on public.profiles from authenticated;
grant update (display_name) on public.profiles to authenticated;
create policy "cada quien edita su nombre" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
revoke all on public.user_roles, public.role_permissions, public.profiles, public.invitations,
  public.audit_log from anon;
