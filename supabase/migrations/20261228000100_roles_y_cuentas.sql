-- Historia 1.7 · Roles y cuentas: invitar con enlace, administrar cuentas y la matriz completa
-- (E01-REQ-16, E01-REQ-17, E01-REQ-30, INV-3, INV-5, AD-04).
--
-- 1. El admin crea una invitación y recibe un código que solo se muestra una vez; la base guarda su huella.
--    Sin el código no hay cuenta, aunque alguien conozca un correo invitado.
-- 2. Desactivar corta el acceso en la siguiente consulta: authorize() mira si la cuenta sigue activa.
--    Un cambio de rol aplica en el siguiente token (una hora como máximo).
-- 3. Las políticas "solo admin (hasta la Historia 1.7)" se cambian por las de cada rol.

-- ---------------------------------------------------------------------------
-- 1. Institución (decisión de SD, 2026-12-28): un dato para filtrar y contar. No limita lo que se ve.
-- ---------------------------------------------------------------------------

create table public.institutions (
  id bigint generated always as identity primary key,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 80),
  created_at timestamptz not null default now()
);
create unique index institutions_name_idx on public.institutions (lower(name));
comment on table public.institutions is 'De qué institución viene cada cuenta. Ninguna política la usa.';
insert into public.institutions (name) values ('Beta');

alter table public.profiles add column institution_id bigint references public.institutions;
alter table public.invitations
  add column institution_id bigint references public.institutions,
  add column code_hash text,
  add column expires_at timestamptz;
create index profiles_institution_idx on public.profiles (institution_id);
create index invitations_institution_idx on public.invitations (institution_id);
create index invitations_invited_by_idx on public.invitations (invited_by);
comment on column public.invitations.code_hash is
  'sha256 del código del enlace. Nulo solo en las que se crean con acceso directo a la base (bootstrap_admin y la semilla local).';
update public.profiles set institution_id = (select id from public.institutions where name = 'Beta');

-- ---------------------------------------------------------------------------
-- 2. Preguntas de las políticas
-- ---------------------------------------------------------------------------

-- Igual que antes, y además la cuenta debe seguir activa.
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
  ) and exists (
    select 1 from public.profiles p where p.id = (select auth.uid()) and p.active
  );
$$;

-- Una cuenta demo de Administrador no administra cuentas reales: podría darse más permisos.
create or replace function public.can_manage_accounts()
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.authorize('users.manage') and not public.jwt_is_demo();
$$;
revoke execute on function public.can_manage_accounts from public, anon;
grant execute on function public.can_manage_accounts to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Alta con el código del enlace
-- ---------------------------------------------------------------------------

create or replace function public.code_matches(p_hash text, p_expires timestamptz, p_code text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_hash is null
    or (p_expires > now() and encode(sha256(convert_to(coalesce(p_code, ''), 'UTF8')), 'hex') = p_hash);
$$;
revoke execute on function public.code_matches from public, anon, authenticated;
grant execute on function public.code_matches to supabase_auth_admin;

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
    select 1 from public.invitations i
    where i.email = v_email and i.accepted_at is null
      and public.code_matches(i.code_hash, i.expires_at, event -> 'user' -> 'user_metadata' ->> 'invite_code')
  ) then
    -- El mismo mensaje en todos los casos, para no revelar qué correos están invitados.
    return jsonb_build_object('error', jsonb_build_object(
      'http_code', 403,
      'message', 'Esta dirección no tiene invitación'
    ));
  end if;
  return '{}'::jsonb;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.invitations;
  v_name text := left(btrim(new.raw_user_meta_data ->> 'display_name'), 80);
