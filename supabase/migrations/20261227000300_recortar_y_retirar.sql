-- Historia 1.5 · Recortar una toma y retirar una ya validada (E01-REQ-10, E01-REQ-11, INV-E01-1, AD-11).
--
-- Un archivo de toma no cambia nunca: recortar crea otra toma, en borrador, que apunta a la
-- original con derived_from. Solo se agregan funciones; las tablas no cambian.

-- ---------------------------------------------------------------------------
-- 1. trim_sample(): la fila del recorte
-- ---------------------------------------------------------------------------

-- Variante, consentimiento, sesión, procedencia y extractor se copian de la original: la app no
-- puede cambiarlos. No importa el estado de la original, porque un recorte hecho sin conexión se
-- registra después y para entonces pudo descartarse. Repetir la llamada con el mismo archivo no falla.
create or replace function public.trim_sample(
  p_id uuid,
  p_source_id uuid,
  p_sha256 text,
  p_size_bytes integer,
  p_frame_count smallint,
  p_quality jsonb,
  p_start_ms integer,
  p_end_ms integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_source public.samples;
begin
  if v_user is null or not public.authorize('sample.record') then
    raise exception 'permiso denegado: sample.record' using errcode = '42501';
  end if;
  if exists (select 1 from public.samples s where s.id = p_id and s.signer_id = v_user and s.sha256 = p_sha256) then
    return;
  end if;
  select * into v_source from public.samples s where s.id = p_source_id and s.signer_id = v_user;
  if v_source.id is null then
    raise exception 'La toma original no existe o no es tuya.' using errcode = 'P0002';
  end if;
  if not public.consent_allows_recording(v_source.consent_id, v_user) then
    raise exception 'Necesitas un consentimiento vigente con el alcance de entrenamiento.';
  end if;
  if (p_start_ms >= 0 and p_end_ms > p_start_ms and p_frame_count < v_source.frame_count) is not true then
    raise exception 'El recorte debe ser más corto que la toma original.';
  end if;

  insert into public.samples (
    id, variant_id, signer_id, consent_id, session_id, provenance, file_path, sha256,
    size_bytes, frame_count, extractor, quality, derived_from
  ) values (
    p_id, v_source.variant_id, v_user, v_source.consent_id, v_source.session_id, v_source.provenance,
    'samples/' || v_user || '/' || p_id || '.lsm.json.gz',
    p_sha256, p_size_bytes, p_frame_count, v_source.extractor, p_quality, p_source_id
  );
  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (v_user, 'sample.trim', 'sample', p_id::text,
          jsonb_build_object('derived_from', p_source_id, 'start_ms', p_start_ms, 'end_ms', p_end_ms));
end;
$$;
revoke execute on function public.trim_sample from public, anon;
grant execute on function public.trim_sample to authenticated;

-- ---------------------------------------------------------------------------
-- 2. retire_sample(): validado_autor → retirado
-- ---------------------------------------------------------------------------

-- Devuelve si la app debe borrar el archivo de Storage. Si la toma ya está en una versión
-- publicada se queda: esa versión no cambia (INV-4) y el retiro solo afecta a la siguiente.
create or replace function public.retire_sample(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_state public.sample_state;
begin
  if v_user is null or not public.authorize('sample.record') then
    raise exception 'permiso denegado: sample.record' using errcode = '42501';
  end if;
  select s.state into v_state from public.samples s where s.id = p_id and s.signer_id = v_user for update;
  if v_state is null then
    raise exception 'Esa toma no existe o no es tuya.' using errcode = 'P0002';
  end if;
  if v_state not in ('validado_autor', 'retirado') then
    raise exception 'Solo se retiran tomas validadas por su autor.';
  end if;
  if v_state = 'validado_autor' then
    update public.samples set state = 'retirado' where id = p_id;
    insert into public.audit_log (actor, action, entity, entity_id, detail)
    values (v_user, 'sample.retire', 'sample', p_id::text, jsonb_build_object('from', 'validado_autor', 'to', 'retirado'));
  end if;
  return not exists (select 1 from public.package_version_samples v where v.sample_id = p_id);
end;
$$;
revoke execute on function public.retire_sample from public, anon;
grant execute on function public.retire_sample to authenticated;
