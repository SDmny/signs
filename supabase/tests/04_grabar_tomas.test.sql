-- Historia 1.4 · Registrar, enviar y descartar una toma.
begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

delete from public.invitations;
delete from auth.users;

create function pg_temp.new_user(p_email text, p_role public.app_role, p_profile public.signer_profile, p_demo boolean default false) returns uuid
language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into public.invitations (email, role, is_demo, signer_profile) values (p_email, p_role, p_demo, p_profile);
  insert into auth.users (id, instance_id, aud, role, email)
  values (v, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_email);
  return v;
end $$;

create function pg_temp.login(p_email text) returns void language plpgsql as $$
declare v uuid; c jsonb;
begin
  select id into v from auth.users where email = p_email;
  c := public.custom_access_token_hook(jsonb_build_object(
         'user_id', v, 'claims', jsonb_build_object('sub', v, 'role', 'authenticated', 'email', p_email))) -> 'claims';
  perform set_config('request.jwt.claims', c::text, true);
end $$;

-- Graba como la persona de la sesión, con el consentimiento que se indique.
create function pg_temp.record(p_id text, p_consent uuid, p_variant text default 'phr_urg_001-v1', p_fps numeric default 25,
                               p_extractor text default 'mediapipe-holistic-tasks-vision', p_sha text default repeat('a', 64)) returns void
language sql as $$
  select public.create_sample(('00000000-0000-0000-0000-0000000000' || p_id)::uuid, p_variant, p_consent, 'sesion-1', p_sha, 300000, 120::smallint, p_extractor,
    jsonb_build_object('fps', p_fps, 'face_detected_ratio', 1, 'right_hand_detected_ratio', 0.95, 'left_hand_detected_ratio', 0.1));
$$;

select pg_temp.new_user('autor@beta.test', 'admin', 'autor_beta');
select pg_temp.new_user('contrib@beta.test', 'contributor', 'aprendiz');
select pg_temp.new_user('demo@beta.test', 'contributor', 'aprendiz', true);
select pg_temp.new_user('estudiante@beta.test', 'student', 'aprendiz');
insert into public.consents (id, user_id, text_version, scopes, revoked_at)
  select ('00000000-0000-0000-0000-0000000000' || c.n)::uuid, u.id, 't1',
         jsonb_build_object('training', c.training, 'open_publication', false, 'commercial', false, 'video', false), c.revoked
  from (values ('c1', 'contrib@beta.test', true, null::timestamptz), ('c2', 'contrib@beta.test', true, now()),
               ('c3', 'contrib@beta.test', false, null), ('c4', 'demo@beta.test', true, null)) as c(n, email, training, revoked)
  join auth.users u on u.email = c.email;
create function pg_temp.author_consent() returns uuid language sql security definer as $$
  select c.id from public.consents c where c.text_version = 'autor-beta-2026-12';
$$;

-- 1. El autor registra un borrador ----------------------------------------------------------
select pg_temp.login('autor@beta.test');
set local role authenticated;
select lives_ok($$ select pg_temp.record('a1', pg_temp.author_consent()) $$, 'el autor registra una toma');
select is((select state::text || ' ' || provenance from public.samples), 'borrador beta', 'nace en borrador, con procedencia beta');
select is((select file_path from public.samples), (select 'samples/' || auth.uid() || '/00000000-0000-0000-0000-0000000000a1.lsm.json.gz'),
  'la base arma la ruta con la persona y la toma');
select lives_ok($$ select pg_temp.record('a1', pg_temp.author_consent()) $$, 'repetir la llamada no falla');
select is((select count(*)::int from public.samples), 1, 'ni duplica la fila');
select throws_ok($$ select pg_temp.record('a1', pg_temp.author_consent(), p_sha => repeat('b', 64)) $$, '23505', null,
  'INV-E01-1: el mismo identificador con otro archivo se rechaza');
select throws_ok($$ select pg_temp.record('a2', pg_temp.author_consent(), 'sgn_let_a-v1') $$, 'P0001', null, 'una letra no se graba con Holistic');
select throws_ok($$ select pg_temp.record('a2', pg_temp.author_consent(), 'no-existe') $$, 'P0002', null, 'la variante debe existir');

-- 2. Validar como autor ---------------------------------------------------------------------
select throws_ok($$ select public.author_validate_sample('00000000-0000-0000-0000-0000000000a1') $$, 'P0001', 'Falta subir el archivo de la toma.',
  'sin el archivo en Storage no se valida');
