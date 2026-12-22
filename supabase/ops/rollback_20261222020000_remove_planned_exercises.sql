-- Rollback for 20261222020000_remove_planned_exercises.sql (1.33.0, exercise removal).
-- Removes the two functions and the removal log. It changes no workout, planned exercise or set.
-- Exercises already removed stay removed (they had nothing logged); after a rollback they can't be undone with the
-- in-app Undo, only put back with Replace / Add exercise. Deploy the app version without Remove (revert #101) FIRST,
-- so no phone calls the functions after they are gone. Safe to run twice.
begin;
drop function if exists public.undo_exercise_removal(uuid);
drop function if exists public.remove_planned_exercises(uuid[], uuid, uuid);
drop table if exists public.exercise_removals;
commit;
