# Cardio & athletic activities — architecture and plan (v1.23.x)

Independent audit 2026-12-15, PRs C–E (WL-02 … WL-08); spec "Hybrid Soccer Conditioning & Athletic Workout System" (2026-12-09, private Drive). This file is the plan the PRs follow. It holds no personal data.

## 1. Why a new model

Cardio was recorded in three places, each too narrow:

| Where | Holds | Limits |
|---|---|---|
| `sets` rows of a cardio exercise (in a meso workout) | `duration_min`, `rpe` | no speed, incline, RPM, intervals; one number per bout |
| `cardio_sessions` (Cardio page) | activity name, minutes, RPE, distance, HR | no intervals, no structure, free-text activity |
| `conditioning_logs` (Hybrid card) | one row per (day, kind): minutes, distance, reps, contacts, RPE | **one** activity per kind per day (WL-07); not in cardio totals (WL-04) |

Production inventory (read-only, 2026-12-17): cardio rows in workouts are the only legacy records in use. `cardio_sessions` and `conditioning_logs` hold no rows yet.

## 2. The model (migration `20261217000000_activity_sessions`)

**`activity_sessions`**: one activity done (or planned) on one day.
- **Ownership and links.** `user_id`, plus an optional `mesocycle_id` and `workout_day_id` (both or neither; composite foreign keys make sure they're the owner's). `position` orders the session in its workout. `slot` is the prescription it fills.
- **What it is.** `category` is `cardio` or `athletic`; athletic work is never counted as steady cardio. `modality` is the catalog key, and `mode` is steady / intervals / tempo / easy / custom / drill. `name` and `equipment` are free text; equipment is used so comparisons only match like with like.
- **Completion is explicit.** `status` is planned / done / skipped, and `done` requires `completed_at`. A row existing doesn't mean the work was done (the WL-01 lesson).
- **Plan and actuals.** `planned` (jsonb) holds the targets as prescribed. The actual totals are `duration_s`, `distance_m`, `session_rpe`, `avg_hr`, `max_hr`, `calories`, `reps` and `contacts`.
- **Safety and notes.** `next_day` (0 fine · 1 sore · 2 worse), `symptoms` and `notes`.
- **Lineage.** `copied_from` is set by a fork; history counts only originals. `legacy_source` + `legacy_id` record where a converted record came from; a unique index means it can only be converted once.
- **Idempotency.** `client_key`, made on the phone and unique per user, means an offline replay never duplicates a session.

**`activity_segments`**: the ordered parts of a session: warm-up, work, rest, cool-down, or one row per jump set or sprint rep.
- **Targets and result.** `planned` holds that segment's own targets (an individual interval override lives here). `done` marks whether it was completed.
- **Metrics.** Measures that apply to the activity:
  - time and distance: `duration_s`, `distance_m`, `split_s` (500 m split)
  - treadmill: `speed_mps`, `incline_pct`
  - bike and machines: `rpm` (cadence, not power), `watts`, `level`, `calories`, `stroke_rate`
  - reps and jumps: `reps`, `contacts`, `height_cm`, `side`
  - sprints and landings: `time_s`, `effort_pct`, `landing_quality` (stored 0–2; shown only as Poor / A little unstable / Controlled, see §8)

Each metric has a sanity range; a value outside it is refused.

**Canonical units.** Seconds, metres and metres per second are stored. People see and type mph or km/h, miles or km, yards or metres, and min:sec. `units` records what they saw.

**`save_activity_session(p)`** saves one session with its segments in a single transaction. The same `client_key` updates that session and replaces its segments, so an offline replay or an edit never duplicates. Owner-only (RLS plus composite FKs).

**Fork.** `fork_mesocycle` copies a meso's activity sessions and their segments with `copied_from` set, using the same cutoff rule as sets. Lifetime counts are unchanged after a fork (tested).

**Backups.** Both tables are in `backup.take_snapshot`, the restore script, the Drive backup loader and the restore drill.

**Rollback.** `supabase/ops/rollback_20261217000000_activity_sessions.sql` restores the previous fork and snapshot functions, then drops the save function and both tables. `test/rollback.activity.check.mjs` checks it with data in the tables, and in CI.

## 3. Pure rules (`activity.js`, tests `test/activity.test.mjs`)

