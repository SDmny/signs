-- Historia 1.5 · Recortar una toma y retirar una validada.
begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

delete from public.invitations;
delete from auth.users;

create function pg_temp.new_user(p_email text, p_role public.app_role, p_profile public.signer_profile) returns uuid
language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into public.invitations (email, role, is_demo, signer_profile) values (p_email, p_role, false, p_profile);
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

create function pg_temp.sid(p text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000000' || p)::uuid $$;
create function pg_temp.quality() returns jsonb language sql immutable as $$
  select '{"fps": 25, "face_detected_ratio": 1, "right_hand_detected_ratio": 0.95, "left_hand_detected_ratio": 0.1}'::jsonb;
$$;
create function pg_temp.record(p_id text, p_consent uuid) returns void language sql as $$
  select public.create_sample(pg_temp.sid(p_id), 'phr_urg_001-v1', p_consent, 'sesion-1', repeat('a', 64), 300000, 120::smallint,
    'mediapipe-holistic-tasks-vision', pg_temp.quality());
$$;
create function pg_temp.trim_take(p_id text, p_source text, p_frames int default 110, p_start int default 400, p_sha text default repeat('b', 64)) returns void
language sql as $$
  select public.trim_sample(pg_temp.sid(p_id), pg_temp.sid(p_source), p_sha, 280000, p_frames::smallint, pg_temp.quality(), p_start, 4800);
$$;
create function pg_temp.upload(p_id text) returns void language sql as $$
  insert into storage.objects (bucket_id, name) values ('samples', auth.uid() || '/' || pg_temp.sid(p_id) || '.lsm.json.gz');
$$;

select pg_temp.new_user('autor@beta.test', 'admin', 'autor_beta');
select pg_temp.new_user('contrib@beta.test', 'contributor', 'aprendiz');
select pg_temp.new_user('estudiante@beta.test', 'student', 'aprendiz');
create function pg_temp.author_consent() returns uuid language sql security definer as $$
  select c.id from public.consents c where c.text_version = 'autor-beta-2026-12';
$$;

-- 1. Recortar un borrador --------------------------------------------------------------------
select pg_temp.login('autor@beta.test');
set local role authenticated;
select pg_temp.record('a1', pg_temp.author_consent());
create temp table original as select * from public.samples where id = pg_temp.sid('a1');
select lives_ok($$ select pg_temp.trim_take('a2', 'a1') $$, 'el autor recorta 10 cuadros');
select results_eq($$ select * from public.samples where id = pg_temp.sid('a1') $$, $$ select * from original $$, 'INV-E01-1: la original no cambia');
select is((select state::text || ' ' || provenance || ' ' || session_id || ' ' || variant_id from public.samples where id = pg_temp.sid('a2')),
  'borrador beta sesion-1 phr_urg_001-v1', 'el recorte es otra toma en borrador, con los datos de la original');
select is((select derived_from from public.samples where id = pg_temp.sid('a2')), pg_temp.sid('a1'), 'y apunta a ella');
select is((select file_path from public.samples where id = pg_temp.sid('a2')), 'samples/' || auth.uid() || '/' || pg_temp.sid('a2') || '.lsm.json.gz', 'con su propio archivo');
select lives_ok($$ select pg_temp.trim_take('a2', 'a1') $$, 'repetir la llamada no falla');
select is((select count(*)::int from public.samples), 2, 'ni duplica la fila');
select throws_ok($$ select pg_temp.trim_take('a2', 'a1', p_sha => repeat('c', 64)) $$, '23505', null, 'el mismo identificador con otro archivo se rechaza');
select throws_ok($$ select pg_temp.trim_take('a3', 'a1', p_frames => 120) $$, 'P0001', null, 'un recorte tiene menos cuadros que la original');
select throws_ok($$ select pg_temp.trim_take('a3', 'a1', p_start => 4800) $$, 'P0001', null, 'y un tramo con duración');
select throws_ok($$ select pg_temp.trim_take('a3', 'ff') $$, 'P0002', null, 'la original debe existir');

-- 2. Validar el recorte y ver sus dos cambios --------------------------------------------------
select throws_ok($$ select public.retire_sample(pg_temp.sid('a2')) $$, 'P0001', null, 'un borrador se descarta, no se retira');
select pg_temp.upload('a2');
select is((select public.author_validate_sample(pg_temp.sid('a2')))::text, 'validado_autor', 'el autor valida el recorte');
select results_eq($$ select action from public.audit_log where entity = 'sample' and entity_id = pg_temp.sid('a2')::text order by id $$,
  array['sample.trim', 'sample.author_validate'], 'E01-REQ-11: los dos cambios quedan en su historial');
select is((select detail from public.audit_log where action = 'sample.trim'),
  jsonb_build_object('derived_from', pg_temp.sid('a1'), 'start_ms', 400, 'end_ms', 4800), 'con el tramo que se guardó');
select lives_ok($$ select pg_temp.trim_take('a4', 'a2', p_frames => 100) $$, 'una toma ya validada también se recorta');
select is((select state::text from public.samples where id = pg_temp.sid('a2')), 'validado_autor', 'y sigue validada');

-- 3. Retirar -----------------------------------------------------------------------------------
select is((select public.retire_sample(pg_temp.sid('a2'))), true, 'al retirarla, la app puede borrar su archivo');
select is((select public.retire_sample(pg_temp.sid('a2'))), true, 'repetir la llamada no falla');
select is((select count(*)::int from public.audit_log where action = 'sample.retire'), 1, 'y queda una sola vez en la bitácora');
reset role;
insert into public.package_versions (package_id, version, schema_version, norm_version, manifest_path, manifest_sha256, manifest)
  select e.package_id, '9.9.9-beta', '1.1.0', 'v1', 'x', repeat('d', 64), '{}' from public.entries e where e.id = 'phr_urg_001';
insert into public.package_version_samples (version_id, sample_id) select v.id, pg_temp.sid('a2') from public.package_versions v where v.version = '9.9.9-beta';
set local role authenticated;
select is((select public.retire_sample(pg_temp.sid('a2'))), false, 'INV-4: el archivo de una versión publicada no se borra');
reset role;

-- 4. Otras cuentas ------------------------------------------------------------------------------
select pg_temp.login('contrib@beta.test');
set local role authenticated;
select throws_ok($$ select pg_temp.trim_take('b1', 'a1') $$, 'P0002', null, 'nadie recorta tomas ajenas');
select throws_ok($$ select public.retire_sample(pg_temp.sid('a2')) $$, 'P0002', null, 'ni las retira');
reset role;
select pg_temp.login('estudiante@beta.test');
set local role authenticated;
select throws_ok($$ select pg_temp.trim_take('b1', 'a1') $$, '42501', null, 'el estudiante no recorta');
reset role;
update public.consents set revoked_at = now();
select pg_temp.login('autor@beta.test');
set local role authenticated;
select throws_ok($$ select pg_temp.trim_take('a5', 'a1') $$, 'P0001', null, 'INV-7: sin consentimiento vigente no se recorta');
reset role;

select * from finish();
rollback;
