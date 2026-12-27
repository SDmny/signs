-- Historia 1.2 · Catálogo y ficha de frase (E01-REQ-01 a 03, INV-5).
--
-- 1. Columnas que la ficha necesita y forma fija de los rasgos no manuales.
-- 2. Quién lee y quién edita el catálogo: políticas por permiso, ya no "solo admin".
-- 3. save_entry(): guarda la entrada, su variante y sus señas en una sola transacción.
-- 4. catalog_sample_counts(): cuántas tomas hay por entrada y estado, sin exponer las tomas.
-- 5. Bucket reference/ para los videos maestros.
-- 6. El catálogo de la beta (frases-beta.md, aprobado por SD el 2026-12-09).
-- 7. Bitácora de los cambios al catálogo (después de la carga inicial, para no llenarla).

-- ---------------------------------------------------------------------------
-- 1. Ficha
-- ---------------------------------------------------------------------------

-- Lista fija de la Fase 1 (RF-02). Cada elemento es de la frase completa o de un segmento:
--   {"type": "pregunta_qu", "scope": "phrase"}
--   {"type": "pregunta_qu", "scope": "segment", "segment": 2, "gloss": "DÓNDE"}
-- "segment" es la posición de la seña en la glosa, desde 0.
create or replace function public.valid_non_manual(value jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case when jsonb_typeof(value) is distinct from 'array' then false else not exists (
    select 1 from jsonb_array_elements(value) as t(item)
    where (
      item ->> 'type' in (
        'pregunta_qu', 'pregunta_si_no', 'negacion', 'intensidad',
        'inclinacion_cabeza', 'inclinacion_torso', 'mirada', 'gesto_boca'
      )
      and (
        item ->> 'scope' = 'phrase'
        or (
          item ->> 'scope' = 'segment'
          and jsonb_typeof(item -> 'segment') = 'number'
          and (item ->> 'segment') ~ '^[0-9]{1,2}$'
          and coalesce(item ->> 'gloss', '') <> ''
        )
      )
    ) is not true
  ) end;
$$;

alter table public.entries
  add column answer_type text check (answer_type in (
    'deletreo', 'numero', 'si_no', 'sentimiento', 'parte_cuerpo', 'tiempo', 'comida'
  )),
  add column target_takes smallint not null default 30 check (target_takes between 1 and 200),
  add column updated_at timestamptz not null default now(),
  add constraint entries_non_manual_valid check (public.valid_non_manual(non_manual)),
  add constraint entries_gloss_not_blank check (btrim(gloss) <> ''),
  add constraint entries_spanish_not_blank check (btrim(spanish) <> '');

alter table public.packages add column description text not null default '';

comment on column public.entries.non_manual is 'Rasgos no manuales obligatorios, por frase o por segmento (E01-REQ-02).';
comment on column public.entries.target_takes is 'Tomas validadas que se piden para esta entrada.';

-- ---------------------------------------------------------------------------
-- 2. Políticas (INV-5): edita quien tiene catalog.edit; lee quien edita o graba
-- ---------------------------------------------------------------------------

create or replace function public.can_read_catalog()
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.authorize('catalog.edit') or public.authorize('sample.record');
$$;

-- Las cuentas demo leen el catálogo real pero no lo cambian: "solo generan datos demo" (AD-04).
create or replace function public.can_edit_catalog()
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.authorize('catalog.edit') and not public.jwt_is_demo();
$$;

do $$
declare
  t text;
begin
  foreach t in array array['packages', 'entries', 'entry_signs', 'variants'] loop
    execute format('drop policy "solo admin (hasta la Historia 1.7)" on public.%I', t);
    execute format(
      'create policy "lee el catálogo quien edita o graba" on public.%I for select to authenticated '
      'using ((select public.can_read_catalog()))', t);
    execute format(
      'create policy "crea en el catálogo quien lo edita" on public.%I for insert to authenticated '
      'with check ((select public.can_edit_catalog()))', t);
    execute format(
      'create policy "cambia el catálogo quien lo edita" on public.%I for update to authenticated '
      'using ((select public.can_edit_catalog())) with check ((select public.can_edit_catalog()))', t);
  end loop;
end
$$;

-- Las entradas no se borran desde la app (sus tomas dependen de ellas); solo el enlace a señas.
create policy "quita señas de una frase quien edita" on public.entry_signs
  for delete to authenticated using ((select public.can_edit_catalog()));

-- ---------------------------------------------------------------------------
-- 3. Guardar una entrada completa (todo o nada)
-- ---------------------------------------------------------------------------

-- Security invoker (el valor por defecto): corre con los permisos de quien llama, así que
-- las políticas de arriba siguen decidiendo. La función solo agrupa los pasos.
create or replace function public.save_entry(
  p_id text,
  p_create boolean,
  p_kind public.entry_kind,
  p_package_slug text,
  p_gloss text,
  p_spanish text,
  p_category text,
  p_notes text,
  p_non_manual jsonb,
  p_answer_type text,
  p_target_takes smallint,
  p_sign_ids text[]
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_package bigint;
begin
  if not public.can_edit_catalog() then
    raise exception 'permiso denegado: catalog.edit' using errcode = '42501';
  end if;

  if p_create then
    select id into v_package from public.packages where slug = p_package_slug;
    if v_package is null then
      raise exception 'No existe el paquete %', p_package_slug using errcode = '23503';
    end if;
    insert into public.entries (id, kind, package_id, gloss, spanish, category, notes, non_manual, answer_type, target_takes)
    values (p_id, p_kind, v_package, btrim(p_gloss), btrim(p_spanish), p_category, p_notes, p_non_manual, p_answer_type, p_target_takes);
    insert into public.variants (id, entry_id) values (p_id || '-v1', p_id);
  else
    -- El tipo y el paquete no cambian: las tomas y versiones publicadas dependen de ellos.
    update public.entries set
      gloss = btrim(p_gloss), spanish = btrim(p_spanish), category = p_category, notes = p_notes,
      non_manual = p_non_manual, answer_type = p_answer_type, target_takes = p_target_takes, updated_at = now()
    where id = p_id;
    if not found then
      raise exception 'No existe la entrada %', p_id using errcode = 'P0002';
    end if;
  end if;

  delete from public.entry_signs where phrase_id = p_id;
  insert into public.entry_signs (phrase_id, position, sign_id)
  select p_id, (s.n - 1)::smallint, s.sign_id
  from unnest(p_sign_ids) with ordinality as s(sign_id, n);
end;
$$;
revoke execute on function public.save_entry from public, anon;
grant execute on function public.save_entry to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Conteo de tomas por entrada
-- ---------------------------------------------------------------------------

-- Security definer: quien lee el catálogo ve cuántas tomas hay, nunca de quién son (las
-- filas de samples siguen cerradas). Las tomas demo no cuentan: no entran a un paquete.
create or replace function public.catalog_sample_counts()
returns table (entry_id text, state public.sample_state, total bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select v.entry_id, s.state, count(*)
  from public.samples s
  join public.variants v on v.id = s.variant_id
  where s.provenance <> 'demo' and (select public.can_read_catalog())
  group by v.entry_id, s.state;
$$;
revoke execute on function public.catalog_sample_counts from public, anon;
grant execute on function public.catalog_sample_counts to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Videos maestros: reference/{variant_id}/{uuid}.mp4 (E01-REQ-03)
-- ---------------------------------------------------------------------------

-- El bucket ya limita a 50 MB y a MP4 o WebM (Historia 1.1).
drop policy "solo admin en los buckets de la beta (hasta la Historia 1.7)" on storage.objects;
create policy "solo admin en los buckets de la beta (hasta la Historia 1.7)" on storage.objects
  for all to authenticated
  using (bucket_id in ('samples', 'packages', 'models') and (select public.jwt_is_admin()))
  with check (bucket_id in ('samples', 'packages', 'models') and (select public.jwt_is_admin()));

create policy "ve videos maestros quien lee el catálogo" on storage.objects
  for select to authenticated
  using (bucket_id = 'reference' and (select public.can_read_catalog()));
create policy "sube videos maestros quien edita el catálogo" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'reference' and (select public.can_edit_catalog()));
create policy "borra videos maestros quien edita el catálogo" on storage.objects
  for delete to authenticated
  using (bucket_id = 'reference' and (select public.can_edit_catalog()));

-- ---------------------------------------------------------------------------
-- 6. Catálogo de la beta: 10 frases, 37 señas, 27 letras, 8 dobles, 28 números y "otra cosa"
-- ---------------------------------------------------------------------------

insert into public.packages (slug, name, category, description, student_profiles) values
  ('urgencias-primer-contacto', 'Urgencias y primer contacto', 'Salud', 'Diez preguntas del día a día y de una cita médica, con su vocabulario.', '{paramedico,recepcion,trabajo_social}'),
  ('deletreo-y-numeros', 'Deletreo y números', 'Base', 'Alfabeto manual de 27 letras, letras dobles y números. Lo reutiliza cualquier frase.', '{paramedico,recepcion,trabajo_social}')
on conflict (slug) do nothing;

insert into public.entries (id, kind, package_id, gloss, spanish, category, notes, non_manual, answer_type, target_takes)
select v.id, v.kind::public.entry_kind, p.id, v.gloss, v.spanish, v.category, v.notes, v.non_manual::jsonb, v.answer_type, v.target_takes
from public.packages p, (values
  ('phr_urg_001', 'phrase', 'TU NOMBRE CUÁL', '¿Cuál es tu nombre?', 'Datos personales', null::text, '[{"type":"pregunta_qu","scope":"phrase"}]', 'deletreo', 30),
  ('phr_urg_002', 'phrase', 'TU EDAD CUÁNTOS', '¿Cuántos años tienes?', 'Datos personales', null::text, '[{"type":"pregunta_qu","scope":"phrase"}]', 'numero', 30),
  ('phr_urg_003', 'phrase', 'TÚ SENTIR CÓMO', '¿Cómo te sientes?', 'Sentimientos', null::text, '[{"type":"pregunta_qu","scope":"phrase"}]', 'sentimiento', 30),
  ('phr_urg_004', 'phrase', 'TÚ DOLOR DÓNDE', '¿Dónde te duele?', 'Médicas', null::text, '[{"type":"pregunta_qu","scope":"phrase"}]', 'parte_cuerpo', 30),
  ('phr_urg_005', 'phrase', 'TÚ SENTIR ASÍ DESDE-CUÁNDO', '¿Desde cuándo te sientes así?', 'Médicas', null::text, '[{"type":"pregunta_qu","scope":"phrase"}]', 'tiempo', 30),
  ('phr_urg_006', 'phrase', 'TÚ FIEBRE TENER', '¿Tienes fiebre?', 'Médicas', null::text, '[{"type":"pregunta_si_no","scope":"phrase"}]', 'si_no', 30),
  ('phr_urg_007', 'phrase', 'TÚ MEDICINA TOMAR', '¿Tomas algún medicamento?', 'Médicas', null::text, '[{"type":"pregunta_si_no","scope":"phrase"}]', 'si_no', 30),
  ('phr_urg_008', 'phrase', 'TÚ ALERGIA TENER', '¿Eres alérgico a algo?', 'Médicas', null::text, '[{"type":"pregunta_si_no","scope":"phrase"}]', 'si_no', 30),
  ('phr_urg_009', 'phrase', 'DOLOR UNO HASTA DIEZ CUÁNTO', 'Del 1 al 10, ¿cuánto te duele?', 'Médicas', null::text, '[{"type":"pregunta_qu","scope":"phrase"}]', 'numero', 30),
  ('phr_urg_010', 'phrase', 'HOY TÚ COMER QUÉ', '¿Qué comiste hoy?', 'Día a día', null::text, '[{"type":"pregunta_qu","scope":"phrase"}]', 'comida', 30),
  ('sgn_sen_bien', 'sign', 'BIEN', 'Bien', 'Sentimientos', null::text, '[]', null::text, 30),
  ('sgn_sen_mal', 'sign', 'MAL', 'Mal', 'Sentimientos', null::text, '[]', null::text, 30),
  ('sgn_sen_cansado', 'sign', 'CANSADO', 'Cansado', 'Sentimientos', null::text, '[]', null::text, 30),
  ('sgn_sen_triste', 'sign', 'TRISTE', 'Triste', 'Sentimientos', null::text, '[]', null::text, 30),
  ('sgn_sen_contento', 'sign', 'CONTENTO', 'Contento', 'Sentimientos', null::text, '[]', null::text, 30),
  ('sgn_sen_enojado', 'sign', 'ENOJADO', 'Enojado', 'Sentimientos', null::text, '[]', null::text, 30),
  ('sgn_sen_preocupado', 'sign', 'PREOCUPADO', 'Preocupado', 'Sentimientos', null::text, '[]', null::text, 30),
  ('sgn_sen_nervioso', 'sign', 'NERVIOSO', 'Nervioso', 'Sentimientos', null::text, '[]', null::text, 30),
  ('sgn_cue_cabeza', 'sign', 'CABEZA', 'Cabeza', 'Partes del cuerpo', null::text, '[]', null::text, 30),
  ('sgn_cue_garganta', 'sign', 'GARGANTA', 'Garganta', 'Partes del cuerpo', null::text, '[]', null::text, 30),
  ('sgn_cue_pecho', 'sign', 'PECHO', 'Pecho', 'Partes del cuerpo', null::text, '[]', null::text, 30),
  ('sgn_cue_estomago', 'sign', 'ESTÓMAGO', 'Estómago', 'Partes del cuerpo', null::text, '[]', null::text, 30),
  ('sgn_cue_espalda', 'sign', 'ESPALDA', 'Espalda', 'Partes del cuerpo', null::text, '[]', null::text, 30),
  ('sgn_cue_brazo', 'sign', 'BRAZO', 'Brazo', 'Partes del cuerpo', null::text, '[]', null::text, 30),
  ('sgn_cue_pierna', 'sign', 'PIERNA', 'Pierna', 'Partes del cuerpo', null::text, '[]', null::text, 30),
  ('sgn_sin_dolor', 'sign', 'DOLOR', 'Dolor', 'Síntomas', null::text, '[]', null::text, 30),
  ('sgn_sin_fiebre', 'sign', 'FIEBRE', 'Fiebre', 'Síntomas', null::text, '[]', null::text, 30),
  ('sgn_sin_tos', 'sign', 'TOS', 'Tos', 'Síntomas', null::text, '[]', null::text, 30),
  ('sgn_sin_mareo', 'sign', 'MAREO', 'Mareo', 'Síntomas', null::text, '[]', null::text, 30),
  ('sgn_sin_vomito', 'sign', 'VÓMITO', 'Vómito', 'Síntomas', null::text, '[]', null::text, 30),
  ('sgn_res_si', 'sign', 'SÍ', 'Sí', 'Respuestas', null::text, '[]', null::text, 30),
  ('sgn_res_no', 'sign', 'NO', 'No', 'Respuestas', null::text, '[]', null::text, 30),
  ('sgn_res_no_saber', 'sign', 'NO-SABER', 'No sé', 'Respuestas', null::text, '[]', null::text, 30),
  ('sgn_res_nada', 'sign', 'NADA', 'Nada', 'Respuestas', null::text, '[]', null::text, 30),
  ('sgn_tie_hora', 'sign', 'HORA', 'Hora', 'Tiempo', null::text, '[]', null::text, 30),
  ('sgn_tie_dia', 'sign', 'DÍA', 'Día', 'Tiempo', null::text, '[]', null::text, 30),
  ('sgn_tie_semana', 'sign', 'SEMANA', 'Semana', 'Tiempo', null::text, '[]', null::text, 30),
  ('sgn_tie_mes', 'sign', 'MES', 'Mes', 'Tiempo', null::text, '[]', null::text, 30),
  ('sgn_tie_anno', 'sign', 'AÑO', 'Año', 'Tiempo', null::text, '[]', null::text, 30),
  ('sgn_tie_ayer', 'sign', 'AYER', 'Ayer', 'Tiempo', null::text, '[]', null::text, 30),
  ('sgn_tie_hoy', 'sign', 'HOY', 'Hoy', 'Tiempo', null::text, '[]', null::text, 30),
  ('sgn_com_desayuno', 'sign', 'DESAYUNO', 'Desayuno', 'Comida', null::text, '[]', null::text, 30),
  ('sgn_com_comida', 'sign', 'COMIDA', 'Comida', 'Comida', null::text, '[]', null::text, 30),
  ('sgn_com_cena', 'sign', 'CENA', 'Cena', 'Comida', null::text, '[]', null::text, 30),
  ('sgn_com_agua', 'sign', 'AGUA', 'Agua', 'Comida', null::text, '[]', null::text, 30),
  ('sgn_com_pan', 'sign', 'PAN', 'Pan', 'Comida', null::text, '[]', null::text, 30),
  ('sgn_com_fruta', 'sign', 'FRUTA', 'Fruta', 'Comida', null::text, '[]', null::text, 30)
) as v(id, kind, gloss, spanish, category, notes, non_manual, answer_type, target_takes)
where p.slug = 'urgencias-primer-contacto'
on conflict (id) do nothing;

insert into public.entries (id, kind, package_id, gloss, spanish, category, notes, non_manual, answer_type, target_takes)
select v.id, v.kind::public.entry_kind, p.id, v.gloss, v.spanish, v.category, v.notes, v.non_manual::jsonb, v.answer_type, v.target_takes
from public.packages p, (values
  ('sgn_let_a', 'fingerspelling', 'A', 'Letra A', 'Alfabeto manual', null::text, '[]', null::text, 20),
  ('sgn_let_b', 'fingerspelling', 'B', 'Letra B', 'Alfabeto manual', null::text, '[]', null::text, 20),
  ('sgn_let_c', 'fingerspelling', 'C', 'Letra C', 'Alfabeto manual', null::text, '[]', null::text, 20),
  ('sgn_let_d', 'fingerspelling', 'D', 'Letra D', 'Alfabeto manual', null::text, '[]', null::text, 20),
  ('sgn_let_e', 'fingerspelling', 'E', 'Letra E', 'Alfabeto manual', null::text, '[]', null::text, 20),
  ('sgn_let_f', 'fingerspelling', 'F', 'Letra F', 'Alfabeto manual', null::text, '[]', null::text, 20),
  ('sgn_let_g', 'fingerspelling', 'G', 'Letra G', 'Alfabeto manual', null::text, '[]', null::text, 20),
  ('sgn_let_h', 'fingerspelling', 'H', 'Letra H', 'Alfabeto manual', null::text, '[]', null::text, 20),
  ('sgn_let_i', 'fingerspelling', 'I', 'Letra I', 'Alfabeto manual', null::text, '[]', null::text, 20),
  ('sgn_let_j', 'fingerspelling', 'J', 'Letra J', 'Alfabeto manual', null::text, '[]', null::text, 20),
  ('sgn_let_k', 'fingerspelling', 'K', 'Letra K', 'Alfabeto manual', null::text, '[]', null::text, 20),
  ('sgn_let_l', 'fingerspelling', 'L', 'Letra L', 'Alfabeto manual', null::text, '[]', null::text, 20),
  ('sgn_let_m', 'fingerspelling', 'M', 'Letra M', 'Alfabeto manual', null::text, '[]', null::text, 20),
  ('sgn_let_n', 'fingerspelling', 'N', 'Letra N', 'Alfabeto manual', null::text, '[]', null::text, 20),
  ('sgn_let_nn', 'fingerspelling', 'Ñ', 'Letra Ñ', 'Alfabeto manual', null::text, '[]', null::text, 20),
  ('sgn_let_o', 'fingerspelling', 'O', 'Letra O', 'Alfabeto manual', null::text, '[]', null::text, 20),
  ('sgn_let_p', 'fingerspelling', 'P', 'Letra P', 'Alfabeto manual', null::text, '[]', null::text, 20),
  ('sgn_let_q', 'fingerspelling', 'Q', 'Letra Q', 'Alfabeto manual', null::text, '[]', null::text, 20),
  ('sgn_let_r', 'fingerspelling', 'R', 'Letra R', 'Alfabeto manual', null::text, '[]', null::text, 20),
  ('sgn_let_s', 'fingerspelling', 'S', 'Letra S', 'Alfabeto manual', null::text, '[]', null::text, 20),
  ('sgn_let_t', 'fingerspelling', 'T', 'Letra T', 'Alfabeto manual', null::text, '[]', null::text, 20),
  ('sgn_let_u', 'fingerspelling', 'U', 'Letra U', 'Alfabeto manual', null::text, '[]', null::text, 20),
  ('sgn_let_v', 'fingerspelling', 'V', 'Letra V', 'Alfabeto manual', null::text, '[]', null::text, 20),
  ('sgn_let_w', 'fingerspelling', 'W', 'Letra W', 'Alfabeto manual', null::text, '[]', null::text, 20),
  ('sgn_let_x', 'fingerspelling', 'X', 'Letra X', 'Alfabeto manual', null::text, '[]', null::text, 20),
  ('sgn_let_y', 'fingerspelling', 'Y', 'Letra Y', 'Alfabeto manual', null::text, '[]', null::text, 20),
  ('sgn_let_z', 'fingerspelling', 'Z', 'Letra Z', 'Alfabeto manual', null::text, '[]', null::text, 20),
  ('sgn_dbl_l', 'fingerspelling', 'LL', 'Letra doble LL', 'Letras dobles', null::text, '[]', null::text, 20),
  ('sgn_dbl_r', 'fingerspelling', 'RR', 'Letra doble RR', 'Letras dobles', null::text, '[]', null::text, 20),
  ('sgn_dbl_c', 'fingerspelling', 'CC', 'Letra doble CC', 'Letras dobles', null::text, '[]', null::text, 20),
  ('sgn_dbl_e', 'fingerspelling', 'EE', 'Letra doble EE', 'Letras dobles', null::text, '[]', null::text, 20),
  ('sgn_dbl_o', 'fingerspelling', 'OO', 'Letra doble OO', 'Letras dobles', null::text, '[]', null::text, 20),
  ('sgn_dbl_n', 'fingerspelling', 'NN', 'Letra doble NN', 'Letras dobles', null::text, '[]', null::text, 20),
  ('sgn_dbl_s', 'fingerspelling', 'SS', 'Letra doble SS', 'Letras dobles', null::text, '[]', null::text, 20),
  ('sgn_dbl_z', 'fingerspelling', 'ZZ', 'Letra doble ZZ', 'Letras dobles', null::text, '[]', null::text, 20),
  ('sgn_num_0', 'fingerspelling', '0', 'Número 0', 'Números', null::text, '[]', null::text, 20),
  ('sgn_num_1', 'fingerspelling', '1', 'Número 1', 'Números', null::text, '[]', null::text, 20),
  ('sgn_num_2', 'fingerspelling', '2', 'Número 2', 'Números', null::text, '[]', null::text, 20),
  ('sgn_num_3', 'fingerspelling', '3', 'Número 3', 'Números', null::text, '[]', null::text, 20),
  ('sgn_num_4', 'fingerspelling', '4', 'Número 4', 'Números', null::text, '[]', null::text, 20),
  ('sgn_num_5', 'fingerspelling', '5', 'Número 5', 'Números', null::text, '[]', null::text, 20),
  ('sgn_num_6', 'fingerspelling', '6', 'Número 6', 'Números', null::text, '[]', null::text, 20),
  ('sgn_num_7', 'fingerspelling', '7', 'Número 7', 'Números', null::text, '[]', null::text, 20),
  ('sgn_num_8', 'fingerspelling', '8', 'Número 8', 'Números', null::text, '[]', null::text, 20),
  ('sgn_num_9', 'fingerspelling', '9', 'Número 9', 'Números', null::text, '[]', null::text, 20),
  ('sgn_num_10', 'fingerspelling', '10', 'Número 10', 'Números', null::text, '[]', null::text, 20),
  ('sgn_num_11', 'fingerspelling', '11', 'Número 11', 'Números', null::text, '[]', null::text, 20),
  ('sgn_num_12', 'fingerspelling', '12', 'Número 12', 'Números', null::text, '[]', null::text, 20),
  ('sgn_num_13', 'fingerspelling', '13', 'Número 13', 'Números', null::text, '[]', null::text, 20),
  ('sgn_num_14', 'fingerspelling', '14', 'Número 14', 'Números', null::text, '[]', null::text, 20),
  ('sgn_num_15', 'fingerspelling', '15', 'Número 15', 'Números', null::text, '[]', null::text, 20),
  ('sgn_num_16', 'fingerspelling', '16', 'Número 16', 'Números', null::text, '[]', null::text, 20),
  ('sgn_num_17', 'fingerspelling', '17', 'Número 17', 'Números', null::text, '[]', null::text, 20),
  ('sgn_num_18', 'fingerspelling', '18', 'Número 18', 'Números', null::text, '[]', null::text, 20),
  ('sgn_num_19', 'fingerspelling', '19', 'Número 19', 'Números', null::text, '[]', null::text, 20),
  ('sgn_num_20', 'fingerspelling', '20', 'Número 20', 'Números', null::text, '[]', null::text, 20),
  ('sgn_num_30', 'fingerspelling', '30', 'Número 30', 'Números', null::text, '[]', null::text, 20),
  ('sgn_num_40', 'fingerspelling', '40', 'Número 40', 'Números', null::text, '[]', null::text, 20),
  ('sgn_num_50', 'fingerspelling', '50', 'Número 50', 'Números', null::text, '[]', null::text, 20),
  ('sgn_num_60', 'fingerspelling', '60', 'Número 60', 'Números', null::text, '[]', null::text, 20),
  ('sgn_num_70', 'fingerspelling', '70', 'Número 70', 'Números', null::text, '[]', null::text, 20),
  ('sgn_num_80', 'fingerspelling', '80', 'Número 80', 'Números', null::text, '[]', null::text, 20),
  ('sgn_num_90', 'fingerspelling', '90', 'Número 90', 'Números', null::text, '[]', null::text, 20),
  ('sgn_otra_cosa', 'sign', 'OTRA-COSA', 'Movimientos sin significado', 'Otra cosa', 'Clase de rechazo del reconocedor.', '[]', null::text, 60)
) as v(id, kind, gloss, spanish, category, notes, non_manual, answer_type, target_takes)
where p.slug = 'deletreo-y-numeros'
on conflict (id) do nothing;

insert into public.variants (id, entry_id)
select e.id || '-v1', e.id from public.entries e
where not exists (select 1 from public.variants v where v.entry_id = e.id);

insert into public.entry_signs (phrase_id, position, sign_id) values
  ('phr_urg_004', 0, 'sgn_sin_dolor'),
  ('phr_urg_006', 0, 'sgn_sin_fiebre'),
  ('phr_urg_009', 0, 'sgn_sin_dolor'),
  ('phr_urg_009', 1, 'sgn_num_1'),
  ('phr_urg_009', 2, 'sgn_num_10'),
  ('phr_urg_010', 0, 'sgn_tie_hoy')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 7. Bitácora
-- ---------------------------------------------------------------------------

create or replace function public.log_catalog_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'entries' then
    insert into public.audit_log (actor, action, entity, entity_id, detail)
    values (auth.uid(), case tg_op when 'INSERT' then 'entry.create' else 'entry.update' end,
            'entry', new.id, jsonb_build_object('gloss', new.gloss));
  else
    insert into public.audit_log (actor, action, entity, entity_id, detail)
    values (auth.uid(), 'variant.master_video', 'variant', new.id,
            jsonb_build_object('path', new.master_video_path));
  end if;
  return new;
end;
$$;
revoke execute on function public.log_catalog_change from public, anon, authenticated;

create trigger on_entry_saved
  after insert or update on public.entries
  for each row execute function public.log_catalog_change();

create trigger on_master_video_changed
  after update of master_video_path on public.variants
  for each row when (old.master_video_path is distinct from new.master_video_path)
  execute function public.log_catalog_change();
