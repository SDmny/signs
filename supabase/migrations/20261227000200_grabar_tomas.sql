-- Historia 1.4 · Registrar una toma, enviarla y descartarla (E01-REQ-08, INV-7, INV-E01-1, AD-11).
--
-- El archivo de la toma nace en el dispositivo; la base guarda su ruta y su sha256. Al enviarla,
-- la app sube el archivo a samples/ y luego llama a la función que cambia el estado:
--   beta        → author_validate_sample → validado_autor
--   real o demo → submit_sample          → en_revision
-- Las lecturas siguen siendo "solo admin" hasta la Historia 1.7; las funciones ya sirven para
-- cualquier rol con el permiso sample.record.
--
-- Los errores sin código propio (P0001) llevan un mensaje que la app muestra tal cual.

-- ---------------------------------------------------------------------------
-- 1. Consentimiento (INV-7)
-- ---------------------------------------------------------------------------

create or replace function public.consent_allows_recording(p_consent uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.consents c
    where c.id = p_consent and c.user_id = p_user and c.revoked_at is null
      and (c.scopes ->> 'training')::boolean
  );
$$;
revoke execute on function public.consent_allows_recording from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. create_sample(): la fila de un borrador
-- ---------------------------------------------------------------------------

-- El identificador lo genera la app porque también va dentro del archivo. La ruta, la persona, la
-- procedencia y el estado los decide la base (E01-REQ-12). Repetir la llamada con el mismo
-- archivo no falla: así se puede reintentar si se perdió la respuesta.
create or replace function public.create_sample(
  p_id uuid,
  p_variant_id text,
  p_consent_id uuid,
  p_session_id text,
  p_sha256 text,
  p_size_bytes integer,
  p_frame_count smallint,
  p_extractor text,
  p_quality jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_profile public.profiles;
  v_kind public.entry_kind;
begin
  if v_user is null or not public.authorize('sample.record') then
    raise exception 'permiso denegado: sample.record' using errcode = '42501';
  end if;
  if exists (select 1 from public.samples s where s.id = p_id and s.signer_id = v_user and s.sha256 = p_sha256) then
    return;
  end if;
  if not public.consent_allows_recording(p_consent_id, v_user) then
    raise exception 'Necesitas un consentimiento vigente con el alcance de entrenamiento.';
  end if;
  select e.kind into v_kind
  from public.variants v join public.entries e on e.id = v.entry_id
  where v.id = p_variant_id;
  if v_kind is null then
    raise exception 'La entrada de esta toma ya no existe.' using errcode = 'P0002';
  end if;
  -- Letras y números guardan solo la mano dominante (AD-12), con otro extractor.
  if (v_kind = 'fingerspelling') <> (p_extractor = 'mediapipe-hand-tasks-vision') then
    raise exception 'Este tipo de entrada no se graba con ese extractor.';
  end if;

  select * into v_profile from public.profiles p where p.id = v_user;
  insert into public.samples (
    id, variant_id, signer_id, consent_id, session_id, provenance, file_path, sha256,
    size_bytes, frame_count, extractor, quality
  ) values (
    p_id, p_variant_id, v_user, p_consent_id, p_session_id,
    case when v_profile.is_demo then 'demo'
         when v_profile.signer_profile = 'autor_beta' then 'beta'
         else 'real' end::public.sample_provenance,
    'samples/' || v_user || '/' || p_id || '.lsm.json.gz',
    p_sha256, p_size_bytes, p_frame_count, p_extractor, p_quality
  );
  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (v_user, 'sample.create', 'sample', p_id::text, jsonb_build_object('variant', p_variant_id));
end;
$$;
revoke execute on function public.create_sample from public, anon;
grant execute on function public.create_sample to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Enviar: revisión o validación del autor
-- ---------------------------------------------------------------------------

-- Lo común a las dos. Interna: solo la llaman submit_sample y author_validate_sample.
create or replace function public.send_sample(p_id uuid, p_to public.sample_state, p_action text)
returns public.sample_state
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_sample public.samples;
  v_hand public.hand;
begin
  if v_user is null or not public.authorize('sample.record') then
    raise exception 'permiso denegado: sample.record' using errcode = '42501';
  end if;
  select * into v_sample from public.samples s where s.id = p_id and s.signer_id = v_user for update;
  if v_sample.id is null then
    raise exception 'Esa toma no existe o no es tuya.' using errcode = 'P0002';
  end if;
  if v_sample.state = p_to then
    return p_to; -- reintento: ya se había enviado
  end if;
  if v_sample.state <> 'borrador' then
    raise exception 'Solo se envían tomas en borrador.';
  end if;
  if (v_sample.provenance = 'beta') <> (p_to = 'validado_autor') then
    raise exception 'Solo las tomas beta las valida su autor; las demás van a revisión.';
  end if;
  if not public.consent_allows_recording(v_sample.consent_id, v_user) then
    raise exception 'Necesitas un consentimiento vigente con el alcance de entrenamiento.';
  end if;

  -- Calidad mínima (los mismos límites que MIN_QUALITY en apps/web/lib/domain/samples.ts).
  select p.dominant_hand into v_hand from public.profiles p where p.id = v_user;
  if (coalesce((v_sample.quality ->> 'fps')::numeric, 0) >= 20
      and coalesce((v_sample.quality ->> 'face_detected_ratio')::numeric, 0) >= 0.8
      and coalesce((v_sample.quality ->> (v_hand || '_hand_detected_ratio'))::numeric, 0) >= 0.8) is not true then
    raise exception 'La toma no llega a la calidad mínima. Vuelve a grabarla.';
  end if;

  if not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'samples' and 'samples/' || o.name = v_sample.file_path
  ) then
    raise exception 'Falta subir el archivo de la toma.';
  end if;

  update public.samples set state = p_to where id = p_id;
  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (v_user, p_action, 'sample', p_id::text, jsonb_build_object('from', 'borrador', 'to', p_to));
  return p_to;
end;
$$;
revoke execute on function public.send_sample from public, anon, authenticated;

create or replace function public.submit_sample(p_id uuid)
returns public.sample_state
language sql
security definer
set search_path = ''
as $$
  select public.send_sample(p_id, 'en_revision', 'sample.submit');
$$;
revoke execute on function public.submit_sample from public, anon;
grant execute on function public.submit_sample to authenticated;

create or replace function public.author_validate_sample(p_id uuid)
returns public.sample_state
language sql
security definer
set search_path = ''
as $$
  select public.send_sample(p_id, 'validado_autor', 'sample.author_validate');
$$;
revoke execute on function public.author_validate_sample from public, anon;
grant execute on function public.author_validate_sample to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Descartar un borrador
-- ---------------------------------------------------------------------------

-- La fila se queda, con su ruta y su sha256, para que la bitácora siga completa (AD-11).
create or replace function public.discard_sample(p_id uuid)
returns void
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
  if v_state = 'rechazado' then
    return;
  end if;
  if v_state <> 'borrador' then
    raise exception 'Solo se descartan borradores.';
  end if;
  update public.samples set state = 'rechazado' where id = p_id;
  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (v_user, 'sample.discard', 'sample', p_id::text, jsonb_build_object('from', 'borrador', 'to', 'rechazado'));
end;
$$;
revoke execute on function public.discard_sample from public, anon;
grant execute on function public.discard_sample to authenticated;
