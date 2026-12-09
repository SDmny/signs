-- PC-05 · Matriz de permisos sobre tomas (samples) y catálogo (entries), para los seis roles.
begin;
create extension if not exists pgtap with schema extensions;
select plan(36);

-- Base vacía dentro de esta transacción (el rollback final lo restaura todo).
delete from public.samples; delete from public.entries; delete from public.invitations;
delete from public.audit_log; delete from auth.users;

create function pg_temp.new_user(p_email text) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email)
  values (v, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_email);
  return v;
end $$;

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

create function pg_temp.uid(p_email text) returns uuid language sql as $$
  select id from auth.users where email = p_email
$$;

-- Preparación (como postgres, que no pasa por RLS) ------------------------------------
-- La primera cuenta es admin; las demás llegan por invitación con su rol.
select pg_temp.new_user('admin@beta.test');
insert into public.invitations (email, role, is_demo, invited_by) values
  ('curator@beta.test', 'curator', false, pg_temp.uid('admin@beta.test')),
  ('interprete@beta.test', 'interpreter_validator', false, pg_temp.uid('admin@beta.test')),
  ('sorda@beta.test', 'deaf_validator', false, pg_temp.uid('admin@beta.test')),
  ('contrib@beta.test', 'contributor', false, pg_temp.uid('admin@beta.test')),
  ('contrib2@beta.test', 'contributor', false, pg_temp.uid('admin@beta.test')),
  ('alumno@beta.test', 'student', false, pg_temp.uid('admin@beta.test')),
  ('demo@beta.test', 'contributor', true, pg_temp.uid('admin@beta.test'));
select pg_temp.new_user(e) from unnest(array['curator@beta.test', 'interprete@beta.test', 'sorda@beta.test',
  'contrib@beta.test', 'contrib2@beta.test', 'alumno@beta.test', 'demo@beta.test']) e;

-- Guardamos ids en variables de sesión: el rol authenticated no puede leer auth.users.
select set_config('test.contrib', pg_temp.uid('contrib@beta.test')::text, true);
select set_config('test.sorda', pg_temp.uid('sorda@beta.test')::text, true);

-- Ids fijos (overriding system value): las secuencias no se deshacen con rollback.
insert into public.entries (id, gloss, spanish) overriding system value values
  (1, 'HOLA', 'Hola'), (2, 'DOLOR', '¿Te duele?');
insert into public.samples (id, entry_id, signer_id, provenance) overriding system value values
  (1, 1, pg_temp.uid('admin@beta.test'), 'beta'),     -- 1: toma del autor
  (2, 1, pg_temp.uid('contrib@beta.test'), 'real'),   -- 2: toma de contrib
  (3, 2, pg_temp.uid('contrib2@beta.test'), 'real'),  -- 3: toma de contrib2
  (4, 2, pg_temp.uid('demo@beta.test'), 'demo');      -- 4: toma demo
-- Las tomas nuevas de las pruebas empiezan en 100 para no chocar con las fijas.
select setval(pg_get_serial_sequence('public.samples', 'id'), 100);
select setval(pg_get_serial_sequence('public.entries', 'id'), 100);
insert into public.sample_assignments (sample_id, reviewer_id) values (3, pg_temp.uid('interprete@beta.test'));

-- A. Ver tomas ---------------------------------------------------------------------------
select pg_temp.login('admin@beta.test');      set local role authenticated;
select is((select count(*)::int from public.samples), 4, 'admin ve todas las tomas');
reset role; select pg_temp.login('curator@beta.test');    set local role authenticated;
select is((select count(*)::int from public.samples), 4, 'curator ve todas las tomas');
reset role; select pg_temp.login('interprete@beta.test'); set local role authenticated;
select results_eq('select id from public.samples order by id', array[3::bigint], 'intérprete solo ve su bandeja');
reset role; select pg_temp.login('sorda@beta.test');      set local role authenticated;
select is((select count(*)::int from public.samples), 0, 'validadora sorda sin asignaciones no ve nada');
reset role; select pg_temp.login('contrib@beta.test');    set local role authenticated;
select results_eq('select id from public.samples order by id', array[2::bigint], 'contributor solo ve sus tomas');
reset role; select pg_temp.login('alumno@beta.test');     set local role authenticated;
select is((select count(*)::int from public.samples), 0, 'student no ve tomas');
reset role; select pg_temp.login('demo@beta.test');       set local role authenticated;
select results_eq('select id from public.samples order by id', array[4::bigint], 'demo solo ve tomas demo');
reset role;

