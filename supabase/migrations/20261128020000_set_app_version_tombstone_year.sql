-- v1.21.11 (owner approved 2026-11-28, after the post-update review):
-- 1) sets.app_version — the app version that saved each set (e.g. '1.21.11'), so old app versions still in use can be
--    seen before any cut-off for clients that don't send `based_on` (QA audit F06). Nullable: older apps and existing
--    rows leave it empty. Capped at 20 characters.
-- 2) Deleted-set records (set_tombstones) are kept 365 days instead of 30, so a phone that was offline for a month or
--    more still can't put back a set deleted elsewhere. The rows are tiny (id, user, exercise, set number, time).
-- Nothing else changes: the guard trigger (sets_skip_deleted), RLS and grants are as in 20261125010000.
-- Rollback: supabase/ops/rollback_20261128020000_set_app_version_tombstone_year.sql
alter table public.sets add column if not exists app_version text;
alter table public.sets drop constraint if exists sets_app_version_len;
alter table public.sets add constraint sets_app_version_len check (app_version is null or char_length(app_version) <= 20);

create or replace function public.sets_remember_delete() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.set_tombstones (row_id, user_id, workout_exercise_id, set_index)
  values (old.id, old.user_id, old.workout_exercise_id, old.set_index)
  on conflict (row_id) do update set deleted_at = now();
  delete from public.set_tombstones where user_id = old.user_id and deleted_at < now() - interval '365 days';
  return old;
end $$;
