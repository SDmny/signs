-- Historia 1.1 · Las demás tablas de la arquitectura ("Tablas"), con RLS solo para admin.
--
-- Política base (INV-5, revisión del PO H-04): hasta la Historia 1.7 solo `admin` lee y
-- escribe estas tablas. La 1.7 agrega las políticas de cada rol según la matriz.
-- Las tablas cuyo estado cambia por funciones de transición no aceptan UPDATE ni DELETE
-- directos (PC-05, decisión 5); las funciones llegan en las Historias 1.4 a 1.9.

create type public.entry_kind as enum ('phrase', 'sign', 'fingerspelling');
create type public.sample_provenance as enum ('beta', 'demo', 'real');
create type public.sample_state as enum (
  'borrador', 'en_revision', 'arbitraje', 'validado', 'validado_autor', 'rechazado', 'retirado'
);
create type public.reviewer_kind as enum ('interprete', 'sordo');
create type public.review_decision as enum ('aprobar', 'rechazar');
create type public.model_kind as enum ('phrases', 'signs', 'fingerspelling');

-- Consentimiento por alcances, con la versión exacta del texto y del video en LSM (FR16).
create table public.consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  text_version text not null,
  video_version text,
  scopes jsonb not null check (scopes ?& array['training', 'open_publication', 'commercial', 'video']),
  signed_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index consents_user_idx on public.consents (user_id);

create table public.packages (
  id bigint generated always as identity primary key,
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name text not null,
  category text not null,
  student_profiles text[] not null default '{}',
  created_at timestamptz not null default now()
);

