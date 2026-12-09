# Real-device smoke test (iPhone Safari + Android Chrome)

Independent audit 2026-12-08, F05. The browser tests run **Chromium** against a mocked database. Some of them *simulate* Safari behaviour (keyboard height via `visualViewport`, no scroll anchoring), but a simulation is not proof. This checklist is the proof: a person runs it on real phones after a release that touches the workout screen, sheets, keyboard, scrolling or ratings, and writes the result in the release log (PLAYBOOK §10).

**What counts as evidence:** "Chromium e2e passed" = simulated. "Checked on iPhone (iOS version, Safari / home-screen app) and Android (version, Chrome) on <date>" = real. Record which.

Use a test meso (or Run it again on a past meso) so nothing real is changed — or note that you used your live workout.

## Setup (both phones)
- [ ] Open the live app (or the home-screen app). Settings shows the version you're testing.
- [ ] Start a workout with at least two exercises for one muscle and one single-exercise muscle.

## 1. Replace / Add with the keyboard (kbsheet235, replace229, replace242 — simulated)
- [ ] ⇄ Replace → tap the search box. The keyboard opens; the search box and the list stay **above** the keyboard. Nothing jumps as you type each letter.
- [ ] Type 2–3 letters → the list filters; tap a result → both choices (Just today / Today and every later week) are fully visible without scrolling.
- [ ] With logged sets on that exercise: a confirm message names how many sets are removed. Cancel → nothing changes.
- [ ] Airplane mode → Replace → "No signal … Nothing was changed". Turn signal back on.
- [ ] + Add exercise: same keyboard checks.

## 2. Logging and scrolling (scroll234 — simulated)
- [ ] Log every set of the first exercise, then the first set of the next one. The set you just logged stays where it was on screen; the finished card folds above it without the page jumping.
- [ ] Scroll up and down during a workout; reopen a folded card; nothing snaps back unexpectedly.

## 3. Weights follow set 1 (weight236 — simulated)
- [ ] Type a new weight in set 1 → later open sets take it. Type a different weight in set 3 yourself, then change set 1 again → set 3 keeps yours.
- [ ] Reload mid-workout → typed weights are still there.

## 4. Ratings (rate237, rate239 — simulated)
- [ ] Finishing an exercise opens its rating once (no duplicate pop-up). "Not now" doesn't re-ask after every set; Finish still asks.
- [ ] Last exercise of a muscle: the muscle section shows joint pain as "the worst of today's … exercises" (not asked).
- [ ] Re-rate an exercise's joint pain **down** (e.g. A lot → None) → the muscle line under the exercises goes down too.
- [ ] Skip a rated exercise → the muscle's joint pain no longer counts it; Undo brings it back.

## 5. Skip, back, reload
- [ ] Skip an exercise → "Skipped … for today" line with Undo; the workout can still finish.
- [ ] Phone back button / swipe back from a workout to Home and forward again → no duplicate prompts, nothing lost.
- [ ] Pull-to-refresh / reload during a workout with signal off → sets entered offline are still there and sync when signal returns (badge counts them).

## 6. Hybrid Athlete (if used)
- [ ] The conditioning card shows on a hybrid workout; Log saves; the keyboard doesn't cover the fields.

## Result
| Date | Version | Device / OS / browser | Sections passed | Problems (screenshot links) |
|---|---|---|---|---|
| | | | | |
