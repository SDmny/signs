-- PC-05 · Tablas mínimas para probar la matriz: catálogo (entries) y tomas (samples).
-- Las tablas reales llegan en la Historia 1.1; aquí solo hay lo necesario para las políticas.

create table public.entries (
  id bigint generated always as identity primary key,
  gloss text not null,
  spanish text not null
);

create type public.sample_provenance as enum ('beta', 'demo', 'real');
create type public.sample_status as enum (
  'borrador', 'en_revision', 'arbitraje', 'validado', 'validado_autor', 'rechazado', 'retirado'
);

create table public.samples (
  id bigint generated always as identity primary key,
  entry_id bigint not null references public.entries,
  signer_id uuid not null default auth.uid() references auth.users on delete cascade,
  provenance public.sample_provenance not null,
  status public.sample_status not null default 'borrador',
  file_path text,
  created_at timestamptz not null default now()
);
create index samples_signer_idx on public.samples (signer_id);

-- Bandeja de revisión: qué toma le toca a qué revisor.
create table public.sample_assignments (
  sample_id bigint not null references public.samples on delete cascade,
  reviewer_id uuid not null references auth.users on delete cascade,
  primary key (sample_id, reviewer_id)
);
create index sample_assignments_reviewer_idx on public.sample_assignments (reviewer_id);

alter table public.entries enable row level security;
alter table public.samples enable row level security;
alter table public.sample_assignments enable row level security;

-- Catálogo: todos con sesión lo leen; solo admin y curator lo editan.
create policy "catálogo visible con sesión" on public.entries
  for select to authenticated using (true);
create policy "editar catálogo" on public.entries
  for insert to authenticated with check ((select public.authorize('catalog.edit')));
create policy "actualizar catálogo" on public.entries
  for update to authenticated
  using ((select public.authorize('catalog.edit'))) with check ((select public.authorize('catalog.edit')));

-- ¿La toma está en mi bandeja? (security definer para no depender de la RLS de assignments
-- y evitar recursión entre políticas).
create or replace function public.is_assigned_to_me(p_sample bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.sample_assignments a
    where a.sample_id = p_sample and a.reviewer_id = (select auth.uid())
  );
$$;

-- Tomas · lectura. Las políticas PERMISSIVE se suman con OR:
create policy "ver mis tomas" on public.samples
  for select to authenticated using (signer_id = (select auth.uid()));
create policy "admin y curator ven todas" on public.samples
  for select to authenticated using ((select public.authorize('sample.read_all')));
create policy "revisores ven su bandeja" on public.samples
  for select to authenticated
  using ((select public.authorize('sample.review')) and public.is_assigned_to_me(id));

-- ... y las RESTRICTIVE se aplican con AND encima de todas: una cuenta demo solo ve
-- tomas demo, aunque otra política la deje pasar.
create policy "demo aislada" on public.samples
  as restrictive for all to authenticated
  using (not public.jwt_is_demo() or provenance = 'demo')
  with check (not public.jwt_is_demo() or provenance = 'demo');

-- Tomas · alta: solo a mi nombre, solo en borrador y solo si mi rol graba.
create policy "grabar tomas propias" on public.samples
  for insert to authenticated
  with check (
    signer_id = (select auth.uid())
    and status = 'borrador'
    and (select public.authorize('sample.record'))
  );

-- Nadie cambia el estado con UPDATE directo: solo con funciones de transición.
revoke update, delete on public.samples from authenticated, anon;
revoke all on public.samples, public.entries, public.sample_assignments from anon;

-- Bandeja: admin y curator asignan; cada revisor ve sus asignaciones.
create policy "asignar tomas" on public.sample_assignments
  for insert to authenticated with check ((select public.authorize('sample.assign')));
create policy "ver asignaciones" on public.sample_assignments
  for select to authenticated
  using (reviewer_id = (select auth.uid()) or (select public.authorize('sample.assign')));

-- Ejemplo de función de transición: Borrador -> En revisión, con bitácora en la misma
-- transacción. Las demás (review_sample, arbitrate_sample...) siguen este molde.
create or replace function public.submit_sample(p_sample bigint)
returns public.sample_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.samples;
begin
  select * into s from public.samples where id = p_sample for update;
  if s.id is null or s.signer_id <> (select auth.uid()) then
    raise exception 'toma no encontrada o ajena' using errcode = '42501';
  end if;
  if not public.authorize('sample.record') then
    raise exception 'permiso denegado: sample.record' using errcode = '42501';
  end if;
  if s.status <> 'borrador' then
    raise exception 'solo se envía una toma en borrador (está en %)', s.status using errcode = '22023';
  end if;

  update public.samples set status = 'en_revision' where id = p_sample;
  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (auth.uid(), 'sample.submitted', 'sample', p_sample::text, '{}'::jsonb);
  return 'en_revision'::public.sample_status;
end;
$$;
revoke execute on function public.submit_sample from anon, public;
grant execute on function public.submit_sample to authenticated;
