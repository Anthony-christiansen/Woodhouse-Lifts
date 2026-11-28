-- Rollback for 20261128010000_switch_active_day. Roll the app back to release/v1.21.8 FIRST (1.21.9 calls this
-- function and no longer has the old two-step path). Data is untouched.
begin;
drop function if exists public.switch_active_day(uuid, uuid);
commit;
