// WL-073 W1A: POST (signed in) → revoke this app's access at WHOOP (best effort) and delete every token, cached value
// and the connection for this account. Safe to repeat.
import { disconnect } from '../_shared/whoop.js';
import { cfg, store, deps, userFrom, json, CORS } from '../_shared/whoop-env.ts';
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'method' });
  const uid = await userFrom(req); if (!uid) return json(401, { error: 'signed_out', message: 'Sign in first.' });
  const c = cfg();
  return json(200, await disconnect({ ...deps, store, key: c.key, clientId: c.clientId, clientSecret: c.clientSecret, userId: uid }));
});
