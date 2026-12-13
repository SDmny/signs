-- Historia 1.1 · Políticas base: solo admin hasta la Historia 1.7 (INV-5) y demo aislada.
begin;
create extension if not exists pgtap with schema extensions;
select plan(34);

delete from public.invitations;
delete from auth.users;
delete from public.packages;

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
select pg_temp.new_user('admin.demo@beta.test', 'admin', true);

-- Una fila en cada tabla, escrita como postgres (sin RLS).
insert into public.consents (id, user_id, text_version, scopes)
  select '00000000-0000-0000-0000-0000000000c1', id, 't1',
         '{"training": true, "open_publication": false, "commercial": false, "video": false}'
  from auth.users where email = 'admin@beta.test';
insert into public.packages (id, slug, name, category) overriding system value
  values (1, 'urgencias-primer-contacto', 'Urgencias y Primer Contacto', 'salud');
insert into public.entries (id, kind, package_id, gloss, spanish) values ('phr_urg_001', 'phrase', 1, 'TU NOMBRE CUÁL', '¿Cuál es tu nombre?');
insert into public.entries (id, kind, package_id, gloss, spanish) values ('sgn_nombre', 'sign', 1, 'NOMBRE', 'nombre');
insert into public.entry_signs values ('phr_urg_001', 0, 'sgn_nombre');
insert into public.variants (id, entry_id) values ('phr_urg_001-v1', 'phr_urg_001');
insert into public.samples (id, variant_id, signer_id, consent_id, session_id, provenance, file_path, sha256, size_bytes, frame_count, extractor)
  select '00000000-0000-0000-0000-0000000000a1', 'phr_urg_001-v1', id, '00000000-0000-0000-0000-0000000000c1', 's1', 'beta',
         'samples/x/a1.lsm.json.gz', repeat('a', 64), 1000, 100, 'mediapipe-holistic-tasks-vision'
  from auth.users where email = 'admin@beta.test';
insert into public.samples (id, variant_id, signer_id, consent_id, session_id, provenance, file_path, sha256, size_bytes, frame_count, extractor)
  select '00000000-0000-0000-0000-0000000000a2', 'phr_urg_001-v1', id, '00000000-0000-0000-0000-0000000000c1', 's1', 'demo',
         'samples/x/a2.lsm.json.gz', repeat('b', 64), 1000, 100, 'mediapipe-holistic-tasks-vision'
  from auth.users where email = 'admin@beta.test';
insert into public.reviews (sample_id, reviewer_id, reviewer_kind, scores, decision)
  select '00000000-0000-0000-0000-0000000000a1', id, 'interprete', '{}', 'aprobar' from auth.users where email = 'curador@beta.test';
insert into public.dialogs (package_id, student_profile, script) values (1, 'paramedico', '{}');
insert into public.package_versions (id, package_id, version, schema_version, norm_version, manifest_path, manifest_sha256)
  overriding system value values (1, 1, '0.0.1-beta', '1.1.0', 'v1', 'packages/x.json', repeat('c', 64));
insert into public.package_version_samples values (1, '00000000-0000-0000-0000-0000000000a1');
insert into public.models (kind, version, package_version_id, norm_version, feature_version, path, manifest_sha256)
  values ('phrases', '0.1.0', 1, 'v1', 'f1', 'models/phrases/0.1.0/', repeat('d', 64));

-- 1. Todas las tablas tienen RLS ------------------------------------------------------
select is((select count(*)::int from pg_tables where schemaname = 'public' and not rowsecurity), 0,
  'todas las tablas de public tienen RLS activo');
select is((select count(*)::int from pg_tables where schemaname = 'public'), 16,
  '15 tablas de la arquitectura más invitations');

