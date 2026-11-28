-- v1.21.9 (QA audit v1.21.4 F03; owner approved 2026-11-28): "Start <day> instead" in one transaction.
-- Before, the app counted the sets on the workout in progress when the page loaded, then — maybe minutes later, when
-- you tapped the button — cleared that day's started_at with a plain update and opened the new day. A set logged on
-- another phone in between was not re-checked. Now the server re-checks and switches in one step:
--   - both days locked (FOR UPDATE), both yours, same meso;
--   - the current day must still be in progress (started, not finished, not skipped) and have NO logged sets;
--   - the new day must be open (not finished, skipped or hidden by an early light week);
--   - otherwise nothing changes: 40001 for "something changed" (sets logged, already switched), 22023 for a day that
--     can't be started, P0002 for not found. Logged sets are never touched.
-- Two switches racing from the same day: the second waits for the lock, then finds the day no longer in progress.
-- A set being saved on the current day at that moment: the switch waits for it, sees it, and refuses.
-- Rollback: supabase/ops/rollback_20261128010000_switch_active_day.sql (drops the function; the app's old path is gone
-- in 1.21.9, so roll the app back to release/v1.21.8 first).
create or replace function public.switch_active_day(p_from uuid, p_to uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare uid uuid := auth.uid(); f record; t record; n int;
begin
  if uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if p_from is null or p_to is null or p_from = p_to then raise exception 'Two different days are needed' using errcode = '22023'; end if;
  -- lock both rows in a fixed order (by id) so two opposite switches can't deadlock
  perform 1 from public.workout_days d join public.mesocycles m on m.id = d.mesocycle_id
   where d.id in (p_from, p_to) and m.user_id = uid order by d.id for update of d;
  -- ...and the current day's exercises: saving a set holds a key-share lock on its exercise row (the foreign key), so
  -- this waits for a set that is being saved right now, and then counts it (real-PostgreSQL race test 6).
  perform 1 from public.workout_exercises we where we.workout_day_id = p_from order by we.id for update;
  select d.* into f from public.workout_days d join public.mesocycles m on m.id = d.mesocycle_id where d.id = p_from and m.user_id = uid;
  if not found then raise exception 'Workout not found' using errcode = 'P0002'; end if;
  select d.* into t from public.workout_days d join public.mesocycles m on m.id = d.mesocycle_id where d.id = p_to and m.user_id = uid;
  if not found then raise exception 'Workout not found' using errcode = 'P0002'; end if;
  if f.mesocycle_id <> t.mesocycle_id then raise exception 'Both days must be in the same meso' using errcode = '22023'; end if;
  if f.started_at is null or f.completed_at is not null or f.skipped_at is not null then
    raise exception 'That workout is no longer in progress — nothing was changed' using errcode = '40001';
  end if;
  select count(*) into n from public.sets s join public.workout_exercises we on we.id = s.workout_exercise_id where we.workout_day_id = p_from;
  if n > 0 then raise exception 'Sets were logged on the workout in progress — nothing was changed' using errcode = '40001'; end if;
  if t.completed_at is not null or t.skipped_at is not null or t.superseded_at is not null then
    raise exception 'That day can''t be started' using errcode = '22023';
  end if;
  update public.workout_days set started_at = null where id = p_from;
  update public.workout_days set started_at = coalesce(started_at, now()) where id = p_to;
  return jsonb_build_object('from', p_from, 'to', p_to);
end $$;
revoke all on function public.switch_active_day(uuid, uuid) from public, anon;
grant execute on function public.switch_active_day(uuid, uuid) to authenticated;
