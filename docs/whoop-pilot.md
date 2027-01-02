# WHOOP personal pilot (WL-073) — W1A: server side, synthetic data only

**Status:** the owner approved this as a draft (decision D, 2027-01-02). It is **not deployed and not applied**.
Nothing here connects a real WHOOP account, and the app doesn't call it yet: there's no app screen in this PR.
Real accounts wait until WHOOP's retention rules and the privacy controls are verified. Deploying needs its own owner approval.

## What it does
| Function | Called by | Does |
|---|---|---|
| `whoop-connect` | the app (signed in) | Makes a one-time 8-character state tied to this account (10 minutes) and returns WHOOP's consent URL |
| `whoop-callback` | WHOOP's redirect (no session) | Takes the state once, exchanges the code with the client secret, stores the tokens encrypted, then sends the browser back to `#/settings?whoop=connected` |
| `whoop-sync` | the app (signed in) | Returns the newest recovery, sleep and cycle values and a status (fresh, pending, calibrating, unscorable, stale or missing). **Display only.** |
| `whoop-disconnect` | the app (signed in) | Revokes access at WHOOP, then deletes the tokens, cached values and the connection |

The logic is in `supabase/functions/_shared/whoop.js` and the SQL in `_shared/whoop-store.js`. Both are plain JavaScript, so the Node tests run exactly that code.

## Rules it follows (from WHOOP's official docs and API Terms, read 2027-01-02)
- **Scopes:** `read:recovery read:sleep read:cycles offline` only. No profile, so no name or email.
- **Tokens:** stored AES-GCM-encrypted in a private schema that the app can't reach; the key is a function secret. Each refresh returns a new refresh token and the old one stops working, so **one refresh per account at a time** (a claim in the database). Other callers wait and reuse the new token.
- **Storage:** a copy is kept only as long as WHOOP's `Cache-Control: max-age` allows, at most 24 hours. **With no header, nothing is kept** (`CACHE_DEFAULT_SECONDS = 0`). Expired copies are never read, and a pg_cron job deletes them every 15 minutes. The weekly backup doesn't copy this schema.
- **What's kept:** recovery score, HRV, resting HR and calibrating; sleep performance % and nap; cycle strain. That's all. No WHOOP user ID leaves the server, and no raw response is stored.
- **One WHOOP account ↔ one Woodhouse account:** a second link is refused and its connection removed.
- **No AI:** the functions import nothing but their own files, supabase-js and postgres, and talk only to `api.prod.whoop.com` (checked by the tests).
- **No medical advice; no workout changes.** Automatic pre-workout adjustment is W3A: a separate design, tests and approval.

## Tests (CI)
- `test/whoop.test.mjs`: 99 checks against a simulated WHOOP (synthetic fixtures in `test/fixtures/whoop/`) on the real migrations (PGlite). Covers WP-02, 03, 05, 11, 12, 13 and 14.
- `test/pg.whoop.mjs`: real PostgreSQL on two connections, 103 checks. Covers states and refresh claims raced 50 times each, and two phones refreshing at once.
- Fail-first: removing each guard (single-use state, refresh lock, no-header-no-copy, saving the rotated pair, removing a duplicate link) makes a test fail.
- **NOT VERIFIED:**
  - a real WHOOP response (its actual `Cache-Control` header and `score_state` values);
  - the Deno entry files (`index.ts`, `whoop-env.ts`) running inside Supabase;
  - Safari / Home Screen return after consent (WP-04);
  - request-budget telemetry (WP-09).

## Later, each with its own approval
1. **Migration:** apply `20270102000000_whoop_pilot.sql`. Rollback: `supabase/ops/rollback_20270102000000_whoop_pilot.sql`.
2. **Owner setup:** register the app at developer.whoop.com (redirect URL = this project's `/functions/v1/whoop-callback`, the four scopes above). Put the secrets straight into Supabase → Edge Functions → Secrets, never in chat, Drive or GitHub:
   - `WHOOP_CLIENT_ID`;
   - `WHOOP_CLIENT_SECRET`;
   - `WHOOP_TOKEN_KEY` (32 random bytes, base64);
   - `WHOOP_REDIRECT_URI`;
   - `WHOOP_APP_URL`.
3. **Deploy the functions:** `supabase functions deploy whoop-connect whoop-sync whoop-disconnect`, and `whoop-callback --no-verify-jwt`.
4. **App screen:** Settings → Integrations (connect, status, last sync, disconnect). It needs the privacy policy page first, and it goes out in a release.
