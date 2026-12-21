# Woodhouse Lifts — Start Here (handoff for a new chat)

**Current version: 1.22.1 (2026-12-09).** If you are a new chat picking this up: read this page first, then *Woodhouse Lifts — Release & Rollback Playbook* (how every change ships and how to undo it), *Woodhouse Lifts — Training Logic* (the full rules and evidence) and *Woodhouse Lifts — Changelog* (what changed, version by version). All three live in the Google Drive folder **Woodhouse Lifts**; older copies are in its **Archive — earlier versions** subfolder. The repo holds the same files under `docs/` and `CHANGELOG.md`, and the repo copy is the one that changes first.

---

## 0. Status (2026-11-23)

Live: **1.22.1** after this release (rollback points `release/v1.11.0` … `release/v1.22.0`). Database: production has migrations through `20261209000000_hybrid_fork` (applied 2026-12-09 ~20:40 UTC with the owner's approval, after a snapshot at 20:27:46 UTC; the owner's active meso was then forked into a Hybrid Athlete copy, original paused) — check `supabase_migrations` in production before saying a feature is live. Security status and the sign-in review: `docs/SECURITY.md`. The app has no links to Google Drive; the training rules are the in-app page `#/logic` (from `docs/training-logic.md`). Body-area protection shipped in 1.14.0 (§2.2a of the training logic). Next: workout screen → home/library/mesos → install/offline/service worker (rehearse the kill switch first) → onboarding → code quality (module split, CI, linter, one version number, pinned supabase-js). Every release follows `docs/PLAYBOOK.md`; the release log is its §10. User-specific status (accounts, pending data fixes) lives only in the private Drive copy of this page, never in this public repo.

## 1. What it is

An RP-style (Renaissance Periodization-style) hypertrophy app for a small group of private users. It plans mesocycles, suggests weights and reps each week, asks how each muscle felt, and adjusts sets and loads from that feedback. It is an original app: it does not copy RP content.

| Thing | Where |
|---|---|
| Live app | https://anthony-christiansen.github.io/Woodhouse-Lifts/ (GitHub Pages, deploys on push to `main`) |
| Code | https://github.com/Anthony-christiansen/Woodhouse-Lifts (public) |
| Database | Supabase project `dnknmtzcmmdepwheagmq` (free plan) |
| Docs | Google Drive folder "Woodhouse Lifts" (`1ncR6y_wFl5mtZrEhrEzvzD6ojTJ8If9N`), archive subfolder `1qnq-llvi5s__4jfQAZNqXvISdonS3Tv5` |
| Raw history | Private RP exports live only in the private Drive folder, never in this repo. |
| Accounts | Which accounts to use is in the private Drive copy of this page (kept out of this public repo). |

## 2. Ground rules for any change (the owner's standing instructions)

1. **No production data changes or deploys without the owner's approval.** Code deploys (push to `main`) have been approved for this project; **database migrations still need an explicit "approved"** in chat before being applied to prod.
2. Never expose the service-role key or any other secret. Never create, view or type passwords.
3. **Keep old documents.** When a Drive doc is replaced, move the old one to *Archive — earlier versions* with its version in the title. Never trash.
4. **No calendar dates in meso tracking.** Weeks only (Mon–Sun is just "a week"). Run-it-again picks a meso *week*, never a date.
5. **Weight increases: less is more.** Automatic raises are 2.5 or 5 lb, never more than +5 lb (2.5 kg) a week, unless the last workload was Easy **and** the muscle never got sore (then up to +10 lb). Manual bumps are always allowed and only warn.
6. Movements a person wants to avoid (e.g. axial loading) are **per-user preferences** (`profiles.avoid_tags`), never global rules. The app makes no medical decisions.
7. Live logic adjusts **week over week within the current meso**. Historical bests are a *notice only* ("📌 18% below your all-time best — for reference"), never the target.
8. Evidence first: rules should line up with research (PubMed sources in the Training Logic doc §7); where a number is a judgement call, the doc says so.

## 3. How the code is laid out

No build step. Plain ES modules served by GitHub Pages.