-- 2. Un curator (o cualquier rol que no es admin) ve 0 filas ----------------------------
select pg_temp.login('curador@beta.test');
set local role authenticated;
select is((select count(*)::int from public.consents), 0, 'curator: consents, 0 filas');
select is((select count(*)::int from public.packages), 0, 'curator: packages, 0 filas');
select is((select count(*)::int from public.entries), 0, 'curator: entries, 0 filas');
select is((select count(*)::int from public.entry_signs), 0, 'curator: entry_signs, 0 filas');
select is((select count(*)::int from public.variants), 0, 'curator: variants, 0 filas');
select is((select count(*)::int from public.samples), 0, 'curator: samples, 0 filas');
select is((select count(*)::int from public.reviews), 0, 'curator: reviews, 0 filas');
select is((select count(*)::int from public.dialogs), 0, 'curator: dialogs, 0 filas');
select is((select count(*)::int from public.package_versions), 0, 'curator: package_versions, 0 filas');
select is((select count(*)::int from public.package_version_samples), 0, 'curator: package_version_samples, 0 filas');
select is((select count(*)::int from public.models), 0, 'curator: models, 0 filas');
select is((select count(*)::int from public.audit_log), 0, 'curator: audit_log, 0 filas');
select throws_ok($$ insert into public.entries (id, kind, package_id, gloss, spanish) values ('x', 'sign', 1, 'X', 'x') $$,
  '42501', null, 'curator no edita el catálogo todavía (llega en la 1.2 y la 1.7)');
reset role;

-- 3. El admin ve todo ------------------------------------------------------------------
select pg_temp.login('admin@beta.test');
set local role authenticated;
select is((select count(*)::int from public.entries), 2, 'admin: entries');
select is((select count(*)::int from public.samples), 2, 'admin: samples (beta y demo)');
select is((select count(*)::int from public.models), 1, 'admin: models');
select lives_ok($$ insert into public.entries (id, kind, package_id, gloss, spanish) values ('ltr_a', 'fingerspelling', 1, 'A', 'a') $$,
  'admin edita el catálogo');

-- 4. Nadie cambia estados con UPDATE o DELETE directo, ni el admin ---------------------
select throws_ok($$ update public.samples set state = 'validado' $$, '42501', null, 'UPDATE de samples rechazado');
select throws_ok($$ delete from public.samples $$, '42501', null, 'DELETE de samples rechazado');
select throws_ok($$ update public.reviews set decision = 'rechazar' $$, '42501', null, 'UPDATE de reviews rechazado');
select throws_ok($$ update public.consents set revoked_at = now() $$, '42501', null, 'UPDATE de consents rechazado');
select throws_ok($$ update public.package_versions set notes = 'x' $$, '42501', null, 'una versión publicada no se edita');
select throws_ok($$ delete from public.package_version_samples $$, '42501', null, 'ni se le quitan tomas');
reset role;

-- 5. Una cuenta demo, aunque sea admin, solo ve tomas demo --------------------------------
select pg_temp.login('admin.demo@beta.test');
set local role authenticated;
select is((select count(*)::int from public.samples), 1, 'admin demo: solo 1 toma (la demo)');
select is((select provenance::text from public.samples), 'demo', 'y es la demo');
select throws_ok($$ insert into public.samples (variant_id, consent_id, session_id, provenance, file_path, sha256, size_bytes, frame_count, extractor)
                    values ('phr_urg_001-v1', '00000000-0000-0000-0000-0000000000c1', 's', 'beta', 'p', repeat('e', 64), 1, 10, 'x') $$,
  '42501', null, 'admin demo no puede crear una toma beta');
reset role;

-- 6. Sin sesión (anon) no hay nada ------------------------------------------------------
set local role anon;
select throws_ok($$ select count(*) from public.samples $$, '42501', null, 'anon no lee samples');
select throws_ok($$ select count(*) from public.invitations $$, '42501', null, 'anon no lee invitaciones');
reset role;

-- 7. Storage: cuatro buckets privados; solo admin ---------------------------------------
select is((select count(*)::int from storage.buckets where id in ('samples', 'reference', 'packages', 'models') and not public), 4,
  'los cuatro buckets existen y son privados');
select is((select allowed_mime_types from storage.buckets where id = 'samples'), array['application/gzip'],
  'samples solo acepta application/gzip (PC-04, hallazgo 7)');
insert into storage.objects (bucket_id, name) values ('samples', 'x/a1.lsm.json.gz');
select pg_temp.login('curador@beta.test');
set local role authenticated;
select is((select count(*)::int from storage.objects where bucket_id = 'samples'), 0, 'curator no ve archivos de samples');
reset role;
select pg_temp.login('admin@beta.test');
set local role authenticated;
select is((select count(*)::int from storage.objects where bucket_id = 'samples'), 1, 'admin sí');
reset role;

select * from finish();
rollback;
