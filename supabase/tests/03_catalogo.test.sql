-- Historia 1.2 · Catálogo: quién lee, quién edita, rasgos no manuales, conteos y videos maestros.
begin;
create extension if not exists pgtap with schema extensions;
select plan(36);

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

create function pg_temp.login(p_email text) returns void language plpgsql as $$
declare v uuid; c jsonb;
begin
  select id into v from auth.users where email = p_email;
  c := public.custom_access_token_hook(jsonb_build_object(
         'user_id', v, 'claims', jsonb_build_object('sub', v, 'role', 'authenticated', 'email', p_email))) -> 'claims';
  perform set_config('request.jwt.claims', c::text, true);
end $$;

select pg_temp.new_user('admin@beta.test', 'admin');
select pg_temp.new_user('curador@beta.test', 'curator');
select pg_temp.new_user('curador.demo@beta.test', 'curator', true);
select pg_temp.new_user('contrib@beta.test', 'contributor');
select pg_temp.new_user('estudiante@beta.test', 'student');

-- 1. Catálogo de la beta cargado por la migración ----------------------------------------
select is((select count(*)::int from public.entries where kind = 'phrase'), 10, '10 frases');
select is((select count(*)::int from public.entries where kind = 'sign'), 38, '37 señas y otra cosa');
select is((select count(*)::int from public.entries where kind = 'fingerspelling'), 63, '27 letras, 8 dobles y 28 números');
select is((select count(*)::int from public.variants), 111, 'cada entrada tiene su variante');
select is((select count(*)::int from public.audit_log where action like 'entry.%'), 0, 'la carga inicial no llena la bitácora');

-- 2. El Curador crea y edita -------------------------------------------------------------
select pg_temp.login('curador@beta.test');
set local role authenticated;
select is((select count(*)::int from public.entries), 111, 'curator lee el catálogo');
select lives_ok($$ select public.save_entry('phr_prueba', true, 'phrase', 'urgencias-primer-contacto', ' TÚ RESPIRAR DOLOR ', '¿Te duele al respirar?',
    'Médicas', 'Nota', '[{"type": "pregunta_si_no", "scope": "phrase"}, {"type": "intensidad", "scope": "segment", "segment": 2, "gloss": "DOLOR"}]',
    'si_no', 30::smallint, array['sgn_sin_dolor', 'sgn_cue_pecho']) $$, 'curator crea una frase');
select is((select gloss from public.entries where id = 'phr_prueba'), 'TÚ RESPIRAR DOLOR', 'la glosa se guarda sin espacios sobrantes');
select is((select non_manual -> 0 ->> 'type' from public.entries where id = 'phr_prueba'), 'pregunta_si_no', 'E01-REQ-02: rasgo de la frase');
select is((select (non_manual -> 1 ->> 'segment')::int from public.entries where id = 'phr_prueba'), 2, 'E01-REQ-02: rasgo de un segmento');
select results_eq($$ select sign_id from public.entry_signs where phrase_id = 'phr_prueba' order by position $$,
  array['sgn_sin_dolor', 'sgn_cue_pecho'], 'las señas quedan en orden');
select is((select region from public.variants where id = 'phr_prueba-v1'), 'MX-BETA', 'nace con su variante');
select lives_ok($$ select public.save_entry('phr_prueba', false, 'phrase', 'urgencias-primer-contacto', 'TÚ RESPIRAR DOLOR', '¿Te duele respirar?',
    'Médicas', '', '[]', 'si_no', 20::smallint, array['sgn_cue_pecho']) $$, 'curator edita la frase');
select is((select spanish || target_takes from public.entries where id = 'phr_prueba'), '¿Te duele respirar?20', 'el cambio se guarda');
select is((select count(*)::int from public.entry_signs where phrase_id = 'phr_prueba'), 1, 'las señas se reemplazan');
select throws_ok($$ select public.save_entry('phr_prueba', true, 'phrase', 'urgencias-primer-contacto', 'X', 'x', '', '', '[]', null, 30::smallint, '{}') $$,
  '23505', null, 'no se duplica una entrada');
select throws_ok($$ select public.save_entry('phr_no_existe', false, 'phrase', 'urgencias-primer-contacto', 'X', 'x', '', '', '[]', null, 30::smallint, '{}') $$,
  'P0002', null, 'editar algo que no existe falla');