| File | What's in it |
|---|---|
| `index.html` | Shell. Loads `styles.css?v=N` and `app.js?v=N` — **bump `?v=` on every release** (now `v=84`; one number for every file, including `theme.js` and `screens/*.js` — see PLAYBOOK step 4). |
| `app.js` (~1,900 lines) | UI + data access. Hash router (`#/`, `#/workout/<dayId>`, `#/workout/<id>/view`, `#/meso/<id>`, `#/new`, `#/templates`, `#/cardio`, settings…). Supabase client, offline save queue, workout logger, recovery gate, builder, home dashboard and drill-downs. `APP_VERSION` constant at the top (now `'1.21.20'`) must match the changelog. |
| `hybrid.js` (v1.22.0) | Pure Hybrid Athlete rules (no I/O): set allocation and RIR for the hybrid copy of a meso, conditioning phases and gates, stop rules. Only used for a meso with `goal = 'hybrid'` (Hybrid Athlete mode, picked in the builder or set by a fork; `variant` only marks a fork). Tests: `test/hybrid.test.mjs`. |
| `screens/hybrid.js` (v1.22.0) | The fork preview sheet, Switch to this program, the hybrid card on the meso page, and the conditioning card on hybrid workouts. |
| `whatsnew.js` | The "What's new" notes shown once on Home after an update (v1.21.19). One entry per release, plain words. |
| `logic.js` (~1,250 lines) | **Pure training engine, no I/O.** Everything testable lives here (see §5). |
| `app.js` (~480 lines) | Since 1.20.3 only the core: DOM handles, helpers (`$`, `go`, `check`, `setHeader`, ratings), per-lift insights, the router + auth, shared queries and analytics. Ends with `route();`. |
| `screens/home.js` | Home, More (explore), post-workout summary, Send feedback, Home drill-downs (`#/stats/…`). |
| `screens/mesos.js` | Mesocycle list, the meso builder, meso detail (incl. early light week). |
| `screens/workout.js` | Recovery follow-ups, the workout logger (Next set bar, fold), cardio. |
| `screens/library.js` | Learn / training logic page, exercise library, injuries & sore spots, Settings. |
| `state.js` | (1.20.3) Shared per-user state: `profile`, `exCache`, `builder` — read directly, changed only via `setProfile` / `setExCache` / `setBuilder` (ES imports are read-only). |
| `net.js` | (1.20.2) Supabase client (pinned 2.119.2) and the offline-safe sync queue: versioned set saving, ordered ops queue for ratings/finish, sync badge, storage fallback. Owns `session` (`setSession`). |
| `icons.js`, `format.js`, `ui.js` | (1.20.1) Icon set; pure formatting helpers; toast, label linking and the accessible sheet. Moved out of app.js unchanged. Every import carries the same `?v=`. |
| `learn.js` | In-app "Learn" explanations and app defaults. |
| `md.js` | Safe Markdown → HTML for the "How it works" page (escapes everything first; only http(s), `#/` and `#section` links). |
| `styles.css` | Styling; phone-first (inputs ≥16 px font, ≥44 px tap targets, small text ≥13 px). Accent colour `--accent` = lime `#9be33c` (v1.11). |
| `supabase/migrations/` | Every schema change, in order (§4). `supabase/seed/` = exercise library. |
| `docs/training-logic.md` | The rules and evidence. Rendered in the app as "How it works" (`#/logic`, via `md.js`), so keep it free of personal information. |
| `docs/HANDOFF.md` | This page. |
| `docs/PLAYBOOK.md` | Release & rollback playbook: approvals, risk tiers, checklist, smoke test, app/DB/data rollback. |
| `supabase/ops/restore_user_from_snapshot.sql` | Tested script that restores one user's data from `backup.snapshot` (preview + `missing`/`overwrite` modes). |
| `CHANGELOG.md` | Every release. |
| `test/` | `logic.test.mjs` (engine), `db.test.mjs` + `db.checks.mjs` + `dbkit.mjs` (fresh DB from all migrations in PGlite), `e2e/*.py` (real Chromium against a mocked Supabase), `restore.drill.mjs` (rollback drill on a throwaway DB), `privacy.check.mjs` (no real emails or ids in this public repo). |

