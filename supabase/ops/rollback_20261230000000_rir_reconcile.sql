-- Rollback for 20261230000000_rir_reconcile: removes the functions. The log table is KEPT (it is the record of what a
-- reconciliation changed; to undo the target changes themselves, run rir_reconcile_rollback BEFORE this script).
drop function if exists public.rir_reconcile_apply(uuid, text, jsonb);
drop function if exists public.rir_reconcile_rollback(uuid, text);
drop function if exists public.rir_reconcile_week_unstarted(uuid, int);
drop function if exists public.rir_reconcile_day_unstarted(uuid);
