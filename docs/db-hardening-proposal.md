# Progression hardening in the database (audit 2026-12-30, PRG-11)

**Status: applied to production on 2026-12-31** with the owner's approval (stage 2 of the progression rollout, before the 1.35.1 release).
- Production migration history: version `20261231031812`, name `progression_hardening`. Like every migration since `carry_from_week`, it's matched to this file by name; the timestamp is when it was applied by hand. No workflow applies migrations.
- The text production stored for it is byte-identical to this file (md5 `5d699bcef71f0da925e95c566fec2598`). The file's header still says "proposal — not applied", because that is the exact text that was applied; this note supersedes it.
- The live function's md5 is `a57f8ee8e5ca9e81ea96a9ffde575770`. Before this migration it was `e7097729cf8bd09f9e3bbe771feef13c`, which the rollback file restores.
- The sections below are the design as approved.

## What it changes

One function, `apply_feedback_adjustment`, the single database call that changes next week's sets after a recovery answer. Its body is copied from `20261123050000_feedback_adjustment_scope.sql`; only the lines marked H1, H2 and H3 change.

| | Today | After |
|---|---|---|
| **H1** | A change may carry `target_rir` (0–10), which would overwrite next week's prescribed RIR. The app never sends it. | `target_rir` is refused ("Unexpected field"). Feedback can't change the prescribed RIR. That is owner policy since 2026-12-21: *RIR is the prescribed effort, never a number the lifter corrects.* |
| **H2** | Any value 0–15 per lift is accepted. The app's caps (+1, or +2 on Emphasize, on one lift; cuts of 1) are computed on the phone only. | One adjustment moves a lift by at most ±2 sets and adds at most +2 in all. A bigger change is refused and nothing is changed. |
| **H3** | The light-week ("deload") sets written after the last hard week can be any value 0–15. | They can be at most the last hard week's sets for that lift, after this adjustment (at least 1 is always allowed). The app sends max(1, round(0.7 × those sets)), which is always within this bound, so nothing the app sends can be refused. The 70 % rule itself stays in the app, so changing it later needs no migration. |

Everything else is unchanged: sign-in check, ownership, once-only (`adjusted` flag with a row lock), "only next week's same day, only this muscle", the light-week sets, the 0–15 range and the flag length.

**Not changed:** no table, no column, no stored row, no other function, no grants (same `revoke` / `grant`).

## Threat model

- **Who could misuse today's function:** only a signed-in user, on their **own** rows. Row-level security and the function's ownership checks stop anything touching another account. The risk is a modified or buggy client: an old app version, a hand-crafted request, or a future bug.
  - It could overwrite a week's prescribed RIR (H1).
  - It could jump a lift from 3 to 15 sets in one go (H2).
- **What it protects:** the integrity of a user's own program against values no version of the app produces.
- **What it doesn't do:** it doesn't validate the training logic itself (that stays in `logic.js`, which is tested), and it doesn't limit what a user types by hand in the editor (they can still change their own plan).

## Not included (deferred, with reasons)

- **H3, a server-side minimum of 3 weeks for a new meso (PRG-08).** The app now enforces it on every path. A server check in `create_mesocycle` would also need the database test fixtures, which build a 2-week meso through that function, to be rewritten. Low value for the cost now; it can be a follow-up.
- **The "on plan" performance value (PRG-01).** That migration travels with PRG-01, because the app needs it. The app works safely without it: it saves "on plan" as 1.

## Tests (real PostgreSQL: `test/pg.hardening.mjs`, 368 checks; plus `test/db.test.mjs` with every migration)
- **H1:** `target_rir` refused, with or without other fields.
- **H2:** +3/−3 on one lift and +3 in all refused.
- **H3:** a light week above the hard week refused; a lift not on that day refused.
- Every refusal leaves sets, RIR, flags and the feedback row exactly as they were, including the rest of the same call.
- What the app sends is accepted: +2 on one lift, +1 on two, −1 on two, a flag, the light-week sets for every hard-week count 0–15, and 200 random adjustments built exactly as the app builds them.
- A retry returns false and changes nothing.
- Another account is refused.
- Two connections at the same moment: applied once.
- The rollback file restores the old function (target_rir and any light week accepted again), and the migration re-applies cleanly.
- The test fails without the migration.

## Why the light-week path has its own bound (owner question 2026-12-30)
The function has two paths:
- **Next week's change:** the app's rules move sets by −1, 0, +1 or +2. H2 bounds that path to ±2 per lift and +2 in all.
- **The light week:** after the last hard week, the app rewrites the light week's sets from what the hard week now has: max(1, round(0.7 × hard-week sets)). Compared with the light week's planned sets, that can move by more than 2 (e.g. a hard week grown to 12 gives a light week of 8, where 3 was planned). So the ±2 bound would refuse legitimate light weeks and must not apply there. The light week gets its own bound instead (H3): never more sets than the hard week.
- **Proof that no legitimate light week is refused:** for every hard-week count 0–15, the light week the app computes is accepted, with and without a set change in the same call. Also tested: +2 together with its light week. In addition, 200 random adjustments are built exactly as the app builds them (59 with sets added, 18 of them +2, 34 cuts, 77 with a light week). Every one is accepted and writes exactly what was sent. This was run with main's engine and with the progression stack's engine.
- Refusals (a light week above the hard week; a lift not on that day) roll back the whole call, including next week's change.

## Verification queries (after applying; read-only) and expected output
```sql
-- V2a: the deployed body is the hardened one (both true)
select pg_get_functiondef('public.apply_feedback_adjustment(uuid,int,jsonb,jsonb)'::regprocedure) ~ 'H1: feedback never changes' as h1,
       pg_get_functiondef('public.apply_feedback_adjustment(uuid,int,jsonb,jsonb)'::regprocedure) ~ 'H3: the light week' as h3;
-- V2b: grants unchanged: exactly authenticated (and the owner roles), not anon / public
select grantee, privilege_type from information_schema.routine_privileges where routine_name = 'apply_feedback_adjustment' order by 1;
-- V2c: no stored row changed: the same counts as just before applying
select (select count(*) from public.workout_exercises) we, (select count(*) from public.muscle_feedback where adjusted) adjusted;
```
**Before applying:** production's current function md5 is `e7097729cf8bd09f9e3bbe771feef13c` (checked read-only on 2026-12-30). This matches main, so there's no drift:
```sql
select md5(pg_get_functiondef('public.apply_feedback_adjustment(uuid,int,jsonb,jsonb)'::regprocedure));
```
**After the rollback**, the same query returns `e7097729cf8bd09f9e3bbe771feef13c` again (rehearsed).

## Rehearsal (disposable PostgreSQL 16, from main's schema with synthetic history)
- Applying it changed only `apply_feedback_adjustment`. Grants were unchanged, and all 17 tables were byte-identical before and after.
- Rollback restored the exact previous definition (md5). Re-applying gave the same definition.
- It works on its own (based on main) and together with the PRG-01 migration, in either order, with the same end state.

## Rollback

`supabase/ops/rollback_20261231000000_progression_hardening.sql` restores the previous function body and grants. There's no data to undo.

## If approved: how it would be applied

1. Re-read the live function definition and compare it with `20261123050000` (no drift).
2. Apply the migration (one statement; takes effect at once; no downtime).
3. Check: the function's definition matches the file; an adjustment from the app still works (recovery gate → next week's sets); a hand-made call with `target_rir` is refused.
4. Undo if needed: run the rollback file.

Authorization required: the owner's explicit approval for this migration, separately from any progression PR.
