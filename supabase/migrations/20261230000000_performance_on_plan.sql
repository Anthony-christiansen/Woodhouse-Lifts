-- PRG-01 (owner decision 2026-12-30): a muscle's session can be "on plan" — the lifter did what was prescribed, which is
-- neither a plateau nor evidence of extra capacity. muscle_feedback.performance gains the value 2 for it:
--   1 improving (ends a stall run) · 2 on plan (neither counts toward nor ends a stall run) · 0 no progress · −1 down.
-- Existing rows are not changed. Older app versions read 2 like 1 (any value above 0 ends their stall run).
-- Until this is applied, the app saves "on plan" as 1 (net.js falls back when the server refuses 2), so nothing breaks.
-- Rollback: update public.muscle_feedback set performance = 1 where performance = 2; then restore the old check
--   (alter table public.muscle_feedback drop constraint muscle_feedback_performance_check;
--    alter table public.muscle_feedback add constraint muscle_feedback_performance_check check (performance between -1 and 1);)
alter table public.muscle_feedback drop constraint if exists muscle_feedback_performance_check;
alter table public.muscle_feedback add constraint muscle_feedback_performance_check check (performance between -1 and 2);
