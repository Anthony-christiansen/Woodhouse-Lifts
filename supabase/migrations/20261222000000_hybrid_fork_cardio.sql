-- v1.31.0 (CNV-01, owner decision 2026-12-20): converting a program to Hybrid Athlete leaves out the cardio exercises
-- the hybrid's own conditioning replaces, unless the person chooses to keep them (p.keep_cardio = true).
--
-- Root cause (Hybrid cleanup 2026-12-20): hybridPlan only plans lifts, but this function copied every workout_exercises
-- row, so the original program's cardio (Sprints, Zone 2 Cardio, Assault Bike …) landed on top of the conditioning block.
--
-- Left out: a cardio exercise on a day from the hybrid's start week that isn't finished or skipped and has nothing logged
-- (no set, entered or finished, and no rating). Copied as always: earlier weeks, finished or skipped days, anything with
-- a set or a rating, and every lift. The original program is never changed. The dry run reports what would be left out
-- (extra_cardio, extra_cardio_names), so the person sees it before choosing.
--
-- One active program (Option A, owner decision 2026-12-21): the new Hybrid program becomes the active one and whichever
-- program was running is paused, whether or not it is the one converted. This was #80's fork fix; #80 no longer
-- redefines this function, so this file is the one definition of it.
--
-- Same function as 20261217000000_activity_sessions otherwise. Rollback: supabase/ops/rollback_20261222000000_hybrid_fork_cardio.sql.

