// delete-account Edge Function (readiness plan PRIV-01). PROPOSAL: not deployed anywhere until the owner approves;
// staging first (docs/STAGING.md), production only after staging sign-off.
//
// Deletes the CALLER's own account: the id comes from their verified access token, never from the request.
//   1. verify the token with Supabase Auth; require a password sign-in within 5 minutes and {"confirm":"DELETE"} (rules.js);
//   2. public.delete_account_data(uid) as the service role: every row, tombstones and backup-snapshot copies, verified,
//      all or nothing (migration 20261221000000);
//   3. remove the auth user. If only this step fails, the data is already gone; the reply says "retry", and calling
//      again is safe (step 2 then deletes nothing and step 3 is retried).
// Logs one line per call: outcome and a hash of the id. No email, no training data.
// Secrets (set as Supabase function secrets, never in the repository): SUPABASE_URL, SUPABASE_ANON_KEY,
// SUPABASE_SERVICE_ROLE_KEY (provided by the platform), ALLOWED_ORIGIN (the site's origin).
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { decide, jwtPayload } from './rules.js';

const ORIGIN = Deno.env.get('ALLOWED_ORIGIN') ?? '';
const cors = (origin: string | null) => ({
  'Access-Control-Allow-Origin': origin && origin === ORIGIN ? origin : 'null',
  'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Vary': 'Origin',
});
const reply = (origin: string | null, status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), 'Content-Type': 'application/json' } });
async function idHash(uid: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(uid));
  return Array.from(new Uint8Array(d)).slice(0, 6).map(b => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async req => {
  const origin = req.headers.get('Origin');
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== 'POST') return reply(origin, 405, { code: 'method' });
  if (!ORIGIN || origin !== ORIGIN) return reply(origin, 403, { code: 'origin' });

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const url = Deno.env.get('SUPABASE_URL')!;
  const asCaller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false } });
  const { data: who } = token ? await asCaller.auth.getUser(token) : { data: { user: null } };
  let body: unknown = null;
  try { body = await req.json(); } catch { /* decide() reports not_confirmed */ }

  const d = decide({ verifiedUserId: who?.user?.id ?? null, claims: jwtPayload(token), body, nowSeconds: Math.floor(Date.now() / 1000) });
  if (!d.ok) { console.log(JSON.stringify({ fn: 'delete-account', outcome: d.code })); return reply(origin, d.status, { code: d.code, message: d.message }); }

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const h = await idHash(d.uid);
  const { data: removed, error: dataErr } = await admin.rpc('delete_account_data', { p_uid: d.uid });
  if (dataErr) {
    console.log(JSON.stringify({ fn: 'delete-account', outcome: 'data_failed', id: h }));
    return reply(origin, 500, { code: 'nothing_deleted', message: 'Nothing was deleted. Please try again.' });
  }
  const { error: authErr } = await admin.auth.admin.deleteUser(d.uid);
  if (authErr) {
    console.log(JSON.stringify({ fn: 'delete-account', outcome: 'auth_failed', id: h }));
    return reply(origin, 502, { code: 'retry', message: 'Your data was deleted, but we couldn’t finish closing the account. Please try again.' });
  }
  console.log(JSON.stringify({ fn: 'delete-account', outcome: 'deleted', id: h }));
  return reply(origin, 200, { code: 'deleted', removed });
});
