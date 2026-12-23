-- 20261223000000_snapshot_exercise_removals — the weekly snapshot also copies the exercise-removal log (owner approval
-- 2026-12-23 for a PR; applying it to production needs the owner's separate approval).
-- backup.take_snapshot (pg_cron, Sundays 09:15 UTC, kept 35 days) copied 15 tables but not public.exercise_removals,
-- the log Remove writes and Undo reads (1.33.0): if that log were lost, Undo of an earlier removal couldn't put the
-- planned rows back. Same function, signature, retention, schedule and permissions; one table added; and a table that
-- isn't there (e.g. after the removal migration's own rollback) is skipped instead of failing the whole snapshot.
-- Rollback: supabase/ops/rollback_20261223000000_snapshot_exercise_removals.sql. No table, column, grant or policy changes.
create or replace function backup.take_snapshot(keep interval default interval '35 days')
returns int language plpgsql security definer set search_path = '' as $$
declare
  t text; ts timestamptz := now(); n int := 0;
  tables text[] := array['profiles','exercises','templates','mesocycles','workout_days','workout_exercises','sets','muscle_feedback','exercise_feedback','exercise_prefs','cardio_sessions','app_feedback','conditioning_logs','activity_sessions','activity_segments','exercise_removals'];
begin
  foreach t in array tables loop
    continue when to_regclass(format('public.%I', t)) is null;   -- a table not there yet is skipped, never an error
    execute format('insert into backup.snapshot (taken_at, tbl, row_count, data)
                    select $1, %L, count(*), coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x', t, t) using ts;
    n := n + 1;
  end loop;
  delete from backup.snapshot where taken_at < now() - keep;
  return n;
end $$;
revoke all on function backup.take_snapshot(interval) from public, anon, authenticated;
