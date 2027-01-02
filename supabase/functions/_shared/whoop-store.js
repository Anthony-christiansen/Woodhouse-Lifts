// WL-073 W1A: the storage the WHOOP functions use, as plain SQL against the private schema. `query(text, params)` runs
// one statement and returns its rows: in the Edge Functions it is the database connection (SUPABASE_DB_URL, server
// only); in the tests it is the same migrations on PGlite — so the tests run exactly this SQL.
// The schema is not exposed to the app's API at all (see the migration); nothing here is reachable from a phone.
export function makeStore(query) {
  const one = async (t, p) => (await query(t, p))[0] || null;
  return {
    // OAuth state: issue (bound to the signed-in account) and take exactly once
    issueState: (uid, state) => query(`insert into whoop_private.oauth_states (state, user_id) values ($1, $2)`, [state, uid]),
    consumeState: async state => (await one(`select whoop_private.consume_state($1) as uid`, [state]))?.uid || null,

    connect: (uid, scopes) => query(`insert into whoop_private.connections (user_id, scopes, status, connected_at, last_error, updated_at)
      values ($1, $2, 'connected', now(), null, now())
      on conflict (user_id) do update set scopes = excluded.scopes, status = 'connected', connected_at = now(), last_error = null, updated_at = now()`, [uid, scopes]),
    connection: uid => one(`select user_id, status, scopes, connected_at, last_sync_at, last_error, (whoop_user_id is not null) as linked
      from whoop_private.connections where user_id = $1`, [uid]),
    // a WHOOP account can belong to one Woodhouse account only (unique whoop_user_id): a second link is refused
    linkWhoopUser: async (uid, wid) => {
      try { await query(`update whoop_private.connections set whoop_user_id = $2, updated_at = now() where user_id = $1 and (whoop_user_id is null or whoop_user_id = $2)`, [uid, wid]); }
      catch (e) { if (/unique|duplicate/i.test(e.message)) { const err = new Error('This WHOOP account is already connected to another Woodhouse account'); err.code = 'linked_elsewhere'; throw err; } throw e; }
      const c = await one(`select whoop_user_id from whoop_private.connections where user_id = $1`, [uid]);
      if (c && c.whoop_user_id != null && String(c.whoop_user_id) !== String(wid)) { const err = new Error('A different WHOOP account answered for this connection'); err.code = 'wrong_account'; throw err; }
    },
    setSynced: (uid, f) => query(`update whoop_private.connections set last_sync_at = coalesce($2::timestamptz, last_sync_at), last_error = $3, updated_at = now() where user_id = $1`,
      [uid, f.last_sync_at ?? null, f.last_error ?? null]),
    markReconnect: (uid, why) => query(`update whoop_private.connections set status = 'needs_reconnect', last_error = $2, updated_at = now() where user_id = $1`, [uid, why]),

    getTokens: uid => one(`select access_token_enc, refresh_token_enc, access_expires_at, refresh_lock_until from whoop_private.tokens where user_id = $1`, [uid])
      .then(r => r && { ...r, access_expires_at: new Date(r.access_expires_at).toISOString() }),
    saveTokens: (uid, t) => query(`insert into whoop_private.tokens (user_id, access_token_enc, refresh_token_enc, access_expires_at, refresh_lock_until, rotated_at)
      values ($1, $2, $3, $4, null, $5)
      on conflict (user_id) do update set access_token_enc = excluded.access_token_enc, refresh_token_enc = excluded.refresh_token_enc,
        access_expires_at = excluded.access_expires_at, refresh_lock_until = null, rotated_at = excluded.rotated_at`,
      [uid, t.access_token_enc, t.refresh_token_enc, t.access_expires_at, t.rotated_at]),
    claimRefresh: async (uid, secs) => (await one(`select whoop_private.claim_refresh($1, $2) as ok`, [uid, secs]))?.ok === true,
    releaseRefresh: uid => query(`update whoop_private.tokens set refresh_lock_until = null where user_id = $1`, [uid]),
    dropTokens: uid => query(`delete from whoop_private.tokens where user_id = $1`, [uid]),

    // only unexpired rows, ever
    getCache: (uid, nowIso) => query(`select kind, whoop_id, observed_start, observed_end, tz_offset, score_state, metrics, provider_updated_at
      from whoop_private.cache where user_id = $1 and expires_at > $2::timestamptz order by kind, provider_updated_at desc nulls last`, [uid, nowIso])
      .then(rows => rows.map(r => ({ ...r, observed_start: r.observed_start && new Date(r.observed_start).toISOString(), observed_end: r.observed_end && new Date(r.observed_end).toISOString(),
        provider_updated_at: r.provider_updated_at && new Date(r.provider_updated_at).toISOString() }))),
    putCache: async (uid, rows, expiresIso, nowIso) => {
      for (const r of rows) await query(`insert into whoop_private.cache (user_id, kind, whoop_id, observed_start, observed_end, tz_offset, score_state, metrics, provider_updated_at, fetched_at, expires_at)
        values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        on conflict (user_id, kind, whoop_id) do update set observed_start = excluded.observed_start, observed_end = excluded.observed_end, tz_offset = excluded.tz_offset,
          score_state = excluded.score_state, metrics = excluded.metrics, provider_updated_at = excluded.provider_updated_at, fetched_at = excluded.fetched_at, expires_at = excluded.expires_at`,
        [uid, r.kind, r.whoop_id, r.observed_start, r.observed_end, r.tz_offset, r.score_state, JSON.stringify(r.metrics || {}), r.provider_updated_at, nowIso, expiresIso]);
    },
    // disconnect / delete: the connection row cascades to tokens and cache; stray states go too
    deleteAll: async uid => { await query(`delete from whoop_private.connections where user_id = $1`, [uid]); await query(`delete from whoop_private.oauth_states where user_id = $1`, [uid]); },
  };
}
