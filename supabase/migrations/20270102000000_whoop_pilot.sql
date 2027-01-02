-- WL-073 W1A (owner-approved 2027-01-02, decision D): storage for the two-member WHOOP pilot.
-- NOT APPLIED. Applying it to production needs its own owner approval (and the pilot only uses synthetic data until
-- WHOOP's retention rules and the privacy controls are verified).
--
-- Everything lives in a private schema that the app (anon / authenticated) cannot reach at all: only the server
-- functions (service_role) read and write it. The phone never sees a WHOOP token; it gets connection status and
-- values through the whoop-* Edge Functions.
--
-- WHOOP API Terms (read 2027-01-02): no permanent copies of WHOOP data, no cached copies kept longer than the API's
-- cache header allows, delete stored data when access ends. So:
--   * cache rows carry expires_at and are invisible once expired (the functions only read unexpired rows) and a
--     pg_cron job deletes them every 15 minutes;
--   * the weekly backup snapshot does not copy this schema;
--   * disconnect deletes the tokens, the cache and the connection (whoop-disconnect), and deleting the account
--     deletes everything here (foreign keys cascade from auth.users).
-- Rollback: supabase/ops/rollback_20270102000000_whoop_pilot.sql

create schema if not exists whoop_private;
revoke all on schema whoop_private from public;
revoke all on schema whoop_private from anon, authenticated;
grant usage on schema whoop_private to service_role;

-- one row per Woodhouse account that connected WHOOP. No tokens here.
create table if not exists whoop_private.connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  whoop_user_id bigint unique,                    -- one WHOOP account can be linked to only one Woodhouse account
  scopes text[] not null default '{}',
  status text not null default 'connected' check (status in ('connected', 'needs_reconnect')),
  connected_at timestamptz not null default now(),
  last_sync_at timestamptz,
  last_error text check (last_error is null or length(last_error) <= 200),
  updated_at timestamptz not null default now()
);

-- encrypted tokens (AES-GCM in the function, key in the function secrets — never in the database or the repo)
create table if not exists whoop_private.tokens (
  user_id uuid primary key references whoop_private.connections(user_id) on delete cascade,
  access_token_enc text not null check (length(access_token_enc) <= 8000),
  refresh_token_enc text not null check (length(refresh_token_enc) <= 8000),
  access_expires_at timestamptz not null,
  refresh_lock_until timestamptz,                 -- WHOOP rotates refresh tokens: one refresh at a time per account
  rotated_at timestamptz not null default now()
);

-- one-time OAuth state: WHOOP requires exactly 8 characters; bound to the signed-in account, 10 minutes, single use
create table if not exists whoop_private.oauth_states (
  state text primary key check (state ~ '^[A-Za-z0-9]{8}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes',
  used_at timestamptz
);
create index if not exists whoop_oauth_states_user on whoop_private.oauth_states (user_id);

-- short-lived copies of the few values the app shows; never longer than the API's cache header allows
create table if not exists whoop_private.cache (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references whoop_private.connections(user_id) on delete cascade,
  kind text not null check (kind in ('recovery', 'sleep', 'cycle')),
  whoop_id text not null check (length(whoop_id) <= 64),
  observed_start timestamptz,
  observed_end timestamptz,
  tz_offset text check (tz_offset is null or tz_offset ~ '^[+-][0-9]{2}:[0-9]{2}$'),
  score_state text not null check (score_state in ('SCORED', 'PENDING_SCORE', 'UNSCORABLE', 'UNKNOWN')),
  metrics jsonb not null default '{}'::jsonb check (pg_column_size(metrics) <= 1024),
  provider_updated_at timestamptz,
  fetched_at timestamptz not null default now(),
  expires_at timestamptz not null,
  check (expires_at > fetched_at and expires_at <= fetched_at + interval '24 hours'),
  unique (user_id, kind, whoop_id)
);
create index if not exists whoop_cache_expiry on whoop_private.cache (expires_at);

alter table whoop_private.connections enable row level security;
alter table whoop_private.tokens enable row level security;
alter table whoop_private.oauth_states enable row level security;
alter table whoop_private.cache enable row level security;
-- no policies: with row level security on and no policy, only service_role (which bypasses it) can touch these rows
revoke all on all tables in schema whoop_private from public, anon, authenticated;
grant select, insert, update, delete on all tables in schema whoop_private to service_role;

-- take a state exactly once: returns the account it was issued to, or null (unknown, expired or already used)
create or replace function whoop_private.consume_state(p_state text) returns uuid
language sql security definer set search_path = '' as $$
  update whoop_private.oauth_states set used_at = now()
   where state = p_state and used_at is null and expires_at > now()
  returning user_id
$$;

-- claim the right to refresh this account's tokens for p_seconds; false if another refresh holds it
create or replace function whoop_private.claim_refresh(p_user uuid, p_seconds int default 30) returns boolean
language sql security definer set search_path = '' as $$
  with c as (
    update whoop_private.tokens set refresh_lock_until = now() + make_interval(secs => least(greatest(p_seconds, 5), 120))
     where user_id = p_user and (refresh_lock_until is null or refresh_lock_until < now())
    returning 1)
  select exists (select 1 from c)
$$;

revoke all on function whoop_private.consume_state(text) from public, anon, authenticated;
revoke all on function whoop_private.claim_refresh(uuid, int) from public, anon, authenticated;
grant execute on function whoop_private.consume_state(text) to service_role;
grant execute on function whoop_private.claim_refresh(uuid, int) to service_role;

-- delete expired cache rows and stale states (the functions also never read an expired row)
create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname = 'whoop-cache-purge';
select cron.schedule('whoop-cache-purge', '*/15 * * * *',
  $$delete from whoop_private.cache where expires_at <= now(); delete from whoop_private.oauth_states where expires_at <= now() - interval '1 day'$$);
