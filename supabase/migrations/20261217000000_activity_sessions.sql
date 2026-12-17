-- v1.23.0 (audit 2026-12-15 PR C: WL-04, WL-07; spec "Hybrid Soccer Conditioning & Athletic Workout System" 2026-12-09):
-- ONE canonical record for cardio and athletic work, so a workout can hold several activities, each with ordered
-- segments (warm-up / work / rest / cool-down, or one row per jump set / sprint rep) and the metrics that actually
-- measure performance for that activity (speed + incline, RPM / watts, split, contacts, heights, times …).
--
-- Additive only. Nothing existing is changed or converted: sets (cardio rows), cardio_sessions and conditioning_logs
-- keep every record and stay readable; new forms will write here instead (later PRs), and reports read both with each
-- activity counted once. Rollback: supabase/ops/rollback_20261217000000_activity_sessions.sql.
--
-- Canonical units: seconds, metres, metres per second. The app converts to mph / km/h, miles / km, min:sec.
-- Completion is explicit (status = 'done'), never "a row exists" (the WL-01 lesson).

create table if not exists public.activity_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  client_key uuid not null,                      -- made on the phone; the same save replayed offline never duplicates
  mesocycle_id uuid,                             -- null = a stand-alone session (the Cardio page)
  workout_day_id uuid,                           -- the meso workout it belongs to, if any
  position smallint not null default 0 check (position between 0 and 99),   -- order within the workout
  slot text check (slot is null or length(slot) <= 40),                      -- the prescription it fills (e.g. 'aerobic', 'accel'), if any
  category text not null check (category in ('cardio', 'athletic')),       -- athletic = jumps / sprints / agility: never counted as steady cardio
  modality text not null check (modality ~ '^[a-z0-9_]{2,40}$'),        -- catalog key ('treadmill', 'assault_bike', 'pogo_jumps' …) or 'custom'
  mode text not null default 'steady' check (mode in ('steady', 'intervals', 'tempo', 'easy', 'custom', 'drill')),
  name text check (name is null or length(name) <= 80),                    -- shown name (custom / renamed)
  equipment text check (equipment is null or length(equipment) <= 60),     -- e.g. a specific bike model, so comparisons match like with like
  status text not null default 'planned' check (status in ('planned', 'done', 'skipped')),
  performed_on date,
  started_at timestamptz,
  completed_at timestamptz,
  planned jsonb not null default '{}'::jsonb,   -- the targets as prescribed (kept apart from what was done)
  units text not null default 'imperial' check (units in ('imperial', 'metric')),   -- what the person saw and typed in
  duration_s int check (duration_s is null or duration_s between 1 and 86400),
  distance_m numeric(9,1) check (distance_m is null or (distance_m > 0 and distance_m <= 200000)),
  session_rpe smallint check (session_rpe is null or session_rpe between 0 and 10),
  avg_hr smallint check (avg_hr is null or avg_hr between 30 and 230),
  max_hr smallint check (max_hr is null or max_hr between 30 and 240),
  calories smallint check (calories is null or calories between 0 and 5000),
  reps smallint check (reps is null or reps between 0 and 1000),
  contacts smallint check (contacts is null or contacts between 0 and 2000),   -- jump/landing ground contacts (exposure, not power)
  next_day smallint check (next_day is null or next_day between 0 and 2),       -- 0 fine · 1 sore/stiff · 2 worse (back, leg symptoms)
  symptoms text check (symptoms is null or length(symptoms) <= 300),
  notes text check (notes is null or length(notes) <= 500),
  legacy_source text check (legacy_source is null or legacy_source in ('sets', 'cardio_sessions', 'conditioning_logs')),
  legacy_id uuid,                                -- if ever converted from an old record: where it came from (never counted twice)
  copied_from uuid,                              -- a fork's copy points at the original (counted once)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, client_key),
  unique (id, user_id),
  check (status <> 'done' or completed_at is not null),
  check ((mesocycle_id is null) = (workout_day_id is null)),
  foreign key (mesocycle_id, user_id) references public.mesocycles (id, user_id) on delete cascade,
  foreign key (workout_day_id, user_id) references public.workout_days (id, user_id) on delete cascade
);
create unique index if not exists activity_sessions_legacy on public.activity_sessions (user_id, legacy_source, legacy_id) where legacy_id is not null;
create index if not exists activity_sessions_user_day on public.activity_sessions (user_id, performed_on desc);
create index if not exists activity_sessions_wday on public.activity_sessions (workout_day_id) where workout_day_id is not null;
create index if not exists activity_sessions_meso on public.activity_sessions (mesocycle_id) where mesocycle_id is not null;
create index if not exists activity_sessions_compare on public.activity_sessions (user_id, modality, mode, completed_at desc) where status = 'done' and copied_from is null;

