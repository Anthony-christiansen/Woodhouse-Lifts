-- Rollback for 20261221000000_exercise_hide. Hidden exercises become "Never" (exclude), so they stay out of
-- suggestions and swaps; they only reappear in the Library list. Nothing in training history changes.
begin;
update public.exercise_prefs set pref = 'exclude', substitute_id = null where pref = 'hidden';
alter table public.exercise_prefs drop constraint if exists exercise_prefs_pref_check;
alter table public.exercise_prefs add constraint exercise_prefs_pref_check check (pref in ('favorite', 'exclude'));
commit;