### Release checklist (summary; the full version with rollback is `docs/PLAYBOOK.md`, Drive: *Woodhouse Lifts — Release & Rollback Playbook*)
1. Branch off `main`.
2. Change `logic.js` / `app.js`; add tests.
3. Run **all** suites: `node test/logic.test.mjs`; `node test/db.test.mjs` (needs `npm i @electric-sql/pglite` in `test/`); serve the folder on port 8765 and `for f in test/e2e/*.py; do python3 "$f" | tail -1; done`.
4. Update `docs/training-logic.md`, `CHANGELOG.md`, `APP_VERSION`, and `?v=` in every file (`index.html *.js screens/*.js`).
5. Merge to `main` and push → GitHub Pages deploys in about a minute.
6. If a migration is needed: write it in `supabase/migrations/`, test it in PGlite, **get the owner's approval**, apply to prod, then verify with a rolled-back test (a `DO` block that ends in `raise exception`) so no prod data changes.
7. Drive: move the old docs to the archive folder, upload the new ones.

## 4. Database (Supabase)

Row Level Security is on for every table ("own rows" policies keyed on `user_id`; exercises are readable if shared or your own). Functions are `SECURITY INVOKER` with `search_path = ''`. **All weights are stored in pounds**; kg is display only (`W()` / `toLb()` in app.js; 100 kg ↔ 220.46 lb round-trips exactly).

