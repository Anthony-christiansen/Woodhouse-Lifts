// WL-073 W1A: POST (signed in) → { url } of WHOOP's consent page, with a one-time state bound to this account.
import { newState, authorizeUrl } from '../_shared/whoop.js';
import { cfg, store, userFrom, json, CORS } from '../_shared/whoop-env.ts';
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'method' });
  const uid = await userFrom(req); if (!uid) return json(401, { error: 'signed_out', message: 'Sign in first.' });
  const c = cfg(), state = newState(n => crypto.getRandomValues(new Uint8Array(n)));
  await store.issueState(uid, state);
  return json(200, { url: authorizeUrl({ clientId: c.clientId, redirectUri: c.redirectUri, state }) });
});
