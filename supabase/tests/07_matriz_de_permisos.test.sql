-- Historia 1.7 · Matriz de permisos de la arquitectura: un intento por celda (E01-REQ-16, E01-REQ-30, INV-3, INV-5),
-- administrar cuentas y desactivar.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

delete from public.invitations;
delete from auth.users;

create function pg_temp.new_user(p_email text, p_role public.app_role, p_demo boolean default false) returns uuid
language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into public.invitations (email, role, is_demo) values (p_email, p_role, p_demo);
  insert into auth.users (id, instance_id, aud, role, email)
  values (v, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_email);
  return v;
end $$;

create function pg_temp.uid(p_email text) returns uuid language sql security definer as $$
  select id from auth.users where email = p_email;
$$;

create function pg_temp.login(p_email text) returns void language plpgsql security definer as $$
declare v uuid := pg_temp.uid(p_email); c jsonb;
begin
  c := public.custom_access_token_hook(jsonb_build_object(
         'user_id', v, 'claims', jsonb_build_object('sub', v, 'role', 'authenticated', 'email', p_email))) -> 'claims';
  perform set_config('request.jwt.claims', c::text, true);
end $$;

-- ¿Funciona esta acción? Se deshace siempre. Un rechazo por permisos (o 0 filas) cuenta como "no"; cualquier
-- otro error se deja pasar para que la prueba falle: un "no" por la razón equivocada no prueba nada.
create function pg_temp.works(p_sql text) returns boolean language plpgsql as $$
declare n bigint := 0;
begin
  begin
    execute p_sql;
    get diagnostics n = row_count;
    raise exception using errcode = 'ZZ001';
  exception
    when sqlstate 'ZZ001' then return n > 0;
    when insufficient_privilege then return false;
  end;
end $$;

-- Una cuenta de cada rol. Los correos son el nombre del rol.
select pg_temp.new_user(r || '@beta.test', r::public.app_role) from unnest(enum_range(null::public.app_role)::text[]) r;
select pg_temp.new_user('admin.demo@beta.test', 'admin', true);
select pg_temp.new_user('curator.demo@beta.test', 'curator', true);
select pg_temp.new_user('otra@beta.test', 'contributor');

insert into public.consents (id, user_id, text_version, scopes)
  select gen_random_uuid(), id, 't1', '{"training": true, "open_publication": false, "commercial": false, "video": false}' from auth.users;
create function pg_temp.consent() returns uuid language sql security definer as $$
  select id from public.consents where user_id = auth.uid();
$$;
create function pg_temp.sample(p_id uuid, p_email text, p_provenance public.sample_provenance) returns void language sql as $$
  insert into public.samples (id, variant_id, signer_id, consent_id, session_id, provenance, file_path, sha256, size_bytes, frame_count, extractor)
  select p_id, 'phr_urg_001-v1', c.user_id, c.id, 's1', p_provenance, 'samples/' || c.user_id || '/' || p_id || '.lsm.json.gz',
         repeat('a', 64), 1000, 100, 'mediapipe-holistic-tasks-vision'
  from public.consents c where c.user_id = pg_temp.uid(p_email);
  insert into storage.objects (bucket_id, name) values ('samples', pg_temp.uid(p_email) || '/' || p_id || '.lsm.json.gz');
$$;
select pg_temp.sample('00000000-0000-0000-0000-0000000000a1', 'otra@beta.test', 'real');
select pg_temp.sample('00000000-0000-0000-0000-0000000000a2', 'otra@beta.test', 'demo');
insert into public.audit_log (action, entity, entity_id) values ('sample.create', 'sample', '00000000-0000-0000-0000-0000000000a1');
insert into public.reviews (sample_id, reviewer_id, reviewer_kind, scores, decision)
  values ('00000000-0000-0000-0000-0000000000a1', pg_temp.uid('interpreter_validator@beta.test'), 'interprete', '{}', 'aprobar');
insert into public.package_versions (package_id, version, schema_version, norm_version, manifest_path, manifest_sha256, manifest)
  select id, '0.0.1-beta', '1.1.0', 'v1', 'packages/x/0.0.1-beta.json', repeat('c', 64), '{}' from public.packages where slug = 'urgencias-primer-contacto';
insert into storage.objects (bucket_id, name) values ('packages', 'x/0.0.1-beta.json'), ('models', 'phrases/0.1.0/model.onnx');

