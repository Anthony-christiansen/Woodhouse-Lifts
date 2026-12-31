# Progression fixes: release plan

Status 2026-12-31: **carried out with the owner's approval.** Migration A applied and verified, then B, then #106 → #111 and #113 merged (main 9705bb5), then the 1.35.1 release. (Plan as approved on 2026-12-30 below.) This plan covers the stacked progression PRs (#106 → #107 → #108 → #109 → #110 → #111 → #113) and the two migrations:
- **A** `20261230000000_performance_on_plan.sql` (in #108)
- **B** `20261231000000_progression_hardening.sql` (in #112, based on main)

Each step needs the owner's explicit approval. Stored history (logged sets, RIR targets, feedback, programs) is never rewritten.

## Compatibility matrix
| | Old database (today) | New database (A + B applied) |
|---|---|---|
| **Old app (1.35.0)** | Today's production. | **Safe.** The old app never writes 2. It reads a 2 (written later by the new app) like "improving": it never adds sets from it (engine check plus a browser test on 2543573, 15/15). It never sends `target_rir`. Every adjustment it sends passes H2/H3: 200/200 random payloads built with main's engine were accepted. |
| **New app (the stack)** | **Safe.** "On plan" (2) is refused by the old check, so net.js saves it as 1. That's more conservative: it ends a stall run and never adds sets. Nothing goes to Sync problems (`onplan279`, which also covers the offline queue). | **Target state.** 2 is stored. 200/200 random payloads built with the stack's engine were accepted. |

**The one combination to avoid:** the new app writes 2 while a phone is offline, then the app is rolled back before A is applied. The old app would put that queued save in Sync problems (kept, not lost). Applying A before the app release removes this case.

## Recommended order
1. **Apply A** (one statement pair, instant). Verify (V1). The old app is unaffected.
2. **Apply B** (one function, instant). Verify (V2). The old app is unaffected. B can also come later or first; it doesn't depend on A.
3. **Merge the stack and release** (a release PR bumps the version and the cache). Verify in the real app: a recovery gate works; Finish saves; the Training rules page loads.
4. Watch the first week: a muscle on plan holds sets, and a genuine plateau still gets +1 after 2 separate weeks.

## Verification queries (read-only) and expected output
```sql
-- V0 (before step 1; no drift): must match main
select md5(pg_get_functiondef('public.apply_feedback_adjustment(uuid,int,jsonb,jsonb)'::regprocedure));  -- e7097729cf8bd09f9e3bbe771feef13c
select pg_get_constraintdef(oid) from pg_constraint where conname = 'muscle_feedback_performance_check';    -- CHECK (((performance >= '-1'::integer) AND (performance <= 1)))
-- V1 (after A)
select pg_get_constraintdef(oid) from pg_constraint where conname = 'muscle_feedback_performance_check';    -- CHECK (((performance >= '-1'::integer) AND (performance <= 2)))
-- V2 (after B): both true; grants still authenticated only (plus owner roles)
select pg_get_functiondef('public.apply_feedback_adjustment(uuid,int,jsonb,jsonb)'::regprocedure) ~ 'H1: feedback never changes' h1,
       pg_get_functiondef('public.apply_feedback_adjustment(uuid,int,jsonb,jsonb)'::regprocedure) ~ 'H3: the light week' h3;
select grantee, privilege_type from information_schema.routine_privileges where routine_name = 'apply_feedback_adjustment' order by 1;
-- V3 (before and after each step; must be equal): stored history untouched
select (select count(*) from public.sets) sets, (select count(*) from public.muscle_feedback) mf,
       (select count(*) from public.workout_exercises) we, (select md5(string_agg(id::text || coalesce(performance::text,'n'), ',' order by id)) from public.muscle_feedback) mf_perf;
```
V0 was checked read-only on 2026-12-30: both values match main.

## Rollback
- **App:** revert the release (Pages redeploys main). This is safe with A and B left in place.
- **B:** run `supabase/ops/rollback_20261231000000_progression_hardening.sql`. It restores the exact previous definition; the md5 is `e7097729…` again (rehearsed).
- **A:** preferred: none (leave it; the old app reads 2 safely). If it must go: only while no 2 is stored, in one transaction (PostgreSQL refuses it and changes nothing if any 2 exists; rehearsed). Rewriting stored 2s would change history and needs separate approval.

## Rehearsal (disposable PostgreSQL 16, main's schema, synthetic history)
1. Built the database from main's migrations and added synthetic history (2 accounts, sets, feedback with −1/0/1/empty).
2. Applied A: only the performance check changed; all 17 tables byte-identical.
3. Applied B: only `apply_feedback_adjustment` changed; grants unchanged; all tables byte-identical.
4. Ran V1/V2: expected output.
5. A new 2 saved; 3 refused.
6. A backup snapshot holding a 2 restored into the migrated database.
7. Rolled back B: exact previous definition. Re-applied: same definition.
8. Rollback of A while a 2 was stored: refused, nothing changed. With none stored: original check restored exactly.
9. The other order (B then A): identical end state.
