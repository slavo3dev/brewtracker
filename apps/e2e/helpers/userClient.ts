import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import WebSocket from 'ws';
import { supabaseAdmin } from './supabaseAdmin';

/**
 * A Supabase client signed in as a real user (anon key + signInWithPassword), so every
 * query goes through Row-Level Security exactly as it would from the mobile app or a
 * browser. Use this — never supabaseAdmin() — when a test's purpose is to prove what a
 * given role can or cannot see.
 */
export async function signedInClient(email: string, password: string): Promise<SupabaseClient> {
  // Runs the SUPABASE_URL allowlist check (helpers/supabaseAdmin.ts) before any request.
  supabaseAdmin();

  const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
    realtime: { transport: WebSocket as unknown as typeof globalThis.WebSocket },
  });

  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    throw new Error(`Unable to sign in as ${email}: ${error.message}`);
  }
  return supabase;
}
