import { createClient, type SupabaseClient, type User } from 'npm:@supabase/supabase-js@2.120.0';
import { requireEnv } from './http.ts';

/** Client that acts as the calling user, so RLS applies. */
export function userClient(authHeader: string): SupabaseClient {
  return createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Privileged client. Use only for operations the user is not allowed to do directly. */
export function serviceClient(): SupabaseClient {
  return createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function getCaller(req: Request): Promise<{ user: User; client: SupabaseClient } | null> {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return null;
  const client = userClient(authHeader);
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) return null;
  return { user: data.user, client };
}