insert into storage.objects (bucket_id, name) select 'samples', auth.uid() || '/00000000-0000-0000-0000-0000000000a1.lsm.json.gz';
select throws_ok($$ select public.submit_sample('00000000-0000-0000-0000-0000000000a1') $$, 'P0001', null, 'una toma beta no va a revisión');
select is((select public.author_validate_sample('00000000-0000-0000-0000-0000000000a1'))::text, 'validado_autor', 'el autor valida su toma');
select is((select public.author_validate_sample('00000000-0000-0000-0000-0000000000a1'))::text, 'validado_autor', 'repetir el envío no falla');
select throws_ok($$ select public.discard_sample('00000000-0000-0000-0000-0000000000a1') $$, 'P0001', null, 'una toma enviada ya no se descarta');

-- 3. Calidad mínima y descartar --------------------------------------------------------------
select lives_ok($$ select pg_temp.record('a3', pg_temp.author_consent(), p_fps => 15) $$, 'una toma con pocos fps sí se guarda');
insert into storage.objects (bucket_id, name) select 'samples', auth.uid() || '/00000000-0000-0000-0000-0000000000a3.lsm.json.gz';
select throws_ok($$ select public.author_validate_sample('00000000-0000-0000-0000-0000000000a3') $$, 'P0001', null, 'pero no se valida');
select lives_ok($$ select public.discard_sample('00000000-0000-0000-0000-0000000000a3') $$, 'y se puede descartar');
select is((select state::text || length(sha256) from public.samples where id = '00000000-0000-0000-0000-0000000000a3'), 'rechazado64',
  'AD-11: la fila conserva su sha256');
select results_eq($$ select action from public.audit_log where entity = 'sample' order by id $$,
  array['sample.create', 'sample.author_validate', 'sample.create', 'sample.discard'], 'cada cambio queda en la bitácora una sola vez');
select throws_ok($$ select public.send_sample('00000000-0000-0000-0000-0000000000a1', 'validado', 'x') $$, '42501', null, 'la función interna no se llama desde la app');
reset role;

-- 4. Consentimiento (INV-7) y procedencia de las demás cuentas --------------------------------
select pg_temp.login('contrib@beta.test');
set local role authenticated;
select throws_ok($$ select pg_temp.record('b1', '00000000-0000-0000-0000-0000000000c2') $$, 'P0001', null, 'INV-7: consentimiento revocado');
select throws_ok($$ select pg_temp.record('b1', '00000000-0000-0000-0000-0000000000c3') $$, 'P0001', null, 'INV-7: sin alcance de entrenamiento');
select throws_ok($$ select pg_temp.record('b1', '00000000-0000-0000-0000-0000000000c4') $$, 'P0001', null, 'INV-7: consentimiento de otra persona');
select lives_ok($$ select pg_temp.record('b1', '00000000-0000-0000-0000-0000000000c1') $$, 'con consentimiento vigente sí graba');
select throws_ok($$ select public.discard_sample('00000000-0000-0000-0000-0000000000a1') $$, 'P0002', null, 'nadie toca tomas ajenas');
reset role;
insert into storage.objects (bucket_id, name)
  select 'samples', id || '/00000000-0000-0000-0000-0000000000b1.lsm.json.gz' from auth.users where email = 'contrib@beta.test';
select is((select provenance::text from public.samples where id = '00000000-0000-0000-0000-0000000000b1'), 'real', 'una persona que no es el autor graba datos reales');
set local role authenticated;
select is((select public.submit_sample('00000000-0000-0000-0000-0000000000b1'))::text, 'en_revision', 'y su toma va a revisión');
reset role;

select pg_temp.login('demo@beta.test');
set local role authenticated;
select pg_temp.record('d1', '00000000-0000-0000-0000-0000000000c4');
reset role;
select is((select provenance::text from public.samples where id = '00000000-0000-0000-0000-0000000000d1'), 'demo', 'una cuenta demo solo crea tomas demo');

select pg_temp.login('estudiante@beta.test');
set local role authenticated;
select throws_ok($$ select pg_temp.record('e1', '00000000-0000-0000-0000-0000000000c1') $$, '42501', null, 'el estudiante no graba');
reset role;
set local role anon;
select throws_ok($$ select public.submit_sample('00000000-0000-0000-0000-0000000000b1') $$, '42501', null, 'sin sesión no se envía nada');
reset role;

select * from finish();
rollback;