-- Frase, seña suelta o deletreo (letra, número o palabra deletreada, AD-12).
create table public.entries (
  id text primary key check (id ~ '^[a-z0-9_-]+$'),
  kind public.entry_kind not null,
  package_id bigint not null references public.packages,
  gloss text not null check (gloss <> ''),
  spanish text not null check (spanish <> ''),
  category text,
  notes text,
  non_manual jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create index entries_package_idx on public.entries (package_id);

-- Señas sueltas que componen una frase, en orden (FR20).
create table public.entry_signs (
  phrase_id text not null references public.entries on delete cascade,
  position smallint not null check (position >= 0),
  sign_id text not null references public.entries,
  primary key (phrase_id, position)
);
create index entry_signs_sign_idx on public.entry_signs (sign_id);

create table public.variants (
  id text primary key check (id ~ '^[a-z0-9_-]+$'),
  entry_id text not null references public.entries on delete cascade,
  region text not null default 'MX-BETA',
  master_video_path text,
  created_at timestamptz not null default now()
);
create index variants_entry_idx on public.variants (entry_id);

-- Toma: el archivo vive en Storage (o en el dispositivo mientras es borrador, AD-11);
-- la fila guarda ruta y sha256 para rastrearlo siempre.
create table public.samples (
  id uuid primary key default gen_random_uuid(),
  variant_id text not null references public.variants,
  signer_id uuid not null default auth.uid() references auth.users on delete cascade,
  consent_id uuid not null references public.consents,
  session_id text not null,
  provenance public.sample_provenance not null,
  state public.sample_state not null default 'borrador',
  file_path text not null,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  size_bytes integer not null check (size_bytes > 0),
  frame_count smallint not null check (frame_count between 5 and 600),
  extractor text not null,
  quality jsonb not null default '{}',
  derived_from uuid references public.samples,
  created_at timestamptz not null default now()
);
create index samples_signer_idx on public.samples (signer_id);
create index samples_variant_idx on public.samples (variant_id);
create index samples_consent_idx on public.samples (consent_id);
create index samples_derived_idx on public.samples (derived_from);

create table public.reviews (
  id bigint generated always as identity primary key,
  sample_id uuid not null references public.samples on delete cascade,
  reviewer_id uuid not null references auth.users,
  reviewer_kind public.reviewer_kind not null,
  scores jsonb not null,
  decision public.review_decision not null,
  comment text,
  created_at timestamptz not null default now(),
  unique (sample_id, reviewer_kind)
);
create index reviews_reviewer_idx on public.reviews (reviewer_id);

create table public.dialogs (
  id bigint generated always as identity primary key,
  package_id bigint not null references public.packages,
  student_profile text not null,
  script jsonb not null,
  created_at timestamptz not null default now()
);
create index dialogs_package_idx on public.dialogs (package_id);

create table public.package_versions (
  id bigint generated always as identity primary key,
  package_id bigint not null references public.packages,
  version text not null check (version ~ '^\d+\.\d+\.\d+(-beta)?$'),
  schema_version text not null,
  norm_version text not null,
  manifest_path text not null,
  manifest_sha256 text not null check (manifest_sha256 ~ '^[0-9a-f]{64}$'),
  notes text,
  obsolete boolean not null default false,
  published_by uuid references auth.users,
  published_at timestamptz not null default now(),
  unique (package_id, version)
);

create table public.package_version_samples (
  version_id bigint not null references public.package_versions,
  sample_id uuid not null references public.samples,
  primary key (version_id, sample_id)
);
create index package_version_samples_sample_idx on public.package_version_samples (sample_id);

create table public.models (
  id bigint generated always as identity primary key,
  kind public.model_kind not null,
  version text not null check (version ~ '^\d+\.\d+\.\d+$'),
  package_version_id bigint not null references public.package_versions,
  norm_version text not null,
  feature_version text not null,
  path text not null,
  manifest_sha256 text not null check (manifest_sha256 ~ '^[0-9a-f]{64}$'),
  metrics jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (kind, version)
);
create index models_package_version_idx on public.models (package_version_id);

-- ---------------------------------------------------------------------------
-- Consentimiento del autor (revisión del PO, H-05): al crearse la cuenta del autor
-- se registra su consentimiento vigente, para que pueda grabar desde la Historia 1.4.
-- La pantalla de consentimiento para las demás personas llega en la Historia 1.9.
-- ---------------------------------------------------------------------------

create or replace function public.author_consent_on_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_consent uuid;
begin
  if new.signer_profile = 'autor_beta' then
    insert into public.consents (user_id, text_version, scopes)
    values (new.id, 'autor-beta-2026-12',
            '{"training": true, "open_publication": false, "commercial": false, "video": false}'::jsonb)
    returning id into v_consent;
    insert into public.audit_log (actor, action, entity, entity_id, detail)
    values (new.id, 'consent.signed', 'consent', v_consent::text, jsonb_build_object('text_version', 'autor-beta-2026-12'));
  end if;
  return new;
end;
$$;

create trigger on_profile_created_author_consent
  after insert on public.profiles
  for each row execute function public.author_consent_on_profile();

-- ---------------------------------------------------------------------------
-- RLS: solo admin hasta la Historia 1.7
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'consents', 'packages', 'entries', 'entry_signs', 'variants', 'samples', 'reviews',
    'dialogs', 'package_versions', 'package_version_samples', 'models'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "solo admin (hasta la Historia 1.7)" on public.%I for all to authenticated '
      'using ((select public.jwt_is_admin())) with check ((select public.jwt_is_admin()))', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end
$$;

-- Una cuenta demo solo ve y crea tomas demo, aunque otra política la deje pasar
-- (política restrictiva: se suma con AND; PC-05, decisión 3).
create policy "demo aislada" on public.samples
  as restrictive for all to authenticated
  using (not (select public.jwt_is_demo()) or provenance = 'demo')
  with check (not (select public.jwt_is_demo()) or provenance = 'demo');

-- Estados, revisiones, consentimientos y versiones publicadas cambian solo por funciones
-- de transición (security definer), nunca con UPDATE o DELETE desde el cliente.
revoke update, delete on public.samples, public.reviews, public.consents,
  public.package_versions, public.package_version_samples from authenticated;
