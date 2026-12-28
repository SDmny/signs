-- Historias 1.1 y 1.7 · Alta solo por invitación con enlace, primera cuenta de Administrador y roles en el JWT.
-- Todo corre en una transacción que se deshace al final: la base queda como estaba.
begin;
create extension if not exists pgtap with schema extensions;
select plan(41);

delete from public.invitations;
delete from public.audit_log;
delete from auth.users;

create function pg_temp.new_user(p_email text, p_code text default null) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
  values (v, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_email, jsonb_build_object('invite_code', p_code));
  return v;
end $$;

-- Arma los claims como Auth (llamando al hook real) y los deja donde los leen auth.uid() y auth.jwt().
create function pg_temp.login(p_email text) returns jsonb language plpgsql as $$
declare v uuid; c jsonb;
begin
  select id into v from auth.users where email = p_email;
  c := public.custom_access_token_hook(jsonb_build_object(
         'user_id', v, 'claims', jsonb_build_object('sub', v, 'role', 'authenticated', 'email', p_email))) -> 'claims';
  perform set_config('request.jwt.claims', c::text, true);
  return c;
end $$;

create function pg_temp.hook(p_email text, p_code text default null) returns jsonb language sql as $$
  select public.before_user_created_hook(jsonb_build_object('user', jsonb_build_object(
    'email', p_email, 'user_metadata', jsonb_build_object('invite_code', p_code))))
$$;

-- 1. Sin invitación no hay alta (E01-REQ-27) ------------------------------------------
select is(pg_temp.hook('colado@x.test') -> 'error' ->> 'message', 'Esta dirección no tiene invitación',
  'el hook rechaza un correo sin invitación');
select is((pg_temp.hook('colado@x.test') -> 'error' ->> 'http_code')::int, 403, 'con código 403');
select throws_ok($$ select pg_temp.new_user('colado@x.test') $$, '42501', 'Esta dirección no tiene invitación',
  'y el trigger también lo rechaza si alguien salta el hook');
select is((select count(*)::int from public.profiles), 0, 'ninguna fila nueva');

-- 2. Primera cuenta de Administrador -----------------------------------------------------
select lives_ok($$ select public.bootstrap_admin('Autor@Beta.Test', 'Autor') $$, 'bootstrap_admin crea la invitación del autor');
select is(pg_temp.hook('AUTOR@beta.test'), '{}'::jsonb, 'el hook deja pasar al invitado (sin importar mayúsculas)');
select pg_temp.new_user('autor@beta.test');
select is((pg_temp.login('autor@beta.test')) ->> 'user_role', 'admin', 'el JWT del autor lleva user_role = admin');
select is((select signer_profile::text || ' ' || region from public.profiles p join auth.users u on u.id = p.id
           where u.email = 'autor@beta.test'), 'autor_beta MX-BETA', 'perfil autor_beta en MX-BETA');
select is((select count(*)::int from public.consents c join auth.users u on u.id = c.user_id
           where u.email = 'autor@beta.test' and c.revoked_at is null), 1, 'el autor tiene su consentimiento vigente (H-05)');
select isnt((select accepted_at from public.invitations where email = 'autor@beta.test'), null, 'la invitación queda aceptada');
select is(pg_temp.hook('autor@beta.test') -> 'error' ->> 'http_code', '403', 'una invitación aceptada no sirve dos veces');
select throws_ok($$ select public.bootstrap_admin('otro@beta.test') $$, '23505', null,
  'bootstrap_admin solo funciona mientras no haya Administrador');

-- 3. Solo la base corre bootstrap_admin ------------------------------------------------
select ok(not has_function_privilege('authenticated', 'public.bootstrap_admin(text, text)', 'execute'),
  'authenticated no puede llamar bootstrap_admin');
select ok(not has_function_privilege('anon', 'public.bootstrap_admin(text, text)', 'execute'),
  'anon no puede llamar bootstrap_admin');
select ok(not has_function_privilege('authenticated', 'public.before_user_created_hook(jsonb)', 'execute'),
  'authenticated no puede llamar al hook de alta');

-- 4. El admin invita con enlace; la invitación decide rol y marca demo --------------------
create temp table codes (n text primary key, code text);
grant all on codes to authenticated;
select pg_temp.login('autor@beta.test');
set local role authenticated;
select lives_ok($$ insert into codes values ('uno', public.create_invitation(' Demo@Beta.Test ', 'Demo', 'contributor', 'aprendiz', 'DIF', true)) $$,
  'el admin invita una cuenta demo');
select throws_ok($$ insert into public.invitations (email, role) values ('x@x.test', 'admin') $$, '42501', null,
  'ni el admin escribe invitaciones a mano: sin función no hay bitácora');