begin
  select * into inv from public.invitations i
  where i.email = lower(new.email) and i.accepted_at is null
    and public.code_matches(i.code_hash, i.expires_at, new.raw_user_meta_data ->> 'invite_code')
  for update;
  if inv.email is null then
    raise exception 'Esta dirección no tiene invitación' using errcode = '42501';
  end if;

  insert into public.profiles (id, display_name, signer_profile, region, is_demo, institution_id)
  values (new.id, coalesce(nullif(v_name, ''), inv.display_name, split_part(new.email, '@', 1)),
          inv.signer_profile, inv.region, inv.is_demo, inv.institution_id);
  insert into public.user_roles (user_id, role) values (new.id, inv.role);
  update public.invitations set accepted_at = now(), code_hash = null where email = inv.email;

  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (inv.invited_by, 'role.granted', 'user', new.id::text,
          jsonb_build_object('role', inv.role, 'is_demo', inv.is_demo, 'via', 'invitation'));
  return new;
end;
$$;

-- Lo que ve quien abre el enlace, antes de tener cuenta. Solo responde a quien trae el código.
create or replace function public.invitation_by_code(p_code text)
returns table (email text, display_name text, role public.app_role, is_demo boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select i.email, i.display_name, i.role, i.is_demo
  from public.invitations i
  where i.accepted_at is null and i.expires_at > now()
    and i.code_hash = encode(sha256(convert_to(p_code, 'UTF8')), 'hex');
$$;
revoke execute on function public.invitation_by_code from public;
grant execute on function public.invitation_by_code to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Invitar, renovar y cancelar
-- ---------------------------------------------------------------------------

create or replace function public.require_account_manager()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.can_manage_accounts() then
    raise exception 'permiso denegado: users.manage' using errcode = '42501';
  end if;
end;
$$;
revoke execute on function public.require_account_manager from public, anon, authenticated;

-- Busca la institución sin importar mayúsculas; si no existe, la crea. Vacío = sin institución.
create or replace function public.institution_named(p_name text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_id bigint;
begin
  if v_name = '' then
    return null;
  end if;
  if char_length(v_name) > 80 then
    raise exception 'El nombre de la institución es muy largo: usa 80 caracteres o menos.';
  end if;
  insert into public.institutions (name) values (v_name) on conflict ((lower(name))) do nothing;
  select i.id into v_id from public.institutions i where lower(i.name) = lower(v_name);
  return v_id;
end;
$$;
revoke execute on function public.institution_named from public, anon, authenticated;

-- Devuelve el código del enlace. No se puede volver a leer: si se pierde, se renueva.
create or replace function public.create_invitation(
  p_email text,
  p_display_name text,
  p_role public.app_role,
  p_signer_profile public.signer_profile,
  p_institution text,
  p_is_demo boolean
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(p_email));
  v_code text := replace(gen_random_uuid()::text, '-', '');
begin
  perform public.require_account_manager();
  if (v_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') is not true then
    raise exception 'El correo no es válido.';
  end if;
  -- autor_beta firma su consentimiento solo y valida sus tomas: es solo para bootstrap_admin.
  if p_signer_profile = 'autor_beta' then
    raise exception 'Ese perfil de señante es solo para el autor de la beta.';
  end if;
  if exists (select 1 from auth.users u where lower(u.email) = v_email) then
    raise exception 'Ese correo ya tiene cuenta.';
  end if;
  insert into public.invitations (
    email, display_name, role, signer_profile, institution_id, is_demo, invited_by, code_hash, expires_at
  ) values (
    v_email, nullif(left(btrim(p_display_name), 80), ''), p_role, p_signer_profile,
    public.institution_named(p_institution), p_is_demo, auth.uid(),
    encode(sha256(convert_to(v_code, 'UTF8')), 'hex'), now() + interval '7 days'
  ) on conflict (email) do nothing;
  if not found then
    raise exception 'Ese correo ya tiene una invitación. Renueva su enlace en «Invitaciones pendientes».';
  end if;
  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (auth.uid(), 'invitation.create', 'invitation', v_email, jsonb_build_object('role', p_role, 'is_demo', p_is_demo));
  return v_code;
end;
$$;

-- Código nuevo por otros 7 días; el enlace anterior deja de servir.
create or replace function public.renew_invitation(p_email text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := replace(gen_random_uuid()::text, '-', '');
begin
  perform public.require_account_manager();
  update public.invitations
  set code_hash = encode(sha256(convert_to(v_code, 'UTF8')), 'hex'), expires_at = now() + interval '7 days'
  where email = p_email and accepted_at is null;
  if not found then
    raise exception 'Esa invitación ya se usó o se canceló.' using errcode = 'P0002';
  end if;
  insert into public.audit_log (actor, action, entity, entity_id)
  values (auth.uid(), 'invitation.renew', 'invitation', p_email);
  return v_code;
end;
$$;

create or replace function public.cancel_invitation(p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_account_manager();
  delete from public.invitations where email = p_email and accepted_at is null;
  if not found then
    raise exception 'Esa invitación ya se usó o se canceló.' using errcode = 'P0002';
  end if;
  insert into public.audit_log (actor, action, entity, entity_id)
  values (auth.uid(), 'invitation.cancel', 'invitation', p_email);
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Cuentas: lista, cambiar rol o institución, desactivar
-- ---------------------------------------------------------------------------

-- Función y no vista: el correo vive en auth.users, que la API no expone.
create or replace function public.list_accounts()
returns table (
  id uuid, email text, display_name text, role public.app_role, signer_profile public.signer_profile,
  region text, institution text, is_demo boolean, active boolean, created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_account_manager();
  return query
    select p.id, u.email::text, p.display_name, r.role, p.signer_profile, p.region, i.name, p.is_demo, p.active, p.created_at
    from public.profiles p
    join auth.users u on u.id = p.id
    join public.user_roles r on r.user_id = p.id
    left join public.institutions i on i.id = p.institution_id
    order by p.created_at, p.id;
end;
$$;

-- El último Administrador real y activo no se puede quitar: nadie podría volver a invitar. El candado
-- evita que dos administradores se quiten el rol uno al otro al mismo tiempo.
create or replace function public.require_another_admin(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('signs.last_admin'));
  if not exists (
    select 1 from public.user_roles r join public.profiles p on p.id = r.user_id
    where r.role = 'admin' and p.active and not p.is_demo and p.id <> p_user
  ) then
    raise exception 'Es el último Administrador: nombra a otro antes de cambiarlo.';
  end if;
end;
$$;
revoke execute on function public.require_another_admin from public, anon, authenticated;

drop function public.set_user_role(uuid, public.app_role);

create or replace function public.update_account(p_user uuid, p_role public.app_role, p_institution text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.app_role;
  v_old_institution bigint;
  v_institution bigint;
begin
  perform public.require_account_manager();
  select r.role, p.institution_id into v_role, v_old_institution
  from public.user_roles r join public.profiles p on p.id = r.user_id where r.user_id = p_user for update;
  if v_role is null then
    raise exception 'Esa cuenta no existe.' using errcode = 'P0002';
  end if;

  if v_role <> p_role then
    if v_role = 'admin' then
      perform public.require_another_admin(p_user);
    end if;
    update public.user_roles set role = p_role, updated_at = now() where user_id = p_user;
    insert into public.audit_log (actor, action, entity, entity_id, detail)
    values (auth.uid(), 'role.changed', 'user', p_user::text, jsonb_build_object('from', v_role, 'role', p_role));
  end if;

  v_institution := public.institution_named(p_institution);
  if v_institution is distinct from v_old_institution then
    update public.profiles set institution_id = v_institution where id = p_user;
    insert into public.audit_log (actor, action, entity, entity_id, detail)
    values (auth.uid(), 'account.institution', 'user', p_user::text, jsonb_build_object('institution', btrim(p_institution)));
  end if;
end;
$$;

-- active = false basta para cortar las consultas (authorize). Además se bloquea en Auth y se cierran sus
-- sesiones, para que no pueda entrar ni renovar su token (PC-05, decisión 4). Sus tomas se conservan.
create or replace function public.set_account_active(p_user uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_active boolean;
begin
  perform public.require_account_manager();
  select p.active into v_active from public.profiles p where p.id = p_user for update;
  if v_active is null then
    raise exception 'Esa cuenta no existe.' using errcode = 'P0002';
  end if;
  if v_active = p_active then
    return;
  end if;
  if not p_active then
    if p_user = auth.uid() then
      raise exception 'No puedes desactivar tu propia cuenta.';
    end if;
    if exists (select 1 from public.user_roles r where r.user_id = p_user and r.role = 'admin') then
      perform public.require_another_admin(p_user);
    end if;
  end if;
  update public.profiles set active = p_active where id = p_user;
  update auth.users set banned_until = case when p_active then null else now() + interval '100 years' end where id = p_user;
  if not p_active then
    delete from auth.sessions where user_id = p_user;
  end if;
  insert into public.audit_log (actor, action, entity, entity_id)
  values (auth.uid(), case when p_active then 'account.enabled' else 'account.disabled' end, 'user', p_user::text);
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'create_invitation', 'renew_invitation', 'cancel_invitation', 'list_accounts', 'update_account', 'set_account_active'
  ] loop
    execute format('revoke execute on function public.%I from public, anon', f);
    execute format('grant execute on function public.%I to authenticated', f);
  end loop;
end
$$;

-- ---------------------------------------------------------------------------
-- 6. Políticas de las tablas de cuentas y la bitácora
-- ---------------------------------------------------------------------------

alter table public.institutions enable row level security;
revoke all on public.institutions from anon, authenticated;
create policy "ve instituciones quien administra cuentas" on public.institutions
  for select to authenticated using ((select public.can_manage_accounts()));

drop policy "cada quien ve su rol; admin ve todos" on public.user_roles;
create policy "cada quien ve su rol; admin ve todos" on public.user_roles
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.can_manage_accounts()));
drop policy "cada quien ve su perfil; admin ve todos" on public.profiles;
create policy "cada quien ve su perfil; admin ve todos" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.can_manage_accounts()));

-- Las invitaciones cambian solo por las funciones de arriba, que dejan bitácora.
drop policy "solo admin gestiona invitaciones" on public.invitations;
create policy "ve invitaciones quien administra cuentas" on public.invitations
  for select to authenticated using ((select public.can_manage_accounts()));
revoke all on public.invitations from authenticated;

drop policy "solo admin lee la bitácora" on public.audit_log;
create policy "solo admin lee la bitácora" on public.audit_log
  for select to authenticated using ((select public.authorize('audit.read')) and not (select public.jwt_is_demo()));

-- El nombre visible: el mismo límite que en el alta.
alter table public.profiles add constraint profiles_display_name_length check (char_length(display_name) between 1 and 80);

-- ---------------------------------------------------------------------------
-- 7. La matriz en tomas, paquetes, diálogos y modelos
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'consents', 'samples', 'reviews', 'dialogs', 'package_versions', 'package_version_samples', 'models'
  ] loop
    execute format('drop policy "solo admin (hasta la Historia 1.7)" on public.%I', t);
  end loop;
end
$$;

-- Tomas: cada quien las suyas; admin y curator, todas. Quien revisa verá las de su bandeja con la Historia 1.8.
-- "demo aislada" (restrictiva) sigue encima de esta.
create policy "ve sus tomas; todas quien tiene sample.read_all" on public.samples
  for select to authenticated
  using ((signer_id = (select auth.uid()) and (select public.authorize('sample.record')))
         or (select public.authorize('sample.read_all')));

create policy "cada quien ve su consentimiento; admin ve todos" on public.consents
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.can_manage_accounts()));

