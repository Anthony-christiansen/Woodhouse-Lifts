-- Rollback for 20261223000000_one_active_program: removes the constraint. Data is untouched, and so is fork_mesocycle
-- (Option A, owner decision 2026-12-21: this migration no longer redefines it; #89's 20261222000000 owns it). After
-- rollback the app still allows only one active program through switch_mesocycle, fork_mesocycle and the 1.23.2
-- workout gate; the database simply stops refusing a second one.
-- Order: roll this back before rolling back 20261222000000_hybrid_fork_cardio.
alter table public.mesocycles drop constraint if exists mesocycles_one_active_per_user;