create table if not exists public.activity_segments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  session_id uuid not null,
  idx smallint not null check (idx between 0 and 299),                        -- order within the session
  phase text not null default 'work' check (phase in ('warmup', 'work', 'rest', 'cooldown')),
  planned jsonb not null default '{}'::jsonb,   -- this segment's targets (an individual interval override lives here)
  done boolean not null default false,
  duration_s int check (duration_s is null or duration_s between 1 and 86400),
  distance_m numeric(9,1) check (distance_m is null or (distance_m > 0 and distance_m <= 200000)),
  speed_mps numeric(5,2) check (speed_mps is null or (speed_mps > 0 and speed_mps <= 15)),      -- treadmill belt / run speed
  incline_pct numeric(4,1) check (incline_pct is null or incline_pct between -10 and 40),
  rpm smallint check (rpm is null or rpm between 10 and 250),                                   -- cadence: not power
  watts smallint check (watts is null or watts between 0 and 3000),
  level numeric(4,1) check (level is null or level between 0 and 50),                          -- resistance / machine level
  calories smallint check (calories is null or calories between 0 and 2000),
  stroke_rate smallint check (stroke_rate is null or stroke_rate between 5 and 80),
  split_s numeric(5,1) check (split_s is null or split_s between 30 and 600),                   -- rower/ski 500 m split
  reps smallint check (reps is null or reps between 0 and 500),
  contacts smallint check (contacts is null or contacts between 0 and 1000),
  height_cm numeric(5,1) check (height_cm is null or height_cm between 0 and 200),              -- box / drop / jump height
  side text check (side is null or side in ('left', 'right', 'both')),
  time_s numeric(6,2) check (time_s is null or time_s between 0.5 and 3600),                    -- sprint / shuttle time
  effort_pct smallint check (effort_pct is null or effort_pct between 30 and 100),
  landing_quality smallint check (landing_quality is null or landing_quality between 0 and 2),  -- 0 poor · 1 ok · 2 good
  notes text check (notes is null or length(notes) <= 300),
  unique (session_id, idx),
  foreign key (session_id, user_id) references public.activity_sessions (id, user_id) on delete cascade
);

alter table public.activity_sessions enable row level security;
alter table public.activity_segments enable row level security;
drop policy if exists "own rows" on public.activity_sessions;
create policy "own rows" on public.activity_sessions for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "own rows" on public.activity_segments;
create policy "own rows" on public.activity_segments for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.activity_sessions, public.activity_segments to authenticated;

-- ---------- save one session with its segments, all or nothing, safe to replay ----------
-- p = { client_key, session: {…columns…}, segments: [{…}, …] }. Same client_key → the same session is updated, and its
-- segments are replaced by the ones sent (so an offline replay, or an edit, never duplicates). Owner only; a meso/day
-- must be the caller's (the composite foreign keys refuse anyone else's). Returns { id, created }.
create or replace function public.save_activity_session(p jsonb)
returns jsonb language plpgsql set search_path to ''
as $function$
declare uid uuid := auth.uid(); ck uuid := nullif(p->>'client_key', '')::uuid; s jsonb := coalesce(p->'session', '{}'::jsonb);
  sid uuid; created boolean := false; n int;
