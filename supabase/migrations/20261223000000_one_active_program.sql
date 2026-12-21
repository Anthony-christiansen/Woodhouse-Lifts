-- 20261223000000 — one active program per account, enforced by the database (audit 2026-12-20 REL-02).
-- PROPOSAL: not applied anywhere until the owner approves.
--
-- The app already allows only one (1.23.2: switch_mesocycle, and the workout screen gate). This makes the database
-- refuse a second active program too, whatever the client does.
--
-- Deferred to the end of the transaction on purpose: fork_mesocycle inserts the new program as 'active' and pauses
-- the old one a few statements later, in the same transaction. A plain unique index would refuse that; a deferred
-- exclusion constraint checks the finished state.
--
-- fork_mesocycle (Option A, owner decision 2026-12-21): this migration no longer redefines it. The fix these tests
-- found (forking a paused or planned program while another ran left two active) lives in #89's
-- 20261222000000_hybrid_fork_cardio.sql, the one definition of the function. This migration needs it: it refuses to
-- apply while fork_mesocycle still pauses only the source, because the constraint would then refuse that conversion.
--
-- Existing data: refuses to apply if any account already has two active programs (production check on
-- 2026-12-20, read-only: 0 accounts). Nothing is changed to "fix" data automatically.
-- Rollback: supabase/ops/rollback_20261223000000_one_active_program.sql (drops the constraint). No data is changed
-- either way, and fork_mesocycle is not touched.

do $$
declare n int;
begin
  select count(*) into n from (select user_id from public.mesocycles where status = 'active' group by user_id having count(*) > 1) s;
  if n > 0 then
    raise exception 'one_active_program: % account(s) already have more than one active program; resolve them first (nothing was changed)', n;
  end if;
end $$;

-- ---------- needs #89's fork_mesocycle (pauses whichever program was running) ----------
do $$
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.proname = 'fork_mesocycle'
                    and p.prosrc like '%set status = ''paused'' where user_id = uid and status = ''active'' and id <> mid%') then
    raise exception 'one_active_program: apply 20261222000000_hybrid_fork_cardio first (fork_mesocycle must pause whichever program was running); nothing was changed';
  end if;
end $$;

-- ---------- the constraint ----------
alter table public.mesocycles
  add constraint mesocycles_one_active_per_user
  exclude using btree (user_id with =) where (status = 'active')
  deferrable initially deferred;

comment on constraint mesocycles_one_active_per_user on public.mesocycles is
  'At most one active program per account, checked at commit (fork_mesocycle briefly has two inside its transaction). Audit 2026-12-20 REL-02.';
