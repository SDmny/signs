-- Semilla SOLO para Supabase local (`supabase db reset`). Nunca se aplica en la nube.
-- Correos ficticios de dominios .local; contraseña la eliges al registrarte en la app.

-- La cuenta del autor: Administrador, perfil autor_beta, región MX-BETA.
-- Al registrarse con este correo, recibe su consentimiento vigente (H-05).
select public.bootstrap_admin('autor@beta.local', 'Autor de la beta');

-- Las cuentas demo de la app (las mismas del selector «Ver como»). is_demo = true: solo ven y crean datos demo.
-- Con la del autor son las seis cuentas del flujo institucional (OKR-3).
insert into public.invitations (email, role, is_demo, signer_profile, display_name) values
  ('curador@demo.local', 'curator', true, 'interprete', 'Curador demo'),
  ('interprete@demo.local', 'interpreter_validator', true, 'interprete', 'Intérprete demo'),
  ('sordo@demo.local', 'deaf_validator', true, 'sordo', 'Validador sordo demo'),
  ('contrib@demo.local', 'contributor', true, 'aprendiz', 'Contribuidor demo'),
  ('estudiante@demo.local', 'student', true, 'aprendiz', 'Estudiante demo');