- **Catalog.** About 45 activities in 8 groups: Treadmill, Cycling, Outdoor, Machines, Low impact, Conditioning, Jumps & landings, Sprints & agility. Each entry has:
  - `fields`: what the form asks for, so there are no irrelevant boxes;
  - `measures`: what a comparison looks at;
  - `impact`, plus a clearance `gate` for high-impact work.

  Treadmill and assault bike are `featured`. Custom activities can only use the known fields.
- **Units.** Conversions both ways, `parseDuration` ("1:30" → 90 s) and `pace`.
- **Intervals.** `expandIntervals` builds warm-up, rounds × (work, rest), and cool-down. There's no rest after the last round, and a single round can override its targets.
- **Totals.** `summarize` adds up only segments marked done. Treadmill distance comes from speed × time when it wasn't entered (belt distance isn't on-field distance). Averages are time-weighted. Jumps add no cardio minutes.
- **Internal load.** `internalLoad` = RPE × minutes, kept apart from performance.
- **Comparisons.** `compareKey` / `compare` only compare like with like: same activity, mode, equipment and structure (rounds × work length). Each measure has a direction; for times, lower is better. A higher RPE for the same output is flagged, not called progress.
- **Swapping equipment.** `translateTarget` swaps treadmill ↔ assault bike while keeping duration, rounds and effort. It never copies mph into RPM.

## 4. Screens (PR D), sketch

**Workout (Hybrid Athlete day)**
- **Before lifting:** the warm-up only.
- **After lifting (owner choice, v1.22.8):** a "Today's prescribed athletic work" card. Each drill (pogo, snap-down, accelerations …) has its own sets and rows (reps, contacts, landing quality, times), plus Complete / Skip. Clearance gates apply per activity.
- **Lifting:** unchanged.
- **After lifting:** two primary tiles, Treadmill and Assault Bike.
  - The aerobic slot opens with its prescription: duration, effort and, for intervals, work/rest × rounds.
  - "Swap to the bike" keeps time and effort.
  - "Browse all cardio" opens the searchable library with group filters, favourites and recent activities.
  - Fields depend on the activity (treadmill: speed, incline, time; bike: RPM, watts, time).
  - Each interval can be marked done or edited.
  - "Last time" shows the latest comparable session with better / same / worse per measure.

**Cardio page:** the same logger, not attached to a meso. Legacy entries stay listed.

**Offline:** one `save_activity_session` call per save, queued with its `client_key`. A replay updates the same session instead of duplicating it.

## 5. Training rules (PR D/E)

- **Separate entry points.** Aerobic work, sprints, jumps and change of direction each have their own starting level. A short, comfortable aerobic check (talk test, about 10 minutes, symptom-aware) sets the aerobic start. An aerobic test is never clearance for sprints or jumps.
- **One stressor at a time.** Progress duration, then pace, then intervals. For jumps: contacts, then jump complexity. Only progress when the last comparable session was repeatable at the target RPE and next-day response was 0–1. Never progress after "worse".
- **Light week:** less volume and less intensity for conditioning too (as in §1.11 of training-logic.md).
- **Weekly aerobic target (WL-06)** comes from the prescribed slots in the actual split, not "× 3". Completed minutes come from sessions marked done, excluding skipped ones, copies and athletic work.

## 6. Reporting: exactly once (PR E)

Cardio minutes = activity sessions (`status = 'done'`, `copied_from is null`, `category = 'cardio'`) + legacy cardio rows in workouts (`copied_from is null`) + legacy `cardio_sessions`.

Conditioning logs and any converted legacy record are counted through `legacy_id`, never twice. Athletic work is reported separately (contacts, sprint reps).

## 7. PR sequence

1. **C — model + rules.** This PR, with no screen changes. The migration needs owner approval; it's additive and harmless to 1.22.x.
2. **D1 — cardio logger.** Treadmill and assault-bike tiles, the library, intervals, comparisons, swapping, offline saves.
3. **D2 — athletic work logger and Hybrid integration.** Separate entry points, and the conditioning card replaced by sessions.
4. **E — reporting.** Totals exactly once, the weekly target from the split, history, and the full QA pass (mobile, offline, two accounts, legacy data, iOS checks).

## 8. Drills: time, count or both (v1.34.0, owner brief 2026-12-22)

**The row contract.** Every quick-logger activity says what one row is and what completes it. There is one builder (`drill()` in `activity.js`), so the logger, History and the Hybrid checks all read the same contract.

