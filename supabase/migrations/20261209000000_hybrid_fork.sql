-- v1.22.0 (owner brief 2026-12-09, "Hybrid Soccer Mesocycle Fork"): fork a running mesocycle into a hybrid copy.
-- Additive only: new nullable columns, one new table, new functions, one widened status check. Nothing is dropped,
-- no existing row is rewritten. Rollback: supabase/ops/rollback_20261209000000_hybrid_fork.sql.
--
-- Data model
--  * mesocycles.forked_from / fork_cutoff / fork_key / variant / hybrid  — lineage + per-meso hybrid settings.
--    variant = 'hybrid_soccer' marks a fork (lineage); the behaviour comes from goal = 'hybrid' (any meso with that goal).
--  * status 'paused' — a program you switched away from. It keeps its position and can be switched back to.
--  * copied_from on workout_days / workout_exercises / sets / exercise_feedback / muscle_feedback — a copy made by the
--    fork points at the row it came from. A copy is the SAME physical workout, so lifetime history, PRs, the dashboard
--    and strength trends skip rows with copied_from set (they count the original once). Inside the hybrid meso the
--    copies are ordinary rows, so its own progression ("last week", ratings, volume) reads them normally.
--  * conditioning_logs — hybrid conditioning (easy aerobic, walk-jog, accelerations, jumps) with minutes, distance,
--    reps, intensity, jump contacts, session RPE and next-day symptoms, kept apart from lifting sets.

-- Hybrid Soccer is a training goal (mode) like strength / athletic: it drives the starting volume, RIR, feedback
-- (sets never rise automatically) and the conditioning card — for a meso built by hand or forked from another.
alter table public.mesocycles drop constraint if exists mesocycles_goal_check;
alter table public.mesocycles add constraint mesocycles_goal_check check (goal in ('hypertrophy', 'strength', 'athletic', 'hybrid'));
alter table public.templates drop constraint if exists templates_goal_check;
alter table public.templates add constraint templates_goal_check check (goal in ('hypertrophy', 'strength', 'athletic', 'hybrid'));

alter table public.mesocycles
  add column if not exists forked_from uuid references public.mesocycles(id) on delete set null,
  add column if not exists fork_cutoff timestamptz,
  add column if not exists fork_key uuid,
  add column if not exists variant text check (variant is null or variant in ('hybrid_soccer')),
  add column if not exists hybrid jsonb;
comment on column public.mesocycles.variant is 'null = not a fork. hybrid_soccer = made by fork_mesocycle from another meso (lineage). Behaviour comes from goal = hybrid.';
comment on column public.mesocycles.hybrid is 'hybrid settings: start_week (first week with hybrid prescriptions), phase_offset, impact_cleared (owner-confirmed clinician/PT clearance; the app never grants clearance), volume_mode.';

alter table public.mesocycles drop constraint if exists mesocycles_status_check;
alter table public.mesocycles add constraint mesocycles_status_check
  check (status = any (array['planned', 'active', 'completed', 'abandoned', 'paused']));

create unique index if not exists mesocycles_fork_key on public.mesocycles (user_id, fork_key) where fork_key is not null;
-- one live hybrid per source: a second fork request returns the first instead of making another
create unique index if not exists mesocycles_one_fork on public.mesocycles (forked_from, variant)
  where forked_from is not null and status <> 'abandoned';

alter table public.workout_days add column if not exists copied_from uuid;
alter table public.workout_exercises add column if not exists copied_from uuid;
alter table public.sets add column if not exists copied_from uuid;
alter table public.exercise_feedback add column if not exists copied_from uuid;
alter table public.muscle_feedback add column if not exists copied_from uuid;
create index if not exists sets_copied_from on public.sets (copied_from) where copied_from is not null;
create index if not exists workout_days_copied_from on public.workout_days (copied_from) where copied_from is not null;

