// WL-073 W1A (owner-approved 2027-01-02, decision D): the WHOOP pilot's server logic against a SIMULATED WHOOP.
// Run: cd test && node whoop.test.mjs   (uses the real migrations on PGlite, so the storage SQL is the real SQL)
//
// The simulated WHOOP (below) follows the official docs read 2027-01-02: a refresh token works once (each refresh
// returns a new pair and invalidates the old one), expired access tokens get 401, over-limit gets 429, the API
// reads are paged with next_token, DELETE /v2/user/access revokes. Every answer is synthetic (test/fixtures/whoop).
// Pilot checks covered: WP-02 (state replay / wrong account), WP-03 (revocation, refresh rotation), WP-05 (no score →
// shown as missing/pending, never as a number), WP-11 (8-character single-use state bound to the account), WP-12
// (two refreshes at once → one working pair), WP-13 (nothing kept longer than the cache header; disconnect deletes
// everything), WP-14 (no WHOOP value goes anywhere but storage and the caller).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { freshDb } from './dbkit.mjs';
import * as W from '../supabase/functions/_shared/whoop.js';
import { makeStore } from '../supabase/functions/_shared/whoop-store.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const fx = f => JSON.parse(readFileSync(new URL(`./fixtures/whoop/${f}.json`, import.meta.url), 'utf8'));
const A = 'aaaaaaaa-0000-0000-0000-0000000000a1', B = 'bbbbbbbb-0000-0000-0000-0000000000b2';
const KEY = Buffer.alloc(32, 7).toString('base64'), OTHER_KEY = Buffer.alloc(32, 9).toString('base64');
const crypto = globalThis.crypto;

const db = await freshDb();
await db.exec(`insert into auth.users (id, email) values ('${A}', 'a-whoop@example.com'), ('${B}', 'b-whoop@example.com')`);
const store = makeStore(async (t, p) => (await db.query(t, p)).rows);

// ---------- the simulated WHOOP ----------
function fakeWhoop({ cacheControl = null, whoopUser = 700001 } = {}) {
  const s = { seq: 0, access: new Map(), refresh: new Map(), calls: [], rate429: 0, revoked: 0, cacheControl, whoopUser, failNext401: false };
  const grant = who => { const a = `acc-${++s.seq}`, r = `ref-${s.seq}`; s.access.set(a, { who, exp: clock() + 3600e3 }); s.refresh.set(r, who); return { access_token: a, refresh_token: r, expires_in: 3600, token_type: 'bearer', scope: W.SCOPES.join(' ') }; };
  s.issueCode = who => { const c = `code-${++s.seq}`; s.refresh.set(c, who); return c; };
  const res = (status, body, headers = {}) => ({ status, ok: status >= 200 && status < 300, headers: new Headers(headers), json: async () => body });
  s.fetch = async (url, opt = {}) => {
    s.calls.push({ url, method: opt.method || 'GET', body: opt.body || null, auth: opt.headers?.Authorization || null });
    if (url === W.WHOOP.token) {
      const f = new URLSearchParams(opt.body);
      if (f.get('client_secret') !== 'test-secret') return res(401, { error: 'invalid_client' });
      if (f.get('grant_type') === 'authorization_code') { const who = s.refresh.get(f.get('code')); if (!who) return res(400, { error: 'invalid_grant' }); s.refresh.delete(f.get('code')); return res(200, grant(who)); }
      const who = s.refresh.get(f.get('refresh_token'));
      if (!who) return res(400, { error: 'invalid_grant' });
      s.refresh.delete(f.get('refresh_token'));                                     // rotation: the old refresh token is now dead
      for (const [a, v] of s.access) if (v.who === who) s.access.delete(a);          // and so are the old access tokens
      return res(200, grant(who));
    }
    const tok = (opt.headers?.Authorization || '').replace('Bearer ', ''), t = s.access.get(tok);
    if (s.failNext401) { s.failNext401 = false; return res(401, {}); }
    if (!t || t.exp < clock()) return res(401, {});
    if (s.rate429 > 0) { s.rate429--; return res(429, {}, { 'X-RateLimit-Reset': '7' }); }
    const u = new URL(url), h = s.cacheControl ? { 'Cache-Control': s.cacheControl } : {};
    if (u.pathname.endsWith('/user/access') && opt.method === 'DELETE') { for (const [a, v] of s.access) if (v.who === t.who) s.access.delete(a); for (const [r, w] of s.refresh) if (w === t.who) s.refresh.delete(r); s.revoked++; return res(204, null); }
    const withUser = body => ({ ...body, records: body.records.map(r => ({ ...r, user_id: s.whoopUser })) });
    if (u.pathname.endsWith('/recovery')) return res(200, withUser(fx('recovery')), h);
    if (u.pathname.endsWith('/activity/sleep')) return res(200, withUser(fx('sleep')), h);
    if (u.pathname.endsWith('/cycle')) return res(200, withUser(fx('cycle')), h);
    return res(404, {});
  };
  return s;
}
let NOW = Date.parse('2027-01-02T18:30:00Z'); const clock = () => NOW;
const ctxFor = (fw, userId, extra = {}) => ({ store, fetch: fw.fetch, crypto, key: KEY, now: clock, sleep: async () => { NOW += 0; await new Promise(r => setImmediate(r)); },
  clientId: 'test-client', clientSecret: 'test-secret', userId, ...extra });