select throws_ok($$ select public.save_entry('phr_vacia', true, 'phrase', 'urgencias-primer-contacto', '  ', 'x', '', '', '[]', null, 30::smallint, '{}') $$,
  '23514', null, 'la base rechaza una glosa vacía');
select throws_ok($$ update public.entries set non_manual = '[{"type": "inventado", "scope": "phrase"}]' where id = 'phr_prueba' $$,
  '23514', null, 'la lista de rasgos es fija');
select throws_ok($$ update public.entries set non_manual = '[{"type": "mirada", "scope": "segment"}]' where id = 'phr_prueba' $$,
  '23514', null, 'un rasgo de segmento dice cuál');
select is((select count(*)::int from public.samples), 0, 'curator sigue sin ver tomas (llega en la 1.7)');
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('reference', 'phr_prueba-v1/a.mp4') $$, 'curator sube un video maestro');
select lives_ok($$ update public.variants set master_video_path = 'phr_prueba-v1/a.mp4' where id = 'phr_prueba-v1' $$, 'y lo liga a la variante');
reset role;
select results_eq($$ select action from public.audit_log where entity_id like 'phr_prueba%' order by id $$,
  array['entry.create', 'entry.update', 'variant.master_video'], 'la bitácora registra los tres cambios');

-- 3. El Contribuidor lee, no edita (INV-5) -------------------------------------------------
select pg_temp.login('contrib@beta.test');
set local role authenticated;
select is((select count(*)::int from public.entries), 112, 'contributor lee el catálogo para grabar');
select throws_ok($$ insert into public.entries (id, kind, package_id, gloss, spanish) select 'x', 'sign', id, 'X', 'x' from public.packages limit 1 $$,
  '42501', null, 'INV-5: contributor no crea entradas');
select throws_ok($$ select public.save_entry('phr_x', true, 'phrase', 'urgencias-primer-contacto', 'X', 'x', '', '', '[]', null, 30::smallint, '{}') $$,
  '42501', null, 'INV-5: tampoco con save_entry');
select is((select count(*)::int from storage.objects where bucket_id = 'reference'), 1, 'contributor ve el video maestro');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('reference', 'x/b.mp4') $$, '42501', null, 'pero no sube videos');
reset role;

-- 4. Curador demo: lee, pero no cambia el catálogo real --------------------------------------
select pg_temp.login('curador.demo@beta.test');
set local role authenticated;
select is((select count(*)::int from public.entries), 112, 'curator demo lee el catálogo');
select throws_ok($$ select public.save_entry('phr_x', true, 'phrase', 'urgencias-primer-contacto', 'X', 'x', '', '', '[]', null, 30::smallint, '{}') $$,
  '42501', null, 'curator demo no edita el catálogo');
reset role;

-- 5. Conteo de tomas: totales sin exponer filas, sin contar las demo ----------------------------
insert into public.consents (id, user_id, text_version, scopes)
  select '00000000-0000-0000-0000-0000000000c1', id, 't1',
         '{"training": true, "open_publication": false, "commercial": false, "video": false}'
  from auth.users where email = 'admin@beta.test';
insert into public.samples (variant_id, signer_id, consent_id, session_id, provenance, file_path, sha256, size_bytes, frame_count, extractor)
  select 'phr_prueba-v1', u.id, '00000000-0000-0000-0000-0000000000c1', 's1', p::public.sample_provenance, 'x', repeat('a', 64), 1000, 100, 'x'
  from auth.users u, unnest(array['beta', 'beta', 'demo']) p where u.email = 'admin@beta.test';
select pg_temp.login('contrib@beta.test');
set local role authenticated;
select results_eq($$ select entry_id, state::text, total from public.catalog_sample_counts() $$,
  $$ values ('phr_prueba', 'borrador', 2::bigint) $$, 'cuenta por entrada y estado, sin las demo');
reset role;

-- 6. El Estudiante no ve el catálogo del Studio ----------------------------------------------
select pg_temp.login('estudiante@beta.test');
set local role authenticated;
select is((select count(*)::int from public.entries), 0, 'student: 0 entradas');
select is((select count(*)::int from public.catalog_sample_counts()), 0, 'student: 0 conteos');
select is((select count(*)::int from storage.objects where bucket_id = 'reference'), 0, 'student: 0 videos maestros');
reset role;

-- 7. Sin sesión ---------------------------------------------------------------------------
set local role anon;
select throws_ok($$ select * from public.catalog_sample_counts() $$, '42501', null, 'anon no puede contar tomas');
reset role;

select * from finish();
rollback;
