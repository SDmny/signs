-- Historia 1.1 · Buckets privados de Storage (arquitectura, "Seguridad y privacidad"; AD-11).
--
-- samples/    tomas enviadas a revisión o publicadas: samples/{signer_id}/{sample_id}.lsm.json.gz
-- reference/  videos maestros (URL firmadas de 10 minutos desde la Historia 1.2)
-- packages/   manifiestos de versiones publicadas
-- models/     modelos ONNX, plantillas y manifiestos
--
-- Hasta la Historia 1.7 solo admin lee y escribe; cada historia abre lo que necesita.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('samples', 'samples', false, 4 * 1024 * 1024, array['application/gzip']),
  ('reference', 'reference', false, 50 * 1024 * 1024, array['video/mp4', 'video/webm']),
  ('packages', 'packages', false, 10 * 1024 * 1024, array['application/json']),
  ('models', 'models', false, 20 * 1024 * 1024, array['application/octet-stream', 'application/json'])
on conflict (id) do nothing;

create policy "solo admin en los buckets de la beta (hasta la Historia 1.7)" on storage.objects
  for all to authenticated
  using (bucket_id in ('samples', 'reference', 'packages', 'models') and (select public.jwt_is_admin()))
  with check (bucket_id in ('samples', 'reference', 'packages', 'models') and (select public.jwt_is_admin()));