// the whole connect flow, as whoop-connect + whoop-callback do it
async function connect(fw, userId) {
  const state = W.newState(k => crypto.getRandomValues(new Uint8Array(k)));
  await store.issueState(userId, state);
  const uid = await store.consumeState(state);
  const grant = await W.exchangeCode({ fetch: fw.fetch, clientId: 'test-client', clientSecret: 'test-secret', redirectUri: 'https://example.org/cb', code: fw.issueCode(userId) });
  await store.connect(uid, W.SCOPES);
  await W.saveGrant({ store, crypto, key: KEY, now: clock, userId: uid, grant });
  return uid;
}
const rowCount = async (t, uid) => (await db.query(`select count(*)::int n from whoop_private.${t} where user_id = $1`, [uid])).rows[0].n;

// ---------- 1. OAuth request and state (WP-11, WP-02) ----------
const states = new Set(); for (let i = 0; i < 2000; i++) states.add(W.newState(k => crypto.getRandomValues(new Uint8Array(k))));
ok([...states].every(W.isState), 'every state is exactly 8 letters/digits (WHOOP requires 8)'); ok(states.size === 2000, 'states do not repeat');
const url = new URL(W.authorizeUrl({ clientId: 'test-client', redirectUri: 'https://example.org/cb', state: 'Ab3dEf7h' }));
eq(url.origin + url.pathname, W.WHOOP.authorize, 'goes to WHOOP’s official authorize URL');
eq(url.searchParams.get('scope'), 'read:recovery read:sleep read:cycles offline', 'asks only for the approved scopes (no profile: no name or email)');
ok(!url.toString().includes('test-secret'), 'the client secret is never in the browser URL');
assert.throws(() => W.authorizeUrl({ clientId: 'c', redirectUri: 'r', state: 'short' }), /8-character/); n++;
await store.issueState(A, 'Zz9Yy8Xx');
eq(await store.consumeState('Zz9Yy8Xx'), A, 'a state returns the account it was issued to');
eq(await store.consumeState('Zz9Yy8Xx'), null, 'WP-02: the same state cannot be used twice (replay refused)');
eq(await store.consumeState('Nn0Mm1Ll'), null, 'an unknown state is refused');
await db.query(`insert into whoop_private.oauth_states (state, user_id, created_at, expires_at) values ('Old11111', $1, now() - interval '20 minutes', now() - interval '10 minutes')`, [B]);
eq(await store.consumeState('Old11111'), null, 'an expired state is refused');
await assert.rejects(db.query(`insert into whoop_private.oauth_states (state, user_id) values ('abc', $1)`, [A]), /check/); n++;
// two callbacks racing with the same state: exactly one gets the account
await store.issueState(B, 'Race1234');
const raced = await Promise.all([store.consumeState('Race1234'), store.consumeState('Race1234')]);
eq(raced.filter(Boolean).length, 1, 'two callbacks with one state: only one succeeds');

