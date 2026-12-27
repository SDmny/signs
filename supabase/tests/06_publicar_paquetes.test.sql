-- Historia 1.6 · Publicar una versión de paquete.
begin;
create extension if not exists pgtap with schema extensions;
select plan(37);

delete from public.invitations;
delete from auth.users;

create function pg_temp.new_user(p_email text, p_role public.app_role, p_demo boolean default false) returns void
language plpgsql as $$
begin
  insert into public.invitations (email, role, is_demo, signer_profile) values (p_email, p_role, p_demo, 'autor_beta');
  insert into auth.users (id, instance_id, aud, role, email)
  values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_email);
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
create function pg_temp.sample(p_id text, p_state public.sample_state default 'validado_autor', p_provenance public.sample_provenance default 'beta',
  p_from text default null, p_variant text default 'phr_urg_001-v1', p_email text default 'autor@beta.test', p_file boolean default true) returns void
language plpgsql as $$
declare v_user uuid; v_path text;
begin
  select id into v_user from auth.users where email = p_email;
  v_path := v_user || '/' || pg_temp.sid(p_id) || '.lsm.json.gz';
  insert into public.samples (id, variant_id, signer_id, consent_id, session_id, provenance, state, file_path, sha256, size_bytes, frame_count, extractor, derived_from)
  select pg_temp.sid(p_id), p_variant, v_user, c.id, 'sesion-1', p_provenance, p_state, 'samples/' || v_path, repeat(p_id, 32), 300000, 120, 'mediapipe-holistic-tasks-vision',
         case when p_from is not null then pg_temp.sid(p_from) end
  from public.consents c where c.user_id = v_user;
  if p_file then insert into storage.objects (bucket_id, name) values ('samples', v_path); end if;
end $$;
create function pg_temp.publish(p_version text, p_slug text default 'urgencias-primer-contacto') returns bigint language sql as $$
  select public.publish_package_version(p_slug, p_version, '  Primera prueba  ');
$$;
create function pg_temp.manifest_ids(p_version text) returns text[] language sql security definer as $$
  select array_agg(right(s ->> 'sample_id', 2) order by s ->> 'sample_id')
  from public.package_versions v, jsonb_array_elements(v.manifest::jsonb -> 'samples') s where v.version = p_version;
$$;

select pg_temp.new_user('autor@beta.test', 'admin');
select pg_temp.new_user('curador@beta.test', 'curator');
select pg_temp.new_user('otra@beta.test', 'contributor');
select pg_temp.new_user('demo@beta.test', 'curator', true);

-- 1. Antes de tener tomas ---------------------------------------------------------------------
select pg_temp.login('autor@beta.test');
set local role authenticated;
select throws_ok($$ select pg_temp.publish('0.0.1-beta') $$, 'P0001', 'No hay tomas validadas para publicar.', 'sin tomas no hay versión');
select is((select public.package_catalog()::jsonb -> 'packages'), '[]'::jsonb, 'y el catálogo está vacío');
reset role;

-- 2. Qué entra --------------------------------------------------------------------------------
select pg_temp.sample('a1');
select pg_temp.sample('a2', p_variant => 'phr_urg_002-v1');
select pg_temp.sample('b1', 'borrador');
select pg_temp.sample('b2', 'retirado');
select pg_temp.sample('b3', 'validado_autor', 'demo');
select pg_temp.sample('b4', 'validado', 'real');
-- Recorte del recorte: c1 → c2 (descartado) → c3. Solo entra el último.
select pg_temp.sample('c1');
select pg_temp.sample('c2', 'rechazado', p_from => 'c1');
select pg_temp.sample('c3', p_from => 'c2');
-- Un recorte que sigue en borrador no saca a su original.
select pg_temp.sample('d1');
select pg_temp.sample('d2', 'borrador', p_from => 'd1');
-- Consentimiento revocado, y otro paquete.
select pg_temp.sample('e1', p_email => 'otra@beta.test');
update public.consents set revoked_at = now() where user_id = (select id from auth.users where email = 'otra@beta.test');
select pg_temp.sample('f1', p_variant => (select v.id from public.variants v join public.entries e on e.id = v.entry_id
  join public.packages p on p.id = e.package_id where p.slug = 'deletreo-y-numeros' order by v.id limit 1));

set local role authenticated;
select lives_ok($$ select pg_temp.publish('0.0.1-beta') $$, 'E01-REQ-13: el autor publica 0.0.1-beta');
select is(pg_temp.manifest_ids('0.0.1-beta'), array['a1', 'a2', 'c3', 'd1'],
  'INV-3 e INV-4: solo beta validadas, sin la original de un recorte ni tomas sin consentimiento');
