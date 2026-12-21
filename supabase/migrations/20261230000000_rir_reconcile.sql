-- v1.31.0 PR D (owner policy 2026-12-21, "Approved RIR & Recovery Progression Policy" §4–5): reconcile the prescribed
-- RIR of FUTURE, UNSTARTED workouts in existing mesocycles with the 1.31.0 schedule.
--
-- This migration only ADDS a log table and two functions. It changes no row by itself. The functions are callable by
-- the service role only (an owner-run operation, never the app), and only with an explicit change list produced by the
-- read-only planner (supabase/ops/rir-reconcile-plan.mjs, run by supabase/ops/rir_reconcile.mjs).
--
-- rir_reconcile_apply(user, run_key, changes[{ we_id, from, to }]):
--   * locks the user's affected mesocycles and their days, then RE-CHECKS every row at commit time: the day must still
--     be unstarted (no completed_at / started_at / skipped_at / superseded_at, no set on any of its exercises), the
--     exercise not skipped, the meso live (active / planned / paused), the day not in the light week, and target_rir
--     still equal to `from`. Anything else is skipped and counted, never forced.
--   * writes only workout_exercises.target_rir, and logs the before-image (from) per row and run.
--   * idempotent: a row already applied in this run is skipped; re-running gives the same result.
-- rir_reconcile_rollback(user, run_key): puts `from` back only where the target is still `to` and the day is still
--   unstarted; rows changed since are reported, not overwritten.
-- Completed and started days, sets, feedback and timestamps are never touched.
-- Rollback of this migration: supabase/ops/rollback_20261230000000_rir_reconcile.sql (drops the functions; keeps the log).

create table if not exists public.rir_reconcile_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  run_key text not null check (length(run_key) between 1 and 80),
  policy text not null default 'rir-2026-12-21',
  workout_exercise_id uuid not null references public.workout_exercises (id) on delete cascade,
  from_rir smallint not null,
  to_rir smallint not null,
  applied_at timestamptz not null default now(),
  rolled_back_at timestamptz,
  unique (run_key, workout_exercise_id)
);
alter table public.rir_reconcile_log enable row level security;
-- Operator-only: no policy and no grants, so the app (anon/authenticated) can neither read nor write it. It is an
-- operations record, not the lifter's content, and "Download my data" reads through the signed-in session only
-- (test/export.check.mjs lists it as operator-only and checks the app cannot read it).
revoke all on public.rir_reconcile_log from anon, authenticated;
comment on table public.rir_reconcile_log is 'Before-image of every prescribed-RIR change made by rir_reconcile_apply (owner-approved operations only). Operator-only: not readable by the app.';

-- "unstarted" exactly as start_light_week defines it. A skipped exercise is NOT "started" (here or anywhere in the app);
-- it is checked separately below, only as a reason to leave its week (and earlier weeks) alone.
create or replace function public.rir_reconcile_day_unstarted(p_day uuid)
returns boolean language sql stable set search_path = '' as $$
  select d.completed_at is null and d.started_at is null and d.skipped_at is null and d.superseded_at is null
     and not exists (select 1 from public.workout_exercises we join public.sets s on s.workout_exercise_id = we.id where we.workout_day_id = d.id)
    from public.workout_days d where d.id = p_day
$$;

-- Whole weeks only (owner: no conflicting RIR between screens): a row changes only while its week AND every later
-- week of the meso are still untouched, so a week is never left half old, half new.
create or replace function public.rir_reconcile_week_unstarted(p_meso uuid, p_week int)
returns boolean language sql stable set search_path = '' as $$
  select not exists (select 1 from public.workout_days d where d.mesocycle_id = p_meso and d.week >= p_week and d.superseded_at is null
    and not public.rir_reconcile_day_unstarted(d.id))
$$;

