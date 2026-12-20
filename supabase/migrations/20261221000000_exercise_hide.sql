-- 1.27.0 (EX-DEL, owner request 2026-12-20): "Remove" an exercise you no longer want.
-- An exercise your training history uses can't be deleted (workout_exercises.exercise_id is ON DELETE RESTRICT, which
-- keeps every past workout pointing at its exercise), so it is HIDDEN instead: a per-user preference, like Favorite and
-- Never. The app treats 'hidden' like 'exclude' for suggestions and swaps, and also leaves it out of the Library list
-- (Library → Hidden restores it).
-- Additive only: widens one check constraint. No row changes. Row-level security on exercise_prefs is unchanged.
alter table public.exercise_prefs drop constraint if exists exercise_prefs_pref_check;
alter table public.exercise_prefs add constraint exercise_prefs_pref_check check (pref in ('favorite', 'exclude', 'hidden'));
comment on column public.exercise_prefs.pref is 'favorite = suggested first; exclude = never suggested (optional substitute); hidden = removed by the user: never suggested and not listed (history keeps it)';
