-- 20261221000000 — delete one account's data completely (readiness plan PRIV-01; findings DEL-01, DEL-02, DEL-03).
-- PROPOSAL: not applied anywhere until the owner approves; staging first.
--
-- Called only by the delete-account Edge Function (supabase/functions/delete-account), with the service role, after it
-- has verified the caller's own token and a recent password sign-in. The account id comes from that verified token,
-- never from the request. Signed-in and signed-out clients cannot execute this function at all.
--
-- One transaction: either everything of the account is gone, or nothing changed.
--   DEL-01: deleting auth.users directly fails when the account used one of its own custom exercises in a workout
--           (workout_exercises.exercise_id is ON DELETE RESTRICT). Programs are deleted first, then exercises.
--   DEL-02: set_tombstones has no foreign key (on purpose), so it is deleted explicitly.
--   DEL-03: backup.snapshot keeps copies of rows for 35 days; the account's rows are removed from every snapshot.
-- Before returning it checks EVERY public table that has an owner column (user_id, owner_id, profiles.id), not just
-- the list below, plus the snapshots. Anything left raises and rolls the whole deletion back, so a table added later
-- can never be silently missed. The auth user itself is removed afterwards by the Edge Function (admin API).
-- Rollback: supabase/ops/rollback_20261221000000_account_deletion.sql (drops the function; no data involved).

create or replace function public.delete_account_data(p_uid uuid)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  ordered text[] := array['activity_segments', 'activity_sessions', 'conditioning_logs', 'exercise_feedback', 'muscle_feedback',
    'sets', 'workout_exercises', 'workout_days', 'mesocycles', 'cardio_sessions', 'templates', 'exercise_prefs',
    'set_tombstones', 'app_feedback', 'exercises', 'profiles'];
  t text; col text; c int; snaps int := 0; result jsonb := '{}'::jsonb; r record;
begin
  if p_uid is null then raise exception 'delete_account_data: an account id is required' using errcode = '22023'; end if;
  -- only the service role runs this (grants below); a signed-in request never reaches it, and must not
  if auth.uid() is not null then raise exception 'delete_account_data: not callable from a signed-in session' using errcode = '42501'; end if;

  foreach t in array ordered loop
    col := case t when 'profiles' then 'id' when 'exercises' then 'owner_id' else 'user_id' end;
    execute format('delete from public.%I where %I = $1', t, col) using p_uid;
    get diagnostics c = row_count;
    result := result || jsonb_build_object(t, c);
  end loop;

  -- DEL-03: drop the account's rows from every backup snapshot (other accounts' rows stay exactly as they were)
  with hit as (
    select s.taken_at, s.tbl,
      -- NULL-safe on purpose: most rows have no owner_id key, and NOT (false OR NULL) would drop other accounts' copies
      coalesce(jsonb_agg(e.v order by e.n) filter (where (e.v->>'user_id') is distinct from p_uid::text
        and (e.v->>'owner_id') is distinct from p_uid::text
        and not (s.tbl = 'profiles' and (e.v->>'id') is not distinct from p_uid::text)), '[]'::jsonb) as kept
    from backup.snapshot s cross join lateral jsonb_array_elements(s.data) with ordinality as e(v, n)
    where strpos(s.data::text, p_uid::text) > 0
    group by s.taken_at, s.tbl)
  update backup.snapshot s set data = hit.kept, row_count = jsonb_array_length(hit.kept)
    from hit where s.taken_at = hit.taken_at and s.tbl = hit.tbl;
  get diagnostics snaps = row_count;
  result := result || jsonb_build_object('snapshots_cleaned', snaps);

  -- verify: nothing of this account is left anywhere, including tables this function doesn't list
  for r in
    select c2.relname as tname, a.attname as cname
      from pg_class c2 join pg_namespace ns on ns.oid = c2.relnamespace join pg_attribute a on a.attrelid = c2.oid
     where ns.nspname = 'public' and c2.relkind in ('r', 'p') and not a.attisdropped and a.atttypid = 'uuid'::regtype
       and (a.attname in ('user_id', 'owner_id') or (c2.relname = 'profiles' and a.attname = 'id'))
  loop
    execute format('select count(*) from public.%I where %I = $1', r.tname, r.cname) into c using p_uid;
    if c > 0 then
      raise exception 'delete_account_data: % row(s) of the account left in %; nothing was deleted', c, r.tname using errcode = 'P0001';
    end if;
  end loop;
  if exists (select 1 from backup.snapshot where strpos(data::text, p_uid::text) > 0) then
    raise exception 'delete_account_data: the account is still in a backup snapshot; nothing was deleted' using errcode = 'P0001';
  end if;

  return result || jsonb_build_object('verified', true);
end $function$;

-- Supabase's default privileges would let anon and authenticated execute a new public function: take that away.
revoke all on function public.delete_account_data(uuid) from public, anon, authenticated;
grant execute on function public.delete_account_data(uuid) to service_role;
comment on function public.delete_account_data(uuid) is
  'Deletes every row of one account (and its backup-snapshot copies), verifies none is left, all or nothing. Service role only: called by the delete-account Edge Function with the id from the caller''s verified token. PRIV-01 / DEL-01..03.';
