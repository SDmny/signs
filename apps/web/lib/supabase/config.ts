import { readSupabaseConfig } from "../auth/session.ts";

/**
 * Configuración pública de Supabase, o null en modo demostración.
 * Cada variable se nombra completa para que Next la reemplace al compilar.
 */
export const supabaseConfig = readSupabaseConfig({
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
});