-- La subconsulta pasa por las políticas de samples: hereda quién ve cada toma y el aislamiento demo.
create policy "ve las revisiones propias y las de las tomas que alcanza con sample.read_all" on public.reviews
  for select to authenticated
  using ((reviewer_id = (select auth.uid()) and (select public.authorize('sample.review')))
         or ((select public.authorize('sample.read_all')) and exists (select 1 from public.samples s where s.id = sample_id)));

do $$
declare
  t text;
begin
  foreach t in array array['dialogs', 'package_versions', 'package_version_samples', 'models'] loop
    execute format(
      'create policy "lee lo publicado quien descarga paquetes" on public.%I for select to authenticated '
      'using ((select public.authorize(''package.download'')))', t);
  end loop;
end
$$;
create policy "edita diálogos quien edita el catálogo" on public.dialogs
  for all to authenticated
  using ((select public.can_edit_catalog())) with check ((select public.can_edit_catalog()));
create policy "registra modelos el admin" on public.models
  for all to authenticated
  using ((select public.can_manage_accounts())) with check ((select public.can_manage_accounts()));

-- Tomas, revisiones y consentimientos nacen y cambian solo por funciones.
revoke insert on public.samples, public.reviews, public.consents from authenticated;

-- Historial de una toma para quien la puede ver; la bitácora completa sigue siendo del admin.
create or replace function public.sample_history(p_id uuid)
returns table (id bigint, action text, detail jsonb, at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.samples s
    where s.id = p_id
      and (not public.jwt_is_demo() or s.provenance = 'demo')
      and ((s.signer_id = auth.uid() and public.authorize('sample.record')) or public.authorize('sample.read_all'))
  ) then
    raise exception 'Esa toma no existe o no es tuya.' using errcode = 'P0002';
  end if;
  return query
    select a.id, a.action, a.detail, a.at from public.audit_log a
    where a.entity = 'sample' and a.entity_id = p_id::text order by a.id;
