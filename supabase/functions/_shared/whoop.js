// WL-073 W1A (owner-approved 2027-01-02, decision D): the WHOOP pilot's server logic, in plain JavaScript so the same
// file runs in the Supabase Edge Functions (Deno) and in the Node tests. Everything it needs from outside — fetch,
// the clock, randomness, the encryption key and the storage — is passed in, so the tests run it against synthetic
// WHOOP answers only. No real token, account or health value is used anywhere in this repository.
//
// Facts from WHOOP's official developer docs (read 2027-01-02):
//   OAuth authorize / token URLs below; the client secret is needed for the token exchange (server only);
//   `state` must be 8 characters; a refresh token is issued only with the `offline` scope, and each refresh returns
//   a NEW refresh token and invalidates the old one (so two refreshes at once break the second) — one refresh per
//   account at a time; API v2 under /developer/v2, pages of at most 25 with next_token; 100 requests/minute and
//   10,000/day, 429 when over; DELETE /v2/user/access revokes.
// WHOOP API Terms: no permanent copies, no cached copies longer than the cache header allows, no use of WHOOP data
// by any AI / machine-learning system, no medical advice. This module therefore stores only what a cache header
// permits (nothing when there is no header), keeps a handful of display values, and imports nothing but its callers.

export const WHOOP = {
  authorize: 'https://api.prod.whoop.com/oauth/oauth2/auth',
  token: 'https://api.prod.whoop.com/oauth/oauth2/token',
  api: 'https://api.prod.whoop.com/developer/v2',
};
// Owner decision D: recovery, sleep, cycles (day Strain) and offline (refresh token). No profile: no name or email.
export const SCOPES = ['read:recovery', 'read:sleep', 'read:cycles', 'offline'];
export const STATE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
// When WHOOP's answer has no cache header we may not keep a copy at all (the value is shown, not stored). The owner
// can change this only after reading a real response's header and WHOOP's answer on retention (decision T1).
export const CACHE_DEFAULT_SECONDS = 0;
export const CACHE_MAX_SECONDS = 24 * 3600;   // never longer than a day, whatever a header says
export const REFRESH_MARGIN_MS = 60_000;      // refresh a minute before the access token expires

export class WhoopError extends Error {
  constructor(code, message, extra = {}) { super(message || code); this.code = code; Object.assign(this, extra); }
}

// ---------- OAuth ----------
// 8 characters from a 62-letter alphabet, without modulo bias (rejection sampling)
export function newState(randomBytes) {
  let out = '';
  while (out.length < 8) for (const b of randomBytes(16)) { if (b < 248 && out.length < 8) out += STATE_CHARS[b % 62]; }
  return out;
}
export const isState = s => typeof s === 'string' && /^[A-Za-z0-9]{8}$/.test(s);

export function authorizeUrl({ clientId, redirectUri, state }) {
  if (!clientId || !redirectUri || !isState(state)) throw new WhoopError('bad_request', 'clientId, redirectUri and an 8-character state are required');
  const u = new URL(WHOOP.authorize);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('client_id', clientId);
  u.searchParams.set('redirect_uri', redirectUri);
  u.searchParams.set('scope', SCOPES.join(' '));
  u.searchParams.set('state', state);
  return u.toString();
}

async function tokenCall(fetch, form) {
  const res = await fetch(WHOOP.token, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString() });
  let body = null; try { body = await res.json(); } catch { /* not JSON */ }
  if (!res.ok) {
    // 400/401 with invalid_grant = the refresh token is no longer valid (revoked in the WHOOP app, or already used)
    const gone = res.status === 400 || res.status === 401;
    throw new WhoopError(gone ? 'reconnect' : 'provider', `WHOOP token endpoint answered ${res.status}`, { status: res.status });
  }
  if (!body?.access_token || !body?.refresh_token || !(body.expires_in > 0)) throw new WhoopError('provider', 'WHOOP token answer is missing access_token, refresh_token or expires_in (is the offline scope granted?)');
  return body;
}
export const exchangeCode = ({ fetch, clientId, clientSecret, redirectUri, code }) =>
  tokenCall(fetch, { grant_type: 'authorization_code', code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri });
export const refreshGrant = ({ fetch, clientId, clientSecret, refreshToken }) =>
  tokenCall(fetch, { grant_type: 'refresh_token', refresh_token: refreshToken, client_id: clientId, client_secret: clientSecret, scope: 'offline' });