| Table | Holds |
|---|---|
| `profiles` | One per user (made by `handle_new_user` trigger). `unit` (lb or kg), `equipment` (null = everything), `avoid_tags` (e.g. `axial`). |
| `exercises` | Library: name, muscle_group, load_type (weighted / bodyweight / assisted / cardio), equipment, rep_min/rep_max, `tags` (e.g. axial, compound). Shared rows + per-user rows. |
| `exercise_prefs` | Per-user likes / avoid / substitutions used by autofill. |
| `templates` | Saved meso plans (with `goal`). |
| `mesocycles` | A meso: goal (`hypertrophy` / `strength` / `athletic` / `hybrid` — v1.22.0 Hybrid Athlete mode); status (`active` / `planned` / `paused` (v1.22.0) / `completed` / `abandoned`); hybrid fork columns `forked_from`, `fork_cutoff`, `fork_key`, `variant`, `hybrid` (settings: start_week, phase_offset, impact_cleared, volume_mode); weeks, split, goal (hypertrophy / strength / athletic), priorities per muscle, `client_key` (idempotent create), `carry_meso_id` + `carry_week` (run-it-again source). |
| `workout_days` | One per day per week: week, day_index, label, `started_at`, `completed_at`, `skipped_at`. |
| `workout_exercises` | Exercises on a day with planned sets and `target_rir`, `flag`, `skipped_at` (skipped for that day only; set and cleared by the app's Skip / Undo, v1.21.17). |
| `sets` | Logged sets: set_index, weight (lb), reps, rir (optional actual RIR), duration_min / rpe for cardio, `completed_at`, `based_on` (the server row an edit came from; v1.21.2), `app_version` (the app version that last saved it, ≤ 20 chars, null for older apps; v1.21.11). Deleting a set leaves a row in `set_tombstones` for **365 days** (30 before v1.21.11), so an older offline copy from another phone can't bring it back. |
| `exercise_feedback` | (v1.10) Per workout exercise: workload, joint_pain. One row per exercise per session. |
| `muscle_feedback` | Per day per muscle: pump, workload, joint_pain, performance, `soreness` (rated at the *next* session for that muscle), breathing (cardio), `adjusted` flag. |
| `cardio_sessions` | Stand-alone cardio. |
| `activity_sessions`, `activity_segments` | (v1.23.0 migration) Canonical cardio/athletic record: one activity per session row (several per workout), ordered segments with activity-specific metrics, explicit status, `copied_from` for forks, idempotent `client_key`. Saved via `save_activity_session(p)`. Plan: `docs/activity-model.md`. |
| `conditioning_logs` | (v1.22.0) Hybrid Athlete conditioning per workout day and kind (warmup / aerobic / walk_jog / accel / plyo): minutes, distance, reps, % effort, jump contacts, session RPE, next-day symptoms (0 fine · 1 sore · 2 worse), poor sleep. |
| `backup.snapshot` | Weekly snapshots (`backup.take_snapshot`). |

**Hybrid fork (v1.22.0):** `fork_mesocycle(p)` copies a meso in one transaction (owner-checked, idempotent by `fork_key`, one live hybrid per source, `dry_run` for the preview) and applies the new prescriptions to unstarted days only; `switch_mesocycle(p_to)` pauses the other active meso. Copied rows (`workout_days`, `workout_exercises`, `sets`, `exercise_feedback`, `muscle_feedback`) carry `copied_from`; **every cross-meso history read (`lift_sessions` → `lift_recent`/`strength_summary`, `dashboard_stats`, Home/library queries, cardio totals) must skip `copied_from is not null`** or a workout done before a fork counts twice. Rollback: `supabase/ops/rollback_20261209000000_hybrid_fork.sql`.

**RPCs:** `create_mesocycle` (atomic, idempotent by client_key), `dashboard_stats`, `strength_summary`, `lift_recent` / `lift_sessions` (history with horizon), `apply_feedback_adjustment(p_feedback_id, p_soreness, p_changes jsonb, p_deload jsonb) → boolean` (applies a set adjustment exactly once — locks the feedback row and checks `adjusted`; since 1.21.6 there is no fallback: if the RPC is missing (PGRST202) nothing is written and the app says a database update is needed).

**Migrations applied to prod, in order:** initial_schema → lock_rls_auto_enable → training_logic_v2 → workout_day_skip → cardio_exercises_and_import → templates → cardio_breathing_rating → dashboard_rpc → strength_summary_rpc → weekly_snapshots → p1_reliability → exercise_preferences → lift_recent → lift_recent_horizon → carry_from_week → atomic_feedback_adjustment → exercise_feedback → feedback_adjustment_scope (latest; v1.12.1).

**Offline queue:** every set edit is written to localStorage `wl_pending_sets_v1:<user id>` first (with a version `_v`, never sent), then sent; writes for one set run one at a time in order, and a save only clears the entry if its version is still the newest (v1.12.1). An edit or ✓ made while an earlier save of the same set is still in flight is written to the phone at once (`net.js queueOnly`) and sent when that save lands (v1.21.11; cardio rows too since v1.21.12). If that save is refused, the newer edit is sent at once (v1.21.12). **Old versions:** `version.json` (`latest`, `min`) is read with no cache when the app opens or returns to the front; a newer `latest` shows a Reload bar, below `min` it says an update is needed (v1.21.12). Ratings and finishing a workout go through a second ordered queue `wl_pending_ops_v1:<user id>` (idempotent upserts/updates, sent after sets; v1.12.3). Entries left by a dropped connection are retried; saves the database permanently refuses (SQLSTATE classes 22/23/42) move to a "failed" list instead of retrying forever. Other phone-only settings: `wl_increments` (smallest weight jumps), `wl_session_minutes`.

## 5. The training engine as it stands (1.11.1)

Full rules, examples and sources: *Training Logic* doc. Quick map of `logic.js`:

| Area | Current rule | Key functions / constants |
|---|---|---|
| RIR by week | Ramps toward 0 RIR across the meso; last week is a deload. | `rirForWeek`, `targetRir` |
| Plan building | Split by days (2–6), muscle priorities **Emphasize / Grow / Maintain / Skip** (max 3 emphasized), equipment and preferences, then **fit to time** (trims lowest priority first, fairly; ≤10 sets per muscle per session). Short time → concentrates (small Grow muscles → Maintain) so grown muscles keep a growth level; Maintain ≥ 1 set/week (v1.11.5). Start from Suggested (carries on from the last meso), a template library (focus preset × split, 2×/week rule) or scratch (v1.12.0). | `suggestPlan`, `templateCatalog`, `FOCI`, `fitPlan`, `autofill`, `applyPreferences`, `fitToTime`, `GROW_FLOOR`, `MAINTAIN_WEEK_MIN` |
| Load vs reps | Each lift progresses either by weight or by reps, decided from the meso's own pattern, room in the rep range, and load size (light loads where one step >5% go by reps). | `progressionMode` |
| Step size | ≈2.5% of the load, rounded down to the gym increment, ≥1 increment, **≤5 lb / 2.5 kg**, ≤ your usual jump. Increments default 2.5 lb (dumbbells 5 lb), settable. | `loadStep`, `STEP_MAX`, `setIncrements`, `increment` |
| Speed from feedback | Each lift: its **own exercise rating** (workload, joint pain) capped by the **muscle rating**. Hold (Too much or joint pain ≥2 on the exercise; muscle Too much) · Slow (Pushed my limit; muscle joint pain from another lift) · Normal · **Fast only if exercise and muscle were Easy + never got sore + no joint pain**, never at 0 RIR or on axial lifts. Older sessions without exercise ratings use the muscle rating alone. | `liftSpeed`, `progressionSpeed` |
| Guardrails | Every automatic raise ≤ `safeMax` = smaller of +1 step (≤5 lb / 2.5 kg; 2 steps on a Fast week) and +5%; meso ceiling +20% over week 1 (then reps); ≤+2 reps a week; suggested reps always inside the rep range (v1.23.1, outside the deload; a hold or poor recovery never raises reps just to reach the minimum); a set with no stored RIR is read at its week's target RIR (v1.30.1; holds only when no target is known either); lighter only on comparable evidence (`shortStreak`); last week's set matched by `set_index` (`prevSetFor`); deloads untouched. Manual entries above `safeMax` save and show a "Manual bump" note; >1.5× asks "typo?". | `suggestSet`, `safeMax`, `GUARD`, `weightSanity` |
| Equivalent reps | Changing the weight re-targets reps by e1RM (`w × (1 + (reps+RIR)/30)`), capped at 20 reps+RIR. | `repsAtLoad`, `weightRange`, `e1rm` |
| Sets per muscle | From pump, workload, joint pain, soreness, performance and priority: Emphasize adds when recovered, Grow adds only on a measured stall (no comparison yet = hold), Maintain never adds; a set is added only with joint pain answered 0 (v1.23.1); missing pump/performance never unlocks +2; ≤+2 sets per muscle per week; every change explains itself. | `setAdjustment`, `distributeDelta`, `WEEKLY_STEP_CAP` |
| Lift status | PR / progressing / steady / dip / stalled / regressing judged on raw performance by meso week (not RIR-credited e1RM), plus same-week-last-meso comparison. Orange notice on every set below last week. | `mesoStatus`, `vsLastMeso`, `prsInMeso`, `slipWarnings` |
| Warm-ups | Never logged; rounded to 5 lb / 2.5 kg plates, never below the empty bar. | `warmupPlan` |
| Carry-over | New meso / run-it-again starts from a chosen week of the last meso (up to 2 weeks before the deload), weeks not dates. | `carry_week` in DB |

## 6. Logic that was tried and replaced (and why)

Useful so a future change doesn't reintroduce an old problem.

| Version | What it did | Why it changed | Replaced by |
|---|---|---|---|
| ≤1.3 | "Stalled" = e1RM (with RIR credit) not rising for 2+ weeks. | Flagged normal RP-plan progress as stalled, because RIR dropping each week makes credited e1RM flat. Felt discouraging. | 1.4.0 `mesoStatus`: raw performance by meso week. |
| ≤1.4 | Orange notice only on the first below-last-week set. | Didn't show again on later sets or re-tap (standing knee drive). | 1.4.1: every below-last-week set. |
| ≤1.4 | Load lifts copied the RIR drop as +1 rep at same weight. | Sled 315×27 vs RP's 325×28 — didn't match how weighted lifts progress. | 1.5.0 load-vs-reps modes. |
| 1.5–1.8 | Step = your last observed jump (sled +10 lb). Weekly cap +10%. | History (2,376 changes) showed jumps >4% kept reps only 27–39% of the time vs 94–97% at ≤4%. | 1.9.0: ~2.5% step, ≤5 lb, +5% cap. |
| 1.6–1.9.0 | "Faster" on workload Easy alone (+2 steps, e.g. sled +10). Two-RIR drop = 2 × step. | Owner's rule: never more than 2.5 or 5 lb unless manual, or the work was insufficient **and** never sore. | 1.9.1: `safeMax`, Fast needs never-sore. |
| ≤1.10 | Separate exercise and muscle pop-ups; jargon (RIR) on every screen; the same warnings on Home, meso and workout. | Usability review as a first-time user: ~15 pop-ups per full-body day, alarm fatigue, first set 1.5 screens down. | 1.11.0 combined sheet + All normal, plain language, one place per warning. |
| ≤1.11.0 | Capped re-set kept low reps (95×12 → 97.5×8); light-load steps kept reps (45×12 → 50×12); Grow added sets with no performance data; templates emphasized 4–5 muscles; All normal still needed pump. | Set-by-set comparison with RP on a real meso's week 3 + outside audit + new 6-week simulation. | 1.11.1 re-solves reps after caps and steps, missing data never adds volume, ≤3 emphasized, pump optional. |
| ≤1.9.1 | Feedback only per muscle; joint pain on one exercise held every lift for that muscle. | The owner wanted each exercise rated, plus the muscle. | 1.10.0 `exercise_feedback` + `liftSpeed`. |
| ≤1.8 | "Focus" muscles (on/off). | Too coarse; couldn't say "keep it" vs "grow it". | 1.9.0 Emphasize / Grow / Maintain / Skip (old "focus" reads as Emphasize). |
| ≤1.8 | Fixed set counts regardless of time. | 2-day full body came out at 35–38 sets. | 1.9.0 fit-to-time builder. |
| ≤1.7 | Days in fixed order; recovery asked about "the previous day". | Wanted legs today instead of back. | 1.8.0 any order within a week, read-only preview of later weeks, recovery uses the most recently finished session. |
| ≤1.1 | Run-it-again from calendar dates. | Dates aren't tracked meaningfully. | 1.2.0 pick a meso week. |
| ≤1.7 | Single shared offline queue; retried refused saves forever. | Could mix accounts; stuck retries. | 1.8.0 per-account queue + failed list. |

## 6a. UI conventions (v1.11 usability pass)

Keep these when adding screens, so the app stays usable for someone who didn't build it:
- **Plain words on screen; jargon in ⓘ / Learn.** Use `effortText(rir)` / `effortShort(rir)` ("stop 2 reps short of failure" / "2 reps short") instead of "RIR".
- **Each warning in one place.** Lift trends → the lift's coach note; muscle recovery → the workout's one-line Heads up; everything else → "Things to check" on the meso page. Home only links to it.
- **One pop-up per finished exercise**, with the muscle questions folded in when it's the muscle's last exercise; always offer **✓ All normal**.
- **First set within about one screen**: details go in ⓘ, not on the card.
- Tabs: Home · Workout · Mesos · Library (exercises, templates) · More (learn, stats, settings). Don't duplicate tab destinations inside More.

## 7. Open ideas (not started)

From the second outside review: rest timers, a session summary screen, the option to move the deload earlier, myo-reps. Ask the owner before starting any of them.

## 8. Where to look when something seems off

- **A suggested weight looks wrong:** `suggestionFor` in app.js gathers last week's same-day sets (`prev`), the meso trail, last week's feedback (`prevFb`) and calls `L.suggestSet`. The exercise note shows which rule fired (e.g. "auto increases stop at +5 lb a week").
- **Set counts changed unexpectedly:** `applyAdjustment` in app.js → `L.setAdjustment` / `L.distributeDelta`; the toast explains the rule.
- **Data question:** query Supabase read-only (`select` only) and compare against the Drive CSVs. Never update prod rows without approval.
