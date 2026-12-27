-- Historia 1.6 · Publicar una versión de paquete (E01-REQ-13, INV-3, INV-4, INV-6, INV-E01-2).
--
-- La base elige las tomas, escribe el manifiesto y calcula su sha256 en una sola transacción. Postgres
-- no puede escribir en Storage, así que guarda el texto exacto del manifiesto y la app lo sube tal cual:
--   packages/{paquete}/{versión}.json   manifiesto, no cambia nunca
--   packages/catalog.json               última versión de cada paquete, se reemplaza al publicar
-- Si la subida se corta, la versión ya existe y la app solo repite la subida.

-- ---------------------------------------------------------------------------
-- 1. Una versión publicada no cambia (INV-6)
-- ---------------------------------------------------------------------------

alter table public.package_versions add column manifest text not null;
comment on column public.package_versions.manifest is 'Texto exacto del archivo en manifest_path; manifest_sha256 es su huella.';

-- Las versiones solo nacen en publish_package_version, ni siquiera un admin las inserta a mano.
revoke insert on public.package_versions, public.package_version_samples from authenticated;

-- Segunda barrera: también frena a las funciones y a quien entra directo a la base. Solo se puede
-- marcar como obsoleta, para retirar tomas con otra versión (Historia 1.9).
create or replace function public.keep_published_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and to_jsonb(new) - 'obsolete' = to_jsonb(old) - 'obsolete' then
    return new;
  end if;
  raise exception 'Una versión publicada no se edita: publica otra.';
end;
$$;

create trigger package_versions_immutable
  before update or delete on public.package_versions
  for each row execute function public.keep_published_version();
create trigger package_version_samples_immutable
  before update or delete on public.package_version_samples
  for each row execute function public.keep_published_version();

-- Los archivos de una versión publicada tampoco se reemplazan ni se borran de Storage.
create or replace function public.is_published_file(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.package_versions v where v.manifest_path = p_path)
    or exists (
      select 1 from public.samples s join public.package_version_samples p on p.sample_id = s.id
      where s.file_path = p_path
    );
$$;
revoke execute on function public.is_published_file from public, anon;
grant execute on function public.is_published_file to authenticated;

create policy "lo publicado no se reemplaza" on storage.objects
  as restrictive for update to authenticated
  using (not public.is_published_file(bucket_id || '/' || name));
create policy "lo publicado no se borra" on storage.objects
  as restrictive for delete to authenticated
  using (not public.is_published_file(bucket_id || '/' || name));

-- ---------------------------------------------------------------------------
-- 2. Qué tomas entran a una versión beta
-- ---------------------------------------------------------------------------

-- Solo beta validadas por su autor y con consentimiento vigente: nunca demo (INV-3). Si un recorte
-- entra, la toma de la que salió no: sería la misma seña dos veces. `trimmed` sube por toda la cadena,
-- aunque un recorte intermedio se haya descartado. Interna: solo la usa publish_package_version.
create or replace function public.beta_package_samples(p_package bigint)
returns setof public.samples
language sql
stable
security definer
set search_path = ''
as $$
  with recursive candidates as (
    select s.*
    from public.samples s
    join public.variants v on v.id = s.variant_id
    join public.entries e on e.id = v.entry_id
    where e.package_id = p_package and s.provenance = 'beta' and s.state = 'validado_autor'
      and public.consent_allows_recording(s.consent_id, s.signer_id)
  ), trimmed(id) as (
    select c.derived_from from candidates c where c.derived_from is not null
    union
    select s.derived_from from public.samples s join trimmed t on t.id = s.id where s.derived_from is not null
  )
  select * from candidates c where c.id not in (select t.id from trimmed t);
$$;
revoke execute on function public.beta_package_samples from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. publish_package_version()
-- ---------------------------------------------------------------------------

create or replace function public.version_numbers(p_version text)
returns integer[]
language sql
immutable
set search_path = ''
as $$
  select string_to_array(split_part(p_version, '-', 1), '.')::integer[];
$$;