// ---------- 2. token exchange and encrypted storage ----------
const fw = fakeWhoop({ cacheControl: 'max-age=900' });
await connect(fw, A);
const stored = (await db.query(`select access_token_enc, refresh_token_enc from whoop_private.tokens where user_id = $1`, [A])).rows[0];
ok(stored && !/acc-|ref-/.test(stored.access_token_enc + stored.refresh_token_enc), 'tokens are stored encrypted, never in plain text');
eq(await W.open(crypto, KEY, stored.refresh_token_enc), 'ref-2', 'and decrypt with the right key');
await assert.rejects(W.open(crypto, OTHER_KEY, stored.refresh_token_enc), /decrypt/); n++;
const tokCall = fw.calls.find(c => c.url === W.WHOOP.token);
ok(tokCall && new URLSearchParams(tokCall.body).get('grant_type') === 'authorization_code', 'the code is exchanged at WHOOP’s token URL (server side, with the secret)');
await assert.rejects(W.exchangeCode({ fetch: fw.fetch, clientId: 'c', clientSecret: 'test-secret', redirectUri: 'r', code: 'code-used' }), e => e.code === 'reconnect'); n++;
await assert.rejects(W.exchangeCode({ fetch: async () => ({ ok: true, status: 200, json: async () => ({ access_token: 'x', expires_in: 3600 }) }), clientId: 'c', clientSecret: 's', redirectUri: 'r', code: 'c' }),
  /offline scope/); n++;

// ---------- 3. sync: values, minimal fields, cache rules (WP-05, WP-13) ----------
let r = await W.sync(ctxFor(fw, A));
eq(r.source, 'whoop', 'first sync reads WHOOP');
eq(r.status, 'fresh', 'a scored recovery from 6 hours ago is fresh');
const rec = r.records.find(x => x.kind === 'recovery' && x.score_state === 'SCORED');
eq(rec.metrics, { recovery_score: 61, hrv_rmssd_milli: 48.25, resting_heart_rate: 55, calibrating: false }, 'only recovery score, HRV, resting HR and calibrating are kept');
const pend = r.records.find(x => x.kind === 'recovery' && x.score_state === 'PENDING_SCORE');
eq(pend.metrics, {}, 'WP-05: a recovery without a score carries no number (never a 0)');
ok(!JSON.stringify(r.records).match(/spo2|skin_temp|kilojoule|respiratory|user_id|700001/), 'no other WHOOP fields, and no WHOOP user id, leave the function');
eq(r.stored, true, 'with a max-age header the values are kept');
const exp = (await db.query(`select min(expires_at) e, max(fetched_at) f from whoop_private.cache where user_id = $1`, [A])).rows[0];
eq(Date.parse(exp.e) - NOW, 900e3, 'WP-13: kept exactly as long as the header allows (900 s)');
const before = fw.calls.length;
r = await W.sync(ctxFor(fw, A));
eq([r.source, fw.calls.length], ['cache', before], 'a second sync within the cache time does not call WHOOP');
NOW += 901e3;
r = await W.sync(ctxFor(fw, A));
eq(r.source, 'whoop', 'WP-13: once the cache time has passed the old copy is never used');
// no header / no-store → nothing kept
const fwB = fakeWhoop({ cacheControl: null, whoopUser: 700002 });
await connect(fwB, B);
r = await W.sync(ctxFor(fwB, B));
eq([r.stored, await rowCount('cache', B)], [false, 0], 'WP-13: no cache header → shown, but no copy kept');
fwB.cacheControl = 'no-store'; r = await W.sync(ctxFor(fwB, B));
eq([r.stored, await rowCount('cache', B)], [false, 0], 'no-store → no copy kept');
fwB.cacheControl = 'max-age=999999'; r = await W.sync(ctxFor(fwB, B));
const capB = (await db.query(`select max(extract(epoch from expires_at - fetched_at))::int d from whoop_private.cache where user_id = $1`, [B])).rows[0].d;
eq(capB, 24 * 3600, 'a very long header is capped at 24 hours');
await assert.rejects(db.query(`insert into whoop_private.cache (user_id, kind, whoop_id, score_state, fetched_at, expires_at) values ($1, 'sleep', 'x', 'SCORED', now(), now() + interval '2 days')`, [B]), /check/); n++;
eq(W.cacheSeconds(new Headers({ 'Cache-Control': 'private, max-age=60' })), 60, 'private, max-age=60 → 60 s');
eq(W.cacheSeconds(new Headers({ 'Cache-Control': 'no-cache' })), 0, 'no-cache → nothing kept');
eq(W.cacheSeconds(new Headers({})), W.CACHE_DEFAULT_SECONDS, 'no header → the default, which is 0');
eq(W.CACHE_DEFAULT_SECONDS, 0, 'the default keeps nothing until the owner decides otherwise (T1)');