create or replace function public.rir_reconcile_apply(p_user uuid, p_run text, p_changes jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c jsonb; r record; n_ok int := 0; skipped jsonb := '{}'::jsonb; why text;
begin
  if p_user is null or p_run is null or length(p_run) not between 1 and 80 then raise exception 'user and run key are required' using errcode = '22023'; end if;
  if jsonb_typeof(p_changes) <> 'array' then raise exception 'changes must be an array' using errcode = '22023'; end if;
  -- lock every meso this run touches, and its days, so nobody can start a day between the check and the write
  perform 1 from public.mesocycles m where m.user_id = p_user and m.id in (
    select d.mesocycle_id from public.workout_exercises we join public.workout_days d on d.id = we.workout_day_id
     where we.id in (select (x->>'we_id')::uuid from jsonb_array_elements(p_changes) x)) for update;
  perform 1 from public.workout_days d where d.user_id = p_user and d.mesocycle_id in (
    select d2.mesocycle_id from public.workout_exercises we join public.workout_days d2 on d2.id = we.workout_day_id
     where we.id in (select (x->>'we_id')::uuid from jsonb_array_elements(p_changes) x)) for update;
  for c in select * from jsonb_array_elements(p_changes) loop
    select we.id, we.user_id, we.target_rir, we.skipped_at, d.id day_id, d.week, m.id meso_id, m.weeks, m.status
      into r from public.workout_exercises we join public.workout_days d on d.id = we.workout_day_id
      join public.mesocycles m on m.id = d.mesocycle_id
     where we.id = (c->>'we_id')::uuid;
    if not found then why := 'not found'; else why := case
      when r.user_id <> p_user then 'not this user'
      when (c->>'to')::int not between 0 and 4 then 'bad target'
      when exists (select 1 from public.rir_reconcile_log l where l.run_key = p_run and l.workout_exercise_id = r.id and l.rolled_back_at is null) then 'already applied'
      when r.status not in ('active', 'planned', 'paused') then 'meso not live'
      when r.week >= r.weeks then 'light week'
      when r.skipped_at is not null then 'exercise skipped'
      when not public.rir_reconcile_day_unstarted(r.day_id) or not public.rir_reconcile_week_unstarted(r.meso_id, r.week) then 'week in progress'
      when exists (select 1 from public.workout_exercises s join public.workout_days sd on sd.id = s.workout_day_id
        where sd.mesocycle_id = r.meso_id and sd.week >= r.week and sd.superseded_at is null and s.skipped_at is not null) then 'exercise skipped in this or a later week (week protected)'
      when r.target_rir is distinct from (c->>'from')::smallint then 'target changed since the preview'
      else null end; end if;
    if why is not null then skipped := jsonb_set(skipped, array[why], to_jsonb(coalesce((skipped->>why)::int, 0) + 1)); continue; end if;
    update public.workout_exercises set target_rir = (c->>'to')::smallint where id = r.id;
    insert into public.rir_reconcile_log (user_id, run_key, workout_exercise_id, from_rir, to_rir)
      values (p_user, p_run, r.id, (c->>'from')::smallint, (c->>'to')::smallint)
      on conflict (run_key, workout_exercise_id) do update set from_rir = excluded.from_rir, to_rir = excluded.to_rir, applied_at = now(), rolled_back_at = null;
    n_ok := n_ok + 1;
  end loop;
  return jsonb_build_object('applied', n_ok, 'skipped', skipped);
end $$;

create or replace function public.rir_reconcile_rollback(p_user uuid, p_run text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare l record; n_ok int := 0; skipped jsonb := '{}'::jsonb; why text; cur smallint; day uuid; mid uuid; wk int;
begin
  if p_user is null or p_run is null then raise exception 'user and run key are required' using errcode = '22023'; end if;
  perform 1 from public.workout_days d where d.user_id = p_user and d.id in (
    select we.workout_day_id from public.workout_exercises we join public.rir_reconcile_log x on x.workout_exercise_id = we.id
     where x.run_key = p_run and x.user_id = p_user) for update;
  for l in select * from public.rir_reconcile_log x where x.run_key = p_run and x.user_id = p_user and x.rolled_back_at is null for update loop
    cur := null; day := null; mid := null; wk := null;
    select we.target_rir, we.workout_day_id, d.mesocycle_id, d.week into cur, day, mid, wk
      from public.workout_exercises we join public.workout_days d on d.id = we.workout_day_id where we.id = l.workout_exercise_id;
    why := case when day is null then 'not found'
      when cur is distinct from l.to_rir then 'target changed since the run'
      when not public.rir_reconcile_day_unstarted(day) or not public.rir_reconcile_week_unstarted(mid, wk) then 'week in progress since the run'
      when exists (select 1 from public.workout_exercises s join public.workout_days sd on sd.id = s.workout_day_id
        where sd.mesocycle_id = mid and sd.week >= wk and sd.superseded_at is null and s.skipped_at is not null) then 'exercise skipped since the run (week protected)'
      else null end;
    if why is not null then skipped := jsonb_set(skipped, array[why], to_jsonb(coalesce((skipped->>why)::int, 0) + 1)); continue; end if;
    update public.workout_exercises set target_rir = l.from_rir where id = l.workout_exercise_id;
    update public.rir_reconcile_log set rolled_back_at = now() where id = l.id;
    n_ok := n_ok + 1;
  end loop;
  return jsonb_build_object('rolled_back', n_ok, 'skipped', skipped);
end $$;

revoke all on function public.rir_reconcile_day_unstarted(uuid) from public, anon, authenticated;
revoke all on function public.rir_reconcile_week_unstarted(uuid, int) from public, anon, authenticated;
revoke all on function public.rir_reconcile_apply(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.rir_reconcile_rollback(uuid, text) from public, anon, authenticated;
grant execute on function public.rir_reconcile_day_unstarted(uuid) to service_role;
grant execute on function public.rir_reconcile_week_unstarted(uuid, int) to service_role;
grant execute on function public.rir_reconcile_apply(uuid, text, jsonb) to service_role;
grant execute on function public.rir_reconcile_rollback(uuid, text) to service_role;