-- 1. La matriz ------------------------------------------------------------------------------
-- Cada renglón: capacidad, acción que la usa y quién puede (los demás roles deben fallar).
create temp table matrix (capability text, action text, allowed text[]);
insert into matrix values
  ('Gestionar cuentas: invitar', $$ select public.create_invitation('n@x.test', '', 'student', 'aprendiz', '', true) $$, '{admin}'),
  ('Gestionar cuentas: cambiar un rol', format('select public.update_account(%L, ''student'', '''')', pg_temp.uid('otra@beta.test')), '{admin}'),
  ('Gestionar cuentas: desactivar', format('select public.set_account_active(%L, false)', pg_temp.uid('otra@beta.test')), '{admin}'),
  ('Gestionar cuentas: ver la lista', 'select * from public.list_accounts()', '{admin}'),
  ('Gestionar cuentas: ver perfiles ajenos', 'select * from public.profiles where id <> auth.uid()', '{admin}'),
  ('Gestionar cuentas: ver roles ajenos', 'select * from public.user_roles where user_id <> auth.uid()', '{admin}'),
  ('Editar catálogo', format($$ insert into public.entries (id, kind, package_id, gloss, spanish) values ('sgn_x', 'sign', %s, 'X', 'x') $$, (select min(id) from public.packages)), '{admin,curator}'),
  ('Editar diálogos', format($$ insert into public.dialogs (package_id, student_profile, script) values (%s, 'paramedico', '{}') $$, (select min(id) from public.packages)), '{admin,curator}'),
  ('Grabar tomas propias', $$ select public.create_sample('00000000-0000-0000-0000-0000000000f1', 'phr_urg_001-v1', pg_temp.consent(), 's', repeat('f', 64), 1000, 100::smallint,
    'mediapipe-holistic-tasks-vision', '{}') $$, '{admin,curator,interpreter_validator,deaf_validator,contributor}'),
  ('Ver tomas ajenas', $$ select * from public.samples where signer_id <> auth.uid() $$, '{admin,curator}'),
  ('Ver archivos de tomas ajenas', $$ select * from storage.objects where bucket_id = 'samples' $$, '{admin,curator}'),
  ('Ver revisiones (propias o de tomas que alcanza)', 'select * from public.reviews', '{admin,curator,interpreter_validator}'),
  ('Publicar: subir un manifiesto', $$ insert into storage.objects (bucket_id, name) values ('packages', 'catalog.json') $$, '{admin,curator}'),
  ('Ver bitácora', 'select * from public.audit_log', '{admin}'),
  ('Ver consentimientos ajenos', 'select * from public.consents where user_id <> auth.uid()', '{admin}'),
  ('Descargar paquetes: versiones', 'select * from public.package_versions', '{admin,curator,interpreter_validator,deaf_validator,contributor,student}'),
  ('Descargar paquetes: archivos', $$ select * from storage.objects where bucket_id = 'packages' $$, '{admin,curator,interpreter_validator,deaf_validator,contributor,student}'),
  ('Descargar modelos', $$ select * from storage.objects where bucket_id = 'models' $$, '{admin,curator,interpreter_validator,deaf_validator,contributor,student}'),
  ('Subir modelos', $$ insert into storage.objects (bucket_id, name) values ('models', 'x.onnx') $$, '{admin}'),
  -- Nadie, tampoco el admin: estas filas nacen y cambian solo por funciones que dejan bitácora.
  ('Escribir su propio rol', $$ insert into public.user_roles (user_id, role) values (auth.uid(), 'admin') $$, '{}'),
  ('Quitarse la marca demo', 'update public.profiles set is_demo = false where id = auth.uid()', '{}'),
  ('Insertar tomas a mano', $$ insert into public.samples (variant_id, consent_id, session_id, provenance, file_path, sha256, size_bytes, frame_count, extractor)
    values ('phr_urg_001-v1', pg_temp.consent(), 's', 'beta', 'p', repeat('e', 64), 1, 10, 'x') $$, '{}'),
  ('Insertar revisiones a mano', $$ insert into public.reviews (sample_id, reviewer_id, reviewer_kind, scores, decision)
    values ('00000000-0000-0000-0000-0000000000a1', auth.uid(), 'sordo', '{}', 'aprobar') $$, '{}'),
  ('Subir un archivo a la carpeta de otra persona', format('insert into storage.objects (bucket_id, name) values (''samples'', %L)', pg_temp.uid('otra@beta.test') || '/z.lsm.json.gz'), '{}'),
  ('Borrar el archivo de otra persona', $$ delete from storage.objects where bucket_id = 'samples' $$, '{}');

-- Storage impide borrar filas directo desde SQL; esta variable es la que usa su propia API.
select set_config('storage.allow_delete_query', 'true', true);

create function pg_temp.try_as(p_email text, p_sql text) returns boolean language plpgsql as $$
declare v boolean;
begin
  perform pg_temp.login(p_email);
  set local role authenticated;
  v := pg_temp.works(p_sql);
  reset role;
  return v;
end $$;

select is(pg_temp.try_as(r || '@beta.test', m.action), r = any (m.allowed),
          format('%s: %s %s', m.capability, r, case when r = any (m.allowed) then 'sí' else 'no' end))
from matrix m cross join unnest(enum_range(null::public.app_role)::text[]) with ordinality as roles(r, n)
order by m.capability, n;

-- 2. Demo aislada (INV-3) --------------------------------------------------------------------
select is(pg_temp.try_as('curator.demo@beta.test', $$ select * from public.samples where provenance <> 'demo' $$), false, 'curator demo: 0 tomas reales');
select is(pg_temp.try_as('curator.demo@beta.test', 'select * from public.samples'), true, 'pero sí ve las demo');
select is(pg_temp.try_as('curator.demo@beta.test', $$ select * from storage.objects where bucket_id = 'samples' and name like '%a1.lsm%' $$), false, 'ni el archivo de una toma real');
select is(pg_temp.try_as('curator.demo@beta.test', 'select * from public.reviews'), false, 'ni sus revisiones');
select is(pg_temp.try_as('curator.demo@beta.test', $$ insert into storage.objects (bucket_id, name) values ('packages', 'catalog.json') $$), false, 'ni reemplaza el catálogo publicado');
select is(pg_temp.try_as('admin.demo@beta.test', m.action), false, 'admin demo, no: ' || m.capability)
from matrix m where m.capability like 'Gestionar%' or m.capability in ('Ver bitácora', 'Ver consentimientos ajenos', 'Subir modelos');

-- 3. Historial de una toma --------------------------------------------------------------------
select is(pg_temp.try_as('otra@beta.test', $$ select * from public.sample_history('00000000-0000-0000-0000-0000000000a1') $$), true, 'quien grabó ve el historial de su toma sin ver la bitácora');
select pg_temp.login('contributor@beta.test');
set local role authenticated;
select throws_ok($$ select * from public.sample_history('00000000-0000-0000-0000-0000000000a1') $$, 'P0002', null, 'otra persona no');
reset role;
select pg_temp.login('curator.demo@beta.test');
set local role authenticated;
select throws_ok($$ select * from public.sample_history('00000000-0000-0000-0000-0000000000a1') $$, 'P0002', null, 'ni una cuenta demo si la toma es real');
reset role;

-- 4. Cambiar rol e institución -----------------------------------------------------------------
select pg_temp.login('admin@beta.test');
set local role authenticated;
select lives_ok(format('select public.update_account(%L, ''curator'', ''  dif  '')', pg_temp.uid('otra@beta.test')), 'el admin cambia rol e institución');
select lives_ok(format('select public.update_account(%L, ''curator'', ''DIF'')', pg_temp.uid('otra@beta.test')), 'repetirlo no falla');
select is((select role || ' ' || institution from public.list_accounts() where email = 'otra@beta.test'), 'curator dif', 'queda guardado y la institución no se duplica por mayúsculas');
select results_eq(format('select action from public.audit_log where entity = ''user'' and entity_id = %L order by id', pg_temp.uid('otra@beta.test')),
  array['role.granted', 'role.changed', 'account.institution'], 'cada cambio una vez en la bitácora');
select throws_like(format('select public.update_account(%L, ''student'', '''')', pg_temp.uid('admin@beta.test')), 'Es el último Administrador%', 'el último admin no se quita el rol');
select throws_like(format('select public.set_account_active(%L, false)', pg_temp.uid('admin@beta.test')), 'No puedes desactivar%', 'ni se desactiva');
reset role;
select pg_temp.login('otra@beta.test');
select is((select auth.jwt() ->> 'user_role'), 'curator', 'el rol nuevo viaja en el siguiente token');

