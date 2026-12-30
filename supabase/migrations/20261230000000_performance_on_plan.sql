-- PRG-01 (owner decision 2026-12-30): a muscle's session can be "on plan" — the lifter did what was prescribed, which is
-- neither a plateau nor evidence of extra capacity. muscle_feedback.performance gains the value 2 for it:
--   1 improving (ends a stall run) · 2 on plan (neither counts toward nor ends a stall run) · 0 no progress · −1 down.
-- Existing rows are not changed. Older app versions read 2 like 1 (any value above 0 ends their stall run).
-- Until this is applied, the app saves "on plan" as 1 (net.js falls back when the server refuses 2), so nothing breaks.
-- Rollback (owner 2026-12-30: stored history stays untouched):
--   Preferred: roll back the APP only and leave this check in place. Older app versions read a stored 2 safely
--   (like 1: it never adds sets), so no database change is needed.
--   Only if no 2 has been stored yet (select count(*) from public.muscle_feedback where performance = 2 → 0), restore
--   the old check, in one transaction (PostgreSQL refuses it, changing nothing, if any 2 exists):
--     begin; alter table public.muscle_feedback drop constraint muscle_feedback_performance_check;
--     alter table public.muscle_feedback add constraint muscle_feedback_performance_check check (performance between -1 and 1); commit;
--   Rewriting stored 2s to 1 would change training history and needs the owner's separate approval.
alter table public.muscle_feedback drop constraint if exists muscle_feedback_performance_check;
alter table public.muscle_feedback add constraint muscle_feedback_performance_check check (performance between -1 and 2);