-- B. Grabar tomas propias (insert) ---------------------------------------------------------
select pg_temp.login('admin@beta.test');      set local role authenticated;
select lives_ok($$ insert into public.samples (entry_id, provenance) values (1, 'beta') $$, 'admin graba');
reset role; select pg_temp.login('curator@beta.test');    set local role authenticated;
select lives_ok($$ insert into public.samples (entry_id, provenance) values (1, 'real') $$, 'curator graba');
reset role; select pg_temp.login('interprete@beta.test'); set local role authenticated;
select lives_ok($$ insert into public.samples (entry_id, provenance) values (1, 'real') $$, 'intérprete graba');
reset role; select pg_temp.login('sorda@beta.test');      set local role authenticated;
select lives_ok($$ insert into public.samples (entry_id, provenance) values (1, 'real') $$, 'validadora sorda graba');
reset role; select pg_temp.login('contrib@beta.test');    set local role authenticated;
select lives_ok($$ insert into public.samples (entry_id, provenance) values (1, 'real') $$, 'contributor graba');
select throws_ok($$ insert into public.samples (entry_id, signer_id, provenance) values (1, gen_random_uuid(), 'real') $$,
  '42501', null, 'contributor no graba a nombre de otra persona');
select throws_ok($$ insert into public.samples (entry_id, provenance, status) values (1, 'real', 'validado') $$,
  '42501', null, 'contributor no crea tomas ya validadas');
select throws_ok($$ update public.samples set status = 'validado' $$,
  '42501', null, 'nadie cambia el estado con UPDATE directo');
select throws_ok($$ delete from public.samples $$, '42501', null, 'nadie borra tomas directamente');
reset role; select pg_temp.login('alumno@beta.test');     set local role authenticated;
select throws_ok($$ insert into public.samples (entry_id, provenance) values (1, 'real') $$,
  '42501', null, 'student no graba');
reset role; select pg_temp.login('demo@beta.test');       set local role authenticated;
select lives_ok($$ insert into public.samples (entry_id, provenance) values (1, 'demo') $$, 'demo graba tomas demo');
select throws_ok($$ insert into public.samples (entry_id, provenance) values (1, 'beta') $$,
  '42501', null, 'demo no puede crear tomas beta');
reset role;

-- C. Catálogo ----------------------------------------------------------------------------
select pg_temp.login('curator@beta.test');    set local role authenticated;
select lives_ok($$ insert into public.entries (gloss, spanish) values ('NOMBRE', '¿Cómo te llamas?') $$, 'curator edita catálogo');
reset role; select pg_temp.login('admin@beta.test');      set local role authenticated;
select lives_ok($$ update public.entries set spanish = 'Hola, buenos días' where gloss = 'HOLA' $$, 'admin edita catálogo');
reset role; select pg_temp.login('sorda@beta.test');      set local role authenticated;
select throws_ok($$ insert into public.entries (gloss, spanish) values ('X', 'x') $$, '42501', null, 'validadora no edita catálogo');
reset role; select pg_temp.login('contrib@beta.test');    set local role authenticated;
select throws_ok($$ insert into public.entries (gloss, spanish) values ('X', 'x') $$, '42501', null, 'contributor no edita catálogo');
reset role; select pg_temp.login('alumno@beta.test');     set local role authenticated;
select is((select count(*)::int from public.entries), 3, 'student lee el catálogo');
select throws_ok($$ insert into public.entries (gloss, spanish) values ('X', 'x') $$, '42501', null, 'student no edita catálogo');
reset role;

-- D. Bandeja de revisión -----------------------------------------------------------------
select pg_temp.login('curator@beta.test');    set local role authenticated;
select lives_ok($$ insert into public.sample_assignments values (2, current_setting('test.sorda')::uuid) $$,
  'curator asigna una toma a la validadora sorda');
reset role; select pg_temp.login('sorda@beta.test');      set local role authenticated;
select ok(exists (select 1 from public.samples where id = 2), 'la validadora ya ve la toma asignada');
reset role; select pg_temp.login('interprete@beta.test'); set local role authenticated;
select throws_ok($$ insert into public.sample_assignments values (2, auth.uid()) $$,
  '42501', null, 'un revisor no se asigna tomas a sí mismo');
reset role;

-- E. Función de transición submit_sample -----------------------------------------------
select pg_temp.login('contrib@beta.test');    set local role authenticated;
select is(public.submit_sample(2), 'en_revision'::public.sample_status, 'contributor envía su borrador a revisión');
select throws_ok($$ select public.submit_sample(2) $$, '22023', null, 'no se envía dos veces');
select throws_ok($$ select public.submit_sample(3) $$, '42501', null, 'no se envía una toma ajena');
reset role;
select is((select count(*)::int from public.audit_log where action = 'sample.submitted' and actor = current_setting('test.contrib')::uuid),
  1, 'el envío quedó en la bitácora');

-- F. Bitácora --------------------------------------------------------------------------
select pg_temp.login('curator@beta.test');    set local role authenticated;
select is((select count(*)::int from public.audit_log), 0, 'curator no ve la bitácora');
reset role; select pg_temp.login('admin@beta.test');      set local role authenticated;
select ok((select count(*) from public.audit_log) > 0, 'admin ve la bitácora');
select throws_ok($$ insert into public.audit_log (action, entity) values ('falso', 'x') $$, '42501', null, 'ni el admin escribe la bitácora a mano');
reset role;

-- G. Sin sesión (anon) -----------------------------------------------------------------
set local role anon;
select throws_ok($$ select count(*) from public.samples $$, '42501', null, 'anon no puede leer tomas');
reset role;

select * from finish();
rollback;
