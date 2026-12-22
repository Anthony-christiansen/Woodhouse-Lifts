-- 1.33.0 (owner decision 2026-12-22, UX-EX-01): remove a planned exercise, and undo that, atomically.
-- The check ("nothing logged, nothing started") and the delete happen in ONE transaction, with the rows locked:
--   * the workout days of the targeted rows are locked FOR UPDATE, then the targeted rows themselves FOR UPDATE
--     (always in id order, so two calls can't deadlock);
--   * a set being saved takes a KEY SHARE lock on its workout_exercises row (its foreign key check). FOR UPDATE
--     conflicts with that, so the two serialise:
--       - the set's save commits first → this function waits, then sees the set and refuses that row ("has sets");
--       - the removal commits first → the set's save is refused by its foreign key (23503), and the app keeps the
--         set in Settings → Sync problems; it is never removed from the phone silently.
--   Each check runs as its own statement after the locks, so it reads what is committed by then (READ COMMITTED).
-- What is refused (and reported, never deleted):
--   a row with any set (logged or not), an exercise rating, or skipped; a workout that is completed, skipped or hidden
--   (an early light week); a later workout that is started; a workout that would be left with no exercise; a row
--   that isn't the caller's or no longer exists. Only today's row (p_today) may be on a started workout.
-- Undo puts back the stored rows (same ids and values), only where that is still safe: never into a completed,
-- skipped, hidden or deleted workout, never a second copy of the same exercise in a workout, never over a row that
-- exists again; it never changes any other row. Removing and undoing are idempotent (a retry returns the first answer).
-- Account isolation is the database's own: security invoker, so row-level security applies to every statement, plus
-- explicit user checks; the removal log is readable and writable only by its owner. Nothing else in the schema changes.
-- Rollback: supabase/ops/rollback_20261222020000_remove_planned_exercises.sql

create table if not exists public.exercise_removals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,   -- deleting an account removes its log
  request_id uuid not null,                  -- the app's id for this tap: a retry with the same id returns the same answer
  created_at timestamptz not null default now(),
  removed jsonb not null default '[]',       -- the removed workout_exercises rows, exactly as they were
  result jsonb,                              -- what remove_planned_exercises answered
  undone_at timestamptz,
  undo_result jsonb,
  unique (user_id, request_id)
);
create index if not exists exercise_removals_user_idx on public.exercise_removals (user_id, created_at);
alter table public.exercise_removals enable row level security;
drop policy if exists "own removals" on public.exercise_removals;
create policy "own removals" on public.exercise_removals for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.exercise_removals from anon;

create or replace function public.remove_planned_exercises(p_ids uuid[], p_today uuid, p_request uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  rid uuid;
  prior jsonb;
  ok uuid[] := '{}';
  refused jsonb := '[]';
  rows_out jsonb;
  r record;
  why text;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_request is null then raise exception 'request id required' using errcode = '22023'; end if;
  if p_ids is null or cardinality(p_ids) = 0 or cardinality(p_ids) > 60 then raise exception 'choose 1 to 60 exercises' using errcode = '22023'; end if;
  -- idempotency: claim this request id (a concurrent duplicate waits here for the first, then returns its answer)
  insert into public.exercise_removals (user_id, request_id) values (uid, p_request) on conflict (user_id, request_id) do nothing returning id into rid;
  if rid is null then
    select result into prior from public.exercise_removals where user_id = uid and request_id = p_request;
    return coalesce(prior, '{}'::jsonb) || jsonb_build_object('repeat', true);
  end if;
  -- lock: the days, then the rows (id order); rows that aren't visible (another account's, or gone) are simply not locked
  perform 1 from public.workout_days d where d.user_id = uid and d.id in (select we.workout_day_id from public.workout_exercises we where we.id = any(p_ids) and we.user_id = uid) order by d.id for update;
  perform 1 from public.workout_exercises we where we.id = any(p_ids) and we.user_id = uid order by we.id for update;
  -- check each row (new statements: they see everything committed before the locks were granted)
  for r in
    select x.id as want, we.id, we.workout_day_id, we.skipped_at as row_skipped, d.completed_at, d.skipped_at, d.started_at, d.superseded_at,
           exists (select 1 from public.sets s where s.workout_exercise_id = we.id) as has_sets,
           exists (select 1 from public.exercise_feedback f where f.workout_exercise_id = we.id) as rated
    from unnest(p_ids) with ordinality as x(id, n)
    left join public.workout_exercises we on we.id = x.id and we.user_id = uid
    left join public.workout_days d on d.id = we.workout_day_id and d.user_id = uid
    order by x.n
  loop
    why := case
      when r.id is null then 'not found'
      when r.has_sets then 'has sets'
      when r.rated then 'rated'
      when r.row_skipped is not null then 'skipped'
      when r.completed_at is not null then 'workout done'
      when r.skipped_at is not null then 'workout skipped'
      when r.superseded_at is not null then 'workout hidden'
      when r.started_at is not null and r.id is distinct from p_today then 'workout started'
      else null end;
    if why is null and r.id = any(ok) then why := 'listed twice'; end if;
    if why is null then ok := ok || r.id; else refused := refused || jsonb_build_object('id', r.want, 'reason', why); end if;
  end loop;
  -- a workout is never left with no exercise
  for r in select we.workout_day_id as day, array_agg(we.id) as ids from public.workout_exercises we where we.id = any(ok) group by we.workout_day_id loop
    if not exists (select 1 from public.workout_exercises o where o.workout_day_id = r.day and o.user_id = uid and not (o.id = any(ok))) then
      ok := array(select unnest(ok) except select unnest(r.ids));
      refused := refused || (select jsonb_agg(jsonb_build_object('id', i, 'reason', 'only exercise that day')) from unnest(r.ids) i);
    end if;
  end loop;
  select coalesce(jsonb_agg(to_jsonb(we.*) order by we.id), '[]') into rows_out from public.workout_exercises we where we.id = any(ok) and we.user_id = uid;
  delete from public.workout_exercises we where we.id = any(ok) and we.user_id = uid;
  prior := jsonb_build_object('removal_id', rid, 'removed', to_jsonb(coalesce((select array_agg(i order by i) from unnest(ok) i), '{}'::uuid[])), 'refused', refused);
  update public.exercise_removals set removed = rows_out, result = prior where id = rid;
  return prior;