// ---------- token encryption (AES-GCM, 256-bit key from the function secrets, base64) ----------
const b64 = { enc: u8 => btoa(String.fromCharCode(...u8)), dec: s => Uint8Array.from(atob(s), c => c.charCodeAt(0)) };
async function aesKey(subtle, keyB64) {
  const raw = b64.dec(keyB64 || '');
  if (raw.length !== 32) throw new WhoopError('config', 'WHOOP_TOKEN_KEY must be 32 bytes, base64');
  return subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
export async function seal(crypto, keyB64, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(crypto.subtle, keyB64), new TextEncoder().encode(text)));
  return `v1.${b64.enc(iv)}.${b64.enc(ct)}`;
}
export async function open(crypto, keyB64, sealed) {
  const [v, iv, ct] = String(sealed).split('.');
  if (v !== 'v1' || !iv || !ct) throw new WhoopError('config', 'unknown token format');
  try { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64.dec(iv) }, await aesKey(crypto.subtle, keyB64), b64.dec(ct))); }
  catch { throw new WhoopError('config', 'could not decrypt the stored token (wrong key?)'); }
}

// ---------- tokens: one refresh per account at a time ----------
// store: { getTokens(uid), saveTokens(uid, row), claimRefresh(uid, seconds), releaseRefresh(uid), markReconnect(uid, why), dropTokens(uid) }
export async function saveGrant({ store, crypto, key, now, userId, grant }) {
  await store.saveTokens(userId, {
    access_token_enc: await seal(crypto, key, grant.access_token),
    refresh_token_enc: await seal(crypto, key, grant.refresh_token),
    access_expires_at: new Date(now() + grant.expires_in * 1000).toISOString(),
    refresh_lock_until: null, rotated_at: new Date(now()).toISOString(),
  });
}
export async function accessToken({ store, fetch, crypto, key, now, sleep, clientId, clientSecret, userId, force = false }) {
  for (let attempt = 0; attempt < 10; attempt++) {
    const t = await store.getTokens(userId);
    if (!t) throw new WhoopError('not_connected', 'WHOOP is not connected for this account');
    if (!force && Date.parse(t.access_expires_at) - now() > REFRESH_MARGIN_MS) return open(crypto, key, t.access_token_enc);
    if (await store.claimRefresh(userId, 30)) {
      try {
        const grant = await refreshGrant({ fetch, clientId, clientSecret, refreshToken: await open(crypto, key, t.refresh_token_enc) });
        await saveGrant({ store, crypto, key, now, userId, grant });   // the new pair replaces the old one (rotation)
        return grant.access_token;
      } catch (e) {
        if (e.code === 'reconnect') { await store.dropTokens(userId); await store.markReconnect(userId, 'WHOOP access ended — connect again'); }
        else await store.releaseRefresh(userId);
        throw e;
      }
    }
    force = false;          // someone else is refreshing: wait for their new token instead of refreshing again
    await sleep(500);
  }
  throw new WhoopError('busy', 'another refresh of this account did not finish');
}

// ---------- API reads ----------
export function cacheSeconds(headers) {
  const cc = (headers?.get?.('cache-control') || '').toLowerCase();
  if (!cc) return CACHE_DEFAULT_SECONDS;
  if (/no-store|no-cache/.test(cc)) return 0;   // no-cache = must check again before every use: keep nothing
  const m = cc.match(/(?:^|[,\s])max-age=(\d+)/);
  return m ? Math.min(+m[1], CACHE_MAX_SECONDS) : CACHE_DEFAULT_SECONDS;
}
// GET one collection (newest first), following next_token up to `pages` pages. 401 → one refresh and retry.
export async function getCollection({ fetch, token, path, params = {}, pages = 1, onUnauthorized }) {
  const records = []; let next = null, seconds = CACHE_MAX_SECONDS, tok = token, retried = false;
  for (let p = 0; p < pages; p++) {
    const u = new URL(WHOOP.api + path);
    for (const [k, v] of Object.entries({ limit: 25, ...params, ...(next ? { nextToken: next } : {}) })) u.searchParams.set(k, String(v));
    const res = await fetch(u.toString(), { headers: { Authorization: `Bearer ${tok}` } });
    if (res.status === 401 && !retried && onUnauthorized) { retried = true; tok = await onUnauthorized(); p--; continue; }
    if (res.status === 429) throw new WhoopError('rate_limited', 'WHOOP rate limit reached', { retryAfter: +(res.headers.get('x-ratelimit-reset') || 60) });
    if (!res.ok) throw new WhoopError(res.status === 401 ? 'reconnect' : 'provider', `WHOOP answered ${res.status} for ${path}`, { status: res.status });
    const body = await res.json();
    records.push(...(body.records || []));
    seconds = Math.min(seconds, cacheSeconds(res.headers));
    next = body.next_token || null;
    if (!next) break;
  }
  return { records, cacheSeconds: seconds };
}

