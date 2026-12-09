-- v1.22.4 (owner request 2026-12-09): bike cadence (RPM) next to RPE. RPE is how hard it felt; RPM is a number the bike
-- shows, so bike cardio gets an objective intensity too. Optional everywhere; nothing existing changes.
-- Additive only: one nullable column on three tables, and fork_mesocycle copies it. Rollback:
-- supabase/ops/rollback_20261210000000_cardio_rpm.sql.
alter table public.sets add column if not exists rpm smallint;
alter table public.sets drop constraint if exists sets_rpm_check;
alter table public.sets add constraint sets_rpm_check check (rpm is null or rpm between 20 and 250);
alter table public.conditioning_logs add column if not exists rpm smallint;
alter table public.conditioning_logs drop constraint if exists conditioning_logs_rpm_check;
alter table public.conditioning_logs add constraint conditioning_logs_rpm_check check (rpm is null or rpm between 20 and 250);
alter table public.cardio_sessions add column if not exists rpm smallint;
alter table public.cardio_sessions drop constraint if exists cardio_sessions_rpm_check;
alter table public.cardio_sessions add constraint cardio_sessions_rpm_check check (rpm is null or rpm between 20 and 250);
comment on column public.sets.rpm is 'bike cadence for a cardio bout (revolutions per minute), optional';

-- a fork copies the cadence with the rest of each set (same function as 20261209000000_hybrid_fork, one more column)
create or replace function public.fork_mesocycle(p jsonb)
returns jsonb language plpgsql set search_path to ''
as $function$
declare
  uid uuid := auth.uid();
  src record; mid uuid; key uuid := nullif(p->>'key', '')::uuid;
  cutoff timestamptz := coalesce(nullif(p->>'cutoff', '')::timestamptz, now());
  dry boolean := coalesce((p->>'dry_run')::boolean, false);
  n_days int; n_wes int; n_sets int; n_logged int; n_partial int; n_exfb int; n_mfb int; n_plan int; n_bad int;
  existing uuid;
