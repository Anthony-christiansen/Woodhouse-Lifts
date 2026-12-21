-- Rollback for 20261223010000_signed_out_no_table_access: puts back the anon grants exactly as they were on
-- 2026-12-20 (read-only check of production: full rights on these 12 tables; none on the other 4).
grant all on table public.activity_segments, public.activity_sessions, public.cardio_sessions, public.conditioning_logs,
  public.exercises, public.mesocycles, public.muscle_feedback, public.profiles, public.sets, public.templates,
  public.workout_days, public.workout_exercises to anon;
grant usage, select, update on all sequences in schema public to anon;
alter default privileges for role postgres in schema public grant all on tables to anon;
alter default privileges for role postgres in schema public grant usage, select, update on sequences to anon;
