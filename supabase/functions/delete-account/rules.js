// delete-account: the security decisions, kept pure (no network, no Supabase) so they are unit-tested
// (test/deletion.rules.test.mjs). index.ts does the I/O. PROPOSAL: not deployed anywhere until approved; staging first.

export const RECENT_SIGN_IN_SECONDS = 5 * 60;

// Base64url JWT payload, decoded without trusting it: the token is verified separately by Supabase Auth (getUser).
export function jwtPayload(token) {
  const part = String(token || '').split('.')[1];
  if (!part) return null;
  try {
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
    const bin = atob(b64);   // bytes as a string; the payload is UTF-8
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, ch => ch.charCodeAt(0))));
  } catch { return null; }
}

// When did this session last prove the password? Supabase puts it in the token's `amr` claim
// ([{ method: 'password', timestamp }]); a token refresh keeps it, so an hours-old session can't pass as recent.
export function passwordSignInAt(claims) {
  const amr = Array.isArray(claims?.amr) ? claims.amr : [];
  const ts = amr.filter(a => a && a.method === 'password' && Number.isFinite(a.timestamp)).map(a => a.timestamp);
  return ts.length ? Math.max(...ts) : null;
}

// Decide, from facts index.ts has gathered, whether to delete. Returns { ok: true, uid } or { ok: false, status, code, message }.
//   verifiedUserId: the id Supabase Auth returned for the caller's token (null if the token is invalid or missing)
//   claims:         the same token's payload
//   body:           the request body (only `confirm` is read; any id in it is ignored)
//   nowSeconds:     current time
export function decide({ verifiedUserId, claims, body, nowSeconds }) {
  if (!verifiedUserId) return { ok: false, status: 401, code: 'not_signed_in', message: 'Please sign in again.' };
  if (claims?.sub !== verifiedUserId) return { ok: false, status: 401, code: 'token_mismatch', message: 'Please sign in again.' };
  if (claims?.role !== 'authenticated') return { ok: false, status: 403, code: 'not_a_user', message: 'Only a signed-in person can delete their own account.' };
  if (body?.confirm !== 'DELETE') return { ok: false, status: 400, code: 'not_confirmed', message: 'Type DELETE to confirm.' };
  const at = passwordSignInAt(claims);
  if (at == null || nowSeconds - at > RECENT_SIGN_IN_SECONDS || at > nowSeconds + 60)
    return { ok: false, status: 401, code: 'reauth_required', message: 'For your security, enter your password again to delete your account.' };
  return { ok: true, uid: verifiedUserId };   // never body.uid / body.user_id: the account is always the caller's own
}
