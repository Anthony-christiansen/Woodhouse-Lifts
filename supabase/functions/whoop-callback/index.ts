// WL-073 W1A: WHOOP redirects the browser here (the registered redirect URL; deploy with --no-verify-jwt, because
// WHOOP's redirect carries no Woodhouse session). The account comes ONLY from the one-time state issued by
// whoop-connect; the code is exchanged here with the client secret; the browser is sent back to the app.
import { exchangeCode, saveGrant, SCOPES } from '../_shared/whoop.js';
import { cfg, store, deps } from '../_shared/whoop-env.ts';
Deno.serve(async req => {
  const c = cfg(), u = new URL(req.url), back = (r: string) => Response.redirect(`${c.appUrl}#/settings?whoop=${r}`, 302);
  if (u.searchParams.get('error')) return back('declined');                       // the member said no on WHOOP's page
  const state = u.searchParams.get('state') || '', code = u.searchParams.get('code') || '';
  const uid = /^[A-Za-z0-9]{8}$/.test(state) ? await store.consumeState(state) : null;   // unknown, expired or reused → refused
  if (!uid || !code) return back('expired');
  try {
    const grant = await exchangeCode({ fetch: deps.fetch, clientId: c.clientId, clientSecret: c.clientSecret, redirectUri: c.redirectUri, code });
    await store.connect(uid, SCOPES);
    await saveGrant({ store, crypto: deps.crypto, key: c.key, now: deps.now, userId: uid, grant });
    return back('connected');
  } catch { return back('failed'); }
});