begin
  if uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if ck is null then raise exception 'client_key is required' using errcode = '22023'; end if;
  if jsonb_typeof(coalesce(p->'segments', '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p->'segments', '[]'::jsonb)) > 300 then
    raise exception 'segments must be a list of at most 300' using errcode = '22023'; end if;
  select id into sid from public.activity_sessions where user_id = uid and client_key = ck for update;
  if sid is null then
    insert into public.activity_sessions (user_id, client_key, mesocycle_id, workout_day_id, category, modality)
      values (uid, ck, nullif(s->>'mesocycle_id', '')::uuid, nullif(s->>'workout_day_id', '')::uuid, s->>'category', s->>'modality')
      returning id into sid;
    created := true;
  end if;
  update public.activity_sessions a set
    mesocycle_id = nullif(s->>'mesocycle_id', '')::uuid, workout_day_id = nullif(s->>'workout_day_id', '')::uuid,
    position = coalesce((s->>'position')::smallint, 0), slot = s->>'slot', category = s->>'category', modality = s->>'modality',
    mode = coalesce(s->>'mode', 'steady'), name = s->>'name', equipment = s->>'equipment', status = coalesce(s->>'status', 'planned'),
    performed_on = (s->>'performed_on')::date, started_at = (s->>'started_at')::timestamptz, completed_at = (s->>'completed_at')::timestamptz,
    planned = coalesce(s->'planned', '{}'::jsonb), units = coalesce(s->>'units', 'imperial'),
    duration_s = (s->>'duration_s')::int, distance_m = (s->>'distance_m')::numeric, session_rpe = (s->>'session_rpe')::smallint,
    avg_hr = (s->>'avg_hr')::smallint, max_hr = (s->>'max_hr')::smallint, calories = (s->>'calories')::smallint,
    reps = (s->>'reps')::smallint, contacts = (s->>'contacts')::smallint, next_day = (s->>'next_day')::smallint,
    symptoms = s->>'symptoms', notes = s->>'notes', updated_at = now()
   where a.id = sid;
  delete from public.activity_segments where session_id = sid;
  insert into public.activity_segments (user_id, session_id, idx, phase, planned, done, duration_s, distance_m, speed_mps, incline_pct, rpm, watts, level,
      calories, stroke_rate, split_s, reps, contacts, height_cm, side, time_s, effort_pct, landing_quality, notes)
    select uid, sid, (x->>'idx')::smallint, coalesce(x->>'phase', 'work'), coalesce(x->'planned', '{}'::jsonb), coalesce((x->>'done')::boolean, false),
      (x->>'duration_s')::int, (x->>'distance_m')::numeric, (x->>'speed_mps')::numeric, (x->>'incline_pct')::numeric, (x->>'rpm')::smallint,
      (x->>'watts')::smallint, (x->>'level')::numeric, (x->>'calories')::smallint, (x->>'stroke_rate')::smallint, (x->>'split_s')::numeric,
      (x->>'reps')::smallint, (x->>'contacts')::smallint, (x->>'height_cm')::numeric, x->>'side', (x->>'time_s')::numeric,
      (x->>'effort_pct')::smallint, (x->>'landing_quality')::smallint, x->>'notes'
      from jsonb_array_elements(coalesce(p->'segments', '[]'::jsonb)) x;
  get diagnostics n = row_count;
  return jsonb_build_object('id', sid, 'created', created, 'segments', n);
end $function$;
revoke all on function public.save_activity_session(jsonb) from public, anon;
grant execute on function public.save_activity_session(jsonb) to authenticated;

-- ---------- forks copy activity sessions too (same function as 20261209000000_hybrid_fork, one more block) ----------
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
    select x.new_id, uid, gen_random_uuid(), mid, x.new_day, a.position, a.slot, a.category, a.modality, a.mode, a.name, a.equipment,
      a.status, a.performed_on, a.started_at, a.completed_at, a.planned, a.units, a.duration_s, a.distance_m, a.session_rpe, a.avg_hr, a.max_hr, a.calories, a.reps, a.contacts,
      a.next_day, a.symptoms, a.notes, a.legacy_source, a.legacy_id, a.id, a.created_at, a.updated_at
      from public.activity_sessions a join _fk_acts x on x.old_id = a.id;
  insert into public.activity_segments (user_id, session_id, idx, phase, planned, done, duration_s, distance_m, speed_mps, incline_pct, rpm, watts, level,
      calories, stroke_rate, split_s, reps, contacts, height_cm, side, time_s, effort_pct, landing_quality, notes)
    select uid, x.new_id, s.idx, s.phase, s.planned, s.done, s.duration_s, s.distance_m, s.speed_mps, s.incline_pct, s.rpm, s.watts, s.level,
      s.calories, s.stroke_rate, s.split_s, s.reps, s.contacts, s.height_cm, s.side, s.time_s, s.effort_pct, s.landing_quality, s.notes
      from public.activity_segments s join _fk_acts x on x.old_id = s.session_id;

  -- the original keeps everything; it just stops being the running program (switch back any time)
  if src.status = 'active' then update public.mesocycles set status = 'paused' where id = src.id; end if;
  return jsonb_build_object('id', mid, 'existing', false, 'cutoff', cutoff, 'days', n_days, 'exercises', n_wes, 'sets', n_sets,
    'logged_sets', n_logged, 'partial_sets', n_partial, 'exercise_ratings', n_exfb, 'muscle_ratings', n_mfb, 'plan_rows', n_plan);
end $function$;
revoke all on function public.fork_mesocycle(jsonb) from public, anon;
grant execute on function public.fork_mesocycle(jsonb) to authenticated;

-- ---------- snapshots (and the weekly Drive backups) include the two new tables ----------
create or replace function backup.take_snapshot(keep interval default interval '35 days')
returns int language plpgsql security definer set search_path = '' as $$
declare
  t text; ts timestamptz := now(); n int := 0;
  tables text[] := array['profiles','exercises','templates','mesocycles','workout_days','workout_exercises','sets','muscle_feedback','exercise_feedback','exercise_prefs','cardio_sessions','app_feedback','conditioning_logs','activity_sessions','activity_segments'];
begin
  foreach t in array tables loop
    execute format('insert into backup.snapshot (taken_at, tbl, row_count, data)
                    select $1, %L, count(*), coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x', t, t) using ts;
    n := n + 1;
  end loop;
  delete from backup.snapshot where taken_at < now() - keep;
  return n;
end $$;
revoke all on function backup.take_snapshot(interval) from public, anon, authenticated;
