-- Rollback for 20261203000000_workout_exercise_skip. Roll the app back to release/v1.21.16 FIRST (that version never
-- reads or writes skipped_at), then run this. It drops the column, so any "skipped" marks are lost (sets are not).
begin;
alter table public.workout_exercises drop column if exists skipped_at;
commit;
