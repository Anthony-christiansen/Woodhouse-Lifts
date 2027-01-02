// WL-073 W1A: what every whoop-* Edge Function shares. Secrets come only from the function environment
// (Supabase → Edge Functions → Secrets): WHOOP_CLIENT_ID, WHOOP_CLIENT_SECRET, WHOOP_TOKEN_KEY (32 random bytes,
// base64), WHOOP_REDIRECT_URI (this project's whoop-callback URL), WHOOP_APP_URL (the app, for the return redirect).
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_DB_URL are provided by Supabase. Nothing here is ever sent to a phone.
// NOT DEPLOYED: deploying these functions needs its own owner approval (and the pilot uses synthetic data until WHOOP's
// retention rules and the privacy controls are verified).
import { createClient } from 'npm:@supabase/supabase-js@2';
import postgres from 'npm:postgres@3';
import { makeStore } from './whoop-store.js';

const need = (k: string) => { const v = Deno.env.get(k); if (!v) throw new Error(`missing secret ${k}`); return v; };
export const cfg = () => ({
  clientId: need('WHOOP_CLIENT_ID'), clientSecret: need('WHOOP_CLIENT_SECRET'), key: need('WHOOP_TOKEN_KEY'),
  redirectUri: need('WHOOP_REDIRECT_URI'), appUrl: need('WHOOP_APP_URL'),
});
const sql = postgres(Deno.env.get('SUPABASE_DB_URL') ?? '', { max: 1, prepare: false });
export const store = makeStore((text: string, params: unknown[] = []) => sql.unsafe(text, params as never[]));
export const deps = { fetch: (u: string, o?: RequestInit) => fetch(u, o), crypto, now: () => Date.now(), sleep: (ms: number) => new Promise(r => setTimeout(r, ms)) };

// the signed-in Woodhouse account, from the caller's own session token (never from a user id in the request)
export async function userFrom(req: Request): Promise<string | null> {
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!jwt) return null;
  const sb = createClient(need('SUPABASE_URL'), need('SUPABASE_ANON_KEY'), { auth: { persistSession: false } });
  const { data, error } = await sb.auth.getUser(jwt);
  return error || !data?.user?.id ? null : data.user.id;
}
export const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
export const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
// plain-language answers only: never a token, a stack trace or a WHOOP response body
export const fail = (e: { code?: string }) => {
  const m: Record<string, [number, string]> = {
    not_connected: [409, 'WHOOP isn’t connected.'], reconnect: [409, 'WHOOP access ended — connect again.'],
    rate_limited: [503, 'WHOOP is busy — try again in a minute.'], linked_elsewhere: [409, 'This WHOOP account is already connected to another Woodhouse account.'],
    wrong_account: [409, 'A different WHOOP account answered — disconnect and connect again.'], busy: [503, 'Still updating — try again.'],
  };
  const [s, msg] = m[e?.code ?? ''] ?? [502, 'Couldn’t reach WHOOP.'];
  return json(s, { error: e?.code ?? 'provider', message: msg });
};
