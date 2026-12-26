// invite-user — lets an admin invite a new team member by email.
// Public sign-up is disabled (see config.toml), so invitations are the only
// way to join. Invited users always start as members.

import { corsHeaders, json, requireEnv } from '../_shared/http.ts';
import { getCaller, serviceClient } from '../_shared/supabase.ts';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const caller = await getCaller(req);
  if (!caller) return json({ error: 'You need to sign in again.' }, 401);

  const { data: profile } = await caller.client
    .from('profiles')
    .select('role')
    .eq('id', caller.user.id)
    .maybeSingle();
  if (profile?.role !== 'admin') return json({ error: 'Only administrators can invite users.' }, 403);

  let email: unknown;
  let fullName: unknown;
  try {
    ({ email, fullName } = await req.json());
  } catch {
    return json({ error: 'Invalid request body.' }, 400);
  }
  if (typeof email !== 'string' || !EMAIL_PATTERN.test(email.trim()) || email.length > 254) {
    return json({ error: 'Enter a valid email address.' }, 400);
  }
  const name = typeof fullName === 'string' ? fullName.trim().slice(0, 120) : '';

  const siteUrl = requireEnv('SITE_URL').replace(/\/$/, '');
  const { error } = await serviceClient().auth.admin.inviteUserByEmail(email.trim().toLowerCase(), {
    redirectTo: `${siteUrl}/reset-password`,
    data: { full_name: name },
  });

  if (error) {
    console.error('invite-user: invite failed', { status: error.status });
    const alreadyExists = /already|registered|exists/i.test(error.message);
    return json(
      { error: alreadyExists ? 'A user with this email already exists.' : 'The invitation could not be sent.' },
      alreadyExists ? 409 : 500,
    );
  }

  return json({ ok: true });
});
