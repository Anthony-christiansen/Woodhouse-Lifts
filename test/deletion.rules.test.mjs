// delete-account Edge Function: its security decisions (supabase/functions/delete-account/rules.js). Run: node test/deletion.rules.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decide, jwtPayload, passwordSignInAt, RECENT_SIGN_IN_SECONDS } from '../supabase/functions/delete-account/rules.js';

const V = 'aaaaaaaa-0000-0000-0000-0000000000d1', X = 'bbbbbbbb-0000-0000-0000-0000000000d2';
const now = 2_000_000_000;
const claims = (sub, signedInAgo = 30, extra = {}) => ({ sub, role: 'authenticated', amr: [{ method: 'password', timestamp: now - signedInAgo }], ...extra });
const go = (o) => decide({ nowSeconds: now, body: { confirm: 'DELETE' }, ...o });

// the happy path: the caller deletes their own account
assert.deepEqual(go({ verifiedUserId: V, claims: claims(V) }), { ok: true, uid: V });

// cross-account: the account is ALWAYS the verified caller; ids in the body are ignored
for (const body of [{ confirm: 'DELETE', uid: V }, { confirm: 'DELETE', user_id: V }, { confirm: 'DELETE', p_uid: V }, { confirm: 'DELETE', sub: V }]) {
  const r = go({ verifiedUserId: X, claims: claims(X), body });
  assert.deepEqual(r, { ok: true, uid: X }, 'X naming V in the body still only ever deletes X');
}
// a token whose payload names someone else than Auth verified: refused
assert.equal(go({ verifiedUserId: X, claims: claims(V) }).code, 'token_mismatch');
// signed out / invalid token
assert.equal(go({ verifiedUserId: null, claims: claims(V) }).code, 'not_signed_in');
assert.equal(go({ verifiedUserId: null, claims: null }).status, 401);
// not a person's session (the anon key, or a service key) — refused
assert.equal(go({ verifiedUserId: V, claims: claims(V, 30, { role: 'anon' }) }).code, 'not_a_user');
assert.equal(go({ verifiedUserId: V, claims: claims(V, 30, { role: 'service_role' }) }).code, 'not_a_user');
// confirmation
for (const body of [null, {}, { confirm: 'delete' }, { confirm: 'yes' }, { confirm: true }])
  assert.equal(go({ verifiedUserId: V, claims: claims(V), body }).code, 'not_confirmed', JSON.stringify(body));
// recent password sign-in
assert.equal(go({ verifiedUserId: V, claims: claims(V, RECENT_SIGN_IN_SECONDS) }).ok, true, 'exactly 5 minutes ago: allowed');
assert.equal(go({ verifiedUserId: V, claims: claims(V, RECENT_SIGN_IN_SECONDS + 1) }).code, 'reauth_required', 'older: sign in again');
assert.equal(go({ verifiedUserId: V, claims: claims(V, 3 * 3600) }).code, 'reauth_required', 'a refreshed old session is not recent');
assert.equal(go({ verifiedUserId: V, claims: { sub: V, role: 'authenticated', amr: [{ method: 'oauth', timestamp: now }] } }).code, 'reauth_required', 'no password proof');
assert.equal(go({ verifiedUserId: V, claims: { sub: V, role: 'authenticated' } }).code, 'reauth_required', 'no amr at all');
assert.equal(go({ verifiedUserId: V, claims: claims(V, -3600) }).code, 'reauth_required', 'a sign-in time in the future is not trusted');
assert.equal(passwordSignInAt({ amr: [{ method: 'password', timestamp: 10 }, { method: 'password', timestamp: 50 }, { method: 'otp', timestamp: 90 }] }), 50);
// token payload decoding (base64url, padding); garbage → null
const tok = p => 'h.' + Buffer.from(JSON.stringify(p)).toString('base64url') + '.s';
assert.deepEqual(jwtPayload(tok({ sub: V, n: 'é?>' })), { sub: V, n: 'é?>' });
for (const t of ['', 'x', 'a.b.c', 'a.!!!.c', null]) assert.equal(jwtPayload(t), null, String(t));

// the function itself takes the id only from the verified decision, and never logs an email
const src = readFileSync(new URL('../supabase/functions/delete-account/index.ts', import.meta.url), 'utf8');
assert.match(src, /delete_account_data', \{ p_uid: d\.uid \}/, 'deletes d.uid (the verified caller)');
assert.match(src, /deleteUser\(d\.uid\)/);
assert.doesNotMatch(src, /body\??\.(uid|user_id|p_uid)/, 'never reads an id from the body');
assert.doesNotMatch(src, /\.email/, 'never logs or reads an email');
assert.doesNotMatch(src, /sb_secret_|eyJhbGci/, 'no key in the source');

console.log('DELETION RULES TESTS PASSED: own account only (ids in the body ignored, mismatched token refused), signed out / anon / service tokens refused, typed DELETE, password sign-in within 5 minutes (refresh is not enough)');