end;
$$;
revoke execute on function public.sample_history from public, anon;
grant execute on function public.sample_history to authenticated;

-- ---------------------------------------------------------------------------
-- 8. La matriz en Storage
-- ---------------------------------------------------------------------------

drop policy "solo admin en los buckets de la beta (hasta la Historia 1.7)" on storage.objects;

-- samples/: la fila decide. La subconsulta pasa por las políticas de samples.
create policy "ve archivos de las tomas que puede ver" on storage.objects
  for select to authenticated
  using (bucket_id = 'samples' and exists (select 1 from public.samples s where s.file_path = 'samples/' || name));
create policy "sube archivos de sus tomas" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'samples' and exists (
    select 1 from public.samples s where s.file_path = 'samples/' || name and s.signer_id = (select auth.uid())));
create policy "borra archivos de sus tomas" on storage.objects
  for delete to authenticated
  using (bucket_id = 'samples' and exists (
    select 1 from public.samples s where s.file_path = 'samples/' || name and s.signer_id = (select auth.uid())));
create index samples_file_path_idx on public.samples (file_path);

-- packages/: todos leen manifiestos; escribe quien publica. catalog.json se reemplaza, así que hace falta UPDATE.
create or replace function public.can_publish()
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.authorize('package.publish') and not public.jwt_is_demo();
$$;
revoke execute on function public.can_publish from public, anon;
grant execute on function public.can_publish to authenticated;

