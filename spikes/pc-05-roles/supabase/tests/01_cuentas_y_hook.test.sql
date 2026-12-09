-- PC-05 · Cuentas, invitaciones y el hook del JWT.
-- Todo corre dentro de una transacción que se deshace al final (rollback): la base queda limpia.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

-- Base vacía dentro de esta transacción (el rollback final lo restaura todo).
delete from public.samples; delete from public.entries; delete from public.invitations;
delete from public.audit_log; delete from auth.users;

-- Ayudantes temporales (pg_temp desaparece al cerrar la sesión).
create function pg_temp.new_user(p_email text) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email)
  values (v, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_email);
  return v;
end $$;

-- "Inicia sesión": arma los claims tal como lo haría Auth (llamando al hook de verdad)
-- y los deja en request.jwt.claims, que es de donde leen auth.uid() y auth.jwt().
create function pg_temp.login(p_email text) returns jsonb language plpgsql as $$
declare v uuid; c jsonb;
begin
  select id into v from auth.users where email = p_email;
  c := public.custom_access_token_hook(jsonb_build_object(
         'user_id', v,
         'claims', jsonb_build_object('sub', v, 'role', 'authenticated', 'email', p_email)
       )) -> 'claims';
  perform set_config('request.jwt.claims', c::text, true);
  return c;
end $$;

-- 1. La primera cuenta del sistema queda como admin -----------------------------------
select pg_temp.new_user('autor@beta.test');
select is((select ur.role::text from public.user_roles ur join auth.users u on u.id = ur.user_id
           where u.email = 'autor@beta.test'), 'admin', 'la primera cuenta es admin');

select is((pg_temp.login('autor@beta.test')) ->> 'user_role', 'admin', 'el JWT del autor lleva user_role = admin');
select is((pg_temp.login('autor@beta.test')) ->> 'is_demo', 'false', 'el JWT lleva is_demo = false');

-- 2. Una cuenta sin invitación no recibe rol ------------------------------------------
select pg_temp.new_user('colado@beta.test');
select is((pg_temp.login('colado@beta.test')) -> 'user_role', 'null'::jsonb, 'sin invitación, user_role es null');

-- 3. El admin invita; la invitación decide el rol --------------------------------------
select pg_temp.login('autor@beta.test');
set local role authenticated;
select lives_ok($$ insert into public.invitations (email, role) values ('ana@dif.test', 'deaf_validator') $$,
  'el admin crea una invitación');
select lives_ok($$ insert into public.invitations (email, role, is_demo) values ('demo@beta.test', 'contributor', true) $$,
  'el admin crea una invitación demo');
reset role;

select pg_temp.new_user('ana@dif.test');
select is((pg_temp.login('ana@dif.test')) ->> 'user_role', 'deaf_validator', 'la invitada recibe el rol de su invitación');
select isnt((select accepted_at from public.invitations where email = 'ana@dif.test'), null, 'la invitación queda aceptada');

select pg_temp.new_user('demo@beta.test');
select is((pg_temp.login('demo@beta.test')) ->> 'is_demo', 'true', 'la cuenta demo lleva is_demo = true en el JWT');

-- 4. Intentos prohibidos de quien no es admin ------------------------------------------
select pg_temp.login('ana@dif.test');
set local role authenticated;
select throws_ok($$ insert into public.invitations (email, role) values ('x@x.test', 'admin') $$,
  '42501', null, 'una validadora no puede invitar');
select throws_ok($$ select public.set_user_role(auth.uid(), 'admin') $$,
  '42501', 'permiso denegado: users.manage', 'una validadora no puede subirse a admin');
select throws_ok($$ insert into public.user_roles (user_id, role) values (auth.uid(), 'admin') $$,
  '42501', null, 'nadie escribe user_roles directamente');
select throws_ok($$ update public.profiles set is_demo = true where id = auth.uid() $$,
  '42501', null, 'nadie se marca demo a sí mismo');
select is((select count(*)::int from public.audit_log), 0, 'una validadora no ve la bitácora (0 filas)');
select is((select count(*)::int from public.user_roles), 1, 'una validadora solo ve su propio rol');
reset role;

-- 5. El admin cambia un rol: se aplica en el siguiente token y queda en la bitácora ----
select set_config('test.ana', (select id::text from auth.users where email = 'ana@dif.test'), true);
select pg_temp.login('autor@beta.test');
set local role authenticated;
select lives_ok($$ select public.set_user_role(current_setting('test.ana')::uuid, 'curator') $$,
  'el admin cambia el rol de Ana a curator');
select ok((select count(*) from public.audit_log where action = 'role.changed') = 1, 'el admin ve el cambio en la bitácora');
reset role;
select is((pg_temp.login('ana@dif.test')) ->> 'user_role', 'curator', 'el siguiente JWT de Ana ya dice curator');

-- 6. Solo Auth puede ejecutar el hook ----------------------------------------------------
select ok(not has_function_privilege('authenticated', 'public.custom_access_token_hook(jsonb)', 'execute'),
  'authenticated no puede llamar al hook');
select ok(has_function_privilege('supabase_auth_admin', 'public.custom_access_token_hook(jsonb)', 'execute'),
  'supabase_auth_admin sí puede llamar al hook');

select * from finish();
rollback;