select throws_like($$ select public.create_invitation('demo@beta.test', '', 'student', 'aprendiz', '', true) $$, '%ya tiene una invitación%',
  'un correo no se invita dos veces');
select throws_like($$ select public.create_invitation('autor@beta.test', '', 'student', 'aprendiz', '', true) $$, 'Ese correo ya tiene cuenta.',
  'ni se invita a quien ya tiene cuenta');
select throws_like($$ select public.create_invitation('malo', '', 'student', 'aprendiz', '', true) $$, 'El correo no es válido.', 'correo sin forma de correo');
select throws_like($$ select public.create_invitation('x@x.test', '', 'student', 'autor_beta', '', false) $$, '%solo para el autor%',
  'el perfil autor_beta no se reparte: firma su consentimiento solo');
reset role;
select ok((select code_hash <> (select code from codes where n = 'uno') and length(code_hash) = 64 from public.invitations where email = 'demo@beta.test'),
  'la base guarda la huella del código, no el código');
select is(pg_temp.hook('demo@beta.test') -> 'error' ->> 'http_code', '403', 'conocer el correo invitado no basta');
select is(pg_temp.hook('demo@beta.test', 'otro') -> 'error' ->> 'http_code', '403', 'un código equivocado tampoco');
select is(pg_temp.hook('autor@beta.test', (select code from codes)) -> 'error' ->> 'http_code', '403', 'ni el código con otro correo');
select throws_ok($$ select pg_temp.new_user('demo@beta.test') $$, '42501', null, 'el trigger también pide el código');
grant select on codes to anon;
set local role anon;
select is((select email || ' ' || role || ' ' || is_demo from public.invitation_by_code((select code from codes))), 'demo@beta.test contributor true',
  'quien abre el enlace ve a qué lo invitaron');
select is((select count(*)::int from public.invitation_by_code('otro')), 0, 'sin el código no se ve nada');
reset role;

update public.invitations set expires_at = now() - interval '1 minute' where email = 'demo@beta.test';
select is(pg_temp.hook('demo@beta.test', (select code from codes)) -> 'error' ->> 'http_code', '403', 'un enlace vencido no sirve');
select is((select count(*)::int from public.invitation_by_code((select code from codes))), 0, 'ni muestra la invitación');
select pg_temp.login('autor@beta.test');
set local role authenticated;
insert into codes values ('dos', public.renew_invitation('demo@beta.test'));
reset role;
select is(pg_temp.hook('demo@beta.test', (select code from codes where n = 'uno')) -> 'error' ->> 'http_code', '403', 'al renovar, el enlace viejo deja de servir');
select is(pg_temp.hook('demo@beta.test', (select code from codes where n = 'dos')), '{}'::jsonb, 'y el nuevo sí');
select pg_temp.new_user('demo@beta.test', (select code from codes where n = 'dos'));
select is((pg_temp.login('demo@beta.test')) ->> 'user_role', 'contributor', 'la invitada recibe el rol de su invitación');
select is((pg_temp.login('demo@beta.test')) ->> 'is_demo', 'true', 'y is_demo viaja en el JWT');
select is((select count(*)::int from public.consents c join auth.users u on u.id = c.user_id where u.email = 'demo@beta.test'), 0,
  'solo el autor recibe consentimiento automático');

-- 5. Intentos prohibidos -------------------------------------------------------------
set local role authenticated;
select throws_ok($$ select public.create_invitation('x@x.test', '', 'admin', 'aprendiz', '', false) $$, '42501', null,
  'un contribuidor no puede invitar');
select throws_ok($$ insert into public.user_roles (user_id, role) values (auth.uid(), 'admin') $$, '42501', null,
  'nadie escribe user_roles directamente');
reset role;

-- 6. Una cuenta desactivada no lleva rol en el siguiente token ------------------------
update public.profiles set active = false where id = (select id from auth.users where email = 'demo@beta.test');
select is((pg_temp.login('demo@beta.test')) -> 'user_role', 'null'::jsonb, 'cuenta desactivada: user_role = null');

-- 7. Cancelar una invitación --------------------------------------------------------------
select pg_temp.login('autor@beta.test');
set local role authenticated;
select public.create_invitation('fuera@x.test', '', 'student', 'aprendiz', '', true);
select lives_ok($$ select public.cancel_invitation('fuera@x.test') $$, 'el admin cancela una invitación pendiente');
select throws_ok($$ select public.cancel_invitation('demo@beta.test') $$, 'P0002', null, 'una ya usada no se cancela');
select results_eq($$ select action from public.audit_log where entity = 'invitation' and action like 'invitation.%' order by id $$,
  array['invitation.create', 'invitation.renew', 'invitation.create', 'invitation.cancel'], 'todo queda en la bitácora');
reset role;

select * from finish();
rollback;
