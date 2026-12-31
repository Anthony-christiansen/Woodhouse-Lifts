# Woodhouse Lifts — Changelog

Every released version of the app, newest first. Each entry lists what changed for people using the app, what changed underneath (database, logic), and any one-time data operations.

- Live app: https://anthony-christiansen.github.io/Woodhouse-Lifts/
- Code: https://github.com/Anthony-christiansen/Woodhouse-Lifts

Versions follow **MAJOR.MINOR.PATCH**:
- MAJOR: a change in how the training engine or the data works that people will notice.
- MINOR: new features.
- PATCH: fixes.

---

## 1.35.1 — 2026-12-31 · Progression corrections: sets rise for real progress, not for doing the plan

**For people using the app**
- **Doing what was prescribed is "on plan".** Hitting today's suggestion in a block where the target effort rises each week no longer counts as a plateau, so it no longer adds sets. Sets are held instead.
- **A plateau needs two separate weeks.** A muscle trained on Monday and Thursday no longer "stalls twice" in one week. A genuine plateau still adds a set after two separate weeks (and two after three weeks on Emphasize, with full recovery).
- **A drop isn't a plateau.** When performance falls, sets are held, and the note says why. They can rise again once performance holds level for two separate weeks.
- **A repeated drop eases the weight.** Two weeks of falling estimated strength on a lift hold the weight; three weeks take it one step lighter. The prescribed RIR never changes.
- **Your latest feedback counts.** A recent joint-pain report, "Too much", "Pushed my limit" or "still beat up" holds or slows the lift on any day this block, not just the same day next week. A newer answered rating replaces an older one.
- **Unanswered questions never earn extra.** The optional extra rep needs answered recovery and joint-pain questions.
- **"Pretty good" is never easier than "Pushed my limit"** for the same set (issue #99).
- Clearer wording on the training notes, and new programs need at least 3 weeks.

**Underneath**
- Database (applied 2026-12-31, before this release, after owner approval):
  - `20261230000000_performance_on_plan`: the muscle rating can store 2 ("on plan").
  - `20261231000000_progression_hardening`: the recovery adjustment refuses RIR changes, set changes over ±2 per lift or +2 in all, and a light week above the last hard week.
  - No stored row changed. Logged sets, RIR targets, feedback and programs are untouched.
- Older app versions stay safe on the new database: they read "on plan" like "improving" and never add sets for it.
- Weights, reps, the prescribed RIR schedule and holds work as before, apart from the changes above. Hybrid still never adds sets.
- Cache key v=121.

---

## 1.35.0 — 2026-12-24 · Workout header: week, progress bar and save state at a glance (workout UI cleanup, PR 1)

**For people using the app**
- **A compact header at the top of every workout:** "Week 3 of 5", a small chip for the kind of week or program (Light week, Hybrid, Strength or Athletic), and whether your sets are saved.
- **One progress bar for your lifting:** "8 of 20 lifting sets". It counts lifting sets only, so a full bar never means cardio or conditioning is done too. It moves as you log, undo, add or remove a set. Skipped exercises and cardio don't count as done or as planned.
- **Save state you can trust:** "Saved" once the server has your sets; "2 to sync" while they're kept on your phone with no signal; "Not saved yet" if the phone can't keep an offline copy. It never says saved while a set is only waiting on your phone. Screen readers hear the full meaning, and the sync badge at the bottom still explains it in full.
- The top bar shows just the day's name, so it fits on small phones.
- **The header never changes height during a workout**, so a save message appearing can't move the set rows while you tap. Both of its lines stay on one line, even at 320 px.

**Underneath**
- Presentation only. Nothing about what is suggested, logged or saved changes: the same weights, reps, planned RIR and set writes. The header reads the set rows already on screen, the same ones the Next-set bar uses.
- net.js announces sync changes with a `wl-sync` event, which the header listens to. Sync, the queue and saving are unchanged.
- No database change.
- Warm-up and Guide sheets, shorter coaching text, fewer routine toasts and the leg-day-only compact Hybrid card come in later, separate PRs.

---

## 1.34.0 — 2026-12-22 · Conditioning, HIIT & plyometrics: drills logged by time, count or both (owner brief 2026-12-22)

**For people using the app**
- **One list, four groups:** Running sprints, Machine & HIIT, Footwork & agility, and Jumps & landings, on the Cardio page ("Sprints, HIIT & drills") and in Hybrid's "Add sprints, HIIT or drills".
  - New footwork & agility drills: alternating bench toe taps, high knees, lateral shuffles, fast feet, forward / backward quick steps, agility ladder drills, jumping jacks.
  - New jumps: forward / backward and side-to-side line hops, repeated two-foot hops, single-leg hops, tuck jumps. Lateral bounds are now "Skater jumps / lateral bounds".
  - Battle ropes and heavy bag rounds are listed under Machine & HIIT, alongside jump rope and burpees.
  - Each drill has a one-line "What is …?" explanation.
- **Each drill asks only for what measures it:**
  - Timed drills (toe taps, high knees, shuffles, fast feet …) ask for seconds. A count is optional where it means something (toe taps, jumping jacks). The others have no count box at all.
  - Counted drills (snap-downs, vertical, box, tuck and broad jumps, drop landings) ask for reps or jumps, with no time box. Height and distance stay optional.
  - "Either" drills (pogo jumps, line hops, skater jumps, two-foot and single-leg hops, jump rope, burpees) take seconds, a count, or both.
  - Single-leg hops are one leg per set, so they need left or right.
- **Rows have honest names:** "+ sprint" for running sprints, "+ interval" for machine and timed work, "+ set" for jumps. Rows are no longer all called reps.
- **The next row keeps settings, never results:** course, speed, incline, level, side and box height carry over. A carried time that would finish the row on its own (for example "30 s" on a timed drill) is shown as a hint, not filled in.
- **Clear messages for a half-done or wrong row**, shown on the row and on Save: "needs reps", "needs left or right", "jumps must be a whole number 1–500". Nothing invalid or half-done is saved.
- **Several drills in one workout:** Save adds a new session, and the saved ones are listed ("Logged here") with Edit.
  - Edit reopens exactly that session (same client key).
  - Its type is locked, so switching the dropdown can no longer overwrite a saved drill with another one.
  - "New instead" starts a fresh one.
  - Switching type with numbers typed asks before clearing those the new type doesn't use.
- **Fixed:** jump rope and burpee intervals could never be saved, because they needed a count but no count box was shown. They now save with seconds, a count, or both.
- **Hybrid:**
  - The planned "Landing & jumps" item is now the same logger, showing only jumps: sets of jumps, timed sets, or both. There is no RPE box.
  - Saving records the day's jumps: sets done, plus ground contacts where counted (1 per jump or landing; snap-down reps and timed sets add none).
  - A jumps entry logged before 1.34.0 (contacts + RPE) is still shown as it was.
  - Planned accelerations keep their one session and offer running sprints and machine intervals only.
- **Hybrid safety checks see every impact activity:** jumps, footwork & agility drills, jump rope, burpees and sport practice, logged anywhere and whether timed or counted.
  - They count for the next-day question, which now names the activity ("…after your last alternating bench toe taps?"), and for "worse → impact paused".
  - Bike, rower, SkiErg, rope and bag intervals, and steady cardio, don't count.
- **History** lists sprint, HIIT and drill sessions as logged ("2 intervals · 0:30 each (1:00 work)", "2 sets · 20 jumps", "2 sets · 8 hops left, 6 hops right").
- **The week's Cardio page** has a "Sprints, HIIT & drills" card. Its seconds are not added to the cardio minutes, so a counted set of jumps never becomes invented minutes.
- **"Last time"** for a drill shows facts only: no "better" or "worse" from time alone.
- **After the owner's review (2026-12-23):**
  - **"Other / not listed":** log something that isn't in the list under your own name, measured in reps, seconds or both. The name shows in History, "Last time" and Edit, and earlier names are suggested as you type. Its reps are never counted as jumps. "Any jumping or landing?" defaults to "Yes, or not sure", so an unknown movement counts for Hybrid's next-day check; "No" keeps it out.
  - **Delete a drill logged by mistake:** every logged drill has Delete. It asks first, deletes only that one (your other drills and workouts stay), and offers Undo, which restores the same session. Hybrid's day row is recomputed. Offline, the delete waits in the queue in order. If the drill was changed on another device after this phone showed it, nothing is deleted and the delete is kept in Sync problems with the reason.
  - **Two optional questions on every jumping and landing drill,** replacing the "landing 0–2" box: *Pain or discomfort* (None / Mild / Significant) and *Landing control* (Controlled / A little unstable / Poor). They're stored apart, shown in History and "Last time", and reopened by Edit. "Last time" can say to hold or ease (mild pain or a little unstable: keep the same amount; poor landings: same or easier, fewer reps; significant pain: skip impact), never to add. Significant pain on a drill in the last 3 days pauses Hybrid's impact work, like a "worse" next day.
  - **Nothing typed is silently changed:** out-of-range numbers (0 seconds, RPM 300, 2.5 jumps…) stay as typed and are explained with the allowed range. A session over the database's limits (24 hours, 200 km, 5,000 calories) is refused on the form with the reason, never later in Sync problems.
  - **Plainer names and info:** "Pogo jumps (both feet)", "Snap-down landings (no jump)", "Box drop landings (step off, stick it)" — not a depth jump, with snap-downs as the no-box swap. Every jump drill's info has a stop rule. Routine how-to text moved behind "What is …?". Every logger button and control is at least 44 px tall.
  - **Mixed sets read clearly:** "1 set × 10 jumps · 1 set × 0:20 · 10 jumps in all".
- **No automatic progression:** jump counts, sets and seconds never go up by themselves, and Hybrid's jump prescription is unchanged. Nothing about RIR, lifting targets, mesocycles, steady cardio or sprint drop-off changed.

**Underneath**
- **No migration.** Uses `activity_sessions` / `activity_segments` and `save_activity_session` as they are:
  - a row's seconds go in `duration_s` and its count in `reps`;
  - the session's `reps` stays the number of rows (sprints / intervals / sets), as before;
  - the session's `contacts` is the counted ground contacts, or null.
  - Hybrid's jumps use slot `plyo`.
  - Read-only check of production (no data changed): no saved session is affected by the new meanings.
- `activity.js`:
  - one `drill()` builder declares each drill's fields, what completes a row (`need`), its count label and contacts per count, impact, row word and description;
  - new `PICKER` / `pickable` (the four groups), `countsForImpact`, `rowWord`, `repInvalid` / `repProblem` (plain-words messages), `drillTotals` / `drillLine` / `drillSummary` (nothing estimated), `DRILL_SLOTS`.
  - `repComplete` honours `need` and the value limits. Sprint and machine rules are unchanged.
- `screens/sprint.js`:
  - several sessions per workout, day or (on the Cardio page) today;
  - explicit Edit / New, with the type locked under a saved session;
  - queued saves are listed and edited with the same client key;
  - row hints; the info line.
- `screens/hybrid.js`:
  - the impact query no longer filters `category = 'athletic'`; the catalog decides;
  - the jumps item mounts the logger (jumps only) and bridges to the day's `conditioning_logs` jumps row;
  - accelerations and jumps rows both count once.
- `screens/library.js` (History), `screens/home.js` (week's Cardio page), `screens/workout.js` (Cardio page card title), `styles.css` (the "Logged here" list, 44 px targets).
- Tests:
  - new `test/e2e/drills270.py` (60 checks): the four groups and drills, time-only / count-only / either, no pre-completed rows, several drills with Edit and locked type, partial / fractional / one-leg rows refused, jump rope time-only, Hybrid impact detection (toe taps and jump rope yes, bike no), the Hybrid jumps item and its day row, an older jumps row shown, History and the week page, "Last time", offline save + reload + edit with the same client key, 320 px, labels. On 1.33.0 it fails at its first drill.
  - `test/activity.test.mjs`: the drill contracts, limits, totals (no estimates), impact classes and row words. On 1.33.0 it fails (no impact rule).
  - `test/e2e/sprint248.py`: four groups; editing reuses the client key through Edit.

**Rollback:**
1. Revert the merge, bump the patch version and every `?v=`. There is no database step.
2. Drill sessions saved meanwhile stay in `activity_sessions` and in "Download my data".
   - 1.33.0 shows none of them in History, and treats the new types as unknown in the logger.
   - Hybrid's jumps row keeps the sets and contacts written for those days.

## 1.33.0 — 2026-12-22 · Remove an exercise from today, or from today and every later eligible workout (owner decision 2026-12-22, UX-EX-01)

**For people using the app**
- **A visible Remove button (×)** on every exercise, next to Replace and Skip. Before, "Remove … from today" was a link at the bottom of Replace's sheet, shown only in some cases. Replace's sheet now links to Remove.
- **Two choices:** "Remove from today" or "Remove from today and N later workouts" (this day of the week, in this program).
  - The sheet lists the exact weeks that change ("Day 1: Week 3, Week 5").
  - It also lists the weeks that are kept and why ("Kept: Week 4 (started)").
  - Nothing changes until you choose.
- **History is never deleted:**
  - Today's exercise is removed only if none of its sets is logged and it isn't rated. Otherwise it stays today ("It stays today: you've logged 2 sets of it today") and only later weeks are offered.
  - A later week is changed only if its workout isn't completed, skipped or started, and the exercise there has no set (logged or not) and no rating.
  - A workout is never left empty: a day's only exercise is kept (use Skip workout instead).
  - Workouts hidden by an early light week are left alone.
- **Atomic, in the database:** the check and the removal happen in one database transaction, with the workouts and rows locked (`remove_planned_exercises`). A set saved at the same moment on another phone is either saved first (the row is then kept, "has sets") or refused by the database and kept in that phone's Settings → Sync problems. A logged set is never deleted. Sets still waiting to sync on this phone keep their row.
- **Kept, and named:** anything the database refuses is listed in the notice ("2 kept (has sets, started)"). If everything is refused: "Nothing was removed: … is protected (has sets)".
- **Retries are safe:** each tap has a request id. No signal: "not removed yet", the sheet stays, and tapping again reuses the id, so it can never remove twice.
- **Undo** (`undo_exercise_removal`) puts back the same rows (ids, targets, positions, notes), in one transaction. It never writes into a workout finished, skipped or hidden since, never adds a second copy of an exercise put back meanwhile, never changes any other row, and says what it couldn't put back.
- Until the migration is applied, Remove says "Removing isn't available yet — nothing was changed" and changes nothing. The app never deletes these rows itself any more.
- The "sets waiting to sync" badge no longer covers an open sheet's buttons (it sat above every sheet).
- **Unchanged:** other exercises' targets, progression, the RIR schedule, Skip, Replace, and the exercise library. Library hide/delete is draft PR #87, kept separate.

**Underneath**
- **Migration `20261222020000_remove_planned_exercises.sql`** (needs separate approval to apply; nothing else in the schema changes):
  - table `exercise_removals` (the removed rows and the answers, for Undo and retries), row-level security "own removals", closed to signed-out callers;
  - `remove_planned_exercises(ids, today, request)` and `undo_exercise_removal(removal)`: security invoker (row-level security applies), `search_path ''`, executable by signed-in users only. Locks the workout days then the rows `FOR UPDATE`, in id order; checks in later statements; deletes the eligible rows; records the answer.
  - Refusal reasons: has sets, rated, skipped, workout done / skipped / hidden / started (today's row may be on a started workout), only exercise that day, not found (another account's, or already gone), listed twice.
- `screens/workout.js`: `openRemove()` keeps its preview read; the choice calls the function (with a request id reused on retry) and leaves out rows with queued sets; Undo calls `undo_exercise_removal`. The direct `delete()` and the upsert Undo are gone.
- `styles.css`: Remove gets the 44 px target rule; the sync badge is hidden while a sheet is open.
- `export.js`: the data export includes `exercise_removals` (your removed rows). **So the migration is applied before this version is deployed** (the export reads every table and fails as a whole if one is missing); rollback goes the other way.
- Tests:
  - new `test/pg.removeex.mjs` (real PostgreSQL, 3 connections, 254 checks): a set save racing the removal both ways, a workout started during the removal, a double tap, two requests, a workout finished during Undo, 200 random interleavings (every accepted set kept), every refusal reason, completed history byte-identical, Undo exact and idempotent, other accounts and signed-out callers, deleting an account, rollback and re-apply. Runs in CI.
  - new `test/e2e/removeex269.py` (40 checks): the button and preview, one function call and no direct delete, history kept, refusals named, queued sets kept, offline and retry with the same request id, the function missing, Undo (offline, partial), 320 px, keyboard. On 1.32.1 it fails at its first step.
  - `test/e2e/midmeso150.py`: "remove from today" goes through the function.
  - `test/e2e/mock-supabase.js`: the two functions (`__RM_REFUSE`, `__UNDO_RES`), `__LATER`, `__SETS_OF`, `__DAYS_OF`; deletes record their `.in()` ids.

**Rollback:**
1. Revert the merge, bump the patch version and every `?v=` (Remove then goes back to the 1.32.1 Replace-sheet link).
2. Then (after the reverted version is live, since 1.33.0's export reads the table), only if the migration was applied, run `supabase/ops/rollback_20261222020000_remove_planned_exercises.sql`. It drops the two functions and the table, and changes no workout, row or set.
3. Rows already removed stay removed (they had nothing logged); after step 2 they can be put back with Replace/Add, not Undo.

## 1.32.1 — 2026-12-22 · One ✓ logs one set (owner decision 2026-12-22, UX-LOG-01; first, isolated part of workout UI cleanup PR 1)

**For people using the app**
- **One tap.** A ✓ on a set whose reps box is blank logs the suggested reps the box shows, at the prescribed RIR. Before, the first tap only filled the box and asked for a second tap ("Tap ✓ again"). The ✓'s label already states the exact numbers ("Log set 3: 70 lb × 10 reps at 2 RIR"), and the Next-set bar's Log is the same single tap.
- **Typed reps are logged as typed** (10 suggested, 12 done → 12), always with the prescribed RIR. There is still no RIR control.
- **Still asks, never invents:** no suggestion → "Enter reps first"; a weighted lift with no weight → "Enter the weight first".
- **A fast double tap logs one set** instead of logging and then undoing it. A deliberate later tap still undoes, as before.
- **The suggested reps are easier to see:** the blank reps box shows them in the same muted italic as a suggested weight, at full opacity.
- **Screen readers** hear "Logged set 3: 70 lb × 10 reps at 2 RIR" after the tap, through a polite live region, with no extra visible toast.
- **Unchanged:** suggestions and progression, the RIR schedule, the save payload, the offline queue and its idempotency, undo, ratings, and the saved/pending/failed states.

**Underneath**
- `screens/workout.js`:
  - `save()` drops the `_confirmSug` two-tap branch;
  - the ✓ ignores a second tap within 700 ms of logging;
  - a new `announce()` (a hidden live region, `#logLive`).
- `styles.css`: the reps placeholder style.
- Tests:
  - new `test/e2e/onetap268.py`: row ✓, typed reps, the Next-set bar, double tap and undo, offline then online, asks for reps or weight, no RIR control, the screen reader announcement. 23/23 on 1.32.1; on 1.32.0, 6 checks fail (one tap, the prompt, offline).
  - `test/e2e/logset250.py`: its two "tap ✓ again" checks are replaced by the new rule.

**Rollback:** revert the merge, bump the patch version and every `?v=`. Tier A, no database change; logging goes back to two taps.

## 1.32.0 — 2026-12-22 · "Pushed my limit" progresses conservatively; one more rep at the same target RIR (owner decision 2026-12-21)

**For people using the app**
- **"Pushed my limit" no longer cancels progress.** Before, it took one rep off the week's effort step, so 70 × 10 at 2 RIR stayed 70 × 10 when the target moved to 1 RIR. Now it keeps the step as reps at the same weight (70 × 11). On machines and cables it still adds the rep instead of weight (300 × 11, where "Pretty good" gets 307.5 × 10). If that rep would pass the top of the range, it takes the smallest weight step instead.
- **One more rep at the same target.** When this week's target RIR is the same as last time's, "Pretty good" and "Pushed my limit" suggest one more rep at the same weight (70 × 10 → 70 × 11), for each set from what that set actually did. Only when the rating and the joint-pain answer were given (no pain), performance wasn't down, the muscle wasn't still beat up, and the lift's reps didn't fall or stay flat last time; never in the light week or week 1 of a block. No rating: last time's set, as before. "Easy" is unchanged.
- **At the top of the rep range** the extra rep becomes the smallest weight step, with the reps re-fitted (bench 185 × 10 on 6–10 → 187.5 × 9), under the same caps (about 2.5 % a step, ≤ +5 % a week, ≤ +20 % over the block's week 1, 2.5 lb grid). If even that step is too big (70 → 75 lb dumbbells, +7 %), it holds at the top and says so. The old "+1 rep" note that appeared without a rep is gone.
- **Light machine weights:** when the next weight step is over 5 % (45 → 47.5 lb) on a week whose target came closer to failure, the app said "adding reps instead" but kept the same reps. It now adds them (45 × 14 → 45 × 15).
- Unchanged: "Too much", joint pain, still beat up and performance down with soreness hold; the RIR schedule, saved targets, logged sets and set counts; the weekly and block caps.

**Underneath**
- `logic.js`: `liftSpeed` adds `addRep` (and `noAddWhy`); new `declining(trail)` ('down' / 'flat' / null); `suggestSetCore` passes `plusOne` and no longer gives "slow" −1 rep; the load path for "slow" keeps the step as reps, or the smallest increment at the top of the range; `suggestSetRaw` adds the same-target rep and its notes; the capped no-raise branch adds the effort step's reps. `screens/workout.js` passes `declining` from the lift's trail. `docs/training-logic.md` §4.3b: the decision tree and worked examples.
- Tests: new `test/progression.test.mjs` (the owner's six scenarios + "Pretty good" never less progressive than "Pushed" over every weight, rep and target combination; 6 of 7 sections fail on 1.31.0) in CI's engine job; new `test/e2e/pushed267.py` (the workout screen, per set, for six ratings; 5 of 30 checks fail on 1.31.0). `test/logic.test.mjs`: the old "pushed limit: match last week" check now expects the step to be kept; the longitudinal weekly-cap check uses the engine's real cap (`safeMax`, v1.23.1) instead of a flat 5 lb; the closed-loop simulation passes `declining` like the app and counts misses per block.

**Rollback:** revert the merge, bump the patch version and every `?v=`. Tier A, no database change; suggestions go back to 1.31.1's.

## 1.31.1 — 2026-12-21 · Plain-language error messages (owner decision 2026-12-21, found in the workout UI review)

**For people using the app**
- Messages about a failed save, delete, switch, replace or create now explain the problem in plain words instead of showing the raw database text (e.g. `new row violates check constraint "sets_reps_check"` becomes "the server didn’t accept one of the numbers — check them and try again"). Sentences the app's own database functions write on purpose ("This meso changed since you opened it — nothing was changed") are shown as before.
- Settings → Sync problems shows the plain reason and keeps the code and raw message under "Technical detail".

**Underneath**
- New `errors.js` (pure): `plainError(err, what)` and `techDetail(err)`; `isNetErr` now lives there (`net.js` re-exports it). Every toast that showed `error.message` uses `plainError`, which also writes the full detail to the developer console. The refused-change list stores `_error` (plain) and `_detail` (technical); older entries still show as they were.
- No change to what is saved, queued, retried or kept aside; no database change.
- Tests: new `test/errors.test.mjs` (every raw PostgreSQL/PostgREST error class stays out of the message; every message our own migrations raise is kept; a source scan fails on any toast or error screen showing a raw `.message`). `test/e2e/savestate208.py` now checks the plain reason and the "Technical detail" line.

**Rollback:** revert the merge, bump the patch version and every `?v=`. Tier A, no database change.

## 1.31.0 — 2026-12-21 · RIR schedule with one 0-RIR week; recovery never changes the prescribed RIR (owner policy 2026-12-21, PR B)

**For people using the app**
- New plans follow the owner-approved schedule (hypertrophy, Standard effort): 3 wk 3·0·light, 4 wk 3·2·0·light, 5 wk 3·2·1·0·light, 6 wk 3·3·2·1·0·light, 7 wk 3·3·2·2·1·0·light, 8 wk 3·3·2·2·1·1·0·light — exactly one 0-RIR week, right before the light week. Effort-mode floors (Main lifts ≥1, Conservative) and the Strength, Athleticism and Hybrid limits are unchanged.
- Feedback no longer holds next week's RIR. The four cases that did (joint pain 3, "still beat up", performance down with poor recovery, workload "Too much") now hold last time's weight and reps; set changes are as before. The toast no longer says "RIR held".
- **Existing plans keep their stored targets.** Nothing in the database changes here. A separate reconciliation tool for future, unstarted workouts (PR D, #96) is kept as a draft and has not been run: a read-only check on 21 Dec found no future workout that needed a change, so it is held for a future need (owner decision).
- **Every screen shows the same RIR for a week.** The meso overview, the home "This week" card, the week view and the "start from which week" sheet now read each week's saved targets (the numbers the workout screen logs at) instead of recomputing the schedule, so an existing plan never shows the new schedule in one place and its saved targets in another (owner requirement for releasing #95 with #96). This also fixes an older mismatch: plans built with the Main-lifts or Conservative effort mode showed the Standard numbers in the overview.
- **Hybrid weeks show their saved range.** Where a week's main lifts are saved at different targets (Hybrid: legs 3, upper body 2), the overview, home and week view show that range ("2–3 reps short") instead of a fixed "2–3" label or one number, so they always contain what each workout shows. Weeks with one saved target still show one number.
- **An exercise added mid-plan takes the saved target of its kind** (main or accessory) that day, else that week — in plans built before 1.31.0 and in Hybrid plans too — and the schedule only when none is saved. Before, it took the schedule's number, which could put two different targets for the same kind of lift on one day.

**Underneath**
- `logic.js`: `rirSchedule(weeks)` (new) and `rirForWeek` use it; `setAdjustment` returns no `holdRir`; `progressionSpeed` returns a hold for soreness 3 and for performance −1 with soreness ≥ 2; the +2-rep cap also corrects the "Same weight, N reps" note (found by the new tests: a 3 → 0 step said 9 reps while suggesting 8). `screens/workout.js`: the feedback write no longer sends `target_rir` (and no longer reads the source day's RIR).
- `logic.js` `weekRirFromTargets` (most common saved main-lift target; schedule only when a week has none) and `app.js` `mesoWeekRir` (one read-only query) feed `screens/home.js` and `screens/mesos.js`. New browser test `test/e2e/rirdisplay264.py` (3 of its checks fail on the code before this change). `logic.js` `savedRirFor` and `lo`/`hi` on `weekRirFromTargets`; `app.js` `weekEffortShort`/`weekEffortText`/`weekRirLabel`; the add-exercise sheet reads the saved targets. New browser test `test/e2e/rirscreens266.py` (36 checks: active, paused and Hybrid plans, weeks with a mix of old and new targets — a reconciliation delayed or stopped partway — overview = home = week view = workout, and added exercises; 10 fail on the code before; the mock gains a test-only `__WE_RIR` hook).
- Tests: new `test/rirpolicy.test.mjs` (58,414 checks; RIR-14 overview = saved targets; RIR-01 schedule × 5 goals × 3 effort modes × main/accessory × lower/upper; RIR-02/09 recovery; RIR-03/04 actual reps at the prescribed RIR, incl. 90 × 12 @2 → 90 × 13 @1; RIR-05 per-set matching; RIR-06 repeated targets; RIR-07 2.5 lb grid; RIR-12 note consistency; RIR-15 properties). The RIR-01, RIR-02/09 and RIR-15 sections fail on 1.30.1. In CI's engine job.

**Rollback:** revert the merge, bump the patch version and every `?v=`. Tier A, no database change.

## 1.30.1 — 2026-12-21 · Older sets count at their week's planned RIR; clearer "more reps" note (owner report and decision 2026-12-21)

**For people using the app**
- Owner report: Cable Lateral Raise 5 lb × 6 and Leg Press 150 lb × 7/6/6 last week (3 reps short) → today (1 rep short) asked for 8–9 reps with the note "last time's reps-left wasn't recorded". The +2 reps came from the planned effort (3 → 1 reps short), not from missing data; the note blamed the wrong thing and implied the lifter should record RIR.
- RIR is the prescription, never a number you set. A set logged before 1.23.1 (19 Dec) has no RIR stored; it is now read at that week's planned RIR, exactly like a newer set (which stores the target when logged). So older workouts progress normally (same weight and more reps, or more weight at the top of the range) instead of holding.
- When the reps go up only because this week is closer to failure, the note says so: "Same weight, 8 reps — today is 1 rep short instead of 3". The "reps-left wasn't recorded" text is gone everywhere.
- Logged sets are never changed (an older set stays stored without RIR, also when edited).

**Underneath**
- `logic.js`: `suggestSetCore` reads `prev.rir ?? prevTargetRir` (replaces the R75-04 "no evidence" rule; only with no stored RIR AND no week target does the weight hold, with a neutral note); `shortStreak` counts an older set at its week's target; `suggestSetRaw` adds the "today is N reps short instead of M" note when the reps rise only by the RIR change at the same weight. No database change.
- Tests: `test/logic.test.mjs` — the owner's two lifts (3 → 1 short: 5×6 → 8, 150×7 → 9, 150×6 → 8, with and without stored RIR, exact note); 3,150 property cases that a null RIR gives exactly the recorded-at-target suggestion; 840 cases that no RIR and no target never raises or lowers in range; no source file contains "reps-left wasn't recorded". The new section fails on 1.30.0. Doc: training-logic §5a.

**Rollback:** revert the merge, bump the patch version and every `?v=`. Tier A, no database change; older sets go back to holding the weight.

## 1.30.0 — 2026-12-21 · Suggested weights in pounds are multiples of 2.5 lb (owner decision 2026-12-21)

**For people using the app**
- Every suggested weight in pounds is a multiple of 2.5 lb: 121 → 120, 123.4 → 122.5, 124 → 125, and a weight halfway between rounds up (121.25 → 122.5).
- How you progress is unchanged. The app decides to go up, stay or go down exactly as before; only a weight that changes is rounded, keeping that decision. A "stay" is exactly what you did last time, even off the 2.5 lb steps (121 stays 121, 12 lb dumbbells stay 12), a drop stays a drop, and a raise never goes past the usual +5 % a week (or the program's +20 % ceiling). When no 2.5 lb step fits under that limit (21 lb → 22.5 would be +7 %), the weight stays at exactly 21 and reps carry the progress, as the app already does for light dumbbells.
- Settings → Smallest weight jumps: the pound choices are 2.5, 5 and 10 lb (the 1 lb choice is gone). A 1 lb you saved earlier is read as 2.5 lb; kilogram choices are unchanged.
- What you logged is never changed, and you can still type any weight. "Range today", the weight window and the light week use the same steps (rounded inward or down, never wider or heavier). Kilograms are unchanged (no 2.5 kg steps).

**Underneath**
- `logic.js`: `setIncrements` reads any saved jump under 2.5 lb as 2.5 lb (the saved setting in `wl_increments` and training history are untouched); `screens/library.js` offers 2.5/5/10 lb. `suggestSet` now passes the engine's own result (`suggestSetEngine`, unchanged) through `lbRecommended` (pounds only; a hold returns last time's weight exactly; weighted lifts and added load on bodyweight lifts; assisted lifts and loads under 2.5 lb as they were). `weightRange` and `recommendedRange` round inward in pounds; the "about X lb by hand" hints use the same steps. Always computed from the logged weight, so nothing accumulates. No database change, no change to progression decisions (checked on 120,000 engine cases).
- Tests: `test/lbgrid.test.mjs` (the owner's table, halfway, up/same/down, the +5 % cap and meso ceiling, held at a limit (exactly last time's weight), off-grid holds 121/12/120, small lifts, light week, ranges, saved 1 lb jumps, kg unchanged, switching units; 120,000 property cases comparing the rounded and unrounded engine; fails on 1.28.0); e2e `lbgrid263.py` (11: a set typed at 71 lb still reads 71 and is saved as 71, the engine holds and the next suggestion is exactly 71, "Range today" 70–72.5; on-grid history unchanged; Settings shows no 1 lb jump, a saved 1 lb shows as 2.5 lb and is not rewritten; 4 fail on 1.28.0). The existing engine suites pass unchanged (including 374,400 property cases and the long-term simulation). Doc: training-logic §4.6.

**Rollback:** revert the merge, bump the patch version and every `?v=`. Tier A, no database change; suggestions go back to the gym-increment numbers.

## 1.29.0 — 2026-12-21 · Start a suggested plan without the editor (readiness plan O3, owner's acceptance requirement)

**For people using the app**
- After the five setup questions, **Build my plan** shows the suggested plan in plain words: the goal in the setup's own words, how many weeks, days and minutes, then each day with its exercises and sets. Nothing is created yet.
- **Start this plan** creates it and opens it, ready for the first workout. **Customize** opens the existing editor with the same plan (exercises, sets, days); it is offered, never required.
- If a day has no exercise that suits your equipment and sore spots, the plan says so and Start waits until Customize fills it.
- No signal on Start: "No connection — nothing was saved. Tap Start this plan again…"; the retry can't make a duplicate.
- This completes onboarding's acceptance requirement: a beginner can sign up, answer the setup questions and start a usable program without the advanced builder.

**Underneath**
- No second plan engine: the quick view is a view of the builder (`screens/mesos.js`, `quick()`), using the builder's own suggestion, autofill and time fit (`buildFit`) and its own `create()` (one `create_mesocycle` call with an idempotency key). `screens/setup.js` sets `quick: true` and the goal's plain label. No database change.
- Tests: e2e `start261.py` (21 checks, fails on 1.28.0: the beginner path, the started plan identical to what the editor creates from the same answers, Customize, no signal and retry, focus, 44 px, 320 px); `setup257.py` updated (Build now shows the plan; Customize → Back reaches the builder's first step with the answers filled in).

**Rollback:** revert the merge, bump the patch version and every `?v=`. Tier A, no database change; setup then ends in the builder again.

## 1.28.0 — 2026-12-21 · First-run setup: five plain questions (readiness plan O2; ONB-01, ONB-02)

**For people using the app**
- A new account's **Build my first plan** now opens a short setup, one topic per screen: your goal (Build muscle; Get stronger; Build muscle and improve athletic performance; Improve power and speed (experimental), each with a plain explanation of the training it includes), how much lifting you've done (plus how much the app should explain, suggested from that), equipment, your week (days, minutes, sore spots), then a plain summary. **Build my plan** opens the plan builder with everything filled in; nothing is created until you start the plan there, exactly as before. **Skip, I'll set it up myself** goes straight to the builder.
- Every answer is a setting the app already had, so nothing is asked twice: equipment and sore spots are the ones in Settings; experience, workout length and the detail level are saved to your account.
- Experience, workout length and effort mode now follow the account (ONB-01): a phone that has none takes them from the account; a phone that has its own keeps it. The builder's own taps also save them to the account.
- No signal on **Build my plan**: "Not saved", nothing changes, your answers stay.
- Existing accounts with a plan see no change.

**Underneath**
- New `screens/setup.js` (route `#/setup`) and `account-prefs.js` (`hydrateFromAccount`, `saveToAccount`, `syncQuietly`; auth user metadata keys `experience`, `session_minutes`, `effort_mode`). No database change.
- The plan still comes from the existing builder and engine; setup calculates nothing. Goal labels are the owner's approved wording (2026-12-20).
- Tests: `test/setup.test.mjs` (the engine reaches neither module; account values fill gaps only and are validated; setup writes only existing settings, the same way Settings does) and e2e `setup257.py` (46 checks).
- **Onboarding is not complete with this release (owner's acceptance requirement).** A beginner must be able to accept a recommended plan without entering the exercise editor; the editor stays available through **Customize** but is never required. This release still ends in the existing builder. That is follow-up O3, a separate PR.

**Rollback:** revert the merge, bump the patch version and every `?v=` (§6.2). Tier A. Saved metadata keys are simply ignored; the welcome button goes back to the builder.

## 1.27.0 — 2026-12-20 · How much the app explains: Guided, Balanced or Detailed (readiness plan O1)

**For people using the app**
- Settings → **How much the app explains**: Guided, Balanced or Detailed. Display only: your plan, weights, sets and RIR are identical in every view. This release adds the setting; the Guided and Detailed workout views come in later releases, so for now all three look the same.
- Everyone starts on **Balanced** (what you see today). The choice is saved to your account (it follows you to another phone). No signal or a refused save says "Not saved" and keeps your previous choice.

**Underneath**
- New `detail.js`: `detailOf(session)` (missing/unknown → balanced), `saveDetail` (`sb.auth.updateUser({ data: { detail } })`, which merges into the existing metadata), `markDetail` (`<body data-detail>`). No database change: auth user metadata, as the plan proposed (no new column).
- Engine invariance: `test/detail.test.mjs` fails if logic.js, hybrid.js or activity.js, or anything they import, reads the setting (mutation-checked); e2e `detail255.py` (22 checks) compares the same workout's targets under all three levels.
- Test mock: `auth.updateUser` and `user_metadata` (`__META`, `__metaWrites`, `__UPDATE_ERR`).

**Rollback:** revert the merge, bump the patch version and every `?v=` (§6.2). Tier A, no DB change; a saved `detail` key in user metadata is simply ignored.

## 1.26.0 — 2026-12-20 · Cardio logs the machine's own numbers (CAR-03, owner decision 2026-12-20)

**For people using the app**
- A workout's cardio exercise logs what the machine shows on each bout: treadmill = minutes, mph (km/h in metric) and incline %; assault bike = minutes and average RPM, with watts, calories and resistance level optional; stationary / spin / recumbent bike = RPM and level; rower = metres and watts; elliptical = level and RPM; stair climber = level; walk / run outdoors = distance. Generic cardio (Zone 2 Cardio, your own) asks which machine.
- Hybrid easy aerobic: pick the machine, then minutes and its numbers (same fields).
- RPE is optional, not removed: under each bout ("optional"), and under easy aerobic. Minutes alone log a bout. Earlier RPE stays and shows.
- A bike's speed is never asked for or compared (not a meaningful measure on a stationary bike).
- "Last time" shows the latest earlier session on the same machine.

**Underneath**
- New pure module `cardio-measures.js` (fields per machine, unit conversion, ranges matching the database checks, the saved session).
- The numbers are saved with the existing `save_activity_session` function into `activity_sessions` / `activity_segments` (migration 20261217000000, already in production): one steady-cardio session per workout cardio exercise (slot `we:<workout exercise id>`) or per Hybrid aerobic slot (`aerobic`), replay-safe by client key, through the offline queue. A number typed is read at once, so a redraw after the set's save can't lose it.
- Minutes and RPE stay where they were (`sets.duration_min` / `sets.rpe`, `conditioning_logs.minutes` / `session_rpe`), so weekly totals, history, cardio load (RPE × minutes, when RPE is given) and every training calculation and safety rule are unchanged. Nothing reads activity-session minutes into a total.
- Sprint "last time" ignores steady sessions (like with like).
- **No database change.** Tests: `test/cardiomeasures.test.mjs` (25), `test/cardiomeasures.check.mjs` (13, real save function on a fresh database), e2e `car259.py` (33); cardio227, audit222, journey225 and hybrid238 open "optional" before typing an RPE.
- Not in this release: the stand-alone Cardio page still asks RPE (its table requires one; changing that needs a migration).

**Rollback:** revert the merge, bump the version and every `?v=`. Tier A, no DB change; saved machine numbers stay in activity_sessions, unused.

## 1.25.1 — 2026-12-20 · Accessibility gate that really fails (A11Y-01)

**For people using the app**
- The Mesocycles list reads each program exactly as shown: name, dates, plan and status. Before, its spoken label left out the "Balanced · 5 wks · 4 days/wk" line (WCAG 2.5.3, Label in Name).

**Underneath**
- `screens/mesos.js`: the program button no longer has an `aria-label`, so its name is its visible text.
- `test/e2e/a11y.py` now exits 1 on any serious or critical axe violation. Before, it printed FAILURES and still exited 0, so CI counted a real violation as a pass.
- Audit of every browser test for the same kind of false pass:
  - `auth.py` checked only page errors and the expired link. It now also asserts sign-up, resend, back-to-sign-in, unconfirmed sign-in and the confirmation redirect.
  - `reset.py` now asserts the prefilled email, the reset-email call and the password update. Before, these were printed only.
  - The other files already set their exit code from their results.
- New `test/e2e-exit.check.mjs` (run in CI with the engine tests) fails if any browser test can't fail by its exit code.
- `mesodates245.py`: the screen-reader check now checks the visible text and that no `aria-label` overrides it.
- Regression: the new `a11y.py` exits 1 on the old Mesos screen and 0 on the fixed one. `e2e-exit.check` fails on the old `a11y.py`.

**Rollback:** revert the merge, bump the patch version and every `?v=` (§6.2). Tier A. No data change.

## 1.25.0 — 2026-12-20 · Download my data (readiness plan PRIV-01, part 1)

**For people using the app**
- Settings → **Your data** → **Download my data**: one JSON file with every row your account holds (programs, days, exercises in them, every set, ratings, exercises you added, favourites/exclusions, templates, cardio, conditioning and activity logs, feedback you sent, deleted-set markers, profile). The shared exercise library and other accounts' data are never in it.
- Read-only: nothing is written. All or nothing: if any read fails (no signal, a server error) no file is offered, and it says "Not downloaded". If changes on this phone are still waiting to sync, the note says they aren't in the file yet.

**Underneath**
- New `export.js`: `EXPORT_TABLES` (table, owner column, unique paging key), `collectExport` (every read filtered on the owner column on top of row-level security, ordered, paged 1000 at a time; refuses any row that isn't yours), `downloadJson`.
- `test/export.check.mjs` (all migrations, PGlite): every public table with a `user_id`/`owner_id` column (and profiles) must be listed, with a unique paging key; as each of two accounts the exact page query returns all of its rows and none of the other's; signed out reads nothing. Mutation-checked (dropping a table from the list fails it).
- `test/export.test.mjs` (paging past 1000, owner filter on every read, failure → no data, leaked row → refused; mutation-checked) and e2e `export256.py` (33 checks: the file, isolation, read-only, failures, unsynced note, keyboard, 44 px, 320 px).
- Test mock: `.range()` paging honours `.eq()` (`__ranges`, `__LEAK`).
- No database change, no new server function.

**Rollback:** revert the merge, bump the patch version and every `?v=` (§6.2). Tier A, nothing stored.

## 1.23.4 — 2026-12-20 · The app picks its database from its own address (readiness plan: separate staging)

**For people using the app**
- Nothing changes on the real site. The app now refuses to start at any address other than the official one, so a copy of it can never send a sign-in or a set to the wrong place.

**Underneath**
- New `env.js` chooses the backend from the page address when the database client is created (`startEnv()` in net.js): the real site uses production exactly as before; **localhost never uses production** (owner review): it needs an explicit test project (the test suite's mock declares a fake one, `globalThis.__WL_TEST_ENV`, honoured only on localhost; a configuration naming the production project or key is refused), else the staging project once configured, else it refuses to start; a staging host uses the staging project (empty until the owner approves creating it, so staging refuses to start); any other host shows "can't start here" and stops loading, so no database client is created.
- `net.js` and `app.js` read the project URL, publishable key and `SITE_URL` from it (same values in production). A staging copy shows a "TEST SITE" bar and "TEST —" in the title.
- Tests: `test/env.test.mjs` (address → backend table, staging guards); e2e `env254.py` (an unknown address doesn't start and makes no network call; the real address starts; staging banner). Setup plan: `docs/STAGING.md`.
- No database change.

**Rollback:** revert the merge, bump the patch version and every `?v=` (§6.2). Tier A, no DB change.

## 1.23.3 — 2026-12-20 · Cardio saves you can trust (audit 2026-12-20 CAR-01/02)

**For people using the app**
- **Save cardio** can't save the same session twice: the button shows "Saving…" and is disabled until the save finishes.
- **No signal?** The session is kept on your phone ("Saved on this phone — it syncs automatically"), shown in Recent as **waiting to sync**, counted in this week's minutes, kept through a reload, and sent once when you're back online. Before, it showed "TypeError: Failed to fetch" and nothing was kept.
- If the server refuses a session, it says so, keeps what you typed and lets you try again. Minutes (up to 600) and heart rate (30–230) are checked before sending. Deleting with no signal says so instead of failing silently.

**Underneath**
- `screens/workout.js` `renderCardio`: saves go through `durableWrite` (the offline queue) as an **upsert by an id made on the phone** (`onConflict: 'id'`), so a double tap, retry or offline replay can't create a second row; queued sessions are overlaid on the list and totals until they land; a session waiting to sync has no delete button. `screens/sprint.js` exports its `uuid()` helper.
- Tests: e2e `cardio253.py` (28 checks; 6/25 pass on 1.23.1 — the two-phone case was added after).
- No database change (`cardio_sessions.id` is the primary key, so the upsert needs no new column).

**Rollback:** revert the merge, bump the patch version and every `?v=` (§6.2). Tier A, no DB change; sessions saved by 1.23.3 are ordinary rows.

## 1.23.2 — 2026-12-20 · One program at a time (audit 2026-12-20 MESO-01/02/03)

**For people using the app**
- A day in a **paused** program, or in a **planned** program while another one is running, opens read-only with "Switch to …". Switching pauses the running program, exactly as it is, then the day opens to log. Before, the planned program was made active next to the running one (two current programs), and a paused program's day started and took sets with no notice.
- This is checked on the workout screen itself, so a saved link or the browser's back button can't get round it. Nothing is written when such a day opens: a workout already in progress in a paused program, and its sets, stay exactly as they are.
- **Mark complete** asks first (a completed program can't be switched back to).

**Underneath**
- `screens/workout.js` `renderWorkout`: the gate runs before any write; a planned program with nothing else running starts through `switch_mesocycle` (was a direct `status: 'active'` update). The switch button calls `switch_mesocycle` (pauses the other active program in one transaction); no signal → nothing changes and it says so.
- `screens/mesos.js`: confirm on Mark complete.
- Tests: e2e `meso252.py` (31 checks; 13 fail on 1.23.1, including the double-active write, the paused start and the unconfirmed complete).
- No database change. Production check (read-only): no account has two active programs.

**Rollback:** revert the merge, bump the patch version and every `?v=` (§6.2); back to `release/v1.23.1`. Tier A, no DB change.

## 1.23.1 — 2026-12-19 · Audit 2026-12-19 P0 (training logic + UI/UX)

Two audits (Drive: "QA audit & adaptive progression specification", "UI/UX audit"); P0 items. No database change.

**Training logic (`logic.js`)**
- **LOG-01** (owner's choice): `loadStep` ≈ 2.5 % of the load, no flat 5 lb `STEP_MAX`; `safeMax` = one step (two on "faster"), never > +5 % (`AUTO_MAX_PCT`); a next increment > 5 % → no automatic raise (`loadJumpTooBig`): reps inside the range, hold at the top with "step up by hand … about N reps there". `recommendedRange` top = the 5 % limit.
- **LOG-02**: `liftSpeed` reads exercise joint pain before the missing-workload exit (pain 3 + workload null → hold).
- **LOG-03**: `setAdjustment` adds sets only with joint pain answered 0 (new rule 14 "not recorded — held"); "faster" needs pain answered 0.
- **LOG-06** (lifter report, hip thrust 90 → 85): top set under the range once → same weight, aim for the minimum; lighter only after two sessions running (`shortStreak`), far below the range, a deload, or week 1 of a new block with +2 RIR.
- **LOG-07** (owner's rule): RIR is the prescribed effort, never a number the lifter corrects — a logged set records the reps performed at the target RIR (90 × 10 at 0 RIR, 12 done → 90 × 12 at 0 RIR). Older sets without RIR stay null.

**Sprints / Hybrid (`activity.js`, `screens/sprint.js`, `screens/hybrid.js`)**
- **SPR-01**: drop-off uses one metric per session (`sessionMetric`); invalid / zero values excluded, no NaN.
- **APP-02 / UX-10**: `repComplete` / `repMissing` — required numbers per type, "needs time", partial reps block saving; persistent labels; one save request at a time; a queued offline save is shown and edited with the same `client_key`; local training date.
- **HYB-01**: athletic `activity_sessions` (Cardio page / extra sessions) feed the next-day question and "impact paused"; the answer is saved on that session; the plan's gates are advice — every type is loggable; profile units.

**Workout screen (`screens/workout.js`, `app.js`)**
- **UX-01 / UX-19**: ✓ on a blank reps box fills the suggestion and asks for a second tap; the Next-set bar shows "… × 10 reps at 2 RIR" and logs in one tap.
- **UX-02**: each row keeps the RIR it holds (`data-rir`; `na` = an older set logged without one); editing never back-fills. The set-1 "reps left" `<select data-rir1>` is removed (review R75, owner rule); `rirFor()` returns the target for a new set or the stored value for a logged one.
- **UX-03**: + set clears identity (`data-sid`), RIR, save flags, direction marks and renumbers every label.
- **UX-17**: `aria-current` on the tab bar; ✓ `aria-pressed` + "Log set 3: 90 lb × 12 reps at 2 RIR" / "logged — tap to undo"; cardio inputs and RPE buttons labelled.

**Review R75 corrections (2026-12-19, Audit Status Log)**
- **R75-01** (LOG-03): `setAdjustment` adds a set only with joint pain answered 0; pain 1 → new rule 15 "some joint discomfort — sets held" (was +1). Pain 2/3 rules unchanged.
- **R75-02** (LOG-06): (a) `shortStreak(trail, ex, { weight, inc })` counts only comparable, confirmed exposures — within one increment of today's base weight, completed, same slot, not a deload week, target RIR within 1, RIR on record; the first non-comparable entry stops the count. Trail entries carry `rir`, `targetRir`, `deload`, `completed` (`addTrail`). (b) `prevSetFor(sets, n)`: last week's set by `set_index`, else the nearest logged set below, else the top set — used by `baseFor` and the ▲/▼ marks (was array position, so a skipped set 2 borrowed set 3). (c) the far-below re-solve uses the reps PERFORMED (`prev.reps < min − 3`), not reps predicted from the RIR change; a shortfall only from a higher target RIR holds the weight within a block (90 × 8 @ 0 → target 5: 90, was 80). Deload, week 1 of a new block +2 RIR, and a genuinely mismatched weight still lower it.
- **R75-04** (LOG-04): a set with `rir: null` (logged before 1.23.1) is no evidence for an automatic raise — no load add in either mode, no "faster" step, no extra rep; reps progress at the same weight inside the range, else hold ("last time's reps-left wasn't recorded — same weight; it progresses from your next logged session"). Display estimates (`repsAtLoad`, `weightRange`) still use the target.
- **R75-05** (LOG-01): `suggestSet` clamps the suggested reps to `[rep_min, rep_max]` on every path except deload (its own plan). 300 × 20 @ 2 → target 1: 307.5 × 15 (was × 20) with "matching last time's effort needs a bigger jump than the automatic 5% — about 340 lb would fit 8–15". A raise that would leave the reps under the range keeps last time's weight. Logged reps are never truncated. Replaces the v1.11.1 "reps never below last week at a heavier weight" rule where the two conflict. Owner review: pain, "Too much" and poor recovery outrank the minimum — a hold (speed `hold` / `jointHold`: joint pain 2+, exercise or muscle "Too much") keeps the reps you did, and poor recovery (`poorRecovery`: the muscle's recovery answer was 3) doesn't raise reps under the range at the same weight. Only a normal, recovered session may go past +2 reps to reach the minimum (200 × 7 on 10–20 → 200 × 10; "Too much" → 200 × 7).
- **R75-03** withdrawn by the owner (no per-set RIR override).

Tests: logic (updated for the new step rule + audit block + R75 block with 374,400 property cases; older assertions that relied on a null RIR raising the load or on reps above the range were updated to the new contract), activity rules (SPR-01, completeness), e2e `audit249.py` (14), `logset250.py`, new `r75_251.py` (skipped-slot matching, range clamp, 25 reps saved untruncated); `rel18`, `rel19`, `midmeso150`, `workout200`, `forkcarry243`, `sprint248` updated.

**Rollback:** `git revert d644236` (squash merge of PR #75, so no `-m 1`), bump the patch version and every `?v=`, push (§6.2); rollback point `release/v1.23.0` = `e16881d`. Tier A, no DB changes: sets saved by 1.23.1 (reps at the prescribed RIR) stay valid in 1.23.0.

## 1.23.0 — 2026-12-19 · Sprints & HIIT logger (owner request)

- `activity.js`: new **Sprints & HIIT** group — 17 options, each `objective` (no RPE / % effort fields) with an `output` rule: treadmill sprints (speed + seconds held), accelerations / open (turf, field, track) / flying / hill sprints and track repeats (distance + time → speed), shuttles / change of direction / stairs (time, lower better), sled (load + distance + time), deceleration (stop distance + landing), assault bike / spin sprints (watts, RPM, calories), rower / SkiErg sprints (500 m split, watts), jump rope / burpee intervals (reps per interval). `repOutput`, `dropOff` (stop at ≥ 10 % below today's best rep), per-rep speed in `summarize`, and comparisons only at the same rep distance / length.
- `screens/sprint.js`: the logger — type picker (running sprints vs machine & HIIT), rep rows with only that type's numbers (mph, yd, sec, watts, RPM, split), live speed and drop-off per rep, "stop here" at 10 %, "Last time" for the same type and course, remembers your type; saves one `save_activity_session` (client_key: offline replay / edits never duplicate). Typing updates text in place (no re-render that would drop the next box's input).
- Where: Cardio page ("Sprints & HIIT"); Hybrid Athlete leg day — the Accelerations item is the logger (running sprints), and the bottom card has "Add a sprint / HIIT session" (machine HIIT only unless impact is cleared and allowed today). Saving the Accelerations item also marks the day's `conditioning_logs` accel row (reps, distance) so the clearance and next-day checks keep working; it holds no minutes, so it never adds cardio time.
- `net.js`: queued operations can be a replay-safe database function (`kind: 'rpc'`).
- Uses the activity tables live since 2026-12-19. No database change.

## 1.22.8 — 2026-12-19 · Sprints and jumps after lifting (owner choice)

- Hybrid Athlete: only the warm-up renders above the lifts. Accelerations and jumps join the bottom card (renamed "Conditioning · after lifting" when they're in it), ordered sprints/jumps first, then aerobic/walk-jog. Prescription text says "After lifting — stop if you're slowing down / landings get heavy or sloppy."
- Trade-off noted: research favours sprint/plyo work fresh (before lifting); the owner chose lifting first. Stop rules on landing quality and speed stay.
- No database change.

## 1.22.7 — 2026-12-19 · Cardio after lifting; miles to the tenth

- **Workout order:** cardio exercises sort to the end of every workout (lifts keep their order) — lift first so strength work isn't done fatigued. Hybrid Athlete: the conditioning card splits — warm-up, accelerations and jumps stay above the lifts (they need freshness); easy aerobic and walk-jog render in a new "Cardio · after lifting" card below the last lift. Readiness (sleep toggle, next-day check, safety) stays in the top card.
- **Units:** Hybrid walk-jog distance is typed in miles (step 0.1), accelerations in yards; stored in metres as before (`toMetres` / `fromMetres` in `screens/hybrid.js`). Sprint prescriptions read in yards. Cardio page distance: step 0.1, miles or km.
- No database change.

## Database — 2026-12-17 · Cardio & athletic activity model (audit 2026-12-15 PR C: WL-04, WL-07)

No app change yet (no version bump). Foundation for the cardio/athletic rework; plan in `docs/activity-model.md`.
- Migration `20261217000000_activity_sessions` (**not applied; needs the owner's approval**; additive and harmless to 1.22.x): `activity_sessions` (one activity per row, several per workout; explicit `status`; planned vs actual; lineage `copied_from`; idempotent `client_key`; legacy provenance), `activity_segments` (ordered warm-up / work / rest / cool-down or per-set rows with the metrics that fit the activity), `save_activity_session(p)` (one transaction, replay-safe), `fork_mesocycle` copies sessions + segments once, snapshots/restore/loader/drill include both tables.
- `activity.js` (pure): catalog of ~45 activities in 8 groups with per-activity fields and measures, unit conversions, intervals with per-round overrides, totals, internal load, like-for-like comparison, treadmill ↔ assault-bike swap that keeps time and effort.
- Tests: DB "ACTIVITY SESSIONS" block (two activities per workout, segments, replay, explicit completion, limits, two-account isolation, fork once, snapshots), `rollback.activity.check.mjs` (with data), `activity.test.mjs`, restore drill (15 tables) — all in CI.

**Rollback:** `supabase/ops/rollback_20261217000000_activity_sessions.sql` (snapshot first; drops the two tables).

## 1.22.6 — 2026-12-15 · "Slept poorly" is a readiness answer, not a logged activity (audit 2026-12-15 WL-01)

**For people using the app**
- Ticking **Slept poorly** on a Hybrid Athlete workout no longer marks the first conditioning item "logged", and no longer clears what you'd logged on it (it re-saved the row with empty fields). It only turns sprints and jumps off for the day; unticking turns them back on.
- **Log** with nothing entered is refused instead of saving an empty "logged" item.

**Underneath**
- `hybrid.js` `hasActivity(row)`: done = minutes, distance, reps, contacts, RPE or % effort recorded. Used for the "logged" badge and for which earlier sessions count as impact sessions (the next-day question, the impact pause).
- `screens/hybrid.js` sleep toggle: no row yet → upsert of `poor_sleep` only; a row exists → targeted `update` of `poor_sleep` (+ `updated_at`) by id; queued offline like other writes. The card's own re-renders no longer throw when offline.
- Production check (read-only): no conditioning rows exist yet, so nothing to clean up.
- Tests: browser `sleep246` (13; 6 fail on 1.22.5, including the erased minutes).
- No database change.

**Rollback:** revert the merge (back to 1.22.5).

## 1.22.5 — 2026-12-15 · Dates on mesocycles (audit 2026-12-15 WL-09, a user's request)

**For people using the app**
- Every meso shows a date line so two with the same name can't be confused: **"Started Dec 3, 2026 · Last trained Dec 12"** (your first and last actual workouts), or **"Created Dec 14, 2026 · Not started"** (+ "Planned start …" for a planned meso), or "No dates recorded". No end date is guessed from the planned weeks.
- Shown on the Mesocycles list (inside each group, newest start first; ties by latest training), the meso page, All-time totals → By mesocycle, and the builder's "Carry on from last meso" (now names which meso).

**Underneath**
- `format.js`: `localDay` (date-only values are local calendar days — no one-day slip west of UTC; timestamps are the local day they happened), `fmtDay`, `mesoDates`, `mesoOrder` (total order: start, latest training, created_at, id).
- `app.js` `mesoRanges()`: first/last finished, non-skipped workout per meso in **one** paged two-column query (not one per meso). The meso page and totals reuse rows they already load.
- Tests: `test/dates.test.mjs` (in CI; runs in America/Denver: date-only and evening-UTC cases, same names + same created_at, planned/not started/no dates, year change, ordering), browser `mesodates245` (14: duplicate names, order, planned, no end dates, groups kept, screen-reader labels, 320 px phone, meso page, totals, builder).
- No database change.

**Rollback:** revert the merge (back to 1.22.4).

## 1.22.4 — 2026-12-09 · Light-week weights go down on light bars (bug report)

**For people using the app**
- On a lift marked Barbell that you do under 45 lb (an EZ bar, a fixed bar, or plates-only logging), the app no longer forces suggestions up to 45 lb. Example: an EZ-bar preacher curl at 20 × 6 got a light-week suggestion of 45 lb; it's now 15 × 3 (80% of the weight, half the reps). Lifts done on a 45 lb bar still never go under the empty bar.

**Underneath**
- `logic.js` `barFloor(ex, unit, lastWeight)`: the 45 lb / 20 kg floor applies only when the last weight was at or above it; used by the light-week plan, normal suggestions, the "one step" guard and warm-ups.
- Affects any lift marked Barbell done under 45 lb / 20 kg (EZ / fixed bars, plates-only logging).
- Tests: `logic.test` "V1.22.4 BAR FLOOR" (EZ 20 → 15 in a light week; a hard week isn't forced to 45; a 45 lb-bar lift still floors at 45).
- No database change.

**Rollback:** revert the merge (back to 1.22.3).

## 1.22.3 — 2026-12-09 · Week 1 of a Hybrid copy starts from the right session (bug report)

**For people using the app**
- Week 1 of a Hybrid Athlete copy now carries each lift from the **same day of the meso before the fork**, like any new meso. Before, the "previous meso" was taken to be the original (its days finished most recently — they're the same workouts the copy has), so a later day's lifts started from an earlier day's numbers that same week instead of last meso's same day. Switching back to the original doesn't carry from its copy either.

**Underneath**
- `screens/workout.js` week-1 carry: a meso, its `forked_from` original and any forks of it are one "family"; the family's days are never the previous meso (`.not('mesocycle_id','in', family)`, plus a client-side check). Weeks 2+ were not affected (they use the same meso's same day last week).
- Reported case: a lift's week-1 starting numbers on a later day came from an earlier day of the same week; details are in the private Drive log.
- Tests: browser `forkcarry243` (6 checks; 3 fail on 1.22.2), `carry232`/`fresh231`/`weight236` unchanged in meaning (their old-meso fixtures now use a separate meso id, as in real data).
- No database change.

**Rollback:** revert the merge (back to 1.22.2).

## 1.22.2 — 2026-12-09 · Safer Replace (independent audit 2026-12-08, F04)

**For people using the app**
- **Replace** with logged sets asks first, naming how many sets (and the rating) it removes. It waits until that exercise's sets have synced, doesn't start without signal, and if the switch fails after the sets were removed, puts the same sets back. If only the later weeks fail, today stays replaced and you're told the later weeks still have the old exercise.

**Underneath**
- `screens/workout.js` Replace: flush this exercise's queued sets first (refuse if any remain — they used to be deleted from the phone's queue *before* the switch, so a failure could lose them); `confirm()` naming the count; `navigator.onLine` check; `delete … select('*')` keeps the removed sets/rating and a failed or row-less `update … select('id')` upserts them back with `based_on = id` (the delete guard's "the deleted row itself" case); the phone's queue for that exercise is cleared only after the switch succeeds; later-weeks read/update failures are reported, not thrown.
- Tests: browser `replace242` (18 checks; 12 failed on 1.22.1 first — incl. an unsynced set wiped from the phone), DB "F04" block (deleted rows come back with the same ids and values through the delete guard).
- Proposed, not done (needs an approved migration): one `replace_workout_exercise(p)` database function doing it all in a single transaction.
- No database change.

**Rollback:** revert the merge (back to 1.22.1).

## CI — 2026-12-09 · Every test runs to completion; a cancelled run can't count as a pass (independent audit 2026-12-08, F02)

No app change (no version bump).
- **Why:** the tests for 1.21.20 on `main` (d136905, run 47908530643) were *cancelled*, not passed: "The job has exceeded the maximum execution time of 20m0s" — about 5 min of setup, then ~14 min of browser tests one after another, and the suite keeps growing. Pages deployed anyway, so that release never had a completed green run.
- **Now** (`.github/workflows/tests.yml`): engine/database/drill/privacy/names checks in one job (20 min limit); the 65+ browser test files in **4 parallel shards** (25 min limit each, each test's time printed, logs kept 14 days); and a final **"all tests passed"** job that is red unless every job succeeded *and* the shards together ran every `test/e2e/*.py` exactly once. Nothing was removed or allowed to fail. A newer push to the same PR cancels the older PR run; runs on `main` are never cancelled that way.
- **Release gate:** PLAYBOOK §4 step 7a. Proposed (needs the owner's OK, it's a repository setting): require "all tests passed" on `main`, and deploy Pages only after it.
## 1.22.1 — 2026-12-09 · Hybrid Soccer → Hybrid Athlete; muscle joint pain follows corrections both ways (independent audit 2026-12-08, F01 + F03)

**For people using the app**
- **Hybrid Soccer is now "Hybrid Athlete"** (owner request): the same mode, named for what it is — lifting to build and keep muscle alongside any sport or athletic training. Warm-ups say "Sport warm-up"; a new hybrid copy is named "<meso> — Hybrid Athlete". Nothing about how it trains changed; the database value is still `hybrid` (and `variant = 'hybrid_soccer'` for forks), so existing hybrid mesos keep working.
- The muscle's joint pain (the worst of today's exercises, not asked since 1.21.20) now follows a re-rated exercise **down** as well as up, and leaves out an exercise you skipped (Undo puts it back). Before, correcting a mistaken "A lot" left the muscle at "A lot", which could cut next week's sets or hold a lift.

**Underneath**
- `screens/workout.js` `syncDerivedJoint(m)`: recomputes the worst of today's rated, non-skipped exercises after an exercise re-rating or a Skip/Undo, and writes it only when it changed — as a targeted `update` of `muscle_feedback.joint_pain` for that day + muscle (`durableWrite` kind `update`, row filter `workout_day_id` + `muscle_group`), replacing the partial upsert. Other columns are untouched; offline it waits behind the rating it follows; a missing row is kept aside (never recreated as a half-rated row).
- Tests: browser `rate239` (14 checks: [3,0]→3, lower to 0, raise to 2, no write when unchanged, skip/undo, offline order) — 8 failed on 1.22.0 first; DB "F03" block (one column changes, the rest byte-identical; a merge upsert also keeps them, but would create a half row when the row is gone; owner only). `rate237` reads update filters too.
- A muscle joint pain entered directly (the old question, or before any exercise was rated) is a floor: an exercise rating can raise it but never erase it (only values that were derived are re-derived). `rate239` (17 checks) covers it; `offline123` caught it.
- No database change. No change to set-adjustment thresholds.

**Rollback:** revert the merge (back to 1.22.0); no data to undo.

## 1.22.0 — 2026-12-09 · Hybrid Soccer mode, and a Hybrid Soccer version of a meso (owner request)

**For people using the app**
- **Hybrid Soccer is a mode** you pick when building a meso (next to Hypertrophy, Strength and Athletic). It drives the feedback and progression: legs/core start at ≈55% of the usual sets and upper body ≈80%, legs/core stay 3 reps short and upper body at least 2, weights progress as usual, and when your ratings would add a set the note says "Hybrid Soccer: sets don't go up automatically — held".
- **Make a Hybrid Soccer version…** on a meso page. The copy runs in Hybrid Soccer mode. A preview shows exactly what happens before anything is written: what's copied (workouts, logged sets, ratings, the workout in progress), that the days, exercises and their order stay the same, and a per-muscle table of weekly sets now vs hybrid vs the starting guide ranges. "Create" makes the copy and makes it your current program.
- **Only the unstarted weeks change** in the copy: legs about 55% of the sets, upper body about 80%, every exercise keeps at least one set and never more than before, lower body 3 reps short, upper body 3 then 2, and sets never go up automatically. Default "Keep the most muscle" (per muscle, whichever of ≈55/80% or the guide ranges keeps more sets); "≈55% legs · 80% upper" and "Fit the guide ranges" are the alternatives.
- **Your original meso is kept** (paused) with everything in it. **Switch to this program** on either one moves between them; each keeps its own place. A workout done before the copy counts once in Home stats, records and history.
- **Conditioning card** on hybrid workouts: easy aerobic on upper days, a soccer warm-up on leg days, and walk-jog, accelerations and jumps that build in phases — only after you tick "cleared for impact" on the hybrid meso. Log minutes, distance, reps, % effort, jump contacts and effort (RPE); say how you felt the next day ("worse" pauses impact work), and mark poor sleep (no sprints or jumps that day). Stop rules and emergency signs are on the card.

**Underneath**
- Migration `20261209000000_hybrid_fork`: `mesocycles` gets `forked_from`, `fork_cutoff`, `fork_key`, `variant`, `hybrid` and the `paused` status; `copied_from` on `workout_days`, `workout_exercises`, `sets`, `exercise_feedback`, `muscle_feedback`; new table `conditioning_logs` (RLS own rows, included in snapshots, the restore script, the backup loader and the drill). `fork_mesocycle(p)` (one transaction, owner check, source row locked, idempotent by `fork_key`, one live hybrid per source, refuses a fork of a fork, validates the plan: unstarted, non-cardio, 1 ≤ sets ≤ original, RIR ≥ 2; `dry_run` for the preview) and `switch_mesocycle(p_to)`. `lift_sessions` and `dashboard_stats` skip copied rows; so do the Home, library and cardio-total queries.
- Goal `hybrid` (`logic.js` `GOALS.hybrid`): `weeklyTarget` (legs/core ×0.55, upper ×0.8), `targetRir`/`effortRir` take the muscle (legs/core 3, upper floor 2), `goalSetDelta` (no automatic increases), used by the feedback adjustment, the builder and Add exercise. The goal checks on `mesocycles` and `templates` allow `hybrid`; the fork sets it; a hybrid meso (forked or hand-built) can't be forked again. Rollback turns `hybrid` mesos/templates back into hypertrophy.
- `hybrid.js`: pure rules (allocation, RIR, light week, guide mode, conditioning phases and gates). In a hybrid meso, feedback can hold or cut sets but not add (`applyAdjustment`). Normal mesos and the bodybuilding engine are unchanged.
- Tests: DB "HYBRID FORK" block (dry run, refusals with nothing written, owner only, original intact + paused, same shape, week 1 copied exactly, ratings copied, only unstarted days changed, no double counting, idempotent, no fork of a fork, branch isolation, switch, cutoff, conditioning constraints and RLS); `rollback.fork.check` (with data; snapshots still work after rollback); `hybrid.test.mjs` (now in CI); browser test `hybrid238` (54 checks: fork, switch, conditioning, building a meso by hand in Hybrid Soccer mode, and the same rating adding a set in hypertrophy but holding in Hybrid Soccer); `whatsnew233` now works across a minor version.
- `version.json` `min` → 1.22.0: an older app open on a phone would count copied workouts twice in its stats once a hybrid exists, so it shows "Update needed".
- **Deploy order:** apply the migration **before** merging (the new queries read `copied_from`).

**Rollback:** revert the merge (back to 1.21.20) first, then run `supabase/ops/rollback_20261209000000_hybrid_fork.sql` after a snapshot (paused mesos become completed; conditioning logs are dropped).

## 1.21.20 — 2026-12-07 · Fewer repeat rating questions; no screen jump; Replace search above the keyboard; weights follow set 1 (owner reports)

**For people using the app**
- **Muscle ratings ask less.** When you finish the last exercise for a muscle, the muscle section no longer asks joint pain — it shows the worst joint pain from that muscle's exercises today (and goes up if you re-rate one with more pain later — it never goes down, so pain you reported can't disappear). Workload for the muscle is still asked, because all of today's sets together can be harder than any single exercise, but it starts on your hardest exercise answer, so usually it's already right. Pump is unchanged. "All normal" still finishes it in one tap.
- **No screen jump after ✓.** Logging the first set of the next exercise folds the finished one above it; the screen used to slide past where you were (iPhone has no automatic correction for this). The set you just logged now stays exactly where it was.
- **Searching in Replace / Add an exercise works on iPhone.** The pop-up sat behind the keyboard and shrank and slid with every letter. It now sits on top of the keyboard and keeps its size while you type.
- **Weights follow set 1.** Changing a set's weight fills the later open sets — now also when they were empty (an exercise with no history yet). A weight you typed on a later set, and finished sets, are never changed.

**Underneath**
- Ratings (`screens/workout.js`): `askKeys`, `deriveJoint`, `exAnswers`; muscle `joint_pain` = max of today's exercise `joint_pain`; muscle `workload` pre-selected to the max exercise workload until you change it. Cardio, and phones where exercise ratings can't be read, ask as before. **Training rules unchanged** — next week's sets still come from the muscle's workload, joint pain, pump, recovery and performance; only where joint pain comes from changed (docs/training-logic.md).
- Scroll: the fold step measures the set you just logged before and after and scrolls by the difference. Sheets: `ui.js` follows `visualViewport` (`--kb`, `--vvh`, `--vvt`) and keeps the sheet's height once you type in it. Weights: `data-typed` marks a weight you typed; empty later sets now follow.
- New browser tests `scroll234` (12), `kbsheet235` (20), `weight236` (9), `rate237` (23) — each failed on 1.21.19 first.
- No database change.

## 1.21.19 — 2026-12-04 · "What's new" card after an update (owner request)

**For people using the app**
- After an update, a **What's new** card pops up once on Home with what changed, in plain words. Tap **Got it** (or close it) and it won't show again until the next update. It never pops up over a workout — it waits until you're on Home.
- **Settings → What's new** opens it again any time; **All changes** still links to the full changelog.
- The first time, it catches you up on the last few updates (Skip, and the 1.21.18 fixes). A brand-new account doesn't get it — there's nothing to catch up on.

**Underneath**
- New `whatsnew.js` (one plain-language entry per release, newest first) and `whatsNew()` in `app.js`. Remembered per account on this phone (`localStorage`), so nothing is stored in the database.
- New check `test/whatsnew.check.mjs` in CI: the current version must have an entry, newest first, with no developer words. Release checklist step 4a in the playbook.
- New browser test `whatsnew233` (18 checks): first time, Got it, closing another way, reload, last seen the previous version, already current, new account, never over a workout, Settings reopens it.
- No database change.

## 1.21.18 — 2026-12-03 · No negative flags for heavier weight or a new meso's fresh start; Replace and Add fit on screen (owner reports)

**For people using the app**
- **Heavier weight, fewer reps is no longer marked as falling short.** When you add weight and your reps drop, the reps arrow next to the set is grey (tap it: "heavier weight, so fewer reps is expected"), there's no "under last week" message, the exercise pill reads **● Heavier · +5 lb, −2 reps/set** instead of **▼ −2.8%**, and the workout summary says "Heavier — fewer reps is expected" instead of ▼ and "An off day happens". Before, the reps arrow stayed orange unless the strength estimate held within 1%. Fewer reps at the *same* weight still shows the orange ▼. Assisted lifts are unchanged (more assistance is easier).
- **Week 1 of a new meso now takes each exercise from the same day of the last meso.** If you did a lift on two days (for example low-incline DB press at 75 lb on chest day and 60 lb on upper day), the new chest day used to start from whichever session was most recent, which could be the wrong day's lighter weight. Now each day starts from its own day, like weeks 2+ already do. (Owner report.)
- **A new meso starts lighter on purpose, so week 1 shows no negative flags.** Compared with the end of your last meso, set arrows are grey ("new meso, starts lighter on purpose"), the pill reads **● New meso**, the summary says "New meso — starts lighter than the last one ended, on purpose", and there's no "% below your all-time best" note. A stall or drop from the *previous* meso is no longer carried in as a "Same as the last 2 weeks" / "% under 2 weeks ago" warning or a Stalled / Down pill on Home — trends start again from the new meso's own weeks.
- **Replace an exercise / Add an exercise:** after you pick an exercise, the list shrinks and the sheet scrolls so both **Just today** and **Today and every later week** are fully on screen. Before, with a full exercise list, the choices sat below the bottom of the sheet — on a phone only "Just today" showed and the sheet looked cut off.
- The sheet's height now follows the part of the screen you can actually see on iPhone (Safari's toolbar no longer covers its bottom).

**Underneath**
- `styles.css`: sheet `max-height` also in `dvh`; `.rp-list.picked` shrinks the list after a pick. `screens/workout.js`: `showChoices()` used by Replace and Add.
- New browser test `replace229` (28 checks; tall and short phone, real-size exercise list): both choices fully visible after a pick, the sheet fits on screen, the picked exercise stays highlighted, the pick can be changed, and both choices still save. Mock hook `__LIB_EXTRA` for a bigger library.
- Heavier-weight display: `updateDirs`, `exerciseTrend` (`heavier`), `trendHtml`/`trendText`, the summary's lift rows and muscle words (`screens/home.js`). Display only for heavier weight — next week's weights and sets still use the strength estimate as before.
- **Training rule change (fresh start):** a week-1 result below the last meso's end is saved as "no comparison" instead of "below", so the planned reset can't count toward a stall or cut next week's sets. Results above it still count as up. `liftInsights(…, { meso })` turns a previous meso's stalled / down / dipped status into "New meso".
- New browser test `carry232` (5 checks): same-day carry-over wins; with no same-day session the most recent is still used.
- New browser test `fresh231` (14 checks, week 1 with a carried-over last meso; new mock hook `__CARRY`).
- New browser test `arrow230` (15 checks): heavier-with-fewer-reps shows no orange ▼ anywhere (set arrows, toast, pill, summary, muscle line); same-weight-fewer-reps still does.
- No database change.

## 1.21.17 — 2026-12-02 · Skip an exercise for today (owner request)

**New: Skip.** Every exercise in a workout in progress, lifts and cardio, has a **Skip** button next to Replace.
- Nothing logged yet: the exercise folds to "Skipped today".
- Some sets already done ("skip the rest"): those sets are kept, and it reads "Skipped today after 2 of 4 sets".
- **Undo** brings it back as it was.

A skipped exercise:
- doesn't ask for its rating;
- isn't counted in "N of M exercises rated";
- isn't offered in the Next set bar;
- isn't counted by Finish's "N sets are not checked off";
- shows as "skipped" in the summary.

It's left out of the muscle performance comparison. If every exercise for a muscle was skipped and no set was done, that muscle isn't rated and no performance is saved for it, so skipping never counts as a stall. If the muscle was trained by another exercise, its questions still come, folded into that exercise's pop-up.

Next week's weights and reps for that lift come from the last time it was done ("wk N (last done)"), as for skipped days. Later weeks keep the exercise; Skip is for today only. A skip made with no signal is kept on the phone, still shown after a reload, and syncs later. Finished workouts and "just looking" show no Skip. "Remove from today" is still in the Replace sheet.

**Database (approved):**
- Migration `20261203000000_workout_exercise_skip` adds `workout_exercises.skipped_at timestamptz`. It's null for every existing row, and the existing RLS covers it.
- Rollback: `supabase/ops/rollback_20261203000000_workout_exercise_skip.sql`. Roll the app back to `release/v1.21.16` first.
- New rollback check: `rollback.skip`. Backups and restore carry the column automatically (restore drill passes).

**Tests:**
- DB: own rows only, sets kept, undo, later weeks untouched.
- New browser suite `skip228` (26 checks).
- Mock: `__WE_PATCH`.
- The render snapshot baseline was updated for the Skip button and the hidden skip line.

Rollback: `release/v1.21.16`, then the rollback SQL if needed.

## 1.21.16 — 2026-12-02 · No "below last time" on the light week; summary rows no longer overlap; Sync problems clear themselves

**Fixed (owner report): the after-workout summary flagged every lift on the light (deload) week.**
- It compared the light week's half-weight sets with last week's full ones, so every lift got ▼ and "An off day happens — next week starts from here". For example: 102.5×6, last time 205×6.
- The workout screen had stopped doing this in 1.21.3, but the summary hadn't.
- Now, on the light week:
  - no ▲ ● ▬ ▼ marks and no "off day" note;
  - each lift says "Light week — lighter on purpose", and "last time" stays for reference;
  - the third tile says "Light · recovery week" instead of "on plan or better";
  - "What happens next" says performance isn't compared on the light week.
- A light-week day now also saves the muscle performance as "not compared" instead of "below". The set-adjustment logic already skipped light weeks, so next week's sets were never affected. Rows saved before this fix are left as they are.

**Fixed: summary rows overlapping.** A long note ("An off day happens — next week starts from here") squeezed the lift name to a narrow column and ran over "1/1 sets". The note now has its own line under the numbers, and the lift name keeps at least half the row.

**Fixed (owner report, 12-02): a cardio set stuck in Sync problems though it had saved.** The server only accepts 0 < minutes ≤ 600. A save sent while the minutes box held 0 was refused and listed in Sync problems. The set then saved fine (2 min), but the refusal stayed listed until **Clear the list**.
- Cardio minutes outside that range are now caught on the phone: "Minutes must be more than 0 (up to 600)". Nothing is sent, so nothing is refused.
- When a later save of the same set goes through, an earlier refusal of that set leaves Sync problems by itself. A refusal of a different set stays listed.

**Tests:** new browser suite `cardio227` (12 checks; 6 fail on 1.21.15). New browser suite `light226` (21 checks). It covers a real light-week workout through Finish, a normal week still comparing as before, and a check that nothing in a summary row overlaps at 390 px and 320 px. 10 of its checks fail on 1.21.15.

No database change. Rollback: `release/v1.21.15`.

## 1.21.15 — 2026-11-30 · Every exercise shows its rating status; a whole-workout test (QA audit v1.21.13, PR 2)

**New (F04, P3): see what's still unrated, with no extra pop-ups.** On a workout in progress:
- A finished exercise without a rating shows **Rate this exercise**. Tapping it opens the rating. Unfinished exercises show nothing.
- A rated exercise keeps its line ("This exercise · pretty good, joints none"). It adds "· waiting to sync" if the rating was given with no signal.
- From the moment you answer until the rating is stored, the line says **Saving rating…**. This can take a few seconds when sets are still saving.
- Above **Finish**: "3 of 5 exercises rated", or "All 5 exercises rated".

Finished workouts, including imported history, show none of this, so past workouts aren't covered in "Rate this exercise". Existing ratings still show there as before.

**New test (F03, P2): a whole workout, the way people actually do it.** New browser suite `journey225` (119 checks) runs one journey for two profiles (lb, and kg on a second account), each at normal speed and with every last ✓ landing mid-save. The journey:
- exercises finished out of order;
- two exercises for one muscle;
- a rating put off with "Not now", then given from its status line;
- a rating given with no signal;
- cardio last.

It checks every pop-up by name and in order. Pump is asked exactly once per muscle. If an earlier exercise of that muscle was put off, the muscle questions come as their own "Back overall today" pop-up straight after the last exercise; otherwise they're folded into the last exercise's pop-up. It also checks the status lines and the count, that each rating reaches the server once, that Finish asks for what was put off, and that a finished workout shows no count. The suite fails on 1.21.14.

No change to training logic, progression or the muscle-level questions. The render snapshot baseline was updated for the new count line (workout screens only). No database change. Rollback: `release/v1.21.14`.

## 1.21.14 — 2026-11-30 · Rating questions never silently skipped; refused sets shown on the exercise (QA audit v1.21.13, PR 1)

**Fixed (F01, P1): a failed read of this workout's exercise ratings no longer hides the questions.**
- Before, any error loading `exercise_feedback` (a timeout, no signal) turned exercise ratings off for the whole workout. Every exercise then counted as rated, no workload or joint-pain question was asked, and nothing on screen said so.
- Now the read is retried once. If it still fails, a notice says "Couldn't load this workout's exercise ratings", with **Try again**, and the questions keep coming.
- Asking again can't create duplicates: a rating is saved as an upsert on the exercise, so a new answer replaces the earlier one.
- A database without the table (before v1.10) still turns exercise ratings off quietly, as it did before.

**Made visible (F02, P2): a set refused after its rating was asked.** Since 1.21.13 the rating opens the moment the last set is ticked, even while that set is still saving. If the server then refuses the set:
- the row is marked not saved (as before);
- the exercise shows "1 set didn't save — see Sync problems", and the refused copy is in Settings → Sync problems;
- correcting the set saves it and clears the line;
- the rating you gave is kept either way.

A set that is only waiting for signal is not called "didn't save". It syncs as done when the signal comes back.

**Tests:**
- New browser suite `fbrel224` (22 checks): a failed read with its notice and Try again; one failed read fixed by the retry, with the existing rating shown; a missing table; a refused last set with recovery; an offline last set that syncs later.
- 6 checks fail on 1.21.13.
- Mock: `__READ_ERR`, which fails reads of a chosen table.

No database change. Rollback: `release/v1.21.13`.

## 1.21.13 — 2026-11-30 · Rating questions come right after each exercise again

**Fixed (owner report: ratings felt "sporadic").** Since 1.21.11, the rating question (workload, joint pain, and pump on a muscle's last exercise) could be skipped after an exercise's last set. It happened when that ✓ was tapped while the previous save was still on its way, which is common: type the weight, then the reps, then tap ✓ quickly on gym signal. The set saved as done, but the question didn't open. It then appeared on the next ✓, asking about an exercise you'd already finished. The ratings were still saved, so no data was lost.

Now a last-set ✓ opens the question straight away, even mid-save.

**By design (unchanged):** every exercise asks for workload and joint pain. Pump is asked once per muscle, on the last exercise for that muscle in the workout.

**Tests:**
- New browser suite `rate223`, which covers a normal signal and a ✓ tapped while the weight is still saving. It fails on 1.21.12.
- Test data fix: one mock cardio session had a fixed date (2026-11-12). Once a new week started it drifted into another weekly bar, and the render snapshot failed on `main` too. It's now always one week before today.

No database change. Rollback: `release/v1.21.12`.

## 1.21.12 — 2026-11-28 · QA audit v1.21.11: cardio saves, refused saves, update prompt, late sets after a switch

**Fixed (P1): cardio changes made during a save.** Example: you change the minutes or RPE, or tap ✓, on a cardio row while the previous save is still on its way. That change was kept only in the open page, so closing the app or reloading could lose it. Cardio rows now save like lifting sets: the change goes on the phone at once, survives a reload, and is sent as soon as the earlier save lands.

**Fixed (P1/P2): an edit made while a refused save was in flight.** Example: the server refuses a save (say reps 99), and you correct it to 9 while that refusal is still on its way. The correction stayed waiting on the phone, and a leftover "send again" flag could later fire against an unrelated save and flip the row's ✓. Now the correction is sent as soon as the refusal comes back, and the row ends in the state you asked for. The refused copy isn't listed in Sync problems, because your correction replaced it.

**New (P2): update prompt for old versions.** When the app opens or comes back to the front, it reads `version.json`, never from cache.
- If a newer version is out, a bar says it's ready, with a **Reload** button.
- If this copy is older than the minimum safe version (`min`, now 1.21.2, the first version whose saves the server's delete guard fully protects), the bar says an update is needed.

Sets waiting to sync are stored on the phone, so reloading never loses them.

**New (P2): late sets after switching days.** Another phone's unsynced sets can reach a day after you switched away from it. Opening that day now says "N sets are already logged on this day", that they're kept, and how to carry on: **Start this day instead** if the other day has nothing logged, otherwise finish or skip that day first.

**Checked, no change needed (P2): two tabs writing the phone queue at once.** Every write re-reads the queue first. A test with two tabs, both offline, saving different sets alternately kept every set from both tabs, and all of them synced.

**Tests:**
- New browser suite `audit222` (26 checks): the cardio mid-save case and reload, the refused save with a correction, the two-tab queue, the version bar (including `version.json` matching `APP_VERSION`), and late sets after a switch.
- `audit222` fails on the old code.
- Engine: skipped-day fallback edge cases (two skipped weeks in a row, week 1, unsorted rows, the same lift twice on one day, missing set lists, a swapped-in lift, the cap after three weeks of RIR change).
- Mock: `__REFUSE_MS`, an optional delay before a refusal.

**Still open (P3):** branch protection on `main` is off (checked with the GitHub API). The owner needs to turn it on in GitHub → Settings → Rules and require the `tests` check.

No database change. Rollback: `release/v1.21.11`.

## 1.21.11 — 2026-11-28 · Deleted sets stay deleted for a year, each set records the app version, ✓ mid-save fix (owner-approved)

**Fixed (found by the new adversarial tests):** a ✓ tapped while that set was still saving could be lost. Example: type the weight, then tap ✓ while that first save is still on its way on a slow signal. The set reached the server **without being marked done**. The ✓ and any edit made during a save now go on the phone at once and are sent as soon as that save lands. They also survive a reload or the app closing.

**Longer protection for deleted sets:** when you delete a set, the server now remembers that for **365 days** (was 30). An old offline copy on another phone that only comes back online months later still can't bring the set back. That phone's copy goes to Settings → Sync problems instead.

**App version on each saved set:** every saved set records the version of the app that saved it, e.g. `1.21.11`. This shows whether a phone is still running an old version. Older app versions keep working and leave the field empty. If the database doesn't have the column yet, the app saves the set without it.

**Underneath:**
- Migration `20261128020000_set_app_version_tombstone_year`: `sets.app_version text` (≤ 20 chars) and a 365-day tombstone cleanup.
- Rollback SQL: `supabase/ops/rollback_20261128020000_set_app_version_tombstone_year.sql`. Roll the app back to `release/v1.21.10` first.
- `net.js`: `queueOnly`, `setAppVersion`. In `sendQueued`, a field the database doesn't know is dropped and the save is retried.

**Tests:**
- DB: retention edges (200 days still blocked, 366 days cleared) and app version (recorded, too long refused, null for old apps).
- Rollback check: `rollback.ver`.
- Browser: `ver220` (app version, missing column) and `adv221`, the adversarial suite: account switch with an offline set, reload mid-save, 10 rapid ✓ taps with random delays.
- `savestate208` now also checks that a ✓ tapped mid-save reaches the server.

Rollback: `release/v1.21.10` (then the rollback SQL if needed).

## 1.21.10 — 2026-11-28 · A skipped day falls back to the last time it was done (owner request)

**Before:** each day planned from the same day last week only. If you skipped that day, the next week had **no suggestions** ("First time — pick a weight").

**Now:**
- If last week's day was skipped, or an exercise wasn't finished there, suggestions come from the **most recent week that day was done**. This is per exercise, so a lift added later finds its own last session.
- The line under the sets says where the numbers came from: "wk 1 (last done): 70×11, 70×10".
- Skipped days never count. The usual limits still apply: at most one weight step (5 lb / 2.5 kg) a week, however many weeks back the source is.
- Last week's ratings (exercise and muscle) come from that same source session.
- Nothing changes when last week's day was done.

**Underneath:** `logic.js previousSessions()`; the workout screen reads that day's earlier weeks in one query.

**Tests:** engine `V1.21.10 SKIPPED-DAY FALLBACK` (last week, skipped, skipped-with-sets, unfinished, per exercise, never from this week, RIR kept, cap); browser `skipfb219`. No database change.

Rollback: `release/v1.21.9`.

---

## Tests & CI — 2026-11-28 (no app change) · Long-term simulations, delete-guard edges, pinned CI actions (QA audit v1.21.4, F08 / F06 / ops)

- **F08: closed-loop simulation** (engine tests, `V1.21.10 LONG-TERM SIM`, 4,816 checks):
  - **Lifters:** five simulated lifters (beginner, intermediate, advanced, plateau, a sudden 5% dip then recovery), each with a true strength level and ±2% daily noise, logging what they really did (short of the plan, or up to 2 reps over).
  - **Coverage:** two mesos with light week and carry-over; machine, dumbbell and barbell lifts; lb and kg.
  - **Holds:** never more than 10% over true capacity; raises within one step; misses never run more than 2 weeks; beginners progress.
  - **Set rules:** 4,000 random, often inconsistent, rating combinations; sets only go up for a repeated stall with good recovery and only down for joint pain or poor recovery.
  - **Found while building it:** two mistakes in my own first draft of the simulation (wrong carry-over effort; a lifter who never beat the plan). No engine bug was found.
- **F06: delete-guard edges** (DB tests):
  - a malformed `based_on` is refused (a permanent error, so the set stays in "Sync problems" rather than vanishing);
  - tombstones older than 30 days are cleared, so a phone offline for over 30 days can put back a set deleted elsewhere. This is the documented limit, now shown by a test;
  - another user's deletes can't affect your saves (tombstones are private).
  - No cutoff for old app versions was added. There's no way to see which versions are in use; adding the app version to set saves would make that possible.
- **CI:** GitHub Actions pinned to exact commits (`checkout`, `setup-node`, `setup-python`, `upload-artifact`), tag kept as a comment. Update them by hand when bumping.
- **Branch protection** couldn't be turned on from Claude's session (GitHub refuses settings changes there). Owner: Settings → Rules → require the `tests` check on `main`.

---

## 1.21.9 — 2026-11-28 · "Start <day> instead" re-checks and switches in one step (QA audit v1.21.4, F03)

**Found:**
- When another workout was in progress with nothing logged, "Start <day> instead" used the set count from when the page *loaded*.
- Tapping the button minutes later then cleared that workout with a plain update, even if a set had been logged on another phone in between.
- The real-PostgreSQL race tests also showed a set *being saved* at that moment wasn't waited for.

**Fix:**
- New database function `switch_active_day(from, to)`, migration `20261128010000_switch_active_day`, owner-approved.
- In one transaction it locks both days and the current day's exercises, then checks:
  - the current workout is still in progress with **no logged sets** (waiting for a set that's being saved);
  - the new day is open.
- If so, it switches both days. Otherwise it changes nothing.
- The app calls it, and:
  - **Sets logged elsewhere:** "<day> has sets logged now (maybe from another phone), so it stays your workout. Nothing was changed." Then it takes you back to that workout.
  - **No signal:** "nothing was changed", and the button works again.
  - **Answer lost on the way back:** it checks the server first, so a switch that did happen opens normally.
  - **Function missing:** a clear "database update" message.

**Tests:**
- **DB (PGlite):** switch, retry refused, logged sets refused (set kept), finished / skipped / hidden day refused, same day, unknown day, other meso, other user, anon.
- **Real PostgreSQL:** race 5, two switches at once → exactly one applies; race 6, a set saving during a switch → the switch waits, then refuses.
- **Rollback:** `rollback.switch.check.mjs` (in CI).
- **Browser:** `daysw218` (19 checks), and `lookweek211` updated to expect the one server call.

Rollback: app `release/v1.21.8` **first**, then `supabase/ops/rollback_20261128010000_switch_active_day.sql`.

---

## 1.21.8 — 2026-11-28 · Accessibility journeys tested; focus returns after the light-week dialog (QA audit v1.21.4, F07)

**New test `a11y217`** (62 checks, dark and light) covers the states the screen-by-screen scan never reached:
- **Rules:** axe with WCAG 2.0 / 2.1 / **2.2** A and AA, including 2.5.8 target size.
- **Dialogs**, opened and closed with the keyboard: exercise info, add exercise, replace exercise, light-week preview. Each one must open as a named modal, take focus, make the page behind inert, close on Escape, and return focus to its button.
- **Keyboard-only logging:** weight → Tab → reps → Tab → ✓ → Enter logs the set.
- **Other screens:** the recovery questions (real buttons with text); a failed save announced in a live region; the light week with its weight range; look-only mode (every input disabled, so it reads as unavailable).
- **Reflow at 320 CSS px** (200% zoom): no sideways scrolling on Home, the workout, the meso page and Settings.

**Found and fixed:**
- After the light-week preview closed (Escape or Cancel), focus didn't go back to "Take the light week early", so a keyboard or screen-reader user was dropped at the top of the page.
- Cause: the button is disabled while its dialog is open, and a disabled button can't take focus.
- Fix: every dialog now returns focus to its button once it's enabled again, unless focus has already moved somewhere on purpose.

No other serious, critical or moderate violations were found. No visual change. No database change.

Rollback: `release/v1.21.7`.

---

## 1.21.7 — 2026-11-28 · "Take the light week now" is only suggested from recent ratings (QA audit v1.21.4, F05)

**Found (new engine test, fails on 1.21.6):**
- The early-light-week suggestion looked at the latest week that had *any* ratings, however old.
- Example: weeks 1–2 rough, nothing rated in weeks 3–4, now in week 5. It still judged weeks 1–2 as current and could suggest a light week.
- Ratings from a later week (out-of-order data) could also count.

**Fix:**
- Only ratings up to the current week count.
- The latest rated week must be the week just finished or the current one; otherwise "not enough recent ratings" and no suggestion.
- The rest of the rule is unchanged: it needs signs across 2+ muscles, in 2 weeks running, and joint pain stays with its exercise.

**Tests (engine):** stale weeks; recent weeks (still suggests); future weeks ignored; one muscle only; unrated rows; a gap week. All earlier fatigue tests unchanged. No visible change except fewer stale suggestions. No database change.

Rollback: `release/v1.21.6`.

---

## 1.21.6 — 2026-11-28 · Recovery ratings save all-or-nothing and never block a workout (QA audit v1.21.4, F04)

**Found (reproduced on 1.21.4 with the new test `feedback216`):**
- If the database function `apply_feedback_adjustment` was reported missing, the app fell back to several separate writes (next week's sets, the light week's sets, the rating). A failure partway would leave the adjustment half-applied.
- With no signal, saving a recovery rating at "Before you start" failed with a raw "TypeError: Failed to fetch", threw an uncaught error, and showed the same question again. You couldn't start the workout until the network came back.

**Fix:**
- No step-by-step fallback. The adjustment is one database call (`apply_feedback_adjustment`, installed in production and checked 2026-11-28) or nothing. If the function is missing: "Next week's sets can't be updated until the database is updated — ask the app owner. Nothing was changed."
- At "Before you start", each muscle saves on its own. If a save fails, nothing of it is written, you see a plain message ("Couldn't save recovery for Chest — nothing was changed. You'll be asked again next time you open the app."), and the workout opens. The question comes back in your next app session, not on every screen.
- The normal case is unchanged: one call, applied exactly once (the database locks the rating and checks `adjusted`).

**Tests:** `feedback216` (16 checks; 10/16 on 1.21.4, 16/16 here) covers the missing function, a network failure, and the normal path. The mock gained two opt-in test hooks (`__FIX`, `__FILTER_DAYS`). No database change.

Rollback: `release/v1.21.5`.

---

## 1.21.5 — 2026-11-28 · Early light week uses the same 70% sets as the scheduled one (QA audit P1, deload consistency)

**Found:** the scheduled light week (last week of a meso) gets 70% of the sets since 1.21.4, but starting a light week early from the meso page used a database function that still gave half, rounded up. Example: a 5-set exercise got 4 sets in a scheduled light week but 3 in an early one.

**Fix:**
- New migration `20261128000000_early_light_week_70`: `start_light_week` sets each exercise to `round(sets × 7 / 10)`, at least 1. Only that expression changes. The revision check, locks, hidden-not-deleted later days, stored undo targets and grants are unchanged.
- The app's `deloadSets` uses the same whole-number formula (`n × 7 / 10`), and a database test checks that the server and app agree for every set count from 0 to 40.
- Weights and reps were already the same for both kinds of light week, because the app works them out from the day (first days 80% weight / half reps, repeat days 50% / same reps).
- The confirm screen for an early light week now says "70% of the sets, lighter weights".

**Edge cases now tested (engine, `earlierMuscles` + `deloadDayExposure`):**
- A skipped first leg day makes the second leg day the first legs of the week.
- Days hidden by an early light week don't count.
- Workout order wins over the order you trained in.
- Cardio-only and empty days are first days, and a day needs *more* than half its sets repeating to count as a repeat day.
- A lift with no history gets no suggestion.
- Weights never go below one increment.

**Approval:** the owner approved on 2026-11-28 ("Approved push the changes"). The migration was applied to production first (backup snapshot 2026-11-28 20:29 UTC taken before, 12 tables; verified afterwards: new rule in the function, grants authenticated-only, row counts unchanged, server rounding identical to the app for 1–10 sets), then the app was merged.

Rollback: app `release/v1.21.4`; database `supabase/ops/rollback_20261128000000_early_light_week_70.sql` (tested both ways in CI by `rollback.lw70.check.mjs`). Light weeks already started keep their targets either way, and undo still restores them exactly.

---

## 1.21.4 — 2026-11-28 · Light (deload) week by day: the owner's rule

Replaces the 1.21.3 percentages (85% / about half, reps kept in range), which the owner asked to change after reviewing the research.

**What you'll see on the light week (by day):**
- **First days** (most of the day's sets are muscles not yet trained this light week, e.g. Workouts 1–3 of a legs / chest & tris / back & bis / legs / upper split): **80% of last week's weight, half the reps.** Example: 100 × 10 → 80 × 5.
- **Repeat days** (most of the day's sets are muscles already trained earlier this light week, e.g. Workouts 4–5): **half the weight, the same reps.** Example: 100 × 10 → 50 × 10.
- The whole day follows one rule: abs on every day doesn't flip one exercise. Skipped days don't count.
- **Sets: 70% of last week's**, rounded (6 → 4, 5 → 4, 4 → 3, 3 → 2, 2 → 1); was half. New mesos and the end-of-meso set update use it. The early light week (started from the meso page, built by the server) still uses half for now.
- The range line reads "Light week 76–80 lb · 80%, half the reps" or "… · 50%, same reps". The top number is the most to lift.
- No ▼ warnings on the light week (from 1.21.3).

**Why:** the owner's rule, modelled on how he has run deloads. The research (doc §1.8) doesn't settle the load for a hypertrophy deload: taper and maintenance studies favour keeping the load and cutting volume, and the deload trials found no loss of muscle size either way.

**Underneath:** logic.js DELOAD = { first: 80% weight × 0.5 reps, later: 50% weight × same reps }, deloadDayExposure() (a day is "later" when over half its working sets are muscles from earlier, not-skipped days this light week), deloadSets() = 70% rounded. Weights round down to the gym increment, never under the empty bar; assisted lifts keep the same assistance; bodyweight lifts change reps only; never 0 reps. No database change. Tests: V1.21.4 DELOAD TESTS; browser suite deload213 now checks day 1 (80%, half reps) and day 2 (50%, same reps).

---

## 1.21.3 — 2026-11-28 · Light (deload) week like your RP history; its weight range shows too (owner request)

**What you'll see on the light week:**
- **First session of a muscle that week: about 85% of last week's weight.** Later sessions of that muscle the same week: **about half.** Example: last week 100 × 12 → first session 85 lb, later session 50 lb.
- **Reps are cut, but never below the lift's rep range** for the meso's goal. Before, the app took the 0 → 4 RIR change off last week's reps, so 6 reps became 2 and 5 became 1. Example on an 8–15 lift: 100 × 12 → 8 reps (not 6); last week 100 × 6 → 6 reps (not 2).
- **"Light week X–Y lb · about 85% / about half of last week"** under the last set, above + set / − set: the low and high weight for today. (The 1.21.0 range line was hidden on light weeks, which is why it didn't show during week 5.)
- No amber ▼ arrows, "set under last week" toasts or trend warnings on the light week. Lighter is the point.
- Half the sets, as before.

**Why these numbers:** in the owner's own logged RP deload weeks, the first session of a muscle ran at a median 90% (mean 86%) of the previous week's weight with ~60% of the reps; later sessions ~50% weight and ~50–60% reps (several hundred lift-sessions). 85% sits between the owner's "about 80%" and that history. Reps are kept inside the range at the owner's request (the RP history often went below it).

**Underneath:** logic.js deloadPlan() + DELOAD constants; suggestSet takes deloadExposure ('first' | 'later'), worked out from earlier sessions this week with logged sets for that muscle. Barbell loads never go under the empty bar; assisted lifts keep the same assistance; bodyweight lifts change reps only. No database change. New tests: engine (V1.21.3 DELOAD TESTS) and browser suite deload213.

---

## 1.21.2 — 2026-11-27 · A set removed on one phone can't be brought back by another phone's old copy (audit 1.20.8, F02)

1.20.9 covered this phone and its tabs. This covers a **different phone**: if it still holds an older offline copy of a set you've since removed, that copy is no longer re-created when it syncs.

**How (no clocks involved):**
- Every set save now says which server row it was edited from.
- When a set is deleted, the server remembers that row for 30 days. A save edited from a remembered row is skipped.
- The phone that sent it lists it in **Settings → Sync problems** ("that set was removed on another phone, so this older copy wasn't saved") and shows a short message. It's never silently lost, and never retried forever.
- **Not affected:**
  - Adding the set again: it starts fresh, so it's saved normally.
  - Restoring a deleted set from a backup: the row comes back with its own id, so it's allowed.
  - Older copies of the app: they send no row id and behave exactly as before.
  - Saving before the database change is applied: the app retries without the new field.

**Database:**
- Migration `20261125010000_set_delete_guard` — **applied to production 2026-11-27 with the owner's explicit "Approved"**, after a backup snapshot. Verified live with a rolled-back test (tombstone recorded, stale copy skipped, re-add and restore work; 14,337 sets untouched; advisor clean):
  - `sets.based_on` column;
  - `set_tombstones` table, own rows only (RLS), no foreign key so deleting a workout still cascades;
  - two triggers.
- Rollback: `supabase/ops/rollback_20261125010000_set_delete_guard.sql`.

**Tests:**
- DB: a stale copy of a deleted row is skipped (insert and update paths); re-add works; restore of the same row works; older-app saves are unchanged; another user can't see or write tombstones; cascades still work.
- `rollback.guard.check.mjs` (in CI): migrate → rollback → re-apply.
- Real PostgreSQL: still passes. The restore drill still passes.
- New `setguard212.py` (13 checks): based_on sent; a new set learns its id; skipped online and at an offline sync; and the fallback for a database without the column.
- Render snapshot: rows now carry `data-sid` (re-baselined; the diff is only that attribute).

Rollback (app): `release/v1.21.1`.

## 1.21.1 — 2026-11-25 · Look at any day of the week without switching (owner request)

The owner: "When I want to look at the week workouts and exercises it makes me switch. It shouldn't make you switch but you can only log exercises for one workout at a time."

**For people using the app**
- With a workout in progress, opening another day of the week now **opens it straight away to look at**: its exercises, sets, weights and the new weight range. Before, a "Workout in progress" card was in the way.
- A banner explains: **"Just looking — Full Body A is in progress, so new sets go there. Finish or skip it to log this day."** It has **Back to Full Body A**.
- Logging stays with the one workout in progress. If nothing is logged there yet, the banner also offers **Start Full Body B instead**, as your choice, never forced.
- Looking never starts or changes anything.

**Underneath:** `renderWorkout(dayId, 'view', { live, loggedAny })` replaces the gate card. The mock gained `__DAYS_PATCH` and `__LIVE_SETS` hooks. New `lookweek211.py` (11 checks): it opens directly, logging is off, nothing is started, Back works, and Start-instead works. Rollback: `release/v1.21.0`.

## 1.21.0 — 2026-11-25 · A recommended weight range on every lift (owner request)

The owner: "I like the functionality of the weight and rep manual increases but can we add a small recommended range for weights … and then the volume functionality stays the same", then "it could squeeze in right above the set plus and minus buttons below the last set".

**For people using the app**
- Each weighted exercise with history shows one line under its last set, above **+ set / − set**: **"Range today 67.5–72.5 lb · reps adjust"**.
- **Bottom:** one normal weight step below last week. A lighter day is fine, and the suggested reps go up to match.
- **Top:** the app's own automatic-increase limit: never more than **+5 lb / +2.5 kg**, and about **+5%** a week.
- Both ends stay inside the weights where your rep range still works, and today's suggested weight is always inside the range.
- Examples: 100 lb last week → 97.5–105 lb; a 22.5 lb cable lift → 20–25 lb.
- Not shown on light (deload) weeks, finished workouts, bodyweight, assisted or cardio exercises, or a lift's first time.
- **Nothing else changes:** suggested weights, reps re-targeting when you change the weight, manual bumps, and set counts (volume) work exactly as before.

**Underneath**
- `logic.js`: `recommendedRange({ prevWeight, suggested, window, ex, unit })`, built from the existing `loadStep`, `safeMax` and `weightRange`.
- `screens/workout.js`: `rangeLine()`.
- Tests:
  - engine block V1.21.0: the owner's triceps cable 22.5 → 20–25; the top is never more than +5 lb and stays within `safeMax` across loads and equipment; kg; the suggestion is always inside;
  - new `wtrange210.py` (9 checks), including its position, one line, and nothing cut off on a 390 px phone;
  - render snapshot: the only diff is the new line (re-baselined).
- Rollback: `release/v1.20.11`.

## 1.20.11 — 2026-11-25 · Fix: rating pop-ups didn't appear when the workout was opened from the Workout tab (owner report)

**What happened:** "Feedback stopped showing up to do."
- The 1.20.7 fix for the stuck pop-up allowed rating pop-ups only when the address named the workout (`#/workout/<id>`).
- The **Workout tab** opens the workout in progress at `#/workout`, with no id, so from the tab no rating pop-up ever opened.
- The owner's Week 4 · Day 4 workout had 8 sets logged and 0 ratings.

**Fixed:**
- `#/workout` counts as being on that workout.
- The other 1.20.7 protections stay: no pop-ups on other screens, a muscle with no sets on screen isn't "finished", and "Not now" still works.
- Ratings missed earlier aren't lost: reopening the workout asks for finished exercises, and Finish asks for anything left.

**Tests:** `stuck207.py` now also opens the workout from the Workout tab (11 checks), which fails on 1.20.10. The browser tests had always opened workouts by id, which is how this was missed. Rollback: `release/v1.20.10`.

## Ops — 2026-11-25 · Light-week requests must carry the meso's revision (audit 1.20.4, finding 3)

- `start_light_week` and `undo_light_week` accepted a missing revision and then skipped the "did this meso change since the preview?" check. The app always sends the revision (since 1.17.1), so app users were never affected, but a direct call or an old copy of the code could skip the check.
- Now the revision is required: it has no default, and null is refused ("revision is required"). Nothing else in the functions changed.
- Migration `20261125000000_light_week_revision_required`: drop and re-create both functions in one transaction, with the same grants. **Applied to production 2026-11-25 15:3x UTC with the owner's explicit approval**, after a fresh backup snapshot. Verified: both signatures require the revision, `authenticated` can execute and `anon` can't, and a rolled-back test call refuses a null revision (22023). App unchanged.
- Tests:
  - DB: leaving the revision out fails; null is refused for start and undo; every earlier light-week check still passes.
  - Real PostgreSQL: the 4 races still pass.
  - New `test/rollback.lw.check.mjs` (in CI): migrate → rollback → re-apply on a fresh database, with grants checked each time.
- **Rollback:** `supabase/ops/rollback_20261125000000_light_week_revision_required.sql`.

## 1.20.10 — 2026-11-24 · A change that couldn't be applied is never counted as saved (audit 1.20.8, F01)

**What could go wrong (reproduced on 1.20.8):**
- Finishing or skipping a workout goes through the phone's queue as an UPDATE.
- If the workout no longer existed, or wasn't on this account, the server answered "no error, 0 rows changed". The app took that as success, removed it from the queue, and the summary said **"Saved and synced."**

**Fixed:**
- Each queued update now asks for the changed row back.
- If no row changed, it's a conflict, not a network hiccup, so it isn't retried forever. It's kept in **Settings → Sync problems** with the reason ("that workout no longer exists or isn't on this account").
- The summary shows the problem instead of "synced". Online, Finish stays on the workout and says so.
- A normal finish is unchanged.

**Underneath:**
- `net.js`: `opQuery` adds `.select('id')` to updates; `missedTarget()`; `flushOps` handles 0 rows.
- The mock gained a `__MISSING` hook.
- New `opmissing2010.py` (10 checks), 5 of which fail on 1.20.8.
- Rollback: `release/v1.20.9`. No database change.

## 1.20.9 — 2026-11-24 · A removed set stays removed (audit 1.20.4, finding 2)

**What could go wrong (reproduced on 1.20.8):**
- **During a sync:** right after reconnecting, the app sends sets that were saved on the phone. If you tapped **− set** on one of them while it was still being sent, the delete could reach the server first, and the save landing after it brought the set back.
- **With a second tab:** if another tab of the app still held an older copy of that set, its next sync re-created the set.

**Fixed:**
- **− set** now waits for any save of that set that's already on its way, then deletes it.
- The phone remembers the removal for two weeks, per account and shared by every tab. An older copy of that set is dropped instead of sent.
- Adding the set again afterwards saves normally. Removing with no signal is still refused and keeps the row and its waiting copy, which syncs later.
- **Not covered yet:** a stale offline copy on a *different phone*. Closing that needs a small server-side guard (a database change), proposed in the session log for the owner's approval.

**Underneath:**
- `net.js`: `deleteSet()` runs in the same per-set chain as saves (`inOrder`). `sendQueued` drops copies edited before a tombstone (`wl_set_tombstones_v1:<user>`).
- The mock server logs what reaches it in order (`__ops`).
- The render snapshot ignores MM-DD dates (it failed after midnight UTC).
- New `setdelete209.py` (12 checks). Three of them fail on 1.20.8: the delete lands before the pending save, the set ends up re-created, and another tab's stale copy gets sent.
- Rollback: `release/v1.20.8`. No database change.

## 1.20.8 — 2026-11-24 · One honest answer to "is my workout saved?" (audit 1.20.4, finding 1)

**For people using the app**
- **The summary's save line now has five honest states**, and it updates by itself while you look at it:
  - **Saved and synced.**
  - **Saving… a copy is already on this phone.**
  - **Saved on this phone:** it syncs by itself when you're back online.
  - **Not saved on this phone yet:** the phone wouldn't keep an offline copy (storage full or blocked). Keep the app open until it says synced.
  - **Refused by the server:** kept aside on this phone, not lost, with a link to fix it.
- Before, it said "Saved on this phone" even when the copy was only in memory, and it never mentioned refused saves.
- **The sync badge gives the same answer** as the summary, because both come from one place.
- **Settings → Sync problems** (shown only when there are some) lists each refused change with the server's reason. It tells you to re-enter anything that matters, and has **Clear the list**. Before, refused saves went to a hidden list nothing showed.
- A set refused twice (on change and on ✓) is listed once, with its latest values.
- Long pop-up messages wrap in a rounded box instead of a tall oval.

**Underneath**
- `net.js`: `saveState({ since })` gives refused › memory › saving › device › synced from the per-account queues, the in-flight chains and the refused list. Also `clearFailed()`. `qAddFailed` keeps one entry per set.
- The summary stores `since` (the workout's start), so an old refusal doesn't colour today's summary.
- Tests: `savestate208.py` (13 checks) covers synced, in flight then landed, offline on the phone, a quota-blocked phone offline (summary and badge) then back online, refused with Settings and clear, and old refusals ignored. The mock gained a `__REFUSE` hook.
- Rollback: `release/v1.20.7`. No database change.

## 1.20.7 — 2026-11-24 · Fix: a rating pop-up could get stuck (owner report)

**What happened:** "when providing feedback live the feedback pop-up got stuck — I had to exit and reopen the app."
- If a set's save finished after you'd left the workout screen (a tab, Home, Go to), the workout ran its "rate the muscles you've finished" check against a screen with no sets on it.
- With no sets to look at, every unrated muscle counted as finished. So it opened locked rating pop-ups for them one after another, even muscles you hadn't trained yet. A locked pop-up had no way out, and the Cardio one needs a breathing answer that "All normal" doesn't fill.
- In the owner's workout, Shoulders, Forearms and Abs were rated "All normal" at 1:50 pm, before the wrist curls (2:10) and abs (2:14) were done.

**Fixed**
- Rating pop-ups only open while that workout is the screen you're on.
- A muscle with no sets on screen never counts as finished.
- Every rating pop-up now has **Not now**. It won't ask again after every set, and Finish still asks for anything left unrated, so no rating is skipped by accident.

**Underneath:** `screens/workout.js` gets `onThisWorkout()`, a non-empty `muscleComplete`, and a `notNow` set. New test `stuck207.py` (9 checks) fails on 1.20.6: the pop-up appears on Home and there's no way out. Rollback: `release/v1.20.6`. No database change.

## 1.20.6 — 2026-11-24 · Home leads with your wins; lifts to watch say what to do next

The owner: "we want to report stuff but we want to keep people excited to see the progress."

**For people using the app**
- **This meso's lifts** now lists new bests and on-track lifts first, then the ones to keep an eye on. Every lift is still listed.
- A line at the top counts the good news: "🏆 7 at a new best · 9 on track · 3 holding".
- Lifts to watch use words that say what to do next. Each keeps its honest percentage where it has one.

| Was | Now |
|---|---|
| Dipped −6.0% | **Off week −6.0%** |
| Flat 2 wks | **Ready for +1 rep** |
| Down −3.8% (red) | **Recover first −3.8%** (amber) |
| Held | **Holding** |

- "2 need attention" became "2 are ready for a little attention — your next workout shows exactly what to do."
- The same labels appear on each lift's page and in the workout's trend sheet.

**Underneath**
- Display only: `PILL_LABEL`, `STATUS_ORDER` (Home sort) and pill colours. The engine's statuses, thresholds and advice are unchanged.
- Tests: `insights.py` updated. The render snapshot was re-baselined for exactly two screens (Home, the lift page), and the diff was reviewed: wording and order only.
- Rollback: `release/v1.20.5`.

## 1.20.5 — 2026-11-24 · The workout summary says "On plan" too, and counts your sets right

**For people using the app**
- **After Finish, a lift you did exactly as planned shows a green ● and "On plan · +1 rep/set"** (or "+2.5 lb", etc.) instead of ▬ "about the same". A lift that beat the plan says **Beat the plan**. A lift below last time keeps its ▼ and adds "An off day happens — next week starts from here".
- The third number at the top is now **on plan or better** (lifts that beat the plan or hit it), instead of only "beat last time".
- Muscles under "What happens next" read **on plan** when their lifts were on plan, **holding steady** when nothing changed, and **below last time** instead of "down".
- **Fixed: the summary said "3 of 0 sets" and "0/0 sets".** Finishing never loaded each exercise's planned set count: the server query didn't ask for it, and neither did the copy kept for finishing with no signal. Nobody had finished a workout since the summary shipped (1.19.0), so no one saw it.

**Underneath**
- `screens/workout.js`: the summary keeps each lift's muscle and `change` (from `rawChange` / `changeLabel`, 1.20.4); the finish query and the offline copy include `target_sets`.
- `screens/home.js`: summary marks, notes, the count and the muscle words. Scoring is unchanged: muscle performance saved to the database is the same as before.
- Tests: `summary205.py` (14 checks: a real finish with no signal, every mark, the count, the muscle words, and that the finish query asks for `target_sets`; the mock server returns every column, so that last one checks the code itself).
- Rollback: `release/v1.20.4`.

## 1.20.4 — 2026-11-24 · "On plan" instead of 0.0% on the exercise pill

**For people using the app**
- The pill next to each finished exercise (and in its rating sheet) used to say **● 0.0%** when you did exactly what the plan asked, for example one more rep per set at one rep closer to failure. It now says **● On plan · +1 rep/set**: what actually changed, set by set ("+2.5 lb", "+2.5 lb, −1 rep/set", or "+3 reps" when sets changed by different amounts). With no change at all it says **● Same as last time**. Beating the plan still shows **▲ +x%**, and falling short shows **▼ −x%**.
- Long pills now move to their own line under the exercise name instead of running off the card.

**Underneath**
- `logic.js`: `rawChange(cur, prev)` and `changeLabel(change, unit)` (pure). The scoring (`performanceTrend`, ±1%) and everything that uses it (set adjustments, stalls) are unchanged. The estimate is still in the pill's tooltip.
- `styles.css`: `.pill.plan`; the exercise header's trend slot is no longer a fixed 1.1em box.
- Tests: engine block V1.20.4 (the owner's Cable Overhead Triceps Extension week 3 → 4: 22.5 × 14/10/10 at 1 RIR → 22.5 × 15/11/11 at 0 RIR = flat estimate, "+1 rep/set"); browser test `pill204.py` (on plan, same, ▲, ▼, tooltip, rating sheet).
- Rollback: `release/v1.20.3`.

## 1.20.3 — 2026-11-24 · Code tidy-up, part 3 — screens in their own files (audit PR-D, done)

No change to anything you see or do.
- `app.js` went from 2,580 to **480 lines**. It now holds only the core: the router, sign-in, shared helpers and queries.
- The screens moved, code unchanged, into `screens/home.js` (Home, More, summary, feedback, stats), `screens/mesos.js` (meso list, builder, meso page), `screens/workout.js` (workout logger, recovery questions, cardio) and `screens/library.js` (Learn, exercise library, injuries, Settings).
- `state.js` holds the three things several screens change: your profile, the exercise list and the in-progress meso builder.
- **How we know nothing changed:**
  - All 2,516 non-blank lines of the old file appear exactly once in the new files. Nothing was added or lost; the only edits are `export`/`import` lines and the 18 places that now call a setter.
  - The render snapshot shows all 19 screens identical, and every browser suite passes.
  - **New permanent check: `test/names.check.sh`** (in CI). It proves every name the app uses exists and every import is really exported, including in code paths no test clicks through. It was proven by planting mistakes, and it fails the build on each one.
- Test tools: TypeScript 6.0.2 pinned in `test/package.json`, used only as this checker.

**Rollback:** app → `release/v1.20.2`.

---

## 1.20.2 — 2026-11-24 · Code tidy-up, part 2 (audit PR-D)

No change to anything you see or do.
- `net.js` now holds the Supabase connection and the whole offline-safe sync queue:
  - saving sets with versions, in order;
  - ratings and finishing a workout with no signal;
  - the sync badge;
  - the storage-failure fallback.
- `net.js` owns the signed-in session, so the queue always keys on the right account. `app.js` sets it in its two places with `setSession()`.
- `app.js` is 173 lines shorter (2,581).
- The render snapshot caught one mistake during the move (a value not exported), which was fixed before anything shipped. All 19 screens are identical, and the offline, sync, storage-failure and light-week suites pass unchanged.
- **Still in app.js:** the screens. Moving them needs `profile` and the exercise cache to move into a shared module the same way. That's the next tidy-up step.

**Rollback:** app → `release/v1.20.1`.

---

## 1.20.1 — 2026-11-24 · Code tidy-up, part 1 (audit PR-D)

No change to anything you see or do. This only moves code between files, so it's easier to maintain.
- `icons.js` holds the icon set; `format.js` the small formatting helpers (dates, numbers, text escaping); `ui.js` the toast, label linking and the accessible pop-up sheet. `app.js` imports them, and is 116 lines shorter.
- **New safety net:** `test/e2e/render_snapshot.py` records the exact HTML of 19 screens (mock data) and fails on any difference. It passed byte for byte after the move, and it now runs in CI with every other suite.
- **Next part (planned):** move the screens (workout, builder, home, stats, settings) and the sync queue into their own files. They share the signed-in user's state, so that needs a small state module first. Same rules: one move at a time, snapshot identical, full suite green.

**Rollback:** app → `release/v1.20.0`.

---

## 1.20.0 — 2026-11-24 · Less scrolling while you log (audit U4)

- **Finished exercises fold to one line** once you move on to the next exercise: "✓ 3/3 sets · best 70×11 · Show sets". The one you just finished stays open, so you can still fix a set. Your exercise and muscle ratings stay visible on the folded card. **Show sets** opens it again, and a card you've opened stays open. Finished exercises are also folded when you reopen a workout.
- **Next set bar** above the tabs shows the next unfinished set (exercise, set number, weight × reps):
  - **✓ Log** logs it through that set's own ✓, so it uses the same save path, rules and offline queue;
  - **Go to** scrolls to the set and puts the cursor on its weight.
  - It moves on as you go, and it never shows on a preview or a finished day.
  - The page leaves room for it, so Finish is never hidden.
- Display only: no change to data, rules or the database.
- Tests: `workout200.py` (19 checks); every existing workout, offline, rating and accessibility suite passes unchanged.

**Rollback:** app → `release/v1.19.0`.
## Ops — 2026-11-24 · Backups include app feedback

- `backup.take_snapshot()` (so the weekly Drive backups too) now includes `app_feedback`; the restore scripts (`restore_user_from_snapshot.sql`, `load_backup_file.mjs`) know the table.
- The restore drill now also proves the early-light-week columns (`superseded_at`, `revision`, `light_week_undo`) and app feedback come back exactly.
- Migration `20261124060000_snapshot_app_feedback` (function only, no data change). **Applied to production 2026-11-24 05:55 UTC with the owner's approval**; the first snapshot after it has 12 tables. App unchanged.

**Rollback:** re-run the previous definition from `20261121230000_exercise_feedback.sql` (snapshots then skip `app_feedback`).

---

## 1.19.0 — 2026-11-24 · Workout summary, easier first setup, and two fixes (week numbers, reloading)

- **After Finish, a summary (U5)** shows:
  - sets done vs planned, exercises, and how many lifts beat last time;
  - each lift's best set next to last time's, with ▲ ▬ ▼ (an estimate, compared only when reps are similar; "·" when there's no fair comparison);
  - per-muscle performance, and what happens next: you rate recovery next time, and nothing changes from one session alone;
  - an honest sync line ("Saved and synced", or "Saved on this phone — keep the app open");
  - one next step: the next workout, or the finished meso.
- **First setup (U3).**
  - A new user's Home shows a welcome card: what a meso is, the three-step loop, and **Build my first plan**.
  - The builder asks **Experience** (New / Some / Experienced). It only picks the starting effort style (Conservative / Main lifts ≥1 / Standard), and an effort style you picked yourself always wins.
  - Effort is tucked under **Advanced** unless you're experienced or have changed it.
  - The builder shows your equipment, with a link to change it.
- **Fixed: Home's "Sets this week" didn't line up with "Workouts this week".** Workouts counted the meso's training week; sets counted the calendar week (Mon–Sun). With a meso running, both cards now read **· week N** for the same training week, and sets show done/planned (tap → that week's workouts). Without a meso, the calendar week is used as before.
- **Fixed: the app redrew ("reloaded") a lot.** The sign-in library re-announces "signed in" when the app comes back into view and when it refreshes its session, and every one redrew the whole screen, mid-workout included. Now it redraws only when the signed-in person actually changes.
- Tests: `ux190.py` (24 checks); the builder tests open Advanced where they test effort; `design1.py` ignores buttons in closed sections.

**Rollback:** app → `release/v1.18.0`. No database change.

---

## 1.18.0 — 2026-11-24 · Smarter stall detection and fatigue signals (audit PR-B: T1–T5)

- **Stalls follow the muscle, in the order you trained (T1).** "Twice in a row" now means this muscle's last two sessions on *any* day, not the same weekday slot. An improvement on any day resets the count.
- **Like-with-like comparisons only (T3).**
  - A lift's performance is compared only with the same lift's last session when the best sets are within 5 reps. Otherwise it's "no comparison", which never counts as a stall.
  - One lift up and another down gives the muscle no rating (mixed signals); before, it counted as flat.
- **Joint pain isn't fatigue (T2).** The early-light-week suggestion now needs *widespread* signs (very sore, or lifting less with slow recovery, across muscles, two weeks running).
  - Joint pain stays with that exercise (swap or lighten it), and the card mentions it separately. Pain rated "a lot" adds that it's worth getting checked; no diagnosis is made.
  - One very sore muscle is left to that muscle's own set reduction.
- **Indirect estimates (T4):** unknown or mismatched exercise names give no credit ("unknown"). Tests confirm estimates at any fraction never change the plan.
- **Simulation (T5):** 10 lifter profiles × 3 priorities × 8 weeks run through the set rules. There's no add without a repeated stall and good recovery, no add for an improving lifter, at most one add every other week, and none for Maintain.
- Docs: training-logic §5 explains the progression unit, comparability, the fatigue split, and which numbers are heuristics.

**Rollback:** app → `release/v1.17.1`. No database change.

---

## 1.17.1 — 2026-11-24 · Early light week: preview, nothing deleted, undo (audit D1–D3)

From the OpenAI v1.17.0 delta audit's top findings.
- **Preview before anything changes:** the confirm screen is built by the server and shows:
  - the meso length before → after, and the light week's workouts;
  - the later workouts that will be hidden;
  - the done/skipped/unfinished count for earlier weeks;
  - a warning to let other phones or tabs sync first (this phone can only check its own).
  If earlier workouts aren't finished, it says this ends the meso early rather than adding a recovery week.
- **Nothing is deleted any more.** Later planned workouts are hidden, so a set logged on another phone before it synced still lands and is kept. Home and the meso page then say so: **Restore the full meso** or **Keep the light week**.
- **Undo:** the meso page has **Undo the early light week** until you log in the light week. It restores the exact length, workouts and targets.
- **Stale requests are refused, not guessed.** The request carries the preview's revision; a double tap, a second tab or a retry after a timeout gets "changed — nothing was changed".
- **Timeouts:** if the signal drops after the server applied it, the app re-checks and says it went through.
- **Hidden workouts:** opened from an old link, they're read-only, with an explanation.
- **Database:** migration `20261124010000_light_week_revisions` (expand-only: two columns, one flag column, three functions; `start_light_week` no longer deletes). Rollback script: `supabase/ops/rollback_20261124010000_light_week_revisions.sql`.
- **Tests:**
  - `test/pg.concurrency.mjs` races two connections on **real PostgreSQL** (double request, set on a hidden day, a day finished in another tab, a refused request), and now runs in CI.
  - DB: preview counts, stale/duplicate refused with every row unchanged, nothing deleted, late sets kept, exact undo.
  - `integrity171.py` (25 checks, mock server, including two isolated browser contexts with one offline).

**Rollback:** run the rollback script's step 1 (undo any early light weeks), then app → `release/v1.17.0`.

---

## 1.17.0 — 2026-11-23 · The three remaining audit items

- **Light week early, when your ratings suggest it (T4).**
  - From week 3, if two or more muscles show fatigue (still sore, joint pain, or performance down with slow recovery) and it also showed the week before, Home asks **"Signs of fatigue — light week now?"** with the reason. Your choices are **Take the light week now** and **Not now**.
  - The meso page also has **Take the light week early (week N)**.
  - Taking it makes the first untouched week a light week (half the sets, easy effort) and ends the meso after it. Later unstarted weeks are removed; logged work is never touched.
  - Needs migration `20261124000000_start_light_week` (one owner-only function). Until it's applied, the button says a small update is needed.
- **Estimated indirect sets (T9).** Builder step 2 has **Show estimated indirect sets** (off by default), showing "+N" next to each muscle: ½ a set from each compound lift that also works it. It's labelled as an estimate, and targets and colours still use direct sets only.
- **Goals (T10).**
  - Strength is now **General strength**, and athletic is **Athleticism (experimental)**, with an explanation (shown as "Athletic*" on the button).
  - In week 1 of a new meso, if your last sets were in a clearly different rep range, suggestions stay inside the new range and the note says what weight would match your last effort. Automatic increases are still capped at +5 lb.
- Tests: engine (fatigue cases, indirect fixtures and fractions, goal checks and transitions), DB (`start_light_week`: owner only, first untouched week, half sets, logged work kept), and `audit170.py` (15 checks).

**Rollback:** app → `release/v1.16.0`. The function can stay; older versions never call it.

---

## 1.16.0 — 2026-11-23 · Training logic: audit changes (approved by the owner)

From the OpenAI audit's training-engine findings. **Mesos already running keep their sets, RIR and exercises.** What changes: how they adjust from now on (sets), and new mesos (templates, effort style, the Maintain suggestion).
- **Sets are added only after a repeated stall (T3).**
  - One flat session no longer adds a set. Performance must be flat or down two sessions in a row, with good recovery and workload.
  - +2 (Emphasize only) needs three in a row.
  - Sets are held while you're improving, when there's nothing to compare, and for a week after an increase.
  - Zero soreness or a low pump never adds sets on their own.
- **Once-a-week templates are back (T1).** Twice a week is still ranked first and is "fits best"; 1× set-ups (e.g. 3-day Push/Pull/Legs) are listed after, labelled "Once a week: …". The template list grows from 84 to 98.
- **Effort style (T4).** The builder's "keep main lifts ≥1" switch becomes three choices:
  - **Standard**: the RP-style ramp.
  - **Main lifts ≥1**: what the old switch did.
  - **Conservative**: main lifts ≥2 reps short, everything else ≥1.
  - The preview shows both schedules. Your choice is remembered on this phone. Added exercises follow the meso's style.
- **Grow → Maintain is now a suggestion you accept (T7)**, with **Move to Maintain** / **Keep as Grow**. Before, it was done for you.
- **Docs:** training-logic §2.5 (effort styles, the Maintain suggestion) and §2.6 (which numbers are evidence vs product rules). The §5 table now has the stall rules. "+5%" is described as "up to ~5%, except one unavoidable step" (T5). Estimated strength is described as a noisy performance proxy (T6).
- Not changed (yet): the final light week is still planned every meso (making it trend-triggered needs a schema change), and there's no fractional indirect-set accounting (T9). Strength and athletic goals keep their current rules (T10).
- Tests: engine (stalls, cooldown, simulated 6-week run with no oscillation, 1× ranking, effort floors, demotion off by default in the builder) and `logic160.py` (9 checks).

**Rollback:** app → `release/v1.15.1`. Nothing in the database changes.

---

## 1.15.1 — 2026-11-23 · Audit safety & reliability fixes

From the OpenAI audit of 1.14.0: the four "fix first" items. Training numbers are unchanged.
- **Injury areas are never quietly overridden (audit S1/T8).**
  - If your areas remove every exercise for a muscle, the builder now asks: **OK** one (machines and cables first) or **leave the muscle out**. Before, it put the machine and cable options back on its own.
  - An area now beats a starred favorite. Only an explicit OK lets one through.
  - OKs are saved to your account and listed in Settings → Injuries & sore spots under **OK'd anyway**, each with **Take back**.
- **Offline saves can't look safe when they aren't (audit S1, storage).**
  - If the phone refuses to keep the offline copy (storage full, blocked, private mode), the app keeps it in memory for this session.
  - It then says plainly to keep the app open until it syncs. The sync badge turns amber and reads "NOT saved on this phone".
  - It no longer shows "saved on your phone" in that case. Everything still syncs when the signal returns.
- **Popups work with a keyboard and screen readers (audit S4/S5).**
  - Every sheet is now a labelled modal dialog and the page behind it can't be reached.
  - Focus moves into the sheet and Tab stays inside it. Escape closes it, and focus goes back to the button that opened it.
  - Required questions, like the rating after a muscle's last set, can't be dismissed with Escape.
- **CI can't show a false green (audit S3/S4).**
  - Every browser test now exits non-zero on failure, and the workflow goes by exit codes rather than the last line of output.
  - Logs are kept as a build artifact for 14 days.
  - Test tools are pinned: `test/package.json` + `package-lock.json` (`npm ci`) and `test/requirements.txt`.
  - Checked with a deliberately failing test, which fails the run.
- New test: `safety151.py` (18 checks). The engine tests now cover "no restricted exercise without an OK".

**Rollback:** app → `release/v1.15.0`. OK tags (`allow:…`) are ignored by older versions.

---

## 1.15.0 — 2026-11-23 · Add an exercise mid-meso, send feedback, RIR dropdown fix

- **Add an exercise during a meso.** Every open workout now has **+ Add an exercise** above Finish.
  - Pick a muscle and an exercise, then choose the sets (1–5).
  - Choose where it goes: **Just today**, or **Today and every later week** of the same day.
  - The list skips exercises already in today's workout, ones you've excluded, ones that don't fit your equipment, and ones for injury areas you've turned on.
  - Effort follows the meso's week, including the "main lifts ≥1 rep short of failure" choice. Light weeks get half the sets.
  - It starts fresh: you pick the weight the first time, then it progresses like the rest.
- **Remove an exercise from today.** The Replace sheet now has **Remove … from today**, shown only when that exercise has no logged sets. Later weeks keep the exercise.
- **Send feedback** (More → Send feedback):
  - A 1–5 star rating and/or a note, tagged Idea, Something's wrong, Praise or Other.
  - Saved privately with the app version and the screen you came from. You see your own past notes; the owner reads them in the database.
  - This needs the new `app_feedback` table (migration `20261123220000_app_feedback`). Until it's applied, the screen says feedback isn't switched on yet.
- **RIR dropdown:** the "Set 1 reps left" number no longer sits on top of the dropdown arrow.

**Rollback:** app → `release/v1.14.1`. The `app_feedback` table can stay; 1.14.1 never reads it.

---

## 1.14.1 — 2026-11-23 · Injuries in the meso builder; chest, arms, legs and abs

- **The builder asks "Any injuries or sore spots?"**
  - **No** is the default and skips it.
  - **Yes** shows the areas right there. Picks are saved to your account, so Settings matches and you can change them any time. The plan adjusts straight away.
  - If areas are already saved, the question starts on **Yes** and shows them.
  - Tapping **No** while areas are on asks before turning them all off.
- **Four broader areas:** **Chest, Arms, Legs, Abs**, for a strained muscle rather than a sore joint. That's **11 areas**, listed head to toe:
  - Chest drops barbell bench, dips, deep dumbbell flyes and deficit push-ups; machines and cables stay.
  - Arms drops heavy barbell and preacher curls, chin-ups, skull crushers, close-grip bench and dips.
  - Legs drops heavy free-weight leg work (barbell squats, deadlifts, lunges, split squats, step-ups, jumps, sprints); leg machines stay.
  - Abs drops sit-ups, hanging raises, ab wheel and loaded crunches; planks, dead bugs and Pallof presses stay.
- **Easier to find:** Injuries & sore spots is now near the top of Settings, and More → Settings mentions it.
- The same rules still apply: gentler options stay, no muscle is left empty, and favorites are always kept.

**Rollback:** app → `release/v1.14.0`. The new tags (`area:chest|arms|legs|abs`) are ignored by 1.14.0.

---

## 1.14.0 — 2026-11-23 · Injuries & sore spots

**Settings → Injuries & sore spots**
- **7 general areas, saved the moment you tap:** neck, shoulders, elbows & wrists, upper back, lower back, hips and knees.
- New mesos and swap suggestions **leave out the exercises that load a picked area the most** and keep gentler ones. For example, Knees drops squats, lunges and jumps but keeps leg press and leg extension.
- A muscle is never left with nothing; machine and cable options are kept if needed.
- Favorites always stay, and you can still add anything by hand.
- Each area shows how many exercises it leaves out, with a list. The builder says which areas it's going easy on, and the library marks exercises that load an area you picked.
- **"Avoid heavy spinal loading" is now Lower back.** It's stored the same way, so the old setting carries over.

**Fixes**
- **"Can't click Avoid heavy spinal loading":** it did change, but since 1.13.0 every checkbox and switch looked the same on and off. Switches now look like switches (green when on), checkboxes show their tick, and equipment chips highlight when picked. Screen readers announce switches as on/off.
- Library: the ⊘ button now says **Never** and the star says **Favorite**. The icon alone read as an "x".
- Saving profile details or equipment kept the rest of your profile in the app (before, a save could briefly drop other settings until the next reload).

**Underneath:** `BODY_AREAS`, `exerciseAreas`, `avoidedAreas` and area-aware `applyPreferences` in logic.js. Engine tests cover 7 areas × 13 muscles on the shared library, plus favorites, the "never empty" rule and a full build. New browser test `injuries140.py`. No database change.

**Rollback:** app → `release/v1.13.1`. Area tags left in `avoid_tags` are ignored by older versions, except `axial`, which they already understood.

---

## 1.13.1 — 2026-11-23 · Dark ↔ Normal in one tap, accessibility pass

**Dark / Normal switch**
- A sun or moon button at the top of **every screen** switches between **Dark** and **Normal** (light) in one tap. The choice is saved on this phone and stays after closing the app.
- Settings → Appearance still has all three: **Match phone**, **Dark**, **Normal** ("Light" is now called Normal).

**Accessibility** (outside audit; automated axe-core WCAG 2.1 AA checks on 16 screens, in dark and light)
- Every form field has its label linked. This covers Library → new exercise, Log cardio and the Volume week picker: screen readers say the field's name, and tapping a label focuses its field.
- Chart bars are named for what they open ("Week of 11/23: 42, open details"). The numbers drawn on the chart no longer clash with that name.
- A lift's trend tip says what tapping it does ("Show the tip for …") and includes the text you see.
- Wide tables on the "How it works" page can be scrolled with a keyboard.
- No colour-contrast problems were found in either theme.
- The new test `a11y.py` fails on any serious or critical issue. CI installs axe-core, and the checker is injected only in tests (the app's security policy blocks it, as it should).

**Rollback:** app → `release/v1.13.0`. No database change.

---

## 1.13.0 — 2026-11-23 · "Foundations" (design PR 1)

*Built 2026-11-22 as 1.12.0, then rebuilt on top of 1.12.3 so every 1.12.x change is kept:*
- *the new builder now uses the design tokens;*
- *the theme-before-first-paint script moved from inline to `theme.js`, because the Content-Security-Policy blocks inline scripts;*
- *screenshots now use the de-personalised test account and live on the `pr-assets` branch, not in this public repo.*

The look-and-feel foundation for the App-Store-quality pass. No training logic, data, routes or storage keys changed.

**Brand**
- New logomark (a "W" over a barbell) and wordmark in the Home header; tagline "Lift smarter, week by week."
- New icons: 192/512 "any", 192/512 maskable (safe-zone padded), 180 Apple touch icon, SVG + 32px favicon. Branded launch screen while the app loads. Manifest gets description, categories and new colours.

**Design system** (styles.css is now layered: tokens → components)
- Every colour is a token. The 43 hard-coded hex values are gone, and so are the hex fills in SVG charts (now classes). The 46 inline `style=""` attributes are down to 6 that carry data (bar widths, grid column count).
- Semantic tokens (`--surface-1/2/3`, `--border`, `--focus`, `--pr`, `--dip`, `--on-track`, status colours), a spacing scale (4/8/12/16/24/32), a radius scale and two elevation levels (cards have a subtle shadow and inner highlight).
- Type: 12 different sizes became a 6-step scale (13/14/16/18/22/28). Nothing is under 13px, and every number uses tabular figures; key numbers are bold. System font (SF Pro on iPhone), no webfont.
- **Light theme** (ADDITIVE): follows the phone by default. Settings → Appearance → Match phone / Dark / Light, saved on this phone (`wl_theme`), applied before first paint so there's no flash.

**Icons**
- About 60 emoji used as icons became one consistent line-icon set (24px, 1.75 stroke), including the 👋 greeting, 🏆 PRs, ⓘ, ⇄, ★/☆/⦸, the 🔥 warm-up and the tab bar. Icon-only buttons have labels and ≥44px tap areas.

**Motion** (ADDITIVE; switched off when the phone asks for reduced motion)
- 150–250ms: screens fade/rise in, sheets slide up, buttons press, the set check pops, PR badges glow once.
- Haptic tick on set completion where the phone supports it (Android; iPhone Safari has no vibration API).

**Bugs fixed**
- Home charts: the tallest bar's number was clipped. A cardio session saved without minutes made the whole cardio chart blank (NaN).
- Home stat tiles had uneven heights and misaligned labels.
- Library: a misplaced closing tag put only the first exercise inside the card. Every other row fell outside it with its buttons wrapped underneath.
- *(This PR's `?v=` fix already shipped in 1.11.1.)*

**Tests**
- New `test/e2e/design1.py`, run on 12 screens: no emoji icons, no text under 13px, every icon-only button labelled, 44px tap targets, chart labels not clipped and no NaN bars, equal stat tiles, every library row inside its card, theme picker applies and is remembered.
- `test/e2e/shots.py` captures 5 screens × phone/desktop × dark/light for before/after reviews (kept on the `pr-assets` branch, never in `main`).

---

**Rollback:** app → `release/v1.12.3`. Nothing changed in the database. The only new phone setting is `wl_theme`, which older versions ignore.

---

## 1.12.3 — 2026-11-23 · Finish a workout with no signal (outside audit, finding 3)

*(This entry was added in 1.13.0; it was left out of the 1.12.3 commit by mistake.)*

**What changed for you**
- **Rating with no signal:** exercise and muscle ratings, including ✓ All normal, are saved on your phone and show as rated straight away. You're not asked again after a reload.
- **Finishing with no signal:** finishing works from what's on your phone:
  - the sets as loaded;
  - every edit made since;
  - anything still waiting.

  It says "Workout saved on your phone — it syncs when you're back online". Home and the meso already treat that workout as done.
- **Syncing by itself:** everything goes out when the signal is back, in order, sets first, then ratings, then the finish. The badge shows what's waiting ("1 set + 2 changes waiting to sync").
- **Fix:** the sync badge could cover the **Finish workout** button. The page now leaves room under it.

**Underneath**
- A second phone queue (`wl_pending_ops_v1:<user>`) holds ratings and finish changes in order, each one written before it's sent. Every change is idempotent (an upsert on its natural key, or an update to fixed values), so a retry can't apply it twice.
- The account is fixed per change. Refused changes are kept aside with a message, never silently dropped.
- Still online-only: the recovery questions at the *start* of the next workout, because they change next week's sets on the server.
- Tests: `offline123.py` covers rating with no signal, a reload, finishing with no signal, sync order, and nothing left waiting. It fails on 1.12.2.
- No database change.

**Rollback:** app → `release/v1.12.2`.

---

## 1.12.2 — 2026-11-23 · Suggested follows your running meso

- **Fix (found checking 1.12.1 live):** Suggested could carry on from an older imported meso instead of the one you're running. Imported mesos share one creation time, so the running one could fall outside the 10 newest the app looked at.
- Now the running (or planned) meso is read directly. Only when there isn't one does it fall back to the most recent meso that wasn't abandoned.
- **Test:** `builder120.py` adds 12 imports with the same time plus the running meso. It fails on 1.12.1 and passes now. The test mock now honours status filters and limits for mesos.

**Rollback:** app → `release/v1.12.1`. No database change.

---

## 1.12.1 — 2026-11-23 · "Harder to break" (security fixes from the outside audit)

**Set saving can't go stale** (audit finding 2)
- **The bug:** if an old offline copy of a set was being retried while you edited the same set, the old value could reach the server last and overwrite your edit. A browser test reproduces it on 1.12.0: the server ended with 70 lb after an edit to 75.
- **Now:**
  - every edit is stored on the phone, with a version, before it is sent;
  - saves for the same set go out one at a time, in order;
  - a save only clears the phone copy if no newer edit came in meanwhile.
- Switching accounts mid-save never touches the other account's queue.
- A set the server refuses for good is kept aside instead of being dropped.
- The "waiting to sync" badge no longer flashes during normal saves.

**Feedback adjustments only change what they're allowed to** (audit finding 1; database migration `20261123050000_feedback_adjustment_scope`)
- `apply_feedback_adjustment` now checks every row it is asked to change:
  - only the same muscle's exercises, on next week's same day, while that day is open;
  - the deload day only right after the last hard week;
  - known fields only, within the table's limits.
- Anything else rejects the whole call and changes nothing. It could never reach another account before; now it can't touch unrelated workouts in your own account either.
- The app no longer asks to adjust a next-week day you skipped.

**Browser security** (audit findings 4 and 6)
- The Supabase library is pinned to one reviewed release (2.119.2) instead of "latest 2.x".
- A Content-Security-Policy allows only:
  - this site;
  - jsDelivr (for that library);
  - this app's Supabase project.
- A focused check of every HTML template found no unescaped user text.

**Tests**
- `sync121.py`: slow and out-of-order responses, offline then online, two quick offline edits. It fails on 1.12.0 and passes now.
- Database: 9 refused-change cases plus the deload, finished-day and skipped-day cases; refused calls change nothing.
- Builder and workout browser tests fail on any security-policy violation.

**Rollback:** app → `release/v1.12.0` (Playbook §6). Database: re-run the previous function definition from `20261121070000_atomic_feedback_adjustment.sql`. Its signature is unchanged and no data is migrated.

---

## 1.12.0 — 2026-11-23 · "Building a meso, made clear"

**New mesocycle screen**
- **Three short steps.**
  1. *Your week*: days, time and goal, as big buttons instead of drop-downs.
  2. *Start from*: Suggested, Templates or From scratch.
  3. *Name & length.*

  Only the options for the start you picked are shown, so the screen is much shorter.
- **It's obvious what you picked.** A chosen option is filled in and carries a ✓; the others stay plain.
- **Suggested (the default, one tap).** It uses the best-fitting split for your days and carries on from your current or last meso: the same muscle choices, or the same focus for imported mesos. It explains why in plain words. "Start fresh (Balanced)" ignores the last meso. Time per workout is still applied on the next screen, with the usual notes.
- **A template library: 84 set-ups.** Seven focuses × every split that fits your days, so 14–21 show for any number of days.
  - The focuses: Balanced, Upper body, Lower body, Glutes & hamstrings, Chest & back, Shoulders and Arms.
  - Filter by focus. Each card shows what it emphasizes and your week, day by day.
  - Set-ups that would train a growing muscle only once a week are left out; they are still available From scratch.
- **Changing days keeps your template** when the same focus fits the new days, and clears it, with the Next button waiting, when it doesn't.
- **Name filled in for you** (e.g. "Arms · 4 days"); type over it if you like.
- **Adjusting a muscle** labels the plan "(adjusted)", so you can tell it's no longer the plain template.
- **Library → Templates** shows the same library, filtered by days. Tapping one opens the builder with it already chosen. Your saved templates are unchanged.

**Underneath**
- logic.js: `FOCI`, `presetPriorities`, `matchPreset`, `templateCatalog`, `templateById`, `suggestPlan`, `lastMesoFor`, `daysForMuscle`. The old template ids (`whole`, `upper`, `lower`, `custom`) give exactly the same priorities as before.
- No database change: the meso's saved focus stays one of the four allowed values. The per-muscle choices are saved as before.
- Tests:
  - logic: every template × goal × time (756 builds). Growing muscles are trained 2× a week, Maintain is never 0, and emphasized muscles are never moved.
  - New browser test: `builder120.py`. Older builder tests updated for the new buttons.
- `?v=36`.

**Rollback:** point main back to `release/v1.11.5` (Playbook §6). There is nothing to undo in the database.

---

## 1.11.5 — 2026-11-23 · "3 days a week, maximized"

**Building a meso when time is short**
- Checked every builder setup from 2 to 6 days, for each goal, template and workout length (630 combinations). Muscles you grow were already trained 2× a week, but short workouts spread volume too thin. Example, 3 days × 60 min, Balanced hypertrophy: chest and back got **4 of 8** weekly sets, and abs, traps and forearms got **none**.
- **Now the builder concentrates instead of spreading.** If a muscle you grow would fall below a growth level (large 6+, smaller 4+ sets a week), the smallest Grow muscles (calves, then biceps, triceps, shoulders) move to Maintain. A note explains why, and you can change it.
  - **Example result:** the same 3 × 60 min plan now gives the big muscles 6–7 sets a week.
  - Emphasize and large muscles are never moved automatically.
- **Maintain never means zero:** at least 1 set a week, even when time is short.
- **Fairer trimming:** sets come off the muscle with the most room above its growth level, smaller muscles first.
- **Plain warning** when something still can't grow in the time (e.g. 45-minute workouts, or legs once a week on 3-day Push/Pull/Legs).
- Raising the time or adding a day and rebuilding puts moved muscles back to Grow. Your own priority choices always win.

**Underneath**
- `logic.js`: `fitPlan`, `GROW_FLOOR`, `MAINTAIN_WEEK_MIN`; `fitToTime` keeps the Maintain floor and trims fairly.
- Tests: all 630 builder combinations checked for 2×/week, Maintain ≥ 1, Emphasize untouched, only small Grow muscles moved, and no shortfall for the usual 3-day setup at 60–90 min. New e2e `builder115.py`.
- No database changes. Existing mesos are untouched; this only affects building a new meso. `?v=35`.

**Rollback:** tier A (affects only new plans being built) — `git revert -m 1` the merge, bump `?v=`.

---

## 1.11.4 — 2026-11-23 · "How it works, inside the app"

- **The training rules and evidence are now a page inside the app** (Learn → "How it works", also from More and Settings). It's built from this repo's `docs/training-logic.md`, with contents links that jump to each section.
- **The app no longer links to Google Drive.** The three "Training Logic & Evidence" links used to open a private Google Doc. The page is now served by the app itself, from content that holds no personal information (1.11.3).
- Underneath: new `md.js`, a small Markdown renderer that escapes every character before formatting, so the page can't inject markup. Links are allowed only to web addresses, in-app routes and section anchors (no `javascript:` or `data:` links). `test/privacy.check.mjs` now also fails if any app file links to Google Drive/Docs. New e2e `logic114.py`; renderer safety tests in `logic.test.mjs`.
- No database changes. `?v=34`.

**Rollback:** tier A (display only) — `git revert -m 1` the merge, bump `?v=`.

---

## 1.11.3 — 2026-11-23 · "Nothing personal in the public repo"

The code repository is public (it hosts the live app), so it now holds **no personal information**: no names of the people using the app or anyone else, no email addresses or account names, no health notes, no locations, and no personal training logs attributed to anyone. All of that lives only in the private Google Drive folder.

- Docs (Start Here, Training Logic, Playbook, this changelog): people's names → "the owner" / "a second user"; account and email line, health preference line and raw-export file names removed (kept in the private Drive copy); real meso names → "Meso A / B"; times of day and local time zone removed.
- Code comments, the new-meso name placeholder and test data: neutral names (`Alex`, `alex@example.com`, "Whole Body Meso A").
- New `test/privacy.check.mjs`: fails if any real email address or random user/set id appears in a tracked file. Runs with every release (Playbook §4).
- Playbook §1.8: the public-repo rule.
- No behavior change. `?v=33`.

**Rollback:** tier A (text only) — `git revert -m 1` the merge, bump `?v=`.

**Note:** this cleans the current files. Earlier versions of these files are still in the repository's git history; see the Start Here doc for the options.

---

## 1.11.2 — 2026-11-23 · "Percentages only where they mean something"

**Progress screen (More → Progress)**
- Two views. **This meso** (default) lists only lifts in your current meso, with the change from **week 1 to your latest week of this meso**, measured on what you actually lifted (the same measure as the workout screen and the status badges). Light weeks are left out; a lift done only one week says so instead of showing a number.
- **All time** lists every lift with how many sessions you've logged and **when you last did it**. It has **no +/− percentages**, and lifts not trained in 8+ weeks are greyed.
- **Before:** one list with a percentage per lift = latest session vs. the very first session ever logged, with no time limit and a different measure (estimated strength with reps-in-reserve credit). A lift last done months ago could show "+37%" as if it were current.

**One lift's page**
- A lift **not in your current meso** shows "Not in this meso · last done <date>" instead of a status badge (which could be months old), and the chart's headline shows **last done** instead of a % change. Lifts in your meso are unchanged.

**Underneath**
- `logic.js`: `mesoChange(entries, mesoId)`, `isStale(lastAt)` (8 weeks, `STALE_DAYS`). "In this meso" uses the same rule as Home's "This meso's lifts" (the lift is planned in the meso), not start dates.
- Tests: logic tests for both helpers; new e2e `progress112.py` (both views, no % on All time, greyed stale lift, "Not in this meso" page, % since week 1).
- No database changes. `?v=32`.

**Rollback:** tier A (display only, writes nothing) — `git revert -m 1` the merge, bump `?v=`.

---

## 1.11.1 — 2026-11-22 · "Checked against RP"

A second user's week 3 (their current meso) run through our engine and compared set by set with what RP recommends for the same sets, plus the progression findings from the outside audit. RP's numbers were used only to find our bugs — nothing of RP's is copied.

**What the comparison showed (39 sets)**
- 23 sets: identical weight and reps.
- Machines/cables (hip abduction, row, calf raise): we add one small step (+2.5 lb) at the same reps; RP shows a window around last week's weight. Same effort either way (+2.5 lb ≈ one rep in reserve) — kept.
- Leg press, pulldown: RP held reps where we add one. RP's call almost certainly uses the user's in-app soreness/pump ratings, which aren't in the export; with no ratings ours progresses normally — kept.
- Deadlift and light lifts: **real bugs on our side**, fixed below.

**Fixes**
- **Capped weight now gets matching reps.** Deadlift 95×12 → was 97.5×**8** (a re-set toward the 3–8 range, capped, kept the low reps — much easier than last week) → now **97.5×12**.
- **Light loads don't get a too-big step at the same reps.** Dumbbell row 45×12 → was 50×12 (+11% load and a lower RIR) → now **50×9**. Rounding noise keeps the reps (60×7, not 60×6).
- **Weight window includes the reps you actually work at** (deadlift for 12: 95–122.5, not 107.5–122.5). Single-weight windows ("5–5 lb") are hidden.
- **Missing data is not a plateau** (audit A). Grow muscles hold sets until there's a performance comparison; +2 sets needs a rated pump and a performance comparison.
- **Templates respect the 3-muscle emphasis limit** (audit B). Upper focus: emphasize chest, back, shoulders; arms grow. Lower focus: emphasize quads, hamstrings, glutes; calves grow. Existing mesos keep their stored priorities.
- **All normal is one tap** (audit D). Pump is optional and saved as *not rated* if skipped — never a made-up value.

**Underneath**
- `suggestSet` re-solves reps after a cap; the load-step and over-range paths check reps with `repsAtLoad` (now also returns `raw`); `weightRange` widens to last week's reps; `setAdjustment` rule 11; `TEMPLATE_EMPHASIS`.
- New tests: regression tests for each fix, and a **longitudinal simulation** — 10 lifter profiles × 5 lifts × 6 weeks, 1,200 invariant checks (weekly cap, meso ceiling, rep jump ≤ 2, weekly demand ≤ +8%, heavier-with-fewer-reps only when equivalent, holds never add weight, deload never heavier).
- No database changes. `?v=31`.
- New: `docs/PLAYBOOK.md` (release & rollback playbook), `supabase/ops/restore_user_from_snapshot.sql`, `test/restore.drill.mjs` (rollback drill, passes).

**Rollback:** tier B (writes pump as *not rated*; pre-release snapshot taken) — `git revert -m 1` the merge, bump `?v=`. No database changes. Ratings saved by 1.11.1 with pump *not rated* stay valid; 1.11.0 would simply ask for pump again on those muscles (it treats a missing pump as unrated, not an error).

---

## 1.11.0 — 2026-11-22 · "Easier for anyone"

A usability pass from looking at every main screen as a first-time user, plus a more lime green.

**Fewer interruptions**
- **One rating sheet per exercise.** When an exercise is the last one for its muscle, the muscle questions are on the same sheet — a muscle trained with one exercise is now one pop-up instead of two.
- **✓ All normal**: one tap = Pretty good + no joint pain. Exercise-only sheets save immediately; combined sheets just need pump.
- Rating buttons no longer sit on every card; after you rate, a small "✓ … ✎" line shows what you picked and lets you change it. The header ✎ is gone.

**Plain language**
- "RIR" is gone from the workout, home, meso and builder screens: "2 reps short", "stop 2 reps short of failure", "to failure". The ⓘ sheet still shows "2 RIR = reps in reserve" for anyone who wants the term.
- "Deload" → "light (deload) week"; "Hard sets" → "Working sets"; set-1 picker reads "Set 1 reps left: as planned (2)"; "First time — pick a weight for 8–15 reps, stop 2 reps short of failure".
- Lift status pills: "Stalled 0.0%" → "Flat 2 wks" (neutral grey); "Down" is amber, not red.
- Mesos page explains what a mesocycle is.

**Each warning once, in one place**
- Home no longer shows the Watch list; the meso card has one line ("⚠ 6 things to check on this meso ›"). The full list ("Things to check") is only on the meso page.
- Workout "Heads up" shows only how today's muscles recovered (soreness, joint pain, workload), collapsed to one line you can tap open. Missed sets from earlier weeks are no longer repeated there.
- Each lift has **one coach note**: this week's plan, plus a trend line only when it needs attention (tap for the tip). The 📌 all-time-best reference moved into ⓘ.

**First set sooner, easier to read**
- Exercise card header is one line: "Chest · 3 × 8–15 reps · 2 reps short". How the lift progresses and the weight window moved into ⓘ.
- Last week's numbers / first-time hint get their own line under the set buttons (no more squeezed column).
- Small text is larger (13–14 px) and lighter grey for gym lighting. Empty weight boxes say "weight", not "lb".

**Builder, navigation, small things**
- "Adjust muscles" (Emphasize / Grow / Maintain / Skip) is collapsed and optional, with a plain explanation of each; it opens automatically for Custom.
- Home charts explain themselves when empty; the all-time numbers have an "All time" heading.
- Tab bar uses matching line icons; **Explore is now "More"** (Learn, History, Progress, Volume, Cardio, Settings) — Library and Mesos are no longer duplicated there.
- "Delete this mesocycle…" moved away from "Mark complete" to the bottom of the page.
- Accent green is now a brighter lime (#9be33c).

---

## 1.10.0 — 2026-11-21 · "Rate each exercise"

**Per-exercise feedback, plus the muscle rating**
- After the last set of **each exercise**, rate that exercise's **workload** and **joint pain**. After the last exercise for a muscle, rate the **muscle as a whole** (pump, workload, joint pain) as before; recovery is still asked at the next session.
- **Each lift's progression now uses its own rating, capped by the muscle's:**
  - joint pain or "Too much" on an exercise holds **that lift only**, with a note suggesting a swap;
  - "Pushed my limit" on an exercise slows that lift;
  - muscle "Too much" still holds every lift for that muscle; muscle joint pain that came from a *different* exercise now slows the pain-free lifts instead of holding them;
  - faster (+10 lb max) only when the exercise **and** the muscle were Easy, the muscle never got sore, and there was no joint pain.
- Set counts still come from the muscle rating.
- The muscle sheet shows each exercise's rating next to its progression badge; with one exercise, workload and joints start pre-filled from it.
- Finish asks for any missing exercise rating first. Replacing an exercise clears its rating along with its sets.
- Sessions from before 1.10 (no exercise ratings) keep using the muscle rating alone.

**Underneath**
- New table `exercise_feedback` (one row per workout exercise; RLS own rows; deleted with the exercise) and added to the weekly backup snapshot (with `exercise_prefs`, which was missing). Migration `20261121230000_exercise_feedback`.
- New `liftSpeed(exerciseFb, muscleFb)` in logic.js. If the table isn't there, the app hides exercise ratings and works as 1.9.1.

---

## 1.9.1 — 2026-11-21 · "Small steps, always"

- **Every automatic weight increase is at most +5 lb (2.5 kg) a week, for every exercise** — usually 2.5 or 5 lb. This now covers every path that could add weight: a two-RIR drop in one week (was 2 × step), far-above-range re-solves, and passing the top of the rep range.
- **Faster progression needs two signals:** workload **Easy** *and* recovery **Never got sore** (plus no joint pain). Only then may a raise be +10 lb (5 kg), still inside +5%. "Easy" alone now gives a normal step.
- **Manual bumps are fine:** typing more than the automatic limit saves normally and shows a "Manual bump" note with where auto increases stop (replaces the "Big jump" toast).
- Exercise notes say when a raise was trimmed ("auto increases stop at +5 lb a week — go heavier by hand if you want").
- Logic: new `safeMax()` shared by suggestions and the warning; `progressionSpeed` checks `soreness === 0`. No database changes.

---

## 1.9.0 — 2026-11-21 · "Training engine"

**Weight steps — "less is more", from your history**
- Analysed 2,376 week-to-week changes in your logs: weight jumps of **≤4% kept your reps 94–97%** of the time; **above 4% only 27–39%**.
- A progression step is now **about 2.5% of the load, rounded down, at most 5 lb (2.5 kg)** and never more than your usual jump. Sled 315 → **320** (was 325); pec dec 185 → **187.5**; leg press 295 → 300.
- Default smallest jumps **2.5 lb** (1.25 kg); dumbbells 5 lb (2 kg). **Settings → Smallest weight jumps** lets you match your gym.
- Weekly cap tightened from +10% to **+5%**. Light loads (one step > ~5%) progress by reps first.
- Weight-vs-reps is decided from several signals (the meso's pattern, room in the rep range, load size), not one past change.

**Muscle priorities: Emphasize / Grow / Maintain / Skip** (replaces Focus)
- Emphasize grows sets when recovery is good; **Grow** holds sets when performance is improving and adds one only when it stalls; Maintain never adds. Warning when more than 3 muscles are emphasized.
- **Weekly per-muscle limit:** at most +2 sets per muscle per week across all sessions.
- **Every set change explains itself** ("Chest: kept at 10 weekly sets — performance improved and recovery was good, so no extra volume is needed yet").

**Workouts fit your time**
- Builder asks **time per workout**; each day shows estimated minutes; long days are trimmed lowest-priority first and the builder lists what was trimmed. No muscle over 10 sets in a session. (A 2-day full-body plan went from 38/35 sets to ~17/18 at 60 min.)

**Replace an exercise mid-meso** — ⇄ on any exercise: **just today**, or **today and every later week** of that day.

**Optional actual RIR** — "set 1 RIR" under each exercise; left on target, the app treats it as assumed, not measured.

**Builder option: keep compounds at least 1 RIR** from failure.

**Database:** the one-time, all-or-nothing recovery adjustment (`apply_feedback_adjustment`) is now live (approved 2026-11-21; verified on the live database with a rolled-back test: applied once, retry ignored).

**Tests:** every split 2–6 days × 3 templates × 60/75/90 min fits its time and caps; priority rules; weekly cap; step sizes from history; browser test for replace, RIR and the time builder.

---

## 1.8.0 — 2026-11-21 · "Pick your day + reliability"

**New**
- **Do the days of a week in any order.** Home → "Do a different day this week" lists the open days; e.g. legs today instead of back. Each day still progresses from the same day last week.
- **Preview any day.** Days in a later week open as a read-only preview ("Just look at…") — see the exercises and targets without starting it.
- **Switch days** if you opened one by mistake and haven't logged anything yet.

**Fixed (from the second external review)**
- **kg users:** the big-jump/typo warnings converted last week's weight to kg twice (e.g. compared 45 kg against ~20 kg). Fixed.
- **Finishing offline:** before scoring the workout, the app now waits for in-flight saves, syncs anything saved offline, and includes sets still waiting on the phone — feedback no longer misses logged sets.
- **Progression history:** only **finished** sets count, and when a lift appears twice a week the same day is compared (like with like).
- **Recovery set changes are now one database transaction that can only run once per rating** — a dropped connection + retry can no longer add the sets twice. *(Database update `20261121070000_atomic_feedback_adjustment` applied 2026-11-21 in 1.9.0.)*
- **Offline queue is per account** (switching accounts on one phone can't mix up sets) and sets the server refuses are kept aside instead of being dropped; network/server hiccups keep retrying.
- **Removing a set** first drops its queued offline save (it can't come back later), and keeps the row if the server didn't delete it.
- **Cardio:** a tap while a save is in progress is no longer lost.
- **Volume:** any joint pain (even "Low") limits next week's increase to +1 set (it could be +2).
- **Arrows:** fewer reps at a heavier weight shows grey, not orange, when overall performance held or improved.

**Tests:** new DB test (adjustment applied exactly once across 3 retries; partial failure rolls back; other users can't touch it) and browser tests (pick a day, preview, legacy queue migration, removing a queued set, kg warnings).

---

## 1.7.0 — 2026-11-20 · "Injury guardrails"

**New — limits on how fast weight goes up, applied to every suggestion:**
- **Weekly cap:** at most +10% over last week (ACSM recommends 2–10% increases); one step is still allowed on light loads.
- **Meso ceiling:** at most +20% over a lift's week-1 weight in the meso; after that the app adds reps instead.
- **"Faster" progression is switched off** in 0-RIR weeks, on spinal-loading (axial) lifts, and with any joint pain.
- **Reps** never jump more than +2 in a week.
- **Your own big jumps:** typing more than ~10% over last week shows "Big jump … about X is the safer max" (doesn't block).
- When a guardrail trims a suggestion, the note on the exercise says which one.

Docs: Training Logic §4.5, with 2 new sources (ACSM 2009 progression models; Gabbett 2016 on load spikes and injury).

---

## 1.6.0 — 2026-11-20 · "Feedback sets the pace"

**New — your ratings now change how fast a lift progresses (autoregulation).**
- Workload **Easy** → faster: one extra step (by-weight lifts: e.g. sled 315×27 → **335×27**, capped at ~10% of the load; by-reps lifts: row 70×11 → **70×13**).
- **Pretty good** / no rating → normal (325×27; 70×12).
- **Pushed my limit** → slower: by-weight lifts keep the weight and add a rep (315×28); by-reps lifts match last week (70×11).
- **Too much** or joint pain 2+ → hold (same as last week).
- **Pump doesn't change the load** (research doesn't support pump as a growth signal); it stays in the set/volume rules.
- Each exercise shows why, e.g. "⤴︎ This week: +20 lb, same reps — faster: last time felt easy with little pump".

**Docs:** Training Logic §4.3 (speed rules) and new §4.4 — every rule in the app graded against the research (strong / moderate / practice-based), with 3 new sources on autoregulation (Huang 2025, Mann 2010, Suchomel 2021).

---

## 1.5.0 — 2026-11-20 · "Weight or reps, like RP"

**Fixed — suggestions always added a rep, even on lifts that progress by weight.**
- Found on sled push: last week 315×27 at 1 RIR. RP had 325×28 for week 4; the app had 315 (+1 rep).
- RP-style programs move some lifts by **weight** at the same reps (machines, cables, sleds — pec dec 180×8 → 185×8) and others by **reps** at the same weight (row 70×10 → 70×11). The app now learns which one each lift uses from its last week-to-week change in the meso, and the size of the weight jump you actually took.
- Sled push week 4 now suggests **325 × 27–28** (+10 lb, same reps, one extra rep as the stretch). Row still suggests 70×12; pec dec 190×8; leg press 300×10 — matching what you did.
- With no history (week 1, nothing to carry): machines, cables and sleds start by weight; barbells, dumbbells and bodyweight by reps.
- Each exercise shows its style under the name ("progresses +10 lb" / "progresses by reps").

Docs: Training Logic §4.0.

---

## 1.4.1 — 2026-11-20 · "Orange notice every time"

**Fixed**
- **The "under last week" notice now shows on every orange set, not just the first.** When you tick ✓ on a set where reps or weight is below the same set last week (orange ▼), you get a notice each time. Example: "Set 2: Reps down vs last week (6 → 4). One set under last week is fine — rest a little longer and aim to match it next set."
- On the last set of an exercise, the set notice and the exercise summary show together (e.g. "Set 3: Reps down vs last week (6 → 5). Standing Knee Drive: ▲ up +1.2% vs last week").
- **Tap any ▲ / = / ▼ arrow** to see what it's comparing (e.g. "Reps down vs last week (6 → 4)").
- Notices no longer stack on top of each other: a new one replaces the one on screen, so a second notice can't be hidden behind the first or vanish early.

---

## 1.4.0 — 2026-11-20 · "Stalled means stalled"

**Fixed — lifts were flagged Stalled for hitting the plan.**
- In a meso the target RIR drops each week, so the plan is +1 rep (or a bit of weight) every week. The old status used a strength estimate that credits reps left in the tank, so +1 rep at 1 less RIR scored **flat** → "Stalled". On Meso B that wrongly flagged 6 lifts that were exactly on plan (bent-over row, overhead triceps extension, lying curl, preacher curl, Pallof press, pec dec).
- **Now:** inside a meso, each meso week is compared on **performance** (weight × reps, no RIR credit). Across mesos, the same meso week is compared (Meso B week 4 vs Meso A week 4). PRs still use the RIR-credited estimate.
- **Stalled** now means no gain two weeks in a row while the target got harder. **Down** = two weeks more than 3% under this meso's best. New **Dipped** = one off week (no flag). New **On track** = beat last week.
- Every status shows the comparison to last meso, e.g. "vs Meso A week 4: +1 rep at the same weight".
- Chart page: new **Performance / Strength estimate** switch (Performance is the default).
- Statuses are the same on Home, the chart page and the workout flag (one shared rule).

---

## 1.3.0 — 2026-11-20 · "Tap anything on Home"

**New — every number and chart on Home opens a drill-down:**
- **Workouts this week (e.g. 3/5)** → that meso week's workouts: each day's status (Done / In progress / Not started / Skipped), sets done vs planned, and the muscles trained. Tap a day to open it; ‹ › moves between meso weeks.
- **Sets this week** → hard sets for the Mon–Sun week, by muscle (tap a muscle to see its exercises, set count and best set; tap an exercise for its chart) and by workout. ‹ › moves between weeks.
- **Hard sets per week chart** → tap any bar to open that week the same way.
- **Cardio this week** and **each bar of the cardio chart** → minutes, load, totals by activity, and every session with day, minutes and RPE.
- **PRs this meso** → every lift with a PR this meso (how many, latest %), then the lifts without one yet, each with its status; tap for the chart.
- **Mesocycle card** and **Watch list** → the meso page.
- **Workouts finished / sets logged** → all-time totals by mesocycle (workouts and hard sets each); tap a meso to open it. **Mesocycles** → the meso list.
- Without an active meso: Recent PRs and Strength trend rows open the PR list and Progress.

---

## 1.2.0 — 2026-11-20 · "Run it again from an earlier week"

**New**
- **"↻ Run it again" lets you pick which week to restart from.** It copies the meso's plan, then asks which week's logged weights and reps the new week 1 should start from: the last working week before the deload, or up to two weeks back. Example: 7-week meso, deload in week 7 → choose week 6, 5 or 4; pick week 4 and progress again from there. "Don't carry weights" is also an option.
- The builder shows "Week 1 weights & reps start from <meso> · week N", with a button to turn it off.
- In the workout, carried weights are labelled with their source week, e.g. "last meso wk 4: 70×12, 70×12".

- Older history under an exercise is labelled by meso name and week, not a calendar date.

**Under the hood**
- Two new optional columns on mesocycles (`carry_meso_id`, `carry_week`) and an updated `create_mesocycle` that only accepts a source meso you own. Existing data unchanged. Docs: Training Logic §5.6.

---

## 1.1.2 — 2026-11-20 · "Progress from the meso before"

**Changed**
- **Week 1 of a new meso now progresses only from your previous meso** (the one you trained most recently), not from any older meso. This replaces 1.1.1's 6-month rule. Weeks 2+ were already week-over-week and are unchanged.
- **Exercises that weren't in the previous meso get no auto weight.** You pick it; older history shows for reference only.
- **New: historical notice.** When last week is more than 5% below your all-time best for a lift, a small 📌 note says so. It's information only and never changes today's targets.

---

## 1.1.1 — 2026-11-20 · "Carry-over fix"

**Fixed**
- **Week-1 weights no longer come from very old or rehab sessions.** A new meso's first-week weights only carried over from the last 6 months (replaced in 1.1.2 by "previous meso only"). Found because a chest-supported row suggestion showed 70 × 30 — the numbers from the Sept 2025 post-surgery block.
- **Suggestions far outside the rep range are re-solved.** If last time was way above or below the exercise's rep range (e.g. 30 reps on an 8–15 lift), the app now picks a weight that puts you back in range (70 × 30 → 75 × 15) instead of one small weight bump (which gave 75 × 26).

**Docs**
- Training Logic §5.6. Earlier versions of the Drive docs are now kept in the Drive folder "Archive — earlier versions" instead of being trashed.

---

## 1.1.0 — 2026-11-20 · "Lift insights, splits and weight guardrails"

**New**
- **Home stats follow your current mesocycle.**
  - **"This meso's lifts"** lists every lift in the meso with a status: 🏆 PR, Up, Steady, ⚠️ Stalled or 📉 Down. Lifts that need attention come first.
  - **"PRs this meso"** replaces "PRs (14 days)".
  - With no active meso, home falls back to the all-lifts view.
- **Tap any lift on home to open its chart.** The chart page now has:
  - the lift's status and a recommendation at the top
  - a **This meso / 3 months / All** range switch
  - 🏆 PR markers, and a dashed "meso start" line
  - session count, % change and PR count for the range
- **Flags on the lift in your workout.** When a lift is stalled or down (or hit a PR last time), a flag shows right on it with what to do today. Example: "Stalled — no progress in 3 weeks. Today: keep the weight and add 1 rep to your first set only." Tap it for the full recommendation and a link to the chart. The ⓘ sheet shows the trend too.

- **Create meso is now 4 clear steps: Goal → Days & split → Emphasis → Name.**
  - Goal is a big tile at the top (Hypertrophy / Strength / Athleticism), so it can't be missed.
  - **Splits.** Pick days per week, then pick how the week is laid out. Options depend on the day count:
    - **Full-body split** (2–6 days, the default for 3–6): each day trains part of the body; each muscle about 2× a week on different days. This is the layout of the current RP-style mesos.
    - **Full body** (2–4 days, the default for 2): every muscle every session, fewer sets per muscle each day.
    - **Upper / Lower** (2, 4 or 6 days).
    - **Push / Pull / Legs** (3 or 6 days).
    - **PPL + Upper/Lower** (5 days).
  - The card shows your week before you build it, e.g. "Push · Pull · Legs · Push · Pull · Legs". Autofill names the days and only puts each muscle on its days.
  - **Emphasis** (Upper focus / Lower focus / Balanced / Custom) is now separate from the split. "Whole body" was renamed "Balanced", since it is about which muscles grow, not the day layout.
- **Weight guardrails.**
  - **Typo check:** a weight 1.5× or more, or half or less, of the same set last time turns the box amber and asks "typo?". Example: 700 lb where you did 70 lb. It still saves if it's right — the app never blocks a real jump (e.g. after an injury or a new variation).
  - **Empty-bar floor:** suggestions for barbell lifts never go below the bar (45 lb / 20 kg).
  - The existing weight window (§4.1) still warns when a weight puts the reps outside the exercise's range.

**Under the hood**
- New `lift_recent` database function: the last 12 sessions per lift plus the earlier best, in one small request (doesn't let users see each other's data).
- `liftStatus` / `prsSince` / `weeklyBest` in the training engine, with tests. Docs: Training Logic §6.1.
- `SPLITS`, `splitsFor`, `defaultSplit`, `splitLayout`, `weightSanity`, `barFloor` in the training engine, with tests. Autofill takes a `split`. Docs: Training Logic §2.0 and §4.1.
- Database migrations applied to production during this release: `lift_recent` and `lift_recent_horizon` (read-only functions; no data changed).

---

## 1.0.0 — 2026-11-20 · "Reliable, personal, goal-aware"

The first version built for a group: fixes from an external code review, plus training goals, preferences and warm-ups.

**New**
- **Training goal per mesocycle: Hypertrophy, Strength or Athleticism.** Hypertrophy is the original engine, unchanged; a test proves its output is identical.
  - **Strength:** main lifts 3–6 reps, accessories 6–12, RIR goes 3 → 1 and never reaches failure, about 25% fewer starting sets.
  - **Athleticism:** explosive main lifts 3–5 reps held at 3 RIR, accessories 8–12 at 2 RIR or more, about 40% fewer starting sets.
  - Progression is the same for all goals: add reps, then add weight, with sets adjusted from feedback, plus deloads.
- **Exercise preferences**, set in Settings and the Exercise library:
  - ★ favorites are picked first.
  - ⦸ exclude a lift, optionally with a substitute to use instead.
  - "Equipment I have" filters out lifts you can't do.
  - Opt-in **"Avoid heavy spinal loading."** 22 exercises are tagged (barbell/Smith/hack/pendulum squats, deadlift variants, barbell/Pendlay/T-bar rows, standing overhead press, barbell shrugs and lunges). It's off by default, and starring a tagged lift keeps it.
- **Warm-ups:**
  - A warm-up notice at the top of each workout.
  - An **ⓘ button** on every exercise with ramp-up sets worked out from today's weight. Example: 225 lb → 115 × 8, 160 × 4, 190 × 2.
  - Rep, RIR and rest tips.
  - Warm-up sets are never logged or counted.
- **Saving with no signal:**
  - Sets save on the phone and sync automatically when the connection returns.
  - An amber outline and a "⟳ N sets waiting to sync" badge show what's waiting; a red outline means a save failed.
  - Nothing typed offline is lost on reload.
- **Login screen:**
  - The tagline "Track your workouts. Measure your progress. Get stronger." and a short description.
  - Password rules shown before signing up, and a show-password option.
  - Mistakes are flagged next to the field, and labels are linked to their inputs for screen readers.
- Loading spinner on slow screens, and a "No connection — Try again" screen.
- Learn: a new "Warming up" article.

**Fixed**
- **lb ↔ kg:** weights were saved in whatever unit was selected, so switching units changed the meaning of your history. Everything is now stored in pounds and converted only for display (100 kg ↔ 220.46 lb, lossless).
- **Creating a mesocycle** is now a single all-or-nothing step. A dropped connection can't leave half a meso, and a retry can't make a duplicate.
- **Dashboard:**
  - Warm-up sets never count as hard sets.
  - "Workouts" now counts finished workouts; training days are counted separately.
- **Current program:** an active mesocycle always wins over a planned one, so building a future program no longer replaces the one you're running.
- **Dates:** "today" uses your local date. Cardio logged in the evening (in time zones behind UTC) was being dated tomorrow.
- A finished set kept its finish time after a reload (editing it used to reset the time to "now").
- "+ set" no longer copies the previous row's save state.

**Under the hood**
- Database:
  - New `create_mesocycle` function.
  - New columns: `mesocycles.goal`, `templates.goal`, `mesocycles.client_key`, `exercises.tags`, `profiles.equipment`, `profiles.avoid_tags`.
  - New `exercise_prefs` table with per-user data protection.
  - Dashboard functions updated.
- Migration files renamed to match the versions production recorded, so a fresh database applies them in the right order. The `rls_auto_enable` lock is now conditional.
- New tests:
  - `test/db.test.mjs` builds a brand-new database from every migration in order. It then checks meso creation (all-or-nothing, no duplicates), the dashboard math, that the database's strength formula matches the app's, preferences, and that users can't see or write each other's data.
  - Logic tests added for units, goals, preferences and warm-ups.
  - Browser flow tests added.
- Docs: Training Logic §1.10 Goals, §2.2 Preferences, §4.2 Warm-ups, and the units note; sources 25–33.

---

## 0.7.0 — 2026-11-20 (20:18–20:23)

**New**
- "Forgot password?" emails a reset link with no code to type. The link opens a "Choose a new password" screen. Settings has a "Change password" button.
- **Weekly backups:** every Sunday at 2:15 AM Mountain, a copy of every table is saved inside the database. The last 5 weeks are kept, and app users can't access them.

**Changed**
- The home dashboard and Exercise progress are now worked out in the database: about 2 KB per load instead of about 3.5 MB of history.

**Data operations**
- A second user's RP mesocycle loaded into their account: week 1 logged, later weeks planned.

---

## 0.6.0 — 2026-11-20 (20:02)

**New**
- **Weight window:** change the weight and the rep target adjusts to match last time's effort (lower weight → more reps). Each exercise shows its acceptable weight range, and you're warned outside it.
- **Learn section:** goal guides (size, strength, athleticism, maintenance, cardio), a per-muscle guide and short articles, all with PubMed links.

**Fixed**
- **Dashboard:** it only ever read the first 1,000 sets (your 2023 data). Sets per week, PRs and cardio charts were empty, and triceps and calves showed negative trends. The trend now compares like for like: no deload or myo-rep sets.

**Data operations**
- Imported RP cardio got minutes filled in, using the units from your own RP notes:
  - Assault Bike: seconds per interval × intervals.
  - Sprints: intervals × 40 s.
  - Steady state: the logged time.
  - Zone 2: reps counted as minutes.

---

## 0.5.0 — 2026-11-20 (19:50–19:53)

**New**
- Email-confirmation sign-up: "Check your email to confirm your account", a Resend button, handling of the confirmation link, and a friendly message when signing in before confirming.
- Small ▲ / = / ▼ icon on each set's weight and reps, compared with the same set last time.

**Setup**
- Gmail SMTP for sign-up emails, sender "Woodhouse Lifts", with a 100 emails/hour limit.

---

## 0.4.0 — 2026-11-20 (19:29–19:31)

**New**
- The pump, workload and joint pain ratings are required and can't be skipped. ✎ edits them later.
- Strength trend indicator per exercise.
- Cardio ratings use the talk test ("breathing") in place of pump.

---

## 0.3.0 — 2026-11-20 (19:18–19:25)

**New**
- Tabs: Home, Workout, Mesos, Library, Explore.
- Home dashboard.
- Templates.
- Week-over-week slip warnings.
- Cardio inside workouts.
- Week 1 of a new meso carries weights over from the last one.

**Data operations**
- RP history imported for the owner (logged sets only). Other people's mesos in the export were excluded, and RP's notes and recommendations were not copied.
- Personal RP export files were kept out of the public repo.

---

## 0.2.0 — 2026-11-20 (19:04–19:07)

**New**
- Base templates (upper, lower, whole, custom) with "autofill everything" or "fill what's left".
- RIR set by the program, stepping down each week, with a deload.
- Weight and sets adjusted from feedback.
- Cardio tracking.
- Explore pages.
- A bigger exercise library.

**Mobile**
- No zooming in on inputs on iPhone.
- Layouts for small phones and the notch/safe areas.
- Consistent form controls across browsers.

---

## 0.1.0 — 2026-11-20 (18:33–18:46)

**New**
- Supabase database: mesocycles, workouts, sets and feedback, each user's data visible only to them.
- Starter app: sign-in, mesocycle builder, workout logger, and muscle feedback.