// status labels (display only)
const at = h => new Date(NOW - h * 3600e3).toISOString();
eq(W.recoveryStatus(null, NOW), 'missing', 'no recovery → missing');
eq(W.recoveryStatus({ score_state: 'PENDING_SCORE', metrics: {} }, NOW), 'pending', 'pending');
eq(W.recoveryStatus({ score_state: 'UNSCORABLE', metrics: {} }, NOW), 'unscorable', 'unscorable');
eq(W.recoveryStatus({ score_state: 'SCORED', metrics: { calibrating: true }, provider_updated_at: at(1) }, NOW), 'calibrating', 'calibrating');
eq(W.recoveryStatus({ score_state: 'SCORED', metrics: {}, provider_updated_at: at(30) }, NOW), 'stale', 'older than 24 h → stale');
eq(W.normRecovery({ cycle_id: 1, score_state: 'SOMETHING_NEW' }).score_state, 'UNKNOWN', 'an unknown score state is treated as not scored');

// ---------- 4. refresh: rotation, one at a time, revocation (WP-03, WP-12) ----------
NOW += 3600e3;                                                     // access token expired
const fwCalls = () => fw.calls.filter(c => c.url === W.WHOOP.token && new URLSearchParams(c.body).get('grant_type') === 'refresh_token').length;
const r0 = fwCalls();
const [t1, t2, t3] = await Promise.all([W.accessToken(ctxFor(fw, A)), W.accessToken(ctxFor(fw, A)), W.accessToken(ctxFor(fw, A))]);
eq(fwCalls() - r0, 1, 'WP-12: three callers at once → exactly one refresh at WHOOP');
ok(t1 === t2 && t2 === t3, 'and all three get the same new access token');
r = await W.sync(ctxFor(fw, A, { force: true }));
eq(r.source, 'whoop', 'the rotated pair keeps working');
fw.failNext401 = true; r = await W.sync(ctxFor(fw, A, { force: true }));
eq(r.source, 'whoop', 'a 401 mid-sync refreshes once and carries on');
fw.rate429 = 1;
await assert.rejects(W.sync(ctxFor(fw, A, { force: true })), e => e.code === 'rate_limited' && e.retryAfter === 7); n++;
eq((await store.connection(A)).last_error, 'WHOOP is busy — try again shortly', 'rate limit → plain message, nothing else changes');
// revoked in the WHOOP app: the refresh token stops working
fw.refresh.clear(); fw.access.clear(); NOW += 3600e3;
await assert.rejects(W.accessToken(ctxFor(fw, A)), e => e.code === 'reconnect'); n++;
const cA = await store.connection(A);
eq([cA.status, await rowCount('tokens', A)], ['needs_reconnect', 0], 'WP-03: revoked access → needs reconnect, tokens deleted');
await assert.rejects(W.sync(ctxFor(fw, A, { force: true })), e => e.code === 'not_connected'); n++;

// ---------- 5. one WHOOP account ↔ one Woodhouse account (WP-02) ----------
await store.deleteAll(A);
const fwSame = fakeWhoop({ cacheControl: 'max-age=60', whoopUser: 700002 });   // the WHOOP account already linked to B
await connect(fwSame, A);
await assert.rejects(W.sync(ctxFor(fwSame, A, { force: true })), e => e.code === 'linked_elsewhere'); n++;
eq([await store.connection(A), await rowCount('tokens', A), await rowCount('cache', A)], [null, 0, 0], 'the second account’s connection is removed, nothing kept');
eq((await store.connection(B)).status, 'connected', 'the first account is untouched');
// a different WHOOP account answering for an existing link
const fwOther = fakeWhoop({ cacheControl: 'max-age=60', whoopUser: 799999 });
await db.query(`delete from whoop_private.tokens where user_id = $1`, [B]);
const gB = await W.exchangeCode({ fetch: fwOther.fetch, clientId: 'c', clientSecret: 'test-secret', redirectUri: 'r', code: fwOther.issueCode(B) });
await W.saveGrant({ store, crypto, key: KEY, now: clock, userId: B, grant: gB });
await assert.rejects(W.sync(ctxFor(fwOther, B, { force: true })), e => e.code === 'wrong_account'); n++;