| `track` | Completes a row | Examples | Count box |
|---|---|---|---|
| `time` | seconds | toe taps, high knees, shuffles, fast feet, quick steps, agility ladder, jumping jacks, battle ropes, heavy bag | optional where meaningful (taps, jacks); none otherwise |
| `count` | the count (`reps`) | snap-downs, vertical / box / tuck / broad jumps, drop landings | always; no time box |
| `either` | seconds **or** the count | pogo, line hops, skater jumps, two-foot / single-leg hops, jump rope, burpees | yes, next to seconds |

- **Sided drills.** Single-leg hops need `side` = left or right ("both" isn't one leg).
- **Limits** (`LIMITS`, inside the database's own): whole counts 1–500, seconds 1–3600, RPM 10–250, watts 1–3000 and more. A value outside is kept as typed and explained with its range; nothing is clamped or rounded. `sessionProblem` checks the whole-session limits (24 h, 200 km, 5,000 cal) before saving.
- **Messages.** `repProblem` turns a half-done or invalid row into plain words.

**Storage (no migration).**
- On a segment: seconds go in `duration_s`, the count in `reps`, optional `height_cm` / `distance_m` / `side`.
- On the session: `reps` = the number of rows, as before; `contacts` = counted ground contacts (`count.contacts` per count: 1 per jump or landing; snap-down reps, taps and timed sets add none).
- Nothing is ever estimated from time.

**Groups.** `PICKER` / `pickable()`: Running sprints, Machine & HIIT, Footwork & agility, Jumps & landings. Hybrid's planned jumps show only the jump group; planned accelerations show sprints and machine intervals.

**Several per workout.**
- The logger lists the sessions saved for the workout (or, on the Cardio page, today), including ones waiting in the offline queue.
- Save adds a new session (a new `client_key`). Edit reopens exactly one, with its type locked.
- Hybrid's planned accelerations stay one session (they fill the plan).

**Impact.**
- `countsForImpact(act)`: athletic activities plus jump rope, burpees and sport practice.
- Hybrid's next-day question and "impact paused" read every done session of those, whichever slot or page it came from, timed or counted.
- A workout's planned accelerations / jumps write their conditioning row too, and are counted once.

**History.** `drillSummary` / `drillLine` give one factual line per session, in History and on the week's Cardio page. Drill seconds are not added to cardio minutes.

**"Other / not listed" (`customDrill`, 2026-12-23).** Modality `custom` with the typed `name` (≤ 80). Measured in reps, seconds or both (read back from its rows by `customFrom`). `count.contacts` is null, so its reps are never jumps. "Any jumping or landing?" → `category`: `athletic` ("Yes, or not sure", the default: it counts for the next-day check) or `cardio` ("No"). "Last time" compares only the same name; earlier names are suggested.

**Pain and landing control (2026-12-23).** Two optional questions on every jumps & landings drill (and an "Other" with jumping), kept apart:
- pain → the session's `symptoms` = `none` | `mild` | `significant`;
- landing control → each work segment's `landing_quality` = 2 controlled · 1 a little unstable · 0 poor (one answer per drill).

Shown in words in History, "Last time" and Edit (`feedbackLine`). `feedbackAdvice` only holds or eases, never adds. `significant` within 3 days pauses Hybrid's impact work like a "worse" next day.

**Delete and Undo (2026-12-23).**
- Delete is a queued `delete` op on `activity_sessions` matched on `client_key` **and** `completed_at`, the version the phone showed. Segments go by cascade.
- A newer save from another device changes `completed_at`, so a late delete matches 0 rows. The app keeps that delete in Sync problems ("not deleted — changed on another device…"), and nothing is removed.
- Undo saves the same payload again: the same `client_key`, numbers, answers and `completed_at`.
- Offline, a save and then its delete queue in order. A queued delete hides the session from the logger until it syncs.
- Hybrid's jumps / accelerations day row is recomputed from what is left.
- Tested on real PostgreSQL (`test/pg.drills.mjs`):
  - races on two connections;
  - other accounts match 0 rows;
  - signed out deletes nothing.
- Limitation: two phones *editing* the same drill is still last-save-wins (no duplicates).

**Progression.** None. Counts, sets and seconds never rise by themselves, and Hybrid's jump prescription is fixed per phase.