-- 5. Desactivar corta de inmediato, con el token viejo todavía vigente ------------------------
insert into auth.sessions (id, user_id) values (gen_random_uuid(), pg_temp.uid('otra@beta.test'));
create temp table old_token as select current_setting('request.jwt.claims') as claims;
select pg_temp.login('admin@beta.test');
set local role authenticated;
select public.set_account_active(pg_temp.uid('otra@beta.test'), false);
reset role;
select set_config('request.jwt.claims', (select claims from old_token), true);
set local role authenticated;
select is((select count(*)::int from public.samples), 0, 'cuenta desactivada con token vigente: 0 tomas');
select is((select count(*)::int from public.entries), 0, 'y 0 entradas del catálogo');
select throws_ok($$ select pg_temp.works('x'), public.discard_sample('00000000-0000-0000-0000-0000000000a1') $$, '42601', null, 'control: works no esconde errores de otra clase');
select throws_ok($$ select public.discard_sample('00000000-0000-0000-0000-0000000000a1') $$, '42501', null, 'ni usa funciones');
reset role;
select ok((select banned_until > now() + interval '10 years' from auth.users where email = 'otra@beta.test'), 'queda bloqueada en Auth');
select is((select count(*)::int from auth.sessions where user_id = pg_temp.uid('otra@beta.test')), 0, 'y sin sesiones abiertas');
select is((select count(*)::int from public.samples where signer_id = pg_temp.uid('otra@beta.test')), 2, 'sus tomas se conservan');
select pg_temp.login('admin@beta.test');
set local role authenticated;
select public.set_account_active(pg_temp.uid('otra@beta.test'), true);
reset role;
select is((select banned_until from auth.users where email = 'otra@beta.test'), null, 'reactivarla quita el bloqueo');

-- 6. Con dos administradores sí se puede -------------------------------------------------------
select pg_temp.login('admin@beta.test');
set local role authenticated;
select public.update_account(pg_temp.uid('otra@beta.test'), 'admin', '');
select lives_ok(format('select public.update_account(%L, ''curator'', '''')', pg_temp.uid('admin@beta.test')), 'con otro admin, el primero puede dejar el rol');
reset role;

select * from finish();
rollback;