create table if not exists public.conditioning_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  mesocycle_id uuid not null,
  workout_day_id uuid not null,
  kind text not null check (kind in ('warmup', 'aerobic', 'walk_jog', 'accel', 'plyo')),
  activity text check (activity is null or length(activity) <= 60),
  minutes numeric check (minutes is null or (minutes > 0 and minutes <= 300)),
  distance_m numeric check (distance_m is null or (distance_m > 0 and distance_m <= 50000)),
  reps int check (reps is null or (reps > 0 and reps <= 60)),
  intensity_pct int check (intensity_pct is null or (intensity_pct between 30 and 100)),
  contacts int check (contacts is null or (contacts > 0 and contacts <= 400)),
  session_rpe int2 check (session_rpe is null or (session_rpe between 0 and 10)),
  next_day int2 check (next_day is null or (next_day between 0 and 2)),   -- 0 fine · 1 a bit sore/stiff · 2 worse (back, leg symptoms)
  poor_sleep boolean not null default false,
  notes text check (notes is null or length(notes) <= 500),
  performed_on date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workout_day_id, kind),
  foreign key (mesocycle_id, user_id) references public.mesocycles(id, user_id) on delete cascade,
  foreign key (workout_day_id, user_id) references public.workout_days(id, user_id) on delete cascade
);
alter table public.conditioning_logs enable row level security;
drop policy if exists "own rows" on public.conditioning_logs;
create policy "own rows" on public.conditioning_logs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create index if not exists conditioning_logs_meso on public.conditioning_logs (mesocycle_id);
create index if not exists conditioning_logs_user on public.conditioning_logs (user_id);
grant select, insert, update, delete on public.conditioning_logs to authenticated;

-- ---------- history functions skip copies (same physical workout, counted once) ----------
create or replace function public.lift_sessions(p_exercise_id uuid default null::uuid)
 returns table(exercise_id uuid, name text, muscle_group text, session_id uuid, done_at timestamp with time zone, best_e1rm numeric, top_weight numeric, top_reps integer, n_sets integer)
 language sql stable set search_path to ''
as $function$
  with bw as (select coalesce((select p.bodyweight from public.profiles p where p.id = auth.uid()), 0) as bw),
  s as (
    select we.exercise_id, e.name, e.muscle_group, we.id as sid, st.completed_at, st.weight, st.reps,
      case e.load_type
        when 'bodyweight' then (select bw from bw) + coalesce(st.weight, 0)
        when 'assisted' then greatest(0, (select bw from bw) - coalesce(st.weight, 0))
        else coalesce(st.weight, 0) end as load,
      st.reps + coalesce(st.rir, we.target_rir, 0) as rr
    from public.sets st
    join public.workout_exercises we on we.id = st.workout_exercise_id
    join public.exercises e on e.id = we.exercise_id
    where st.user_id = auth.uid() and st.completed_at is not null and st.reps is not null and st.duration_min is null
      and st.copied_from is null   -- v1.22.0: a fork's copy is the same workout as its original
      and e.load_type <> 'cardio' and coalesce(st.set_type, 'straight') not in ('myorep', 'warmup')
      and coalesce(we.target_rir, 0) < 4
      and (p_exercise_id is null or we.exercise_id = p_exercise_id)),
  v as (select s.*, case when s.load > 0 then s.load * (1 + s.rr / 30.0) else s.rr::numeric end as e1 from s)
  select distinct on (v.sid) v.exercise_id, v.name, v.muscle_group, v.sid,
    max(v.completed_at) over (partition by v.sid), round(max(v.e1) over (partition by v.sid), 2),
    v.weight, v.reps, (count(*) over (partition by v.sid))::int
  from v order by v.sid, v.e1 desc;
$function$;

create or replace function public.dashboard_stats(p_tz text default 'UTC'::text)
 returns jsonb language plpgsql stable set search_path to ''
as $function$
declare
  tz text := case when exists (select 1 from pg_catalog.pg_timezone_names where name = p_tz) then p_tz else 'UTC' end;
  result jsonb;