// ---------- 6. disconnect deletes everything (WP-13) ----------
await store.deleteAll(B); await connect(fwB, B); fwB.cacheControl = 'max-age=600'; await W.sync(ctxFor(fwB, B, { force: true }));
ok(await rowCount('cache', B) > 0, 'setup: B has cached values');
const d = await W.disconnect(ctxFor(fwB, B));
eq(d, { revoked: true, deleted: true }, 'disconnect revokes at WHOOP and deletes');
eq([await store.connection(B), await rowCount('tokens', B), await rowCount('cache', B), await rowCount('oauth_states', B)], [null, 0, 0, 0], 'nothing of B is left');
eq(fwB.revoked, 1, 'WHOOP received exactly one revoke');
const d2 = await W.disconnect(ctxFor(fwB, B));
eq(d2, { revoked: false, deleted: true }, 'disconnecting twice is harmless');
// deleting the account removes everything too
await connect(fwB, B); await db.query(`delete from auth.users where id = $1`, [B]);
eq([await rowCount('connections', B), await rowCount('tokens', B), await rowCount('oauth_states', B)], [0, 0, 0], 'deleting the Woodhouse account deletes its WHOOP rows');

// ---------- 7. WP-14 and T2: WHOOP data goes nowhere else ----------
const fnDir = new URL('../supabase/functions/', import.meta.url);
const files = ['_shared/whoop.js', '_shared/whoop-store.js', '_shared/whoop-env.ts', ...readdirSync(fnDir).filter(d => d.startsWith('whoop-')).map(d => `${d}/index.ts`)];
for (const f of files) {
  const src = readFileSync(new URL(f, fnDir), 'utf8');
  const imports = [...src.matchAll(/from\s+'([^']+)'/g)].map(m => m[1]);
  ok(imports.every(i => i.startsWith('./') || i.startsWith('../_shared/') || i === 'npm:@supabase/supabase-js@2' || i === 'npm:postgres@3'), `${f}: imports only its own files, supabase-js and postgres (${imports.join(', ')})`);
  const hosts = [...src.matchAll(/https:\/\/([a-z0-9.-]+)/gi)].map(m => m[1]).filter(h => !/^(api\.prod\.whoop\.com|example\.(org|com))$/.test(h));
  eq(hosts, [], `${f}: talks to no host but WHOOP`);
  ok(!/anthropic|openai|gemini|llm|model_api/i.test(src), `${f}: no AI service anywhere (WHOOP API Terms)`);
}
ok(fw.calls.every(c => new URL(c.url).hostname === 'api.prod.whoop.com'), 'every outgoing call went to WHOOP');

// ---------- 8. the app can never reach the schema ----------
for (const role of ['anon', 'authenticated']) {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub', '${A}', false);`);
  for (const t of ['connections', 'tokens', 'oauth_states', 'cache']) { await assert.rejects(db.query(`select 1 from whoop_private.${t} limit 1`), /permission denied/, `${role} cannot read ${t}`); n++; }
  await assert.rejects(db.query(`select whoop_private.consume_state('Aaaaaaa1')`), /permission denied/); n++;
  await assert.rejects(db.query(`select whoop_private.claim_refresh('${A}', 30)`), /permission denied/); n++;
  await db.exec('reset role');
}
ok((await db.query(`select 1 from cron.job where jobname = 'whoop-cache-purge' and schedule = '*/15 * * * *'`)).rows.length === 1, 'the purge job is scheduled every 15 minutes');

// ---------- 9. rollback leaves no trace, and the migration re-applies ----------
const RB = readFileSync(new URL('../supabase/ops/rollback_20270102000000_whoop_pilot.sql', import.meta.url), 'utf8');
const MIG = readFileSync(new URL('../supabase/migrations/20270102000000_whoop_pilot.sql', import.meta.url), 'utf8').replace(/create extension if not exists pg_cron;?/gi, '');
await db.exec(RB);
eq((await db.query(`select count(*)::int n from pg_namespace where nspname = 'whoop_private'`)).rows[0].n, 0, 'rollback removes the schema');
eq((await db.query(`select count(*)::int n from cron.job where jobname = 'whoop-cache-purge'`)).rows[0].n, 0, 'and the purge job');
ok((await db.query(`select count(*)::int n from public.sets`)).rows, 'workout tables untouched');
await db.exec(MIG); await db.exec(MIG);
eq((await db.query(`select count(*)::int n from cron.job where jobname = 'whoop-cache-purge'`)).rows[0].n, 1, 're-applying (twice) gives one purge job');

console.log(`WHOOP TESTS PASSED (${n} checks; synthetic data only)`);
