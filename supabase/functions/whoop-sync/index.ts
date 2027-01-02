// WL-073 W1A: POST (signed in) → { status, records, source, stored, connection }. Display only: nothing here reads or
// changes a workout. Values are kept only as long as WHOOP's cache header allows (none when there is no header).
import { sync } from '../_shared/whoop.js';
import { cfg, store, deps, userFrom, json, fail, CORS } from '../_shared/whoop-env.ts';
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'method' });
  const uid = await userFrom(req); if (!uid) return json(401, { error: 'signed_out', message: 'Sign in first.' });
  const connection = await store.connection(uid);
  if (!connection) return json(200, { connection: null });
  try {
    const c = cfg(), r = await sync({ ...deps, store, key: c.key, clientId: c.clientId, clientSecret: c.clientSecret, userId: uid, force: (await req.json().catch(() => ({})))?.force === true });
    return json(200, { ...r, connection: await store.connection(uid) });
  } catch (e) { return fail(e as { code?: string }); }
});