create or replace function public.fork_mesocycle(p jsonb)
returns jsonb language plpgsql set search_path to ''
as $function$
declare
  uid uuid := auth.uid();
  src record; mid uuid; key uuid := nullif(p->>'key', '')::uuid;
  cutoff timestamptz := coalesce(nullif(p->>'cutoff', '')::timestamptz, now());
  dry boolean := coalesce((p->>'dry_run')::boolean, false);
  -- v1.31.0 (CNV-01): cardio rows the hybrid's own conditioning replaces are left out unless the person keeps them
  keep_cardio boolean := coalesce((p->>'keep_cardio')::boolean, false);
  sw int := greatest(coalesce(nullif(p->'hybrid'->>'start_week', '')::int, 1), 1);
  n_drop int; extra jsonb;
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

  -- Extra cardio = a cardio exercise (load type 'cardio': treadmill, bike, sprints …) on a day from the hybrid's start
  -- week that isn't finished or skipped, with nothing logged against it (no set, entered or finished, no rating and no saved measures).
  -- Anything with history is always copied. The source keeps every row either way.
  drop table if exists _fk_drop;
  create temp table _fk_drop on commit drop as
    select we.id, e.name from public.workout_exercises we join public.workout_days d on d.id = we.workout_day_id join public.exercises e on e.id = we.exercise_id
     where d.mesocycle_id = src.id and e.load_type = 'cardio' and d.week >= sw and d.completed_at is null and d.skipped_at is null
       and not exists (select 1 from public.sets s where s.workout_exercise_id = we.id)
       and not exists (select 1 from public.exercise_feedback f where f.workout_exercise_id = we.id)
       -- measures saved for this row (1.26.0 machine measures: an activity session in slot 'we:<row>') count as history too
       and not exists (select 1 from public.activity_sessions a where a.workout_day_id = d.id and a.slot = 'we:' || we.id::text);
  select count(*) into n_drop from _fk_drop;
  select coalesce(jsonb_agg(jsonb_build_object('name', name, 'n', n) order by name), '[]'::jsonb) into extra
    from (select name, count(*)::int n from _fk_drop group by name) g;
  if keep_cardio then delete from _fk_drop; end if;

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
      'sets', n_sets, 'logged_sets', n_logged, 'partial_sets', n_partial, 'exercise_ratings', n_exfb, 'muscle_ratings', n_mfb, 'plan_rows', n_plan,
      'extra_cardio', n_drop, 'extra_cardio_names', extra, 'start_week', sw);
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
    select we.id old_id, gen_random_uuid() new_id from public.workout_exercises we join public.workout_days d on d.id = we.workout_day_id where d.mesocycle_id = src.id
       and we.id not in (select id from _fk_drop);
  insert into public.workout_exercises (id, user_id, workout_day_id, exercise_id, position, target_sets, target_rir, notes, flag, skipped_at, copied_from)
    select m.new_id, uid, md.new_id, we.exercise_id, we.position,
           coalesce((select (x->>'target_sets')::int from jsonb_array_elements(coalesce(p->'plan', '[]'::jsonb)) x where (x->>'source_we')::uuid = we.id limit 1), we.target_sets),
           coalesce((select (x->>'target_rir')::int from jsonb_array_elements(coalesce(p->'plan', '[]'::jsonb)) x where (x->>'source_we')::uuid = we.id limit 1), we.target_rir),
           we.notes, we.flag, we.skipped_at, we.id
      from public.workout_exercises we join _fk_wes m on m.old_id = we.id join _fk_days md on md.old_id = we.workout_day_id;

  insert into public.sets (user_id, workout_exercise_id, set_index, weight, reps, rir, set_type, completed_at, created_at, duration_min, rpe, app_version, copied_from)
    select uid, m.new_id, s.set_index, s.weight, s.reps, s.rir, s.set_type, s.completed_at, s.created_at, s.duration_min, s.rpe, s.app_version, s.id
      from public.sets s join _fk_wes m on m.old_id = s.workout_exercise_id
     where s.completed_at is null or s.completed_at <= cutoff;
  insert into public.exercise_feedback (user_id, workout_exercise_id, workload, joint_pain, created_at, updated_at, copied_from)
    select uid, m.new_id, f.workload, f.joint_pain, f.created_at, f.updated_at, f.id
      from public.exercise_feedback f join _fk_wes m on m.old_id = f.workout_exercise_id;
  insert into public.muscle_feedback (user_id, workout_day_id, muscle_group, pump, soreness, workload, joint_pain, created_at, performance, recovery_at, adjusted, breathing, copied_from)
    select uid, md.new_id, f.muscle_group, f.pump, f.soreness, f.workload, f.joint_pain, f.created_at, f.performance, f.recovery_at, f.adjusted, f.breathing, f.id
      from public.muscle_feedback f join _fk_days md on md.old_id = f.workout_day_id;

  -- v1.23.0: cardio / athletic activity sessions on the copied days, with their segments (same cutoff rule: finished at or
  -- before the cutoff, or not finished). Copies carry copied_from, so history and totals count each session once.
  drop table if exists _fk_acts;
  create temp table _fk_acts on commit drop as
    select a.id old_id, gen_random_uuid() new_id, md.new_id new_day from public.activity_sessions a join _fk_days md on md.old_id = a.workout_day_id
     where a.completed_at is null or a.completed_at <= cutoff;
  insert into public.activity_sessions (id, user_id, client_key, mesocycle_id, workout_day_id, position, slot, category, modality, mode, name, equipment,
      status, performed_on, started_at, completed_at, planned, units, duration_s, distance_m, session_rpe, avg_hr, max_hr, calories, reps, contacts,
      next_day, symptoms, notes, legacy_source, legacy_id, copied_from, created_at, updated_at)
    select x.new_id, uid, gen_random_uuid(), mid, x.new_day, a.position,
      -- 1.31.0: a cardio exercise's machine numbers (1.26.0, slot 'we:<row>') follow the row to its copy, so they show there
      coalesce((select 'we:' || w.new_id::text from _fk_wes w where a.slot = 'we:' || w.old_id::text), a.slot),
      a.category, a.modality, a.mode, a.name, a.equipment,
      a.status, a.performed_on, a.started_at, a.completed_at, a.planned, a.units, a.duration_s, a.distance_m, a.session_rpe, a.avg_hr, a.max_hr, a.calories, a.reps, a.contacts,
      a.next_day, a.symptoms, a.notes, a.legacy_source, a.legacy_id, a.id, a.created_at, a.updated_at
      from public.activity_sessions a join _fk_acts x on x.old_id = a.id;
  insert into public.activity_segments (user_id, session_id, idx, phase, planned, done, duration_s, distance_m, speed_mps, incline_pct, rpm, watts, level,
      calories, stroke_rate, split_s, reps, contacts, height_cm, side, time_s, effort_pct, landing_quality, notes)
    select uid, x.new_id, s.idx, s.phase, s.planned, s.done, s.duration_s, s.distance_m, s.speed_mps, s.incline_pct, s.rpm, s.watts, s.level,
      s.calories, s.stroke_rate, s.split_s, s.reps, s.contacts, s.height_cm, s.side, s.time_s, s.effort_pct, s.landing_quality, s.notes
      from public.activity_segments s join _fk_acts x on x.old_id = s.session_id;

  -- the original keeps everything; it just stops being the running program (switch back any time)
  -- Option A (owner decision 2026-12-21, from #80's audit): pause whichever program was running, not only the source.
  -- The app offers the conversion on paused and planned programs too, and pausing only an active source left two
  -- active. Only the status changes: the paused program's workouts, sets and ratings are untouched.
  update public.mesocycles set status = 'paused' where user_id = uid and status = 'active' and id <> mid;
  return jsonb_build_object('id', mid, 'existing', false, 'cutoff', cutoff, 'days', n_days, 'exercises', n_wes, 'sets', n_sets,
    'logged_sets', n_logged, 'partial_sets', n_partial, 'exercise_ratings', n_exfb, 'muscle_ratings', n_mfb, 'plan_rows', n_plan,
    'extra_cardio_left_out', (select count(*) from _fk_drop));
end $function$;
revoke all on function public.fork_mesocycle(jsonb) from public, anon;
grant execute on function public.fork_mesocycle(jsonb) to authenticated;