select is((select array_agg(right(sample_id::text, 2) order by sample_id) from public.package_version_samples), array['a1', 'a2', 'c3', 'd1'], 'las mismas quedan ligadas a la versión');
select is((select m.manifest::jsonb #>> '{samples,0,sha256}' from public.package_versions m), repeat('a1', 32), 'cada toma lleva su sha256');
select is((select m.manifest::jsonb -> 'samples' -> 0 ->> 'path' from public.package_versions m), 'samples/' || auth.uid() || '/' || pg_temp.sid('a1') || '.lsm.json.gz', 'y su ruta');
select is((select m.manifest_sha256 from public.package_versions m), (select encode(sha256(convert_to(m.manifest, 'UTF8')), 'hex') from public.package_versions m), 'el sha256 es el del texto guardado');
select is((select m.manifest::jsonb -> 'package' from public.package_versions m),
  '{"slug": "urgencias-primer-contacto", "version": "0.0.1-beta", "notes": "Primera prueba"}'::jsonb, 'el manifiesto lleva las notas de cambio');
select is((select manifest_path from public.package_versions), 'packages/urgencias-primer-contacto/0.0.1-beta.json', 'ruta del manifiesto');
select is((select detail from public.audit_log where action = 'package.publish'),
  '{"package": "urgencias-primer-contacto", "version": "0.0.1-beta", "samples": 4}'::jsonb, 'INV-E01-2: queda en la bitácora');
select is((select public.package_catalog()::jsonb #>> '{packages,0,version}'), '0.0.1-beta', 'el catálogo apunta a la versión');

-- 3. Versiones ----------------------------------------------------------------------------------
select throws_ok($$ select pg_temp.publish('0.0.1-beta') $$, 'P0001', null, 'no se publica dos veces la misma versión');
select throws_ok($$ select pg_temp.publish('1.0.0-beta') $$, 'P0001', null, 'INV-4: las tomas beta no llegan a 1.0.0');
select throws_ok($$ select pg_temp.publish('0.1.0') $$, 'P0001', null, 'ni a una versión sin -beta');
select throws_ok($$ select pg_temp.publish(null) $$, 'P0001', null, 'la versión es obligatoria');
select throws_ok($$ select pg_temp.publish('0.0.2-beta', 'no-existe') $$, 'P0002', null, 'el paquete debe existir');
select lives_ok($$ select pg_temp.publish('0.0.10-beta') $$, 'versión 0.0.10');
select throws_ok($$ select pg_temp.publish('0.0.9-beta') $$, 'P0001', null, '0.0.9 es anterior a 0.0.10');
select is((select public.package_catalog()::jsonb #>> '{packages,0,version}'), '0.0.10-beta', 'el catálogo ordena por número, no por texto');

-- 4. Inmutable (INV-6) --------------------------------------------------------------------------
select throws_ok($$ update public.package_versions set notes = 'x' $$, '42501', null, 'INV-6: el admin no edita una versión publicada');
select throws_ok($$ insert into public.package_version_samples select max(version_id), pg_temp.sid('b1') from public.package_version_samples $$, '42501', null, 'ni le agrega tomas');
insert into storage.objects (bucket_id, name) values ('packages', 'urgencias-primer-contacto/0.0.1-beta.json'), ('packages', 'catalog.json');
update storage.objects set metadata = '{"x": 1}' where bucket_id = 'packages';
select is((select array_agg(name) from storage.objects where metadata ->> 'x' = '1'), array['catalog.json'], 'el manifiesto no se reemplaza; el catálogo sí');
select is((select public.is_published_file('samples/' || auth.uid() || '/' || pg_temp.sid('a1') || '.lsm.json.gz')), true, 'el archivo de una toma publicada está protegido');
select is((select public.is_published_file('samples/' || auth.uid() || '/' || pg_temp.sid('b1') || '.lsm.json.gz')), false, 'el de un borrador no');
reset role;
select throws_ok($$ update public.package_versions set manifest = '{}' $$, 'P0001', null, 'tampoco quien entra directo a la base');
select throws_ok($$ delete from public.package_versions $$, null, null, 'ni la borra');
select throws_ok($$ delete from public.package_version_samples $$, 'P0001', null, 'ni le quita tomas');
select lives_ok($$ update public.package_versions set obsolete = true where version = '0.0.10-beta' $$, 'solo se marca como obsoleta');
set local role authenticated;
select is((select public.package_catalog()::jsonb #>> '{packages,0,version}'), '0.0.1-beta', 'y sale del catálogo');

-- 5. Retirar no cambia lo publicado -----------------------------------------------------------------
select is((select public.retire_sample(pg_temp.sid('a1'))), false, 'el archivo de una toma publicada se conserva');
select lives_ok($$ select pg_temp.publish('0.0.11-beta') $$, 'la siguiente versión');
select is(pg_temp.manifest_ids('0.0.11-beta') || pg_temp.manifest_ids('0.0.1-beta'), array['a2', 'c3', 'd1', 'a1', 'a2', 'c3', 'd1'], 'ya no trae la retirada; la anterior sí');
reset role;

-- 6. Archivo perdido y otras cuentas -----------------------------------------------------------------
select pg_temp.sample('a5', p_file => false);
select pg_temp.login('curador@beta.test');
set local role authenticated;
select throws_like($$ select pg_temp.publish('0.0.12-beta') $$, 'Falta el archivo de la toma%', 'el Curador puede publicar, pero no una toma sin archivo');
reset role;
select pg_temp.login('otra@beta.test');
set local role authenticated;
select throws_ok($$ select pg_temp.publish('0.0.12-beta') $$, '42501', null, 'quien contribuye no publica');
select throws_ok($$ select * from public.beta_package_samples(1) $$, '42501', null, 'ni ve qué tomas entrarían');
reset role;
select pg_temp.login('demo@beta.test');
set local role authenticated;
select throws_ok($$ select pg_temp.publish('0.0.12-beta') $$, '42501', null, 'una cuenta demo no publica datos reales');
reset role;

select * from finish();
rollback;
