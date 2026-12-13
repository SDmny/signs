-- Semilla SOLO para Supabase local (`supabase db reset`). Nunca se aplica en la nube.
-- Correos ficticios de dominios .local; contraseña la eliges al registrarte en la app.

-- La cuenta del autor: Administrador, perfil autor_beta, región MX-BETA.
-- Al registrarse con este correo, recibe su consentimiento vigente (H-05).
select public.bootstrap_admin('autor@beta.local', 'Autor de la beta');

-- Las seis cuentas demo del flujo institucional (OKR-3). is_demo = true: solo ven y crean datos demo.
insert into public.invitations (email, role, is_demo, signer_profile, display_name) values
  ('admin.demo@beta.local', 'admin', true, 'aprendiz', 'Administración demo'),
  ('curador.demo@beta.local', 'curator', true, 'interprete', 'Curador demo'),
  ('interprete.demo@beta.local', 'interpreter_validator', true, 'interprete', 'Intérprete demo'),
  ('sordo.demo@beta.local', 'deaf_validator', true, 'sordo', 'Validador sordo demo'),
  ('contribuidor.demo@beta.local', 'contributor', true, 'aprendiz', 'Contribuidor demo'),
  ('estudiante.demo@beta.local', 'student', true, 'aprendiz', 'Estudiante demo');
