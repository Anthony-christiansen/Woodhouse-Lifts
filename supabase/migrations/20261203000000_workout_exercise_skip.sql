-- v1.21.17 (owner request 2026-12-02): skip an exercise for today.
-- A skipped exercise keeps its row (and any sets already done) and is marked with when it was skipped; Undo clears it.
-- Nothing else reads this column yet except the app, so this is purely additive: no existing row changes (all null).
-- Row-level security is unchanged: the existing "own rows" policies on workout_exercises cover the new column.
alter table public.workout_exercises add column if not exists skipped_at timestamptz;
comment on column public.workout_exercises.skipped_at is 'When the lifter skipped this exercise for that day (null = not skipped). Set and cleared by the app; later weeks are unaffected.';