begin
  with lift as (
    select st.completed_at
    from public.sets st
    join public.workout_exercises we on we.id = st.workout_exercise_id
    join public.exercises e on e.id = we.exercise_id
    where st.user_id = auth.uid() and st.completed_at is not null and st.duration_min is null
      and st.copied_from is null
      and e.load_type <> 'cardio' and coalesce(st.set_type, 'straight') <> 'warmup'),
  weeks as (
    select (date_trunc('week', completed_at at time zone tz))::date as wk, count(*) as n
    from lift where completed_at > now() - interval '10 weeks' group by 1),
  ls as (select * from public.lift_sessions()),
  ranked as (
    select ls.*, row_number() over (partition by ls.exercise_id order by ls.done_at desc, ls.session_id) as rn_desc
    from ls),
  last as (select * from ranked where rn_desc = 1),
  prev_best as (
    select r.exercise_id, max(r.best_e1rm) as best from ranked r where r.rn_desc > 1 group by r.exercise_id),
  base as (
    select distinct on (ls.exercise_id) ls.exercise_id, ls.session_id, ls.best_e1rm
    from ls where ls.done_at > now() - interval '56 days' order by ls.exercise_id, ls.done_at, ls.session_id),
  prs as (
    select l.name, round((l.best_e1rm - p.best) / p.best * 100, 1) as pct, l.done_at
    from last l join prev_best p using (exercise_id)
    where l.done_at > now() - interval '14 days' and p.best > 0 and l.best_e1rm > p.best),
  movers as (
    select l.name, round((l.best_e1rm - b.best_e1rm) / b.best_e1rm * 100, 1) as pct
    from last l join base b using (exercise_id)
    where b.session_id <> l.session_id and b.best_e1rm > 0)
  select jsonb_build_object(
    'tz', tz,
    'weeks', coalesce((select jsonb_object_agg(wk::text, n) from weeks), '{}'::jsonb),
    'workouts', (select count(*) from public.workout_days d where d.user_id = auth.uid() and d.completed_at is not null and d.skipped_at is null and d.copied_from is null),
    'training_days', (select count(distinct (completed_at at time zone tz)::date) from lift),
    'sets', (select count(*) from lift),
    'prs', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'pct', pct, 'date', done_at) order by pct desc) from prs), '[]'::jsonb),
    'movers', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'pct', pct) order by pct desc) from movers), '[]'::jsonb))
  into result;
  return result;
end $function$;

-- ---------- fork ----------
-- p = { source, key, name?, cutoff?, dry_run?, hybrid:{...}, plan:[{ source_we, target_sets, target_rir }] }
-- * owner only (RLS + explicit auth.uid() check); the source row is locked so the copy is one consistent snapshot
-- * idempotent: the same key — or a second request for the same source — returns the existing fork, never a duplicate
-- * copies every day, exercise (same exercise ids, same order), set, rating and recovery answer of the source,
--   but only sets completed at or before the cutoff (unfinished entered rows are copied as they are)
-- * the plan may change only days that are NOT started, finished, skipped or hidden — anything else is refused, so
--   past prescriptions and a workout already in progress are never changed; every lift keeps at least one set,
--   hybrid RIR is never below 2, and set counts never go up (no recursive or upward changes)
-- * dry_run: the same checks and counts, nothing written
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

  -- the original keeps everything; it just stops being the running program (switch back any time)
  if src.status = 'active' then update public.mesocycles set status = 'paused' where id = src.id; end if;
  return jsonb_build_object('id', mid, 'existing', false, 'cutoff', cutoff, 'days', n_days, 'exercises', n_wes, 'sets', n_sets,
    'logged_sets', n_logged, 'partial_sets', n_partial, 'exercise_ratings', n_exfb, 'muscle_ratings', n_mfb, 'plan_rows', n_plan);
end $function$;
revoke all on function public.fork_mesocycle(jsonb) from public, anon;
grant execute on function public.fork_mesocycle(jsonb) to authenticated;

-- ---------- switch the running program ----------
-- The chosen meso becomes active; whatever else of yours was active is paused (kept exactly as it is).
create or replace function public.switch_mesocycle(p_to uuid)
returns jsonb language plpgsql set search_path to ''
as $function$
declare uid uuid := auth.uid(); t record; n int;
begin
  if uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  select * into t from public.mesocycles where id = p_to and user_id = uid for update;
  if not found then raise exception 'Mesocycle not found' using errcode = 'P0002'; end if;
  if t.status not in ('active', 'paused', 'planned') then raise exception 'Only a paused or planned program can be switched to' using errcode = '22023'; end if;
  update public.mesocycles set status = 'paused' where user_id = uid and status = 'active' and id <> p_to;
  get diagnostics n = row_count;
  update public.mesocycles set status = 'active' where id = p_to;
  return jsonb_build_object('active', p_to, 'paused', n);
end $function$;
revoke all on function public.switch_mesocycle(uuid) from public, anon;
grant execute on function public.switch_mesocycle(uuid) to authenticated;

-- Snapshots (and so the weekly Drive backups) include the new conditioning_logs table. Same function, one more table.
create or replace function backup.take_snapshot(keep interval default interval '35 days')
returns int language plpgsql security definer set search_path = '' as $$
declare
  t text; ts timestamptz := now(); n int := 0;
  tables text[] := array['profiles','exercises','templates','mesocycles','workout_days','workout_exercises','sets','muscle_feedback','exercise_feedback','exercise_prefs','cardio_sessions','app_feedback','conditioning_logs'];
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
