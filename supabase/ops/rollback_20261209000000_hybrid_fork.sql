-- Rollback for 20261209000000_hybrid_fork.sql (v1.22.0). Roll the app back to release/v1.21.20 FIRST.
-- Before this: if a hybrid fork exists and you want to keep using the original, switch back to it in the app
-- (or: update public.mesocycles set status = 'active' where id = '<original id>'), then decide about the hybrid:
--   keep it  → it stays as an ordinary meso after rollback, but its copied history would then count twice in totals;
--   remove   → delete from public.mesocycles where variant = 'hybrid_soccer' and id = '<hybrid id>';  (cascades to its copies)
-- A paused meso must not be left 'paused' (the old check doesn't allow it): set it to 'active' or 'completed' first.
begin;
update public.mesocycles set status = 'completed' where status = 'paused';
drop function if exists public.fork_mesocycle(jsonb);
drop function if exists public.switch_mesocycle(uuid);
-- snapshots go back to the previous table list first
create or replace function backup.take_snapshot(keep interval default interval '35 days')
returns int language plpgsql security definer set search_path = '' as $$
declare
  t text; ts timestamptz := now(); n int := 0;
  tables text[] := array['profiles','exercises','templates','mesocycles','workout_days','workout_exercises','sets','muscle_feedback','exercise_feedback','exercise_prefs','cardio_sessions','app_feedback'];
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
drop table if exists public.conditioning_logs;
-- restore the history functions without the copied_from filter (definitions from 20261121* / live 1.21.20)
create or replace function public.lift_sessions(p_exercise_id uuid default null::uuid)
 returns table(exercise_id uuid, name text, muscle_group text, session_id uuid, done_at timestamp with time zone, best_e1rm numeric, top_weight numeric, top_reps integer, n_sets integer)
 language sql stable set search_path to ''
as $function$
  with bw as (select coalesce((select p.bodyweight from public.profiles p where p.id = auth.uid()), 0) as bw),
  s as (
    select we.exercise_id, e.name, e.muscle_group, we.id as sid, st.completed_at, st.weight, st.reps,
      case e.load_type when 'bodyweight' then (select bw from bw) + coalesce(st.weight, 0)
        when 'assisted' then greatest(0, (select bw from bw) - coalesce(st.weight, 0)) else coalesce(st.weight, 0) end as load,
      st.reps + coalesce(st.rir, we.target_rir, 0) as rr
    from public.sets st join public.workout_exercises we on we.id = st.workout_exercise_id join public.exercises e on e.id = we.exercise_id
    where st.user_id = auth.uid() and st.completed_at is not null and st.reps is not null and st.duration_min is null
      and e.load_type <> 'cardio' and coalesce(st.set_type, 'straight') not in ('myorep', 'warmup') and coalesce(we.target_rir, 0) < 4
      and (p_exercise_id is null or we.exercise_id = p_exercise_id)),
  v as (select s.*, case when s.load > 0 then s.load * (1 + s.rr / 30.0) else s.rr::numeric end as e1 from s)
  select distinct on (v.sid) v.exercise_id, v.name, v.muscle_group, v.sid, max(v.completed_at) over (partition by v.sid),
    round(max(v.e1) over (partition by v.sid), 2), v.weight, v.reps, (count(*) over (partition by v.sid))::int
  from v order by v.sid, v.e1 desc;
$function$;
-- dashboard_stats exactly as in 1.21.20 (no copied_from filters), BEFORE the columns go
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
    'workouts', (select count(*) from public.workout_days d where d.user_id = auth.uid() and d.completed_at is not null and d.skipped_at is null),
    'training_days', (select count(distinct (completed_at at time zone tz)::date) from lift),
    'sets', (select count(*) from lift),
    'prs', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'pct', pct, 'date', done_at) order by pct desc) from prs), '[]'::jsonb),
    'movers', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'pct', pct) order by pct desc) from movers), '[]'::jsonb))
  into result;
  return result;
end $function$;

alter table public.sets drop column if exists copied_from;
alter table public.workout_days drop column if exists copied_from;
alter table public.workout_exercises drop column if exists copied_from;
alter table public.exercise_feedback drop column if exists copied_from;
alter table public.muscle_feedback drop column if exists copied_from;
drop index if exists public.mesocycles_one_fork;
drop index if exists public.mesocycles_fork_key;
alter table public.mesocycles drop constraint if exists mesocycles_status_check;
alter table public.mesocycles add constraint mesocycles_status_check check (status = any (array['planned', 'active', 'completed', 'abandoned']));
alter table public.mesocycles drop column if exists hybrid, drop column if exists variant, drop column if exists fork_key,
  drop column if exists fork_cutoff, drop column if exists forked_from;
-- goal 'hybrid' goes back to hypertrophy (the original engine), then the old goal checks return.
update public.mesocycles set goal = 'hypertrophy' where goal = 'hybrid';
update public.templates set goal = 'hypertrophy' where goal = 'hybrid';
alter table public.mesocycles drop constraint if exists mesocycles_goal_check;
alter table public.mesocycles add constraint mesocycles_goal_check check (goal in ('hypertrophy', 'strength', 'athletic'));
alter table public.templates drop constraint if exists templates_goal_check;
alter table public.templates add constraint templates_goal_check check (goal in ('hypertrophy', 'strength', 'athletic'));
commit;