// ---------- normalizing: only the few values the app shows ----------
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const state = s => (['SCORED', 'PENDING_SCORE', 'UNSCORABLE'].includes(s) ? s : 'UNKNOWN');
export function normRecovery(r) {
  const sc = state(r.score_state), s = sc === 'SCORED' ? r.score || {} : {};
  return { kind: 'recovery', whoop_id: String(r.sleep_id ?? r.cycle_id), whoop_user_id: r.user_id ?? null, observed_start: null, observed_end: null, tz_offset: null,
    score_state: sc, provider_updated_at: r.updated_at ?? null,
    metrics: sc === 'SCORED' ? { recovery_score: num(s.recovery_score), hrv_rmssd_milli: num(s.hrv_rmssd_milli), resting_heart_rate: num(s.resting_heart_rate), calibrating: s.user_calibrating === true } : {} };
}
export function normSleep(r) {
  const sc = state(r.score_state), s = sc === 'SCORED' ? r.score || {} : {};
  return { kind: 'sleep', whoop_id: String(r.id), whoop_user_id: r.user_id ?? null, observed_start: r.start ?? null, observed_end: r.end ?? null, tz_offset: r.timezone_offset ?? null,
    score_state: sc, provider_updated_at: r.updated_at ?? null,
    metrics: sc === 'SCORED' ? { performance_pct: num(s.sleep_performance_percentage), nap: r.nap === true } : { nap: r.nap === true } };
}
export function normCycle(r) {
  const sc = state(r.score_state), s = sc === 'SCORED' ? r.score || {} : {};
  return { kind: 'cycle', whoop_id: String(r.id), whoop_user_id: r.user_id ?? null, observed_start: r.start ?? null, observed_end: r.end ?? null, tz_offset: r.timezone_offset ?? null,
    score_state: sc, provider_updated_at: r.updated_at ?? null, metrics: sc === 'SCORED' ? { strain: num(s.strain) } : {} };
}

// What the app can say about the newest recovery (display only in the pilot; nothing here changes a workout).
//   fresh: scored, not calibrating, updated in the last 24 h · calibrating · pending · unscorable · stale · missing
export function recoveryStatus(rec, nowMs) {
  if (!rec) return 'missing';
  if (rec.score_state === 'PENDING_SCORE') return 'pending';
  if (rec.score_state !== 'SCORED') return 'unscorable';
  if (rec.metrics?.calibrating) return 'calibrating';
  const t = Date.parse(rec.provider_updated_at || '');
  return Number.isFinite(t) && nowMs - t <= 24 * 3600e3 ? 'fresh' : 'stale';
}

// ---------- one sync for one account ----------
// store (as above) + { getCache(uid, nowIso), putCache(uid, rows, expiresIso, nowIso), setSynced(uid, fields), linkWhoopUser(uid, whoopUserId) }
export async function sync(ctx) {
  const { store, now, userId } = ctx;
  const nowIso = new Date(now()).toISOString();
  const cached = await store.getCache(userId, nowIso);
  if (cached.length && !ctx.force) return { source: 'cache', records: cached, stored: true, status: recoveryStatus(cached.find(r => r.kind === 'recovery'), now()) };
  const token = await accessToken(ctx);
  const get = (path, norm) => getCollection({ fetch: ctx.fetch, token, path, params: { limit: 3 }, onUnauthorized: () => accessToken({ ...ctx, force: true }) })
    .then(r => ({ rows: r.records.map(norm), secs: r.cacheSeconds }));
  let parts;
  try { parts = [await get('/recovery', normRecovery), await get('/activity/sleep', normSleep), await get('/cycle', normCycle)]; }
  catch (e) { await store.setSynced(userId, { last_error: e.code === 'rate_limited' ? 'WHOOP is busy — try again shortly' : 'Couldn’t reach WHOOP' }); throw e; }
  const records = parts.flatMap(p => p.rows);
  const whoopUser = records.find(r => r.whoop_user_id != null)?.whoop_user_id;
  // a WHOOP account can belong to one Woodhouse account only: a second account's connection is removed, not kept
  if (whoopUser != null) try { await store.linkWhoopUser(userId, whoopUser); } catch (e) { if (e.code === 'linked_elsewhere') await store.deleteAll(userId); throw e; }
  const secs = Math.min(...parts.map(p => p.secs));
  const clean = records.map(({ whoop_user_id, ...r }) => r);
  let stored = false;
  if (secs > 0) { await store.putCache(userId, clean, new Date(now() + secs * 1000).toISOString(), nowIso); stored = true; }
  await store.setSynced(userId, { last_sync_at: nowIso, last_error: null });
  return { source: 'whoop', records: clean, stored, status: recoveryStatus(clean.find(r => r.kind === 'recovery'), now()) };
}

// ---------- disconnect: revoke at WHOOP (best effort), then delete everything stored for this account ----------
export async function disconnect(ctx) {
  const { store, userId } = ctx;
  let revoked = false;
  try {
    const token = await accessToken(ctx);
    const res = await ctx.fetch(WHOOP.api + '/user/access', { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    revoked = res.status === 204 || res.ok;
  } catch { /* already revoked, expired or unreachable: still delete our copy */ }
  await store.deleteAll(userId);
  return { revoked, deleted: true };
}
