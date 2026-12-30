-- Progression hardening (PROPOSAL — not applied; needs the owner's separate approval). Audit 2026-12-30, PRG-11 / PRG-08.
-- Defence in depth for what the app already does; no change to any stored row. See docs/db-hardening-proposal.md.
--   H1 apply_feedback_adjustment refuses target_rir: feedback never changes the prescribed RIR (the app never sends it).
--   H2 apply_feedback_adjustment bounds a set change: ±2 per lift, +2 in all per adjustment (the app's caps).
--   H3 the light-week sets it writes are at most the last hard week's sets for that lift (at least 1 allowed); the
--      light week's own rule (70 %, rounded, min 1) stays in the app, so a later change to that rule needs no migration.
--   (A server-side 3-week minimum for new mesos is deferred — see the proposal; the app enforces it.)
-- The function keeps its signature, grants and behaviour otherwise (body copied from 20261123050000 with only the
-- lines marked H1–H3 changed). Rollback: supabase/ops/rollback_20261231000000_progression_hardening.sql.

create or replace function public.apply_feedback_adjustment(p_feedback_id uuid, p_soreness int, p_changes jsonb, p_deload jsonb default '[]'::jsonb)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid(); done boolean; c jsonb; k text;
  f_muscle text; src_day uuid; meso uuid; src_week int; src_idx int; weeks int;
  tgt_day uuid; tgt_done boolean; dl_day uuid; cur_sets int; new_sets int; grown int := 0; hard_sets int;
begin
  if uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  select f.adjusted, f.muscle_group, f.workout_day_id into done, f_muscle, src_day
    from public.muscle_feedback f where f.id = p_feedback_id and f.user_id = uid for update;
  if not found then raise exception 'Feedback not found' using errcode = 'P0002'; end if;
  if p_soreness is not null and p_soreness not between 0 and 3 then raise exception 'Invalid soreness' using errcode = '22023'; end if;
  if done then
    update public.muscle_feedback set soreness = coalesce(soreness, p_soreness), recovery_at = coalesce(recovery_at, now()) where id = p_feedback_id;
    return false;                                   -- already applied once: never twice
  end if;
  if jsonb_typeof(coalesce(p_changes, '[]'::jsonb)) <> 'array' or jsonb_typeof(coalesce(p_deload, '[]'::jsonb)) <> 'array' then
    raise exception 'Changes must be lists' using errcode = '22023';
  end if;

  select d.mesocycle_id, d.week, d.day_index, m.weeks into meso, src_week, src_idx, weeks
    from public.workout_days d join public.mesocycles m on m.id = d.mesocycle_id
    where d.id = src_day and d.user_id = uid;
  select d.id, (d.completed_at is not null or d.skipped_at is not null) into tgt_day, tgt_done
    from public.workout_days d where d.mesocycle_id = meso and d.week = src_week + 1 and d.day_index = src_idx and d.user_id = uid;

  if jsonb_array_length(coalesce(p_changes, '[]'::jsonb)) > 0 then
    if tgt_day is null or tgt_done or src_week + 1 >= weeks then
      raise exception 'No open workout next week to adjust' using errcode = '22023';
    end if;
  end if;
  for c in select * from jsonb_array_elements(coalesce(p_changes, '[]'::jsonb)) loop
    if jsonb_typeof(c) <> 'object' then raise exception 'Bad change' using errcode = '22023'; end if;
    for k in select jsonb_object_keys(c) loop
      -- H1: feedback never changes the prescribed RIR (owner policy 2026-12-21); the app never sends it
      if k not in ('id', 'target_sets', 'flag') then raise exception 'Unexpected field %', k using errcode = '22023'; end if;
    end loop;
    if (c ? 'target_sets' and jsonb_typeof(c->'target_sets') <> 'null' and ((c->>'target_sets')::numeric not between 0 and 15 or (c->>'target_sets')::numeric % 1 <> 0))
      or (c ? 'flag' and jsonb_typeof(c->'flag') not in ('string', 'null'))
      or length(coalesce(c->>'flag', '')) > 300 then
      raise exception 'Value out of range' using errcode = '22023';
    end if;
    if not exists (select 1 from public.workout_exercises w join public.exercises e on e.id = w.exercise_id
                   where w.id = (c->>'id')::uuid and w.user_id = uid and w.workout_day_id = tgt_day and e.muscle_group = f_muscle) then
      raise exception 'That exercise is not part of this adjustment' using errcode = '22023';
    end if;
    -- H2: one adjustment moves a lift's sets by at most 2, and adds at most 2 in all (the app's own caps: +1, or +2
    -- on Emphasize, on one lift; cuts of 1). A larger change can only come from a modified client.
    if c ? 'target_sets' and jsonb_typeof(c->'target_sets') <> 'null' then
      select w.target_sets into cur_sets from public.workout_exercises w where w.id = (c->>'id')::uuid and w.user_id = uid for update;
      new_sets := (c->>'target_sets')::int;
      if abs(new_sets - cur_sets) > 2 then raise exception 'Set change too large' using errcode = '22023'; end if;
      grown := grown + greatest(0, new_sets - cur_sets);
      if grown > 2 then raise exception 'Set change too large' using errcode = '22023'; end if;
    end if;
    update public.workout_exercises set
      target_sets = coalesce((c->>'target_sets')::smallint, target_sets),
      flag        = case when c ? 'flag' then nullif(c->>'flag', '') else flag end
    where id = (c->>'id')::uuid and user_id = uid;
  end loop;

  if jsonb_array_length(coalesce(p_deload, '[]'::jsonb)) > 0 then
    if weeks < 3 or src_week + 1 <> weeks - 1 then raise exception 'Deload only follows the last hard week' using errcode = '22023'; end if;
    select d.id into dl_day from public.workout_days d where d.mesocycle_id = meso and d.week = weeks and d.day_index = src_idx and d.user_id = uid;
  end if;
  for c in select * from jsonb_array_elements(coalesce(p_deload, '[]'::jsonb)) loop
    if jsonb_typeof(c) <> 'object' then raise exception 'Bad change' using errcode = '22023'; end if;
    for k in select jsonb_object_keys(c) loop
      if k not in ('workout_day_id', 'exercise_id', 'target_sets') then raise exception 'Unexpected field %', k using errcode = '22023'; end if;
    end loop;
    if jsonb_typeof(c->'target_sets') <> 'number' or (c->>'target_sets')::numeric not between 0 and 15 or (c->>'target_sets')::numeric % 1 <> 0 then
      raise exception 'Value out of range' using errcode = '22023';
    end if;
    if dl_day is null or (c->>'workout_day_id')::uuid is distinct from dl_day
       or not exists (select 1 from public.exercises e where e.id = (c->>'exercise_id')::uuid and e.muscle_group = f_muscle) then
      raise exception 'That exercise is not part of this adjustment' using errcode = '22023';
    end if;
    -- H3: the light week never gets more sets than the last hard week's same lift (after this adjustment). The app
    -- sends max(1, round(0.7 × those sets)) (logic.js deloadSets), which is always within max(1, those sets), so no
    -- set count the app sends is refused; a larger one can only come from a modified client.
    select max(w.target_sets) into hard_sets from public.workout_exercises w
      where w.workout_day_id = tgt_day and w.exercise_id = (c->>'exercise_id')::uuid and w.user_id = uid;
    if hard_sets is null then raise exception 'That exercise is not part of this adjustment' using errcode = '22023'; end if;
    if (c->>'target_sets')::int > greatest(1, hard_sets) then raise exception 'Set change too large' using errcode = '22023'; end if;
    update public.workout_exercises set target_sets = (c->>'target_sets')::smallint
    where workout_day_id = dl_day and exercise_id = (c->>'exercise_id')::uuid and user_id = uid;
  end loop;
  update public.muscle_feedback set soreness = p_soreness, recovery_at = now(), adjusted = true where id = p_feedback_id;
  return true;
end $$;
revoke all on function public.apply_feedback_adjustment(uuid, int, jsonb, jsonb) from public, anon;
grant execute on function public.apply_feedback_adjustment(uuid, int, jsonb, jsonb) to authenticated;