create policy "descarga paquetes y modelos" on storage.objects
  for select to authenticated
  using (bucket_id in ('packages', 'models') and (select public.authorize('package.download')));
create policy "sube manifiestos quien publica" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'packages' and (select public.can_publish()));
create policy "reemplaza el catálogo quien publica" on storage.objects
  for update to authenticated
  using (bucket_id = 'packages' and (select public.can_publish()))
  with check (bucket_id = 'packages' and (select public.can_publish()));
create policy "administra archivos de modelos el admin" on storage.objects
  for all to authenticated
  using (bucket_id = 'models' and (select public.can_manage_accounts()))
  with check (bucket_id = 'models' and (select public.can_manage_accounts()));

-- Ya nadie la usa: authorize() y can_manage_accounts() además miran si la cuenta sigue activa.
drop function public.jwt_is_admin();

-- ---------------------------------------------------------------------------
-- 9. Permisos explícitos: la base no depende de los que Supabase da por defecto
-- ---------------------------------------------------------------------------

grant select on public.institutions, public.invitations, public.user_roles, public.role_permissions, public.profiles,
  public.audit_log, public.consents, public.samples, public.reviews, public.packages, public.entries,
  public.entry_signs, public.variants, public.dialogs, public.package_versions, public.package_version_samples,
  public.models to authenticated;
grant insert, update on public.packages, public.entries, public.entry_signs, public.variants, public.dialogs, public.models
  to authenticated;
grant delete on public.entry_signs, public.dialogs, public.models to authenticated;