begin
  if uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  select * into src from public.mesocycles where id = nullif(p->>'source', '')::uuid and user_id = uid for update;
  if not found then raise exception 'Mesocycle not found' using errcode = 'P0002'; end if;
  if src.variant is not null or src.goal = 'hybrid' then raise exception 'This meso is already a hybrid — fork the original instead' using errcode = '22023'; end if;
  if src.status not in ('active', 'paused', 'planned') then raise exception 'Only a current program can be forked' using errcode = '22023'; end if;
  if cutoff > now() + interval '5 minutes' then raise exception 'The cutoff can''t be in the future' using errcode = '22023'; end if;

  select id into existing from public.mesocycles
   where user_id = uid and ((key is not null and fork_key = key) or (forked_from = src.id and variant = 'hybrid_soccer' and status <> 'abandoned'))
   limit 1;
  if existing is not null then return jsonb_build_object('id', existing, 'existing', true); end if;

  -- the plan: every row must be an unstarted future lift of this source, ≥ 1 set, never more than the source, RIR ≥ 2
  with pl as (select (x->>'source_we')::uuid swe, (x->>'target_sets')::int ts, (x->>'target_rir')::int tr from jsonb_array_elements(coalesce(p->'plan', '[]'::jsonb)) x)
  select count(*), count(*) filter (where we.id is null or d.started_at is not null or d.completed_at is not null or d.skipped_at is not null
           or d.superseded_at is not null or e.load_type = 'cardio' or pl.ts is null or pl.ts < 1 or pl.ts > coalesce(we.target_sets, 0)
           or pl.tr is null or pl.tr < 2 or pl.tr > 10)
    into n_plan, n_bad
    from pl left join public.workout_exercises we on we.id = pl.swe
    left join public.workout_days d on d.id = we.workout_day_id and d.mesocycle_id = src.id
    left join public.exercises e on e.id = we.exercise_id;
  if n_bad > 0 then raise exception 'The plan may only lower sets (min 1, RIR 2+) on unstarted lifting days of this meso — nothing was changed' using errcode = '22023'; end if;

  select count(*) into n_days from public.workout_days where mesocycle_id = src.id;
  select count(*) into n_wes from public.workout_exercises we join public.workout_days d on d.id = we.workout_day_id where d.mesocycle_id = src.id;
  select count(*), count(*) filter (where s.completed_at is not null), count(*) filter (where s.completed_at is null)
    into n_sets, n_logged, n_partial
    from public.sets s join public.workout_exercises we on we.id = s.workout_exercise_id join public.workout_days d on d.id = we.workout_day_id
   where d.mesocycle_id = src.id and (s.completed_at is null or s.completed_at <= cutoff);
  select count(*) into n_exfb from public.exercise_feedback f join public.workout_exercises we on we.id = f.workout_exercise_id join public.workout_days d on d.id = we.workout_day_id where d.mesocycle_id = src.id;
  select count(*) into n_mfb from public.muscle_feedback f join public.workout_days d on d.id = f.workout_day_id where d.mesocycle_id = src.id;
  if dry then
    return jsonb_build_object('dry_run', true, 'source', src.id, 'cutoff', cutoff, 'days', n_days, 'exercises', n_wes,
      'sets', n_sets, 'logged_sets', n_logged, 'partial_sets', n_partial, 'exercise_ratings', n_exfb, 'muscle_ratings', n_mfb, 'plan_rows', n_plan);
  end if;

  insert into public.mesocycles (user_id, name, weeks, days_per_week, start_date, status, source, notes, focus, priorities, started_on,
      goal, carry_meso_id, carry_week, light_week_undo, forked_from, fork_cutoff, fork_key, variant, hybrid)
  values (uid, coalesce(nullif(trim(p->>'name'), ''), src.name || ' — Hybrid Soccer'), src.weeks, src.days_per_week, src.start_date, 'active',
      src.source, src.notes, src.focus, src.priorities, src.started_on, 'hybrid', src.carry_meso_id, src.carry_week, src.light_week_undo,
      src.id, cutoff, key, 'hybrid_soccer', coalesce(p->'hybrid', '{}'::jsonb))
  returning id into mid;

  drop table if exists _fk_days; drop table if exists _fk_wes;
  create temp table _fk_days on commit drop as
    select d.id old_id, gen_random_uuid() new_id from public.workout_days d where d.mesocycle_id = src.id;
  insert into public.workout_days (id, user_id, mesocycle_id, week, day_index, label, scheduled_date, started_at, completed_at, bodyweight, notes, skipped_at, superseded_at, copied_from)
    select m.new_id, uid, mid, d.week, d.day_index, d.label, d.scheduled_date, d.started_at, d.completed_at, d.bodyweight, d.notes, d.skipped_at, d.superseded_at, d.id
      from public.workout_days d join _fk_days m on m.old_id = d.id;

  create temp table _fk_wes on commit drop as
    select we.id old_id, gen_random_uuid() new_id from public.workout_exercises we join public.workout_days d on d.id = we.workout_day_id where d.mesocycle_id = src.id;
  insert into public.workout_exercises (id, user_id, workout_day_id, exercise_id, position, target_sets, target_rir, notes, flag, skipped_at, copied_from)
    select m.new_id, uid, md.new_id, we.exercise_id, we.position,
           coalesce((select (x->>'target_sets')::int from jsonb_array_elements(coalesce(p->'plan', '[]'::jsonb)) x where (x->>'source_we')::uuid = we.id limit 1), we.target_sets),
           coalesce((select (x->>'target_rir')::int from jsonb_array_elements(coalesce(p->'plan', '[]'::jsonb)) x where (x->>'source_we')::uuid = we.id limit 1), we.target_rir),
           we.notes, we.flag, we.skipped_at, we.id
      from public.workout_exercises we join _fk_wes m on m.old_id = we.id join _fk_days md on md.old_id = we.workout_day_id;

  insert into public.sets (user_id, workout_exercise_id, set_index, weight, reps, rir, set_type, completed_at, created_at, duration_min, rpe, rpm, app_version, copied_from)
    select uid, m.new_id, s.set_index, s.weight, s.reps, s.rir, s.set_type, s.completed_at, s.created_at, s.duration_min, s.rpe, s.rpm, s.app_version, s.id
      from public.sets s join _fk_wes m on m.old_id = s.workout_exercise_id
     where s.completed_at is null or s.completed_at <= cutoff;
  insert into public.exercise_feedback (user_id, workout_exercise_id, workload, joint_pain, created_at, updated_at, copied_from)
    select uid, m.new_id, f.workload, f.joint_pain, f.created_at, f.updated_at, f.id
      from public.exercise_feedback f join _fk_wes m on m.old_id = f.workout_exercise_id;
  insert into public.muscle_feedback (user_id, workout_day_id, muscle_group, pump, soreness, workload, joint_pain, created_at, performance, recovery_at, adjusted, breathing, copied_from)
    select uid, md.new_id, f.muscle_group, f.pump, f.soreness, f.workload, f.joint_pain, f.created_at, f.performance, f.recovery_at, f.adjusted, f.breathing, f.id
      from public.muscle_feedback f join _fk_days md on md.old_id = f.workout_day_id;

  -- the original keeps everything; it just stops being the running program (switch back any time)
  if src.status = 'active' then update public.mesocycles set status = 'paused' where id = src.id; end if;
  return jsonb_build_object('id', mid, 'existing', false, 'cutoff', cutoff, 'days', n_days, 'exercises', n_wes, 'sets', n_sets,
    'logged_sets', n_logged, 'partial_sets', n_partial, 'exercise_ratings', n_exfb, 'muscle_ratings', n_mfb, 'plan_rows', n_plan);
end $function$;
revoke all on function public.fork_mesocycle(jsonb) from public, anon;
grant execute on function public.fork_mesocycle(jsonb) to authenticated;
