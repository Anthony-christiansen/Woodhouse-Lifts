-- Rollback for 20261128020000_set_app_version_tombstone_year. Roll the app back to release/v1.21.10 FIRST (1.21.11
-- sends app_version; it does retry without it, but there's no reason to rely on that). Drops the column (the recorded
-- versions are lost; nothing else is) and puts the 30-day tombstone clean-up back.
begin;
alter table public.sets drop constraint if exists sets_app_version_len;
alter table public.sets drop column if exists app_version;
create or replace function public.sets_remember_delete() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.set_tombstones (row_id, user_id, workout_exercise_id, set_index)
  values (old.id, old.user_id, old.workout_exercise_id, old.set_index)
  on conflict (row_id) do update set deleted_at = now();
  delete from public.set_tombstones where user_id = old.user_id and deleted_at < now() - interval '30 days';
  return old;
end $$;
commit;
