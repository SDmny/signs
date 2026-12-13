"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseConfig } from "./config";

let client: SupabaseClient | null = null;

/** Un solo cliente por pestaña. La sesión vive en cookies, que el proxy renueva. */
export function getBrowserClient(): SupabaseClient | null {
  if (!supabaseConfig) return null;
  client ??= createBrowserClient(supabaseConfig.url, supabaseConfig.publishableKey);
  return client;
}
