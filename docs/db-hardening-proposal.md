# Proposal: progression hardening in the database (audit 2026-12-30, PRG-11)

**Status: proposal only.** The migration is in the repository so it can be tested, but it is **not applied** to production. Applying it needs the owner's separate approval. It is kept apart from the progression fixes (PRG-01 to PRG-08).

## What it changes

One function, `apply_feedback_adjustment`, the single database call that changes next week's sets after a recovery answer. Its body is copied from `20261123050000_feedback_adjustment_scope.sql`; only the lines marked H1 and H2 change.

| | Today | After |
|---|---|---|
| **H1** | A change may carry `target_rir` (0–10), which would overwrite next week's prescribed RIR. The app never sends it. | `target_rir` is refused ("Unexpected field"). Feedback can't change the prescribed RIR. That is owner policy since 2026-12-21: *RIR is the prescribed effort, never a number the lifter corrects.* |
| **H2** | Any value 0–15 per lift is accepted. The app's caps (+1, or +2 on Emphasize, on one lift; cuts of 1) are computed on the phone only. | One adjustment moves a lift by at most ±2 sets and adds at most +2 in all. A bigger change is refused and nothing is changed. |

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

## Tests (real PostgreSQL: `test/pg.hardening.mjs`, plus `test/db.test.mjs` with every migration)

- H1: `target_rir` refused, with or without other fields. Every refusal leaves sets, RIR, flags and the feedback row exactly as they were.
- H2: +3 or −3 on one lift refused; +2 and +1 on two lifts (+3 in all) refused.
- What the app sends is still accepted: +2 on one lift, +1 on two, −1 on two, a flag, and the light-week sets after the last hard week.
- A retry returns false and changes nothing.
- Another account is refused.
- Two connections at the same moment: applied once, the other returns false.
- The rollback file restores the old function exactly (target_rir accepted again), and the migration re-applies cleanly.
- The test fails without the migration ("Missing expected rejection: H1").

## Rollback

`supabase/ops/rollback_20261231000000_progression_hardening.sql` restores the previous function body and grants. There's no data to undo.

## If approved: how it would be applied

1. Re-read the live function definition and compare it with `20261123050000` (no drift).
2. Apply the migration (one statement; takes effect at once; no downtime).
3. Check: the function's definition matches the file; an adjustment from the app still works (recovery gate → next week's sets); a hand-made call with `target_rir` is refused.
4. Undo if needed: run the rollback file.

Authorization required: the owner's explicit approval for this migration, separately from any progression PR.