create or replace function public.publish_package_version(p_package_slug text, p_version text, p_notes text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_package public.packages;
  v_samples uuid[];
  v_missing uuid;
  v_manifest text;
  v_id bigint;
begin
  -- Una cuenta demo solo genera datos demo, y esos no se publican.
  if auth.uid() is null or not public.authorize('package.publish') or public.jwt_is_demo() then
    raise exception 'permiso denegado: package.publish' using errcode = '42501';
  end if;
  -- 1.0.0 en adelante empieza de cero con datos validados por la comunidad (INV-4).
  if (p_version ~ '^0\.\d{1,4}\.\d{1,4}-beta$') is not true then
    raise exception 'Por ahora solo se publican versiones beta, como 0.1.0-beta.';
  end if;

  -- El candado hace esperar a otra publicación del mismo paquete.
  select * into v_package from public.packages p where p.slug = p_package_slug for update;
  if v_package.id is null then
    raise exception 'Ese paquete no existe.' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from public.package_versions v
    where v.package_id = v_package.id and public.version_numbers(v.version) >= public.version_numbers(p_version)
  ) then
    raise exception 'Ya hay una versión igual o más nueva que %. Recarga la página.', p_version;
  end if;

  -- El candado en las tomas evita que una se retire (y se borre su archivo) a media publicación.
  perform 1 from public.samples s
    where s.id in (select b.id from public.beta_package_samples(v_package.id) b) for update;
  select array_agg(b.id order by b.id) into v_samples from public.beta_package_samples(v_package.id) b;
  if v_samples is null then
    raise exception 'No hay tomas validadas para publicar.';
  end if;
  select s.id into v_missing from public.samples s
  where s.id = any (v_samples) and not exists (
    select 1 from storage.objects o where o.bucket_id = 'samples' and 'samples/' || o.name = s.file_path
  ) limit 1;
  if v_missing is not null then
    raise exception 'Falta el archivo de la toma % en Storage.', v_missing;
  end if;

  -- Forma: packages/schema/json/package.schema.json.
  select jsonb_build_object(
    'schema', 'lsm-studio/package',
    'schema_version', '1.1.0',
    'package', jsonb_build_object('slug', v_package.slug, 'version', p_version, 'notes', btrim(coalesce(p_notes, ''))),
    'norm_version', 'v1',
    'published_at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'samples', jsonb_agg(jsonb_build_object(
      'sample_id', s.id, 'path', s.file_path, 'sha256', s.sha256, 'entry_id', e.id, 'kind', e.kind,
      'signer_id', s.signer_id, 'session_id', s.session_id, 'provenance', s.provenance
    ) order by e.id, s.id)
  )::text into v_manifest
  from public.samples s
  join public.variants v on v.id = s.variant_id
  join public.entries e on e.id = v.entry_id
  where s.id = any (v_samples);

  insert into public.package_versions (
    package_id, version, schema_version, norm_version, manifest_path, manifest_sha256, manifest, notes, published_by
  ) values (
    v_package.id, p_version, '1.1.0', 'v1', 'packages/' || v_package.slug || '/' || p_version || '.json',
    encode(sha256(convert_to(v_manifest, 'UTF8')), 'hex'), v_manifest, btrim(coalesce(p_notes, '')), auth.uid()
  ) returning id into v_id;
  insert into public.package_version_samples (version_id, sample_id) select v_id, unnest(v_samples);
  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (auth.uid(), 'package.publish', 'package_version', v_id::text,
          jsonb_build_object('package', v_package.slug, 'version', p_version, 'samples', cardinality(v_samples)));
  return v_id;
end;
$$;
revoke execute on function public.publish_package_version from public, anon;
grant execute on function public.publish_package_version to authenticated;

-- ---------------------------------------------------------------------------
-- 4. package_catalog(): el contenido de catalog.json
-- ---------------------------------------------------------------------------

-- Texto y no jsonb, y sin fecha de creación: el mismo contenido da siempre los mismos bytes y la app sabe
-- si falta subirlo. El modelo vigente de cada paquete se agrega con la Historia 2.1. Corre con
-- los permisos de quien llama (RLS).
create or replace function public.package_catalog()
returns text
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'schema', 'lsm-studio/catalog',
    'schema_version', '1.1.0',
    'packages', coalesce(jsonb_agg(jsonb_build_object(
      'slug', p.slug, 'name', p.name, 'student_profiles', p.student_profiles, 'version', v.version,
      'manifest_path', v.manifest_path, 'manifest_sha256', v.manifest_sha256
    ) order by p.slug), '[]'::jsonb)
  )::text
  from public.packages p
  cross join lateral (
    select * from public.package_versions pv
    where pv.package_id = p.id and not pv.obsolete
    order by public.version_numbers(pv.version) desc limit 1
  ) v;
$$;
revoke execute on function public.package_catalog from public, anon;
grant execute on function public.package_catalog to authenticated;