end $$;
revoke all on function public.remove_planned_exercises(uuid[], uuid, uuid) from public, anon;
grant execute on function public.remove_planned_exercises(uuid[], uuid, uuid) to authenticated;

create or replace function public.undo_exercise_removal(p_removal uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  rem record;
  row jsonb;
  done uuid[] := '{}';
  kept jsonb := '[]';
  d record;
  why text;
  out jsonb;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select * into rem from public.exercise_removals where id = p_removal and user_id = uid for update;
  if not found then raise exception 'removal not found' using errcode = 'P0002'; end if;
  if rem.undone_at is not null then return rem.undo_result || jsonb_build_object('repeat', true); end if;
  -- lock the days these rows go back into (id order), so nothing finishes or starts them mid-undo
  perform 1 from public.workout_days wd where wd.user_id = uid and wd.id in (select (e->>'workout_day_id')::uuid from jsonb_array_elements(rem.removed) e) order by wd.id for update;
  for row in select e from jsonb_array_elements(rem.removed) e order by e->>'id' loop
    select wd.completed_at, wd.skipped_at, wd.superseded_at into d from public.workout_days wd where wd.id = (row->>'workout_day_id')::uuid and wd.user_id = uid;
    why := case
      when (row->>'user_id')::uuid is distinct from uid then 'not yours'
      when not found then 'workout no longer exists'
      when d.completed_at is not null then 'workout done'
      when d.skipped_at is not null then 'workout skipped'
      when d.superseded_at is not null then 'workout hidden'
      when exists (select 1 from public.workout_exercises we where we.id = (row->>'id')::uuid) then 'already back'
      when exists (select 1 from public.workout_exercises we where we.workout_day_id = (row->>'workout_day_id')::uuid and we.exercise_id = (row->>'exercise_id')::uuid) then 'already in that workout'
      when not exists (select 1 from public.exercises x where x.id = (row->>'exercise_id')::uuid) then 'exercise no longer exists'
      else null end;
    if why is null then
      insert into public.workout_exercises select * from jsonb_populate_record(null::public.workout_exercises, row) on conflict (id) do nothing;
      done := done || (row->>'id')::uuid;
    else kept := kept || jsonb_build_object('id', row->>'id', 'reason', why); end if;
  end loop;
  out := jsonb_build_object('restored', to_jsonb(done), 'not_restored', kept);
  update public.exercise_removals set undone_at = now(), undo_result = out where id = rem.id;
  return out;
end $$;
revoke all on function public.undo_exercise_removal(uuid) from public, anon;
grant execute on function public.undo_exercise_removal(uuid) to authenticated;
