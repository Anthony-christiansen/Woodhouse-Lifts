# Woodhouse Lifts — Training Logic & Evidence

Last updated: November 20, 2026. This doc explains how the Woodhouse Lifts app builds mesocycles, collects feedback, and adjusts weight and volume. Every rule is tied to the research behind it. All research was retrieved from PubMed, and each citation links to its DOI.

**An honest caveat up front:** the research sets the boundaries: how much volume, how close to failure, how often to train, whether to deload. The week-to-week adjustment rules in Section 5 are a practical decision system built inside those boundaries. No study has tested this exact algorithm, and none has tested RP's either. Treat the rules as reasonable defaults to refine with your own data, not as proven settings.

---

## 1. What the research says

### 1.1 Volume (weekly hard sets per muscle) is the main lever

- **More weekly sets → more growth, with diminishing returns.** A 2017 meta-analysis of 15 studies found a graded dose-response. Each extra weekly set was associated with roughly 0.37% more muscle gain, and 10+ sets per muscle per week trended best. Schoenfeld et al., 2017, *J Sports Sci*. [doi:10.1080/02640414.2016.1210197](https://doi.org/10.1080/02640414.2016.1210197)
- **The 2026 update confirms it and adds nuance.** Pelland et al. pooled 67 studies and 2,058 participants. There was a 100% posterior probability that hypertrophy rises with volume, with diminishing returns. Counting "indirect" sets as half a set fit the data best. For example, a bench press counts as 0.5 of a triceps set. *Sports Med* 2026. [doi:10.1007/s40279-025-02344-w](https://doi.org/10.1007/s40279-025-02344-w)
- **Maintenance needs far less.** In young adults, cutting training to one-third, or even one-ninth, of the prior dose kept the size gained. Older adults needed more to hold their gains. Bickel et al., 2011, *Med Sci Sports Exerc*. [doi:10.1249/MSS.0b013e318207c15d](https://doi.org/10.1249/MSS.0b013e318207c15d)

**App rules:**
- Muscles you're focusing on start at **~10 sets a week** and can grow from there.
- Muscles you're only maintaining sit at **~4 sets a week**.
- Volume tracking counts indirect work at **0.5×**.
- The app stops adding sets past **~22 a week** per muscle, because returns diminish and recovery cost keeps rising.

### 1.2 Proximity to failure (RIR)

- **For growth, closer to failure is better. For strength it matters much less.** Robinson et al. ran a series of meta-regressions. Hypertrophy rose as sets ended closer to failure, while strength gains were similar across a wide range of RIR. *Sports Med* 2024. [doi:10.1007/s40279-024-02069-2](https://doi.org/10.1007/s40279-024-02069-2)
- **You don't need actual failure on every set.** In trained lifters, 1–2 RIR produced quadriceps growth equal to training to failure, with less fatigue. Refalo et al., 2024, *J Sports Sci*. [doi:10.1080/02640414.2024.2321021](https://doi.org/10.1080/02640414.2024.2321021)
- **Failure may help a little when volume is very low.** With single-set routines, failure tended to favor some hypertrophy measures, though the differences were modest. Hermann et al., 2025, *Med Sci Sports Exerc*. [doi:10.1249/MSS.0000000000003728](https://doi.org/10.1249/MSS.0000000000003728)
- **Trained lifters estimate RIR well.** On the bench press, predictions of 1 and 3 RIR were accurate within about ±1 rep, with a slight tendency to underpredict. Refalo et al., 2024, *J Strength Cond Res*. [doi:10.1519/JSC.0000000000004653](https://doi.org/10.1519/JSC.0000000000004653)
- **Reporting caveats.** RIR definitions and how "failure" is measured vary a lot between studies. Pelland et al., 2022, *Sports Med*. [doi:10.1007/s40279-022-01667-2](https://doi.org/10.1007/s40279-022-01667-2)

**App rule (owner policy 2026-12-21, from v1.31.0; see §5.7):** RIR is set by the program, not chosen by you. Week 1 starts at 3 RIR and counts down to **exactly one 0-RIR week, the last hard week before the light week**; values repeat early, never at 0. Standard hypertrophy, by meso length including the light week:

| Weeks | RIR by week |
|---|---|
| 3 | 3 · 0 · light (4) |
| 4 | 3 · 2 · 0 · light |
| 5 | 3 · 2 · 1 · 0 · light |
| 6 | 3 · 3 · 2 · 1 · 0 · light |
| 7 | 3 · 3 · 2 · 2 · 1 · 0 · light |
| 8 | 3 · 3 · 2 · 2 · 1 · 1 · 0 · light |

**At least 3 weeks for a new meso (PRG-08, owner decision 2026-12-30).** The builder has always offered 3–8 weeks. "Run it again" copied the old meso's length, so re-running an older 1–2-week meso (an import; a 2-week meso is 3 → 0 RIR with no light week) made a new short one. New mesos now get at least 3 weeks on every path (`newMesoWeeks`). Existing mesos keep their length and schedule. Imported and specialized programs are not changed: no current meso is under 3 weeks. A server-side minimum for new mesos belongs to the separate database-hardening proposal.

(Before v1.31.0 the steps were spaced by rounding, which gave 4 weeks 3 · 1 · 0 and 8 weeks two 0-RIR weeks.) Effort styles (§2.5) and the Strength, Athleticism and Hybrid goals (§1.10–1.11) put floors on top of this schedule and are unchanged. Feedback never changes the prescribed RIR (§5.1). You don't log RIR: each set is saved at that week's prescription with the reps you actually did. This is a coaching choice, not a scientific requirement; RIR is an assumed target, not a measurement.

### 1.3 Load and rep range

- **Growth is similar across a wide range of loads, as long as sets are taken hard.** Heavier loads win for 1-rep-max strength. Schoenfeld et al., 2017, *J Strength Cond Res* (21 studies). [doi:10.1519/JSC.0000000000002200](https://doi.org/10.1519/JSC.0000000000002200)

**App rule:** Each exercise has a working rep range: barbell compounds 5–12, other weighted lifts 8–15, and bodyweight lifts and some isolations up to 20–30. Weight goes up when you pass the top of the range at your target RIR, so you're always progressing either reps or load.

### 1.4 Frequency

- **When weekly sets are equal, frequency has little effect on growth.** You can pick a frequency based on schedule. Schoenfeld et al., 2019, *J Sports Sci*. [doi:10.1080/02640414.2018.1555906](https://doi.org/10.1080/02640414.2018.1555906)
- **Twice a week beat once a week** in an earlier analysis, which is the practical floor for muscles you're focusing on. Schoenfeld et al., 2016, *Sports Med*. [doi:10.1007/s40279-016-0543-8](https://doi.org/10.1007/s40279-016-0543-8)
- **Pelland 2026** found frequency's effect on hypertrophy was compatible with negligible, while it clearly helped strength (see 1.1).

**App rule (v1.16.0):** twice a week is the **practical default**, not a requirement. At equal weekly sets the evidence that 2× beats 1× is weak and mixed (Pelland et al. 2026; ACSM 2026), so templates that train a growing muscle once a week are still offered. They're ranked after the 2× ones and say which muscles get one day. Splitting volume across days mainly keeps each session's sets manageable.

### 1.5 Exercise selection and variation

- **Systematic variation can help regional growth. Excessive, random rotation can hurt.** Kassiano et al., 2022, *J Strength Cond Res*. [doi:10.1519/JSC.0000000000004258](https://doi.org/10.1519/JSC.0000000000004258)

**App rule:** Autofill uses **different exercises for the same muscle on different days of the week** (for example, an incline press on Day 1 and a machine press on Day 3). It keeps those exercises **fixed for the whole mesocycle** so progress can be measured. Swap exercises between mesocycles, not within one.

### 1.6 Soreness, pump, and muscle damage: what they do and don't tell you

- **Muscle damage is not what drives growth.** Early in training, muscle protein synthesis goes mostly to repairing damage. It only lines up with growth once damage has faded. Damas et al., 2016, *J Physiol*. [doi:10.1113/JP272472](https://doi.org/10.1113/JP272472)
- **The pump (cell swelling) and metabolic stress aren't supported as meaningful drivers of growth.** Mechanical tension is the primary stimulus. Van Every et al., 2025, *J Sport Health Sci*. [doi:10.1016/j.jshs.2025.101104](https://doi.org/10.1016/j.jshs.2025.101104)
- **DOMS is a mild injury that typically peaks 48–72 hours after training** and reduces force capacity in the meantime. Hotfiel et al., 2018. [doi:10.1055/a-0753-1884](https://doi.org/10.1055/a-0753-1884)

**What this means for the app:**
- **Soreness and recovery are recovery signals, not growth signals.** If a muscle is still sore when you train it again, recovery is behind, and adding sets would just add damage. That's a reason to hold or cut volume, never a reason to add it.
- **Pump carries the least weight of any rating.** It only breaks ties when every other signal says you have room to add volume.

### 1.7 Autoregulation and the "one more factor": performance

- **Performance-based progression is practical and reliable.** That means adjusting load from your own reps and RIR rather than fixed percentages, and it shows early benefits. In-session performance and RIR-based ratings track training readiness strongly. Helms et al., 2020, *J Hum Kinet*. [doi:10.2478/hukin-2020-0011](https://doi.org/10.2478/hukin-2020-0011)

**App rule:** The extra factor you asked about is **performance trend**, and the app works it out on its own with no extra question. For each muscle it compares this session's best set against the same day last week, using estimated strength:

> weight × (1 + (reps + RIR) / 30)

The result is scored as **Up** (more than +1%), **Same** (within ±1%) or **Down** (less than −1%). This is the most objective signal the app has, because it's what you actually lifted rather than how you felt.

**What the pill on each exercise says (v1.20.4).** Because the estimate counts the *planned* reps in the tank, doing exactly what the plan asks (one more rep while stopping one rep closer to failure) leaves it unchanged: 22.5 × 14 at 1 RIR and 22.5 × 15 at 0 RIR both come to 22.5 × 1.5. That's progress on plan, not a stall, so a **Same** result is shown as **● On plan** plus what changed in plain numbers, set by set in order: "+1 rep/set", "+2.5 lb", "+2.5 lb, −1 rep/set", or "+3 reps" when the sets changed by different amounts. If nothing changed at all, it says **● Same as last time**. **▲** (beat the plan) and **▼** (fell short) keep the percentage. The estimate's own number stays in the pill's tooltip. Only the wording changed: the scoring and everything that uses it (set adjustments, stalls) are unchanged. Since v1.20.5 the post-workout summary uses the same words: ▲ Beat the plan, ● On plan · what changed, ▬ same as last time, ▼ below last time (with "an off day happens"). Its count is "on plan or better", and a muscle whose lifts were on plan reads "on plan" rather than "about the same".

**Heavier weight, fewer reps (v1.21.18).** Adding weight usually costs reps, so it isn't shown as falling short. When the first set is heavier than last time (not on assisted lifts, where more assistance is easier), the reps arrow is grey with "heavier weight, so fewer reps is expected", the pill reads **● Heavier · what changed** instead of ▼ and a percentage, and the summary says "Heavier — fewer reps is expected" (a muscle whose only dip was that reads "heavier, fewer reps"). Fewer reps at the same or a lighter weight still shows ▼. This is wording only: the strength estimate and everything that uses it (set adjustments, stalls, next week's weights) are unchanged.

**A new meso's fresh start (v1.21.18).** Week 1 of a new meso deliberately starts below where the last one ended (lower sets, more reps in the tank), so it is never flagged as falling short. Compared with the last meso, the set arrows are grey, the pill reads **● New meso** and the summary says so; the "below your all-time best" note is hidden in week 1; and a stall or drop from the previous meso isn't carried in as a warning (Home shows "New meso"). This one is also a rule: a week-1 result *below* the last meso's end is saved as **no comparison** (not −1), so the planned reset can't start a stall run or trim next week's sets; a week-1 result *above* it still counts as up.

### 1.8 Deloads

- **A mid-program deload week didn't hurt growth**, though it slightly blunted strength. Coleman et al., 2024, *PeerJ*. [doi:10.7717/peerj.16777](https://doi.org/10.7717/peerj.16777)
- **Cutting volume and frequency at the midpoint and end** of an 8-week program didn't hinder growth (untrained men). Pancar et al., 2026, *Sci Rep*. [doi:10.1038/s41598-026-40612-5](https://doi.org/10.1038/s41598-026-40612-5)
- **Coaches' practice:** most cut volume during deloads, commonly by up to 25%. De Marco et al., 2024, *J Strength Cond Res*. [doi:10.1519/JSC.0000000000004932](https://doi.org/10.1519/JSC.0000000000004932)

**App rule:** The last week of every mesocycle is a deload. Sets are **70% of your final working week's sets, after all feedback adjustments**, rounded (at least 1; half before 1.21.4). Target RIR is 4. The research says a deload won't cost you size, and it clears accumulated fatigue before the next block. No feedback adjustments are made during the deload.

**Load and reps on the deload (v1.21.4, the owner's rule) — by day:**

| Light-week day | Weight vs last week | Reps vs last week | Sets |
|---|---|---|---|
| A **first** day (most of its sets are muscles not yet trained this light week) | 80% (rounded down to your increment) | Half | 70% |
| A **repeat** day (most of its sets are muscles already trained on an earlier day this light week) | 50% | The same | 70% |

- The whole day follows one rule, so a muscle trained on many days (abs) doesn't change one exercise on an otherwise new day. Days count in Workout order; skipped days don't count; cardio isn't counted.
- Example, the owner's 5-day split (legs / chest & tris / back & bis / legs / upper): Workouts 1–3 are first days (80% weight, half the reps), Workouts 4–5 are repeat days (half the weight, same reps). Last week 100 × 10: Workout 1 → 80 × 5; Workout 4 → 50 × 10.
- The weight shown is the most to lift; the range line shows it with a band about 5% under it.
- Barbell lifts never go under the empty bar — when you lift on it (v1.22.4: if your last weight was under 45 lb / 20 kg, it's a lighter bar or plates-only logging and there's no 45 floor); assisted lifts keep the same assistance; bodyweight lifts change reps only; never 0 reps.
- **What the research says, and why this is a choice:** no study has tested deload loads for hypertrophy. The deload trials (Coleman 2024 [17]; Pancar 2026 [18]) found no loss of muscle size whether the week was taken off entirely or cut to 2 sets once a week. Taper and maintenance research favours cutting volume while keeping the load (Bosquet 2007 meta-analysis: volume −41–60%, intensity and frequency unchanged, doi:10.1249/mss.0b013e31806010e0; Spiering 2021, doi:10.1519/JSC.0000000000003964; Bickel 2011, doi:10.1249/MSS.0b013e318207c15d). Surveys show lifters and coaches commonly reduce the load as well (Rogerson 2024, doi:10.1186/s40798-024-00691-y; De Marco 2024 [19]). The 80% / 50% split by day is the owner's preference within that range, not a research-derived number.
- History: before 1.21.3 the deload held last week's weight and took the RIR change (0 → 4) off the reps, which could leave 1–2 reps. 1.21.3 used 85% / about half with reps kept in the range; 1.21.4 replaced it with this rule.

### 1.9 Cardio alongside lifting

- **Concurrent training doesn't reduce whole-muscle hypertrophy** compared with lifting alone, and it improves aerobic capacity. Lifting before cardio may slightly favor strength and size. Held et al., 2026 umbrella review, *Sports Med*. [doi:10.1007/s40279-026-02401-y](https://doi.org/10.1007/s40279-026-02401-y)
- **At the fiber level there may be a small interference effect, more with running than with cycling.** Lundberg et al., 2022, *Sports Med*. [doi:10.1007/s40279-022-01688-x](https://doi.org/10.1007/s40279-022-01688-x)
- **Session-RPE is a valid, reliable way to track training load:** RPE (0–10) × minutes. Haddad et al., 2017, *Front Neurosci*. [doi:10.3389/fnins.2017.00612](https://doi.org/10.3389/fnins.2017.00612)

**App rule:** Cardio is logged by **type, minutes and intensity (session RPE 0–10)**, plus optional distance and heart rate. The app calculates **training load = RPE × minutes** and shows weekly totals. Cardio doesn't change the lifting adjustments. The home screen does note when cardio load spikes, and the app suggests doing cardio after lifting, or cycling over running on leg days.

### 1.10 Training goal: hypertrophy, strength or athleticism

Each mesocycle has a goal. **Hypertrophy is the original engine and is unchanged.** Strength and athleticism use the same machinery: double progression, set changes from your feedback, and deloads. They change only three inputs:

| | Hypertrophy | Strength | Athleticism |
|---|---|---|---|
| Rep range (main / compound lifts) | the exercise's own (e.g. 8–15) | **3–6** (≈ ≥80% 1RM) | **3–5**, moved as fast as possible |
| Rep range (accessories) | the exercise's own | 6–12 | 8–12 |
| RIR schedule | 3 → 0, deload | 3 → **1 floor**, deload (never to failure) | main lifts **held at 3** (stop when speed drops); accessories floor 2 |
| Starting weekly sets | as §2.1 | **×0.75** | **×0.6** (low-volume power work) |

Why:
- Strength improves most with heavy loads (≥80% 1RM) across 2–3+ sets, done early in the session, 2+ times a week (ACSM 2026). Going closer to failure doesn't add strength (Robinson 2024).
- Power improves with moderate loads lifted explosively and with low-to-moderate volume (≤24 reps × sets) (ACSM 2026). Plyometrics help jump, sprint and change of direction (Oliver 2024; Zheng 2025).
- Narrower rep ranges make double progression add load sooner. That is what strength and power training need.

### 1.11 Hybrid Athlete mode (v1.22.0; named Hybrid Soccer until 1.22.1)

**Hybrid Athlete is a training goal (mode), like Strength or Athleticism** — for lifting to build and keep muscle alongside any sport or athletic training (it started as the owner's soccer plan, hence the soccer-style warm-up and sprint progression) (`mesocycles.goal = 'hybrid'`). The goal is what drives the feedback and progression you see, in two ways to get one:
- **Build a meso by hand** and pick *Hybrid* in step 1. Starting weekly sets: legs and core ×0.55, upper body ×0.8 of the hypertrophy targets. Each exercise keeps its own rep range (heavy loads are what hold muscle). Legs/core stay **3 reps short** every hard week; upper body never below **2**.
- **Make a Hybrid Athlete version…** of an existing meso (below): a copy that switches to this goal from the first unstarted week.

What the goal changes in the engine (`logic.js` `GOALS.hybrid`, `targetRir(…, muscle)`, `goalSetDelta`) — and nothing else:
| Driver | Hypertrophy | Hybrid Athlete |
|---|---|---|
| Starting weekly sets | as §2.1 | legs/core ×0.55, upper ×0.8 |
| RIR in hard weeks | 3 → 0 ramp | legs/core **3**; upper body the ramp with a floor of **2** |
| Your recovery/performance ratings → next week's sets | can add, hold or cut (§5) | **hold or cut only** — when the ratings would add a set, the note says "Hybrid Athlete: sets don't go up automatically — held" |
| Weight progression | §4 | unchanged (§4) |
| Light week | §1.8 | §1.8, RIR never below 2, and conditioning cut too |
| Conditioning card | — | on every workout (phases below) |

Everything else (the fork, conditioning, gates) lives in `hybrid.js` and only runs for a Hybrid Athlete meso; every other meso is unchanged. `variant = 'hybrid_soccer'` only records that a meso was made by forking another one (lineage).

**What is copied exactly.** Same days, same exercises (same exercise IDs), same order on each day, same week the meso is on. Every finished workout, every logged set, the workout in progress (finished and entered-but-unfinished sets), and every exercise and muscle rating up to the moment of the fork (the *cutoff*, shown in the preview). Copies keep a `copied_from` link to the original row.

**Counted once.** History-wide numbers (Home stats, records/PRs, strength trends, library history, cardio totals) skip rows with `copied_from` set, so a workout done before the fork counts once whichever version you're on. Inside the hybrid meso the copies are used normally (progression, ratings, weekly volume), so it picks up exactly where the original was.

**The fork — what changes: only unstarted lift prescriptions, from the first week with an unstarted day:**

| | Rule | Why |
|---|---|---|
| Sets, lower body (Quads, Hamstrings, Glutes, Calves, and Abs/core) | **≈55%** of the original's sets per muscle per week | Running, sprinting and jumping load the legs; lifting volume makes room for them (product rule from the implementation brief: 50–60%) |
| Sets, upper body | **≈80%** of the original's (brief: 75–80%) | Upper body isn't loaded much by running and jumping |
| Every exercise occurrence | **at least 1 set**, never more than the original | No exercise is dropped, nothing goes up |
| How sets are split inside a muscle | largest remainder, by each exercise's original share | Keeps the original's emphasis |
| RIR, lower body | **3** every hard week (never below 2) | Leaves legs fresh for conditioning |
| RIR, upper body | **3** in the first hybrid week, then **2** | Brief: 2–3 |
| Light (deload) week | the original's deload rule applied to the hybrid's previous week; RIR never below 2 | Conditioning is cut in the same week (below) |
| Automatic set increases | **off** — feedback can hold or cut sets, never add | Brief: no forced increases; hold volume for at least the first 2 weeks |

*Keep the most muscle (default, owner's choice 2026-12-09: "maintain as much muscle mass as possible").* Per muscle, whichever of the two options below keeps more sets: legs and core land in their 4–6 guide range when the original allows it, upper body keeps about 80%.

*≈55 / 80%.* The straight percentage cut in the table above.

*Guide mode.* The preview can instead fit the brief's starting ranges (effective weekly sets; a secondary muscle counts 0.5): chest and back 8–10, side delts 6–8, rear delts 4–6, biceps and triceps 4–6, each leg muscle 4–6, core 4–6 — still never above the original and never below 1 set per exercise. The per-muscle table in the preview marks with ⚠ any muscle that can't land in its range, and why that happens: **"at least 1 set per exercise" wins** (e.g. ten core exercises in a week can't be cut below 10 sets), and **"never above the original" wins** (a muscle that started below the range stays below it).

**Conditioning** has its own phase counter: phase = weeks since the hybrid started + 1 (+ an offset the owner can set). Upper days get easy aerobic; the first leg day of the week gets walk-jog and (from phase 3) accelerations; the second leg day gets landing and jumps.

| Phase | Easy aerobic (per upper day / week) | Walk-jog | Accelerations | Jumps |
|---|---|---|---|---|
| 1–2 | 25 min / 75 min | 12 min | none | pogo 2×10, snap-down 2×5 |
| 3–4 | 30 / 90 | 15 min | 4–6 × 15 m at 60–70% | as above |
| 5–6 | 40 / 120 | 15 min | 5–6 × 20 m at 70–80% | + low box jump with step-down 2×5 (or lateral bounds) |
| 7–8 | 45 / 135 | 15 min | 4–6 × 20–30 m at 80–90% + easy direction changes | as above |

Walk-jog, accelerations and jumps all wait for clearance (below); until then those slots are easy walks. Every leg day starts with a FIFA 11+-style sport warm-up. Logged per item: minutes, distance, reps, % effort, jump contacts, session RPE (0–10), poor sleep, and how you felt the next day (fine / a bit sore / worse).

**Safety gates (always on):**
- **Clearance.** Walk-jog, accelerations and jumps stay off until the owner ticks "cleared for impact" on the hybrid meso (with a confirm). The app never grants clearance; it only follows what it's told.
- **Worse the next day** (back, leg symptoms) after an impact session → impact is paused for 3 days: walking only, with the stop rules shown.
- **Poor sleep** (manual toggle, 2+ nights) → no accelerations or jumps that day. It's a readiness answer: it never counts as a logged activity or an impact session (v1.22.6); an item is "logged" only when it records minutes, distance, reps, contacts, RPE or % effort.
- **Light week** → aerobic ×0.7, no running intensity, jumps 1×10 / 1×5.
- **Stop rules** shown on the card: back pain, pain or tingling down a leg, new weakness, a changed walk, or symptoms worse the next day → stop impact work and get checked. New numbness in the groin/saddle area or new bladder or bowel problems → emergency care.

**Evidence vs product rules.** Concurrent training doesn't blunt whole-muscle hypertrophy and running interferes a little more than cycling (§1.9); plyometrics improve jump, sprint and change of direction (§1.10). The exact percentages, guide ranges, phase lengths and gates above are **product rules from the owner's implementation brief**, chosen to be conservative, not research-derived thresholds.

**Week 1 after a fork (v1.22.3).** The copy and its original are one program, so neither is the other's "previous meso": week 1 of the copy carries each lift from the same day of the meso *before* the fork (§5.6), not from the original's week 1 (which is the same workouts). Weeks 2+ use the copy's own previous week, as usual.

**Switching.** Forking pauses the original (`status = 'paused'`) and makes the hybrid the current meso. "Switch to this program" on either one pauses the other; nothing is copied or lost, and each keeps its own position.

**Not in this version.** The app has no sleep or HRV data (poor sleep is a manual toggle; HRV is context only). Cardio rows already in the original (e.g. a sprint row) are copied unchanged — the conditioning card is the guide, so skip a sprint row in phases 1–2. A "strength dropping 20–30% → offer to cut more" check isn't built yet; ordinary performance and recovery feedback still holds or cuts sets.

---

## 2. Mesocycle templates

### 2.0 Splits: how the week is laid out

Building a meso is four steps: **Goal** (§1.10) → **Days & split** → **Emphasis** (the table below) → name. The split decides which muscles go on which day. The emphasis decides how many sets each muscle gets.

| Split | Days allowed | Default for | Week layout (example) |
|---|---|---|---|
| Full-body split | 2–6 | 3, 4, 5, 6 days | Full body A · B · C … — each day trains part of the body; each muscle on about 2 days a week |
| Full body | 2–4 | 2 days | 3 days: Full body · Full body · Full body (every muscle every day, fewer sets each day) |
| Upper / Lower | 2, 4, 6 | — | Upper · Lower · Upper · Lower |
| Push / Pull / Legs | 3, 6 | — | Push · Pull · Legs · Push · Pull · Legs |
| PPL + Upper/Lower | 5 | — | Push · Pull · Legs · Upper · Lower |

- Push = chest, shoulders, triceps. Pull = back, biceps, traps, forearms. Legs = quads, hamstrings, glutes, calves, abs. Upper days add traps and forearms; Lower days add abs.
- Only splits that fit the chosen day count are offered; changing days resets to the default split (marked "recommended").
- Why the full-body split is the default for 3+ days: frequency of 2×/week per muscle is enough when weekly sets are equal (§1.4), and spreading muscles across days keeps each session shorter than doing everything every day.
- 3-day PPL trains each muscle once a week. That's allowed (volume matters more than frequency, §1.4), but the full-body split gets 2× for the same days.

| Template | Focused muscles (≈10 sets/wk start, ≥2×/wk) | Maintained (≈4 sets/wk) |
|---|---|---|
| Upper focus | Emphasize Chest, Back, Shoulders · Grow Biceps, Triceps (v1.11.1) | Quads, Hamstrings, Glutes, Calves |
| Lower focus | Emphasize Quads, Hamstrings, Glutes · Grow Calves (v1.11.1) | Chest, Back, Shoulders, Biceps, Triceps |
| Whole body | All major muscles at ≈8–10 sets/wk, spread across every day | — |
| Custom | You pick each muscle's priority: Focus / Maintain / Skip | — |

Abs, Traps and Forearms default to **Maintain** in every template. You can change any of them.

### 2.1 How autofill decides what goes on each day

Autofill works backward from the whole week, so Day 1 is built knowing what Days 2–N will cover:

1. **Weekly set target per muscle**, set by its priority (v1.9 — RP-style three levels plus Skip):

   | Priority | What it means | Large (Chest, Back, Quads, Hamstrings, Glutes) | Smaller (Shoulders, Biceps, Triceps, Calves) | Abs / Traps / Forearms |
   |---|---|---|---|---|
   | **Emphasize** | Grow it hard: sets rise when recovery is good | 10 | 8 | 6 |
   | **Grow** | Build it near the minimum effective volume: sets rise only when progress needs it | 8 | 6 | 4 |
   | **Maintain** | Keep it with low volume, saving recovery | 4 | 4 | 3 |
   | **Skip** | Leave it out | 0 | 0 | 0 |

   Templates: *Balanced* = everything Grow (small muscles Maintain); *Upper focus* = Chest, Back and Shoulders Emphasize, arms Grow, lower Maintain; *Lower focus* = Quads, Hamstrings and Glutes Emphasize, Calves Grow, upper Maintain. **v1.11.1:** templates never emphasize more than 3 (before, Upper focus emphasized 5 and Lower 4 — contradicting the app's own limit); arms and calves also get indirect work from the big lifts. 3 is a guideline you can override: emphasizing more than **3** muscles shows a warning — recovery is shared, so emphasizing a few at a time usually grows them faster. Mesos made before v1.9 that say "Focus" are read as Emphasize (Balanced plans as Grow).
   These are starting points at the low end of the productive range (1.1). The feedback rules in Section 5 grow them week by week.
2. **How many days a week each muscle is trained:**
   - Focused muscles: 2× at minimum (1.4), and more often if needed to keep each session at **5 sets or fewer per muscle**. Frequency = weekly sets ÷ 5, rounded up, between 2 and the number of training days.
   - Maintained muscles: 1× a week, or 2× if their target is above 4 sets.
3. **Which days.** Muscles with the most weekly sets are placed first. Each muscle's sessions are spread evenly across the week (for example, Days 1 and 3 of 4) for recovery. The starting day is whichever day has the fewest sets so far, so the days come out balanced.
4. **Sets per session.** Weekly sets are split as evenly as possible across that muscle's days. For example, 10 sets over 2 days is 5 + 5, and 8 over 3 is 3 + 3 + 2.
5. **Exercises per muscle per session:**
   - 1–4 sets → 1 exercise
   - 5–8 sets → 2 exercises
   - 9+ sets → 3 exercises

   Sets are split across those exercises, with the first exercise getting any extra set.
6. **Picking exercises.** Compound lifts come before isolations. Each time a muscle appears in the week, it gets the next exercise in its list, so the same muscle uses different exercises on different days (1.5). The exercises then stay fixed for the whole mesocycle.
7. **Order within a day.** Large muscles first, then smaller ones, then abs, traps and forearms. Within each muscle, compounds come first.
8. **Day size check.** If a day goes over about 25 total sets, the app warns you so you can add a training day or drop a muscle to Maintain.

"Fill what's left" runs the same steps but subtracts the sets you've already placed. If you already put 4 chest sets on Day 1, autofill places only the remaining 6 chest sets elsewhere.

**Autofill options when building a mesocycle:**
- **Autofill everything.** The app builds every day from the template: it picks muscles and exercises, spreads sets across days, and varies exercises across the week.
- **Fill what's left.** The app keeps anything you've already picked and only fills empty days and empty exercise slots.
- **Start blank.** You build it all yourself.

### 2.3 Fitting each workout into your time

The builder asks **time per workout** (45 / 60 / 75 / 90 / 120 min; remembered on your phone). Each day is estimated as:
**6 min** warm-up + **1 min** setup per exercise + per working set **3 min** for compounds / **2 min** for isolations (set + rest).

- No muscle gets more than **10 sets in one session**.
- If a day runs long, sets come off the **lowest priority first** (Skip → Maintain → Grow → Emphasize), then from whichever muscle has the most sets that day. Floors per session: Emphasize keeps at least 2 sets, Grow 1; Maintain can be dropped from a day but keeps at least 1 set across the week (v1.11.5).
- The builder shows **what was trimmed and why**, and each day shows its sets and estimated minutes.

Why: the second external review found the old builder could produce **35–40 set** sessions on 2-day plans. Checked across every split, 2–6 days, three templates and 60/75/90 min: every day now fits its time (a 2-day full-body plan at 60 min can land 1–2 min over, because Emphasize/Grow muscles keep their floor sets — the day shows a warning).

Example (2 days, full body, Balanced, 60 min): untrimmed 38 / 35 sets (~113 / 101 min) → **17 / 18 sets (~58 / 59 min)**, with the builder listing "Chest −5, Back −4, Quads −4 …".

**v1.11.5 — fit the time without spreading too thin.** Volume is the main growth lever (§1.1), so when the time per workout can't hold every muscle's target, the builder now keeps what it grows at a growing amount:
- **Growth level** per week: large muscles 6+ sets, smaller muscles 4+, abs/traps/forearms 3+ (capped at the muscle's own target). It sits at the low end of the productive range (§1.1) and is a judgement call.
- **Concentrate, don't spread.** If a Grow or Emphasize muscle would end below its growth level, the smallest Grow muscles move to **Maintain**, one at a time in this order: Calves, Biceps, Triceps, Shoulders. They still get indirect work from the big lifts (counted at ½, §1.1). The builder says so in a note, and you can change it under "Adjust muscles". Emphasize is never moved, and large muscles are never moved automatically.
- **Maintain never means zero.** A Maintain muscle keeps at least **1 direct set a week**, even when time is short. Maintenance needs only a fraction of the growth dose (Bickel 2011).
- **Fair trimming.** Within a priority, sets come off the muscle furthest above its growth level first. On a tie, smaller muscles go first.
- **Plain warning.** If a muscle still can't reach its growth level (e.g. 45-minute workouts, or legs once a week on a 3-day Push/Pull/Legs), the builder says "Not enough time to grow …" with the weekly sets and what to change.
- **Moves reverse automatically.** Raise the time or add a day and rebuild, and the muscles the builder moved go back to Grow. A priority you set yourself always wins.

3 days a week (full-body split, the default), checked for every goal and template at 60/75/90 min:
- every Grow and Emphasize muscle is trained 2× a week and reaches its growth level;
- no Maintain muscle drops to 0.

Example, hypertrophy Balanced, 3 × 60 min:
- **Before:** chest and back 4/8 sets, abs/traps/forearms 0.
- **Now:** big muscles 6–7/8, with calves on Maintain and every Maintain muscle at 1 or more.

### 2.4 Starting a meso: Suggested, templates, or from scratch (v1.12.0)

**Suggested (the default).** The plan uses the recommended split for your number of days (§2.0) and carries on from your current meso, or from the most recent one that wasn't abandoned.
- It keeps that meso's muscle choices, with at most 3 emphasized; any extra, smallest first, go back to Grow.
- An older or imported meso that saved only a focus (Upper / Lower / Balanced) carries that focus on.
- With no usable meso, or with *Start fresh*, it is **Balanced**.
- Length follows the last meso (3–8 weeks), otherwise 5.
- Time per workout is applied afterwards by the builder (§2.3).

This is a product choice, not a research finding: continuing what you were doing is the least surprising default, and the builder's notes still show anything time forces it to change.

**Templates.** A template is a focus preset plus a split. Each preset says which muscles are emphasized and which are held; everything else grows, and traps, abs and forearms are held unless a preset says otherwise.

| Preset | Emphasized | Held (Maintain) |
|---|---|---|
| Balanced | none | traps, abs, forearms |
| Upper body | chest, back, shoulders | legs, calves |
| Lower body | quads, hamstrings, glutes | upper body |
| Glutes & hamstrings | glutes, hamstrings | biceps, triceps, calves |
| Chest & back | chest, back | biceps, triceps, calves |
| Shoulders | shoulders | biceps, calves |
| Arms | biceps, triceps | legs, calves |

- The library is every preset × every split that fits your days: 14–21 for any number of days, 84 in all.
- **v1.16.0 (audit T1):** every set-up is listed. Ones where every growing muscle gets 2+ days come first and can be "fits best"; ones that train a growing muscle once a week (e.g. 3-day Push/Pull/Legs, 2-day Upper/Lower) come after, labelled "Once a week: …". Before 1.16.0 these were hidden, which overstated the evidence for frequency at equal volume.
- Which presets exist, and what they hold, are judgement calls, not research findings. Specialising one area while maintaining others is a common way to fit recovery around a priority (§1.1: volume is the lever, recovery is shared).
- These are the app's own set-ups, not copies of any other program.

**From scratch.** You pick the split and set each muscle (Emphasize / Grow / Maintain / Skip).

In every mode, changing a muscle by hand labels the plan "(adjusted)".

### 2.2a Injuries & sore spots (v1.14.0)

Settings, and the meso builder's "Any injuries or sore spots?" question (v1.14.1), has **11 general body areas**, head to toe: neck, shoulders, chest, upper back, arms, elbows & wrists, abs, lower back, hips, legs, knees. This is deliberately not a list of conditions. Chest, arms, legs and abs (v1.14.1) are for a strained muscle rather than a sore joint.

**What picking an area does:** when the app builds a meso or suggests a swap, it leaves out the exercises that load that area the **most** and keeps gentler ones.

| Area | Left out (by exercise name; covers imported names too) |
|---|---|
| Neck | shrugs, upright rows, behind-the-neck work, heavy carries |
| Shoulders | overhead/shoulder presses, dips, upright rows, pullovers, barbell bench |
| Elbows & wrists | skull crushers, overhead/lying extensions, dips, close/narrow-grip bench, barbell and preacher curls, wrist curls, front squats |
| Upper back | barbell rows, barbell shrugs, rack pulls, barbell deadlifts |
| Lower back | everything tagged *axial* (heavy spinal loading), plus deadlifts, good mornings, back extensions/raises, barbell rows and squats, standing barbell presses, sit-ups, ab wheel |
| Hips | lunges, split squats, step-ups, sumo stance, adductor work, deep single-leg squats |
| Knees | squats of every kind, lunges and split squats, step-ups, sissy squats, jumping, sprinting, running |
| Chest | barbell bench presses, dips, deep dumbbell flyes, deficit push-ups (machines and cables stay) |
| Arms | heavy barbell, EZ-bar and preacher curls, chin-ups/underhand pulls, skull crushers, close-grip bench, dips |
| Legs | heavy free-weight leg work: barbell squats, deadlifts, good mornings, lunges, split squats, step-ups, jumps, sprints (leg machines stay) |
| Abs | sit-ups, hanging leg/knee raises, ab wheel, decline work, loaded crunches (planks, dead bugs, Pallof presses stay) |

**Rules:**
- **Gentler options stay.** For example, Knees keeps leg press and leg extension, because you set their range of motion.
- **Nothing you've ruled out comes back on its own (v1.15.1).** If the picked areas remove every option for a muscle, the builder says so and asks: **OK** one of the options (machines and cables listed first), or **leave the muscle out** of this meso. An OK is saved as `allow:<exercise id>` in `profiles.avoid_tags` and listed in Settings under "OK'd anyway", where **Take back** removes it. Before 1.15.1 the app quietly kept the machine and cable options; the audit flagged that as a silent override.
- **An area beats a favorite (v1.15.1).** Starring an exercise no longer slips it past an area you're going easy on; only an explicit OK does. You can still add any exercise by hand in the builder's own dropdowns once it's OK'd.
- Matching is by exercise name (and the old `axial` tag), so a custom exercise with an unusual name may not be recognised. It's a filter for your preference, not a safety rating: "machine" isn't automatically safer.
- Meso days that were already built aren't changed.
- **Lower back is the old "Avoid heavy spinal loading" switch**, stored as the same `axial` tag, so an existing choice carries over. Other areas are stored as `area:<id>` in `profiles.avoid_tags`, so no database change was needed.

**Evidence and judgement:** which movements load an area most is general exercise-science knowledge (joint angles, load position, spinal compression), not a diagnosis. The lists are a judgement call, kept conservative on purpose. This is a preference, never medical advice. With joint pain, the existing joint-pain rating still slows progression for that lift (§4).

### 2.2 Personal exercise preferences

Before autofill picks anything, it applies the person's own preferences (Settings → Training preferences, and the ★ / ⦸ buttons in the Exercise library):

- **Exclude** a lift and autofill never picks it. You can name a substitute, and it's used in its place.
- **Favorites** are always allowed and are picked first for their muscle.
- **Equipment I have:** lifts that need equipment you don't have are skipped. Bodyweight and cardio are always allowed.
- **Avoid heavy spinal loading** is opt-in. It skips exercises tagged `axial`:
  - the bar on your back or shoulders, and shoulder-pad squat machines
  - heavy barbell hinges and rows
  - the standing barbell overhead press
  - heavy barbell shrugs and lunges

  The tagged list is shown in Settings. Starring a tagged lift keeps it.

These are personal choices, not medical rules. Nothing is removed from the library, and anything can still be added by hand. With no preferences set, autofill output is identical to before.

---

### 2.5 Effort style, and asking before Maintain (v1.16.0)

**Effort style** (builder step 3, audit T4). How close to failure the meso goes:

| Style | Main (compound) lifts | Other lifts | Who it suits |
|---|---|---|---|
| **Standard** (default) | the RP-style ramp, down to 0–1 reps left in the last hard week | same | Experienced lifters who like the RP ramp |
| **Main lifts ≥1** | never below 1 rep left | ramp to 0 | The old "keep main lifts ≥1" switch |
| **Conservative** | never below 2 reps left | never below 1 | Beginners, lower-fatigue training, sore joints |

Light weeks are unchanged in every style. Why: closer to failure can help growth, but the best distance is uncertain and self-rated RIR is noisy (Robinson 2024; Refalo 2023). ACSM 2026 finds no consistent extra benefit from always training to failure. The 3 → 0 ramp is a programming choice, not a research requirement. An exercise added mid-meso (§5.3a-2) follows the meso's style, read back from today's targets.

**Grow → Maintain is a suggestion (audit T7).** When the time you allow can't fit growth-level sets for every Grow muscle, the builder shows *"Suggestion: moving X, Y to Maintain frees sets for the rest"* with **Move to Maintain** / **Keep as Grow**. Before 1.16.0 it made the change itself and told you afterwards. If you keep them as Grow, the "not enough time to grow …" notice stays so the trade-off is visible.

### 2.6 Which numbers are evidence and which are product rules (v1.16.0)

| Number | Label | Note |
|---|---|---|
| Growth floors (≥6 large / ≥4 small / ≥3 minor direct sets a week), 22-set weekly cap, 1-set maintain floor | **Heuristic** (starting guardrails) | ~10 sets/muscle/week is a practical starting point with diminishing returns, but there's no universal minimum or maximum (Pelland 2026). Direct sets undercount work from compound lifts. |
| 2× a week | **Practical default** | Not required at equal weekly sets (§2.4). |
| RIR ramp and final light week | **RP-style choice** | See effort styles above. A deload every meso isn't proven growth-optimal (2024 deload RCT). |
| +1/+2 sets after 2/3 separate weeks without progress (PRG-06; was sessions); +2 weekly cap | **Heuristic** | Chosen to damp noise; not tested. |
| +5% weekly / +20% per meso load ceilings; 2-rep cap | **Protective rule** | §4.5; v1.23.1: no flat 5 lb limit, ≤ 5% automatic (§4.7). |
| ±1% "on track / stalled" band on estimated strength | **Heuristic, noisy** | Estimated 1RM from reps + RIR is a training-performance proxy, not muscle growth; high-rep, bodyweight and assisted sets compare less reliably (audit T6). |

### 2.7 The three later audit items (v1.17.0)

**Light week early, when your ratings suggest it (audit T4).** The final light week is still planned in every meso. From week 3, if your ratings show fatigue in **two or more muscles** in the latest rated week (or at least half of 3+ rated muscles), **and** at least one muscle showed it the week before, Home shows *"Signs of fatigue — light week now?"* with the reason.
- A muscle "shows fatigue" in a week if it was still sore at its next session (recovery 3), had joint pain rated 2+, or performance dropped while recovery was slow (2+).
- Your choices are **Take the light week now** or **Not now**; Not now hides it until next week.
- The meso page also has **Take the light week early (week N)** at any time from week 3.
- Taking it turns the first week with nothing logged into the light week: 70% of the sets, rounded, at least 1 (the same as the planned last week; half, rounded up, before 1.21.5), with the light-week weights and reps from §1.8. The meso then ends after it. Planned weeks after it that haven't been started are removed, and nothing you've logged is touched. It's one database transaction (`start_light_week`).
- **Recent ratings only (v1.21.7, QA audit F05):** the check uses ratings up to the current week, never a later week's, and the latest rated week must be the week just finished or this one. Example: weeks 1–2 were rough, weeks 3–4 have no ratings, and it's week 5. That is old news, so there's no suggestion ("not enough recent ratings").
- **Heuristic label:** these thresholds are a rule of thumb from your own ratings, not a diagnosis or a validated fatigue test. The evidence that a deload improves growth is limited (2024 deload RCT); the point is that you choose.

**v1.17.1 — taking it early can't lose anything (audit D1–D3).**
- **Preview first:** the confirm screen comes from the server (`light_week_preview`). It shows the meso length before and after, how many workouts become light, how many later ones are hidden, and the done/skipped/unfinished count for earlier weeks. If earlier workouts aren't finished, it says this ends the meso early rather than adding a recovery week after full training. It never blocks you.
- **Nothing is deleted:** later planned workouts are *hidden* (`workout_days.superseded_at`), not removed.
- **Late syncs are safe:** if another phone logs a set on one of them before it syncs, the set lands and is kept, and Home and the meso page say so with **Restore the full meso** or **Keep the light week**.
- **Undo:** the meso page has **Undo the early light week** until you log in the light week. It puts back the length, the hidden workouts and the light week's original targets exactly.
- **Stale screens can't act:** the request carries the preview's revision. If the meso changed in between (another device, another tab, a double tap, a retry after a timeout), the server refuses it and nothing changes.
- **Locking:** the meso and its days are locked while the change is made, so a day finished in another tab at the same moment moves the light week after it.
- **Testing:** proven with two real PostgreSQL connections in `test/pg.concurrency.mjs`, run in CI.
- **This phone vs other devices:** this phone can only check its own unsynced changes. The screen says so and asks you to let other devices sync first.

**Indirect sets, as an estimate (audit T9).** Builder step 2 has **Show estimated indirect sets**, off by default. When it's on, each compound lift credits **½ a set** per set to the muscles it clearly also works:
- presses and dips → triceps and shoulders;
- overhead press → triceps;
- rows, pulldowns and pull-ups → biceps;
- squats, leg presses and lunges → glutes;
- deadlifts and RDLs → glutes;
- hip thrusts → ¼ to hamstrings.

These show as "+N" next to the direct count. Targets, colours and every other number still use **direct sets only**, so nothing about the plan changes. The ½ is a sensitivity model (Pelland 2026 counts indirect work fractionally); it is not a measured dose. The engine takes any fraction (0 = direct only, 1 = full credit), and each set is counted once as direct.

**Goals (audit T10).**
- **General strength:** main lifts 3–6 reps, never to failure, and fewer sets. It isn't a powerlifting peaking program.
- **Athleticism (experimental):** the app can't measure bar speed or jump height, so it can't tell whether power is improving. The label says so, and the workout tip is to move fast and end the set when speed drops.
- **Changing goals:** in week 1 of a new meso, if last time was clearly a different rep range (e.g. 185×10 before a 3–6 strength block), the suggestion stays inside the new range (190×6). The note says what weight would match your last effort (≈202.5), so a bigger jump is your call; automatic increases stay ≤ +5 lb / 2.268 kg (§4.8). Going the other way (225×4 → an 8–12 range) re-sets lighter into the range. Within a meso, the v1.11.1 rule (§4) is unchanged.

## 3. What you rate, and when

| When | Rating | Scale | What it measures |
|---|---|---|---|
| Right after the last set of **each exercise** (v1.10) | Exercise workload | 0 Easy · 1 Pretty good · 2 Pushed my limit · 3 Too much | How hard **this exercise** felt |
| | Exercise joint pain | 0 None · 1 Low · 2 Moderate · 3 A lot | Whether **this exercise** hurt a joint |
| Right after the last set for a muscle in a session (after its last exercise's rating) | Pump | 0 None · 1 Mild · 2 Good · 3 Huge | Lowest weight. Only a tiebreaker. |
| | Workload (load rating) | 0 Easy · 1 Pretty good · 2 Pushed my limit · 3 Too much | How hard the volume felt overall — v1.21.20: starts on the hardest exercise answer; change it if the sets together felt harder |
| | Joint pain | 0 None · 1 Low · 2 Moderate · 3 A lot | A safety signal, which overrides everything else — **v1.21.20: not asked; it's the worst exercise joint pain for that muscle today** (v1.22.1: it follows the exercises in **both** directions — re-rating an exercise up or down, or skipping one, recomputes it) |
| At the start of your next session that trains that muscle | Recovery / soreness | 0 Never got sore · 1 Healed a while ago · 2 Healed just in time · 3 Still sore | Whether recovery kept up with the volume |
| Calculated automatically | Performance trend | Up / Same / Down vs. last week | What you actually lifted |

**No answering the same thing twice (v1.21.20).** The muscle's joint pain was the same question as its exercises' joint pain, so it's filled in as the worst of them — the safe choice for set decisions. The muscle's workload is *not* filled in: two exercises that each felt "Pretty good" can add up to "Pushed my limit", and recording "Pretty good" there would make adding sets likelier than it should be. It starts on the hardest exercise answer, so you only tap when the total felt harder. Cardio, and databases without exercise ratings, still ask all three.

**Current, not a record (v1.22.1, independent audit 2026-12-08 F01).** The muscle's joint pain is the *current* worst of today's rated, non-skipped exercises for that muscle — exactly what the screen says. If you correct a mistaken "A lot" to "None", the muscle drops too; re-rating another exercise higher raises it; skipping a rated exercise takes it out (Undo puts it back). Until 1.22.1 it could only go up, so a corrected mistake kept a high joint pain that could cut next week's sets or hold a lift for no reason. A muscle with no exercise ratings at all keeps the value you entered. The correction changes only that one value (a targeted update of that day's row for that muscle): pump, workload, soreness, performance and whether next week's sets were already adjusted stay as they were. If next week's sets were already adjusted from the old value (that happens at your next session for the muscle), they aren't recalculated — the corrected value is what later decisions use.

**Two levels, two jobs (v1.10).** The exercise rating is about one lift — "the pec dec was easy, the incline press beat me up" — and sets **how fast that lift's weight or reps move** (§4.3). The muscle rating is about the muscle as a whole that day, across all its exercises, and drives **how many sets** the muscle gets next week (§5) while also **capping** how fast any of its lifts can progress. Example: Chest day with incline press, machine press and pec dec → three exercise ratings (one after each), then one Chest rating after the pec dec.

The recovery question comes later on purpose. You can only judge recovery once the next session for that muscle arrives. The app asks it at that point and applies the result to **next week's version of the session you're rating.**

---

## 4. Weight (load) progression, per exercise

The app uses double progression anchored to RIR. It works from last week's same set:

1. **Weight auto-matches.** Each set opens with last week's weight already filled in for the same set, adjusted by the rules below. You can type over it. **Expected reps at that weight** = last reps + (last week's target RIR − this week's target RIR).
   - Example: 185 × 10 at 3 RIR last week, target 2 RIR this week → aim for **185 × 11**.
2. If those reps **exceed the top of the exercise's rep range**, the app adds weight and drops 2 reps.
   - Example: 185 × 13 would pass a 12-rep cap, so it suggests **190 × 11**.
3. **Increments:**
   - Barbell / machine / cable: 5 lb (2.5 kg)
   - Dumbbells: 5 lb per pair (2 kg)
   - Bodyweight: add reps first. Once you pass the cap, add load with a belt or vest (+5 lb). Assisted lifts reduce the assistance by 5 lb.
4. **Joint pain of 2 or more on that muscle** → the app suggests the **same weight and reps** as last week, with no increase.
5. **Deload week** → first days: 80% of last week's weight, half the reps; days that repeat muscles from earlier that week: half the weight, same reps; 70% of the sets (§1.8).

The weight is prefilled in grey and the target reps show as the placeholder. Tapping ✓ accepts both.

### 4.0 Two ways a lift progresses: by weight or by reps

Each week the target RIR drops by one, so each week asks for one rep's worth more effort. RP-style programs take that in one of two ways, per lift — and your imported mesos show both:

| Style | What changes week to week | Examples from Meso B |
|---|---|---|
| **By weight** | +1 load step, **same reps** | Pec dec 175×8 → 180×8 → 185×8 → 190×8 · Sled push 305×27 → 315×27 → 325 · Leg press 290 → 295 → 300 |
| **By reps** | **+1 rep**, same weight | Bent-over row 70×9 → 70×10 → 70×11 → 70×12 · Preacher curl 35×7 → 35×8 → 35×9 → 35×10 |

**How the app picks the style:** it looks at how *this lift* moved in the most recent week-to-week change of the meso.
- The weight went up → by weight. The step size follows §4.6 (about 2.5% of the load, never more than your usual jump; v1.23.1 dropped the flat 5 lb limit — see §4.7) — v1.9; before that it copied your last jump (sled +10 lb).
- Same weight and the reps went up → by reps.
- No history yet (week 1 with nothing to carry) → machines, cables and sleds start by weight; barbells, dumbbells and bodyweight start by reps. Week 1 of a new meso uses the previous meso's pattern.

**By weight:** suggestion = last week's weight + step × (RIR drop), same reps; the reps box shows **reps to reps + 1** so the top of the range is the stretch goal. Example: sled push 315×27 at 1 RIR → week 4 at 0 RIR → **320 × 27–28** (v1.9 step sizes; v1.5 suggested 325, RP had 325×28, and before v1.5 the app always added a rep → 315×28).

**Light loads (v1.11.1).** One step can be far more than one rep's worth of effort on a light lift: 45 → 50 lb on a dumbbell row is +11%, while one RIR is ≈ +3%. So the step's reps are checked with the §4.1 effort model: if keeping last week's reps would be clearly harder than the RIR drop asks (more than ¾ of a rep), the reps are set to what fits the heavier weight — 45×12 at 2 RIR → **50×9** at 1 RIR, not 50×12. A small step that only rounds differently keeps the reps (rope crunch 57.5×7 → **60×7**). The same check applies when reps outgrow the range and the weight goes up a step. On a "faster" week the extra step is judged at the normal step, because the "felt easy" rating says you had more in reserve than logged.

**When a cap lowers the weight (v1.11.1).** If the weekly +5 lb / +5% cap (§4.5) cuts a suggestion, the reps are re-solved for the capped weight and are never below last week's at a weight that isn't lighter. Found comparing against RP on a real meso's week 3: deadlift 95×12 was re-set toward the 3–8 range (107.5×8), capped to 97.5, but kept 8 reps — far easier than last week. Now: **97.5×12**, with a note that the weight climbs a step a week until the reps are back in range.

The exercise line shows the style, e.g. "progresses +10 lb" or "progresses by reps". Change the weight yourself and the reps re-target as in §4.1. Deloads and joint-pain holds never add weight.

### 4.2 Warm-ups (never logged, never counted)

Warm-up sets are not hard sets. The app doesn't log them, and they never count toward weekly sets, PRs or strength trends.

1. **General warm-up:** about 5 minutes of easy cardio plus dynamic moves.
2. **Specific warm-up:** done on the **first exercise for each muscle** that day. Tap ⓘ on the exercise to see ramp-up sets worked out from today's working weight:
   - Compound lifts: 50% × 8, 70% × 4, 85% × 2.
   - Isolation lifts: 50% × 10, 75% × 4.
   - Weights are rounded to the load increment and never go below the empty bar (45 lb / 20 kg).
   - Later exercises for an already-warm muscle get one optional light set.
   - Example: 225 lb working weight → 115 × 8, 160 × 4, 190 × 2.

Keep warm-ups light: a thorough general warm-up does most of the work, and adding fatigue before working sets costs reps (Xu 2025). Dynamic and ramp-up warm-ups support movement quality and sprint and jump performance (Kłobuchowski 2026).

**Units.** All weights are stored in pounds. Choosing kg only changes how weights are shown and typed. 100 kg is stored as 220.46 lb and always shows back as 100 kg, so switching units never changes your history. Load increments follow the unit you see: 5 lb, or 2.5 kg (2 kg for dumbbells).

### 4.1 Choosing a different weight: equivalent-effort reps and the weight window

If you type a weight other than the suggestion, the app re-targets the reps so the effort still matches last time. It uses the same strength estimate as §1.7, e1RM = load × (1 + (reps + RIR) / 30), from last week's same set, and solves for reps at your new load and this week's target RIR.

- The reps box shows a range **lo–hi**: lo matches last time's estimated strength, hi beats it by one rep. Tapping ✓ with the box empty logs lo.
- **Only inside the rep range (weight/reps audit, 2026-12-31).** The estimate is a model, and it swings hard on light loads: 20 lb × 10 at 2 RIR → 25 lb works out to about 2 reps, on an 8–15 exercise. When the estimate falls outside the exercise's rep range, the app doesn't show it as a target. The reps box shows the prescribed range (e.g. "8–15"), a short note says the weight is heavier (or lighter) than usual for the lift, and ✓ asks for the reps you actually did instead of logging an estimate. Inside the range nothing changes. Typed reps are never touched, and the prescribed RIR is unchanged. The note says it plainly, e.g. "80 lb is heavier than the programmed 8–15 reps usually allow (last time 70 lb × 10), so you may get fewer than 8. Do the reps you can with good form and type them — or use up to about 70 lb to stay in the range." **No estimate at all** (a light week, or no comparable set last time): a weight other than the one the set opened with clears the set's suggested reps too, so ✓ never logs reps that were worked out for a different weight; going back to that weight brings its suggestion back.
- Later sets that are still on the suggested weight take the new weight too, and are re-targeted the same way.
- The small ▲ / = / ▼ next to weight and reps compares each to the same set last time. Green means progress, amber means backed off. For assisted lifts, less assistance counts as progress.
- Tap an arrow to see the comparison (e.g. "Reps down vs last week (6 → 4)"). Every time you tick ✓ on an amber set you get a short notice — one set under last week is normal; rest a little longer and aim to match it on the next set.
- Example: last week 200 lb × 15 at 2 RIR (e1RM ≈ 313). This week, same 2 RIR, you pick 180 lb → **20–21 reps**. Pick 220 lb → **11–12 reps**.

**Weight window.** Under each weighted exercise the app shows the span of weights for which those matched reps stay inside the exercise's rep range. The heaviest end lands at the rep minimum, the lightest at the rep maximum, both rounded to the load increment. **v1.11.1:** if last week you worked outside the listed range on purpose (deadlift for 12 when the range says 3–8), the window stretches to include your reps instead of pointing you at weights you don't use (95–122.5 lb, not 107.5–122.5). A window that rounds to a single weight (5–5 lb on a light cable) isn't shown. If you go outside it, you get a warning:
- **Too heavy** turns a hypertrophy set into a low-rep strength set.
- **Too light** needs so many reps that the set becomes an endurance grind and RIR is hard to judge.

**Guardrails against bad weights.**
- **Typo check.** If the weight you type is **≥ 1.5×** or **≤ 0.5×** the same set last time, the box turns amber and a note asks if it's a typo. Example: 70 lb last time, 700 typed → flagged. 70 → 90 is not flagged (1.29×). The app **never blocks** the weight: big real changes happen (new variation, coming back from time off, an injury).
- **Empty-bar floor.** Suggestions for barbell lifts never go below 45 lb (20 kg) — unless your last weight on that lift was already under it (EZ / fixed bars, plates-only logging; v1.22.4), when suggestions follow your own numbers down.
- There is no fixed upper limit: strength varies too much between people for one number to be safe.

Light and heavy loads build similar muscle when sets end near failure (Schoenfeld 2017, ACSM 2026), so any weight in the window is a valid choice. The window just keeps the effort comparable week to week. Deload weeks skip re-targeting.

---

### 4.3 Progression speed from your feedback (autoregulation)

The ratings you give set **how big next week's jump is**. Since v1.10 each lift uses its **own exercise rating**, capped by the **muscle rating** (before v1.10, and for sessions logged before it, the muscle rating alone applies to all that muscle's lifts — that is the table below). This is autoregulation: the effort you report adjusts the next load. Rating-based (RPE/RIR) and performance-based (APRE) autoregulation have produced equal or better strength gains than fixed week-to-week increases [34, 35, 36, 16].

| Last session's rating for the muscle | Speed | By-weight lift (e.g. sled 315×27, step +5 — v1.9) | By-reps lift (e.g. row 70×11) |
|---|---|---|---|
| Workload **Easy** *and* recovery **Never got sore** *and* no joint pain (v1.9.1) | **Faster** — one extra step (not in 0-RIR weeks, §4.5) | **325 × 27** (historical v1.9.1 example; since WL-002 (§4.8) **320**: no automatic raise passes +5 lb, and "faster" needs logged improvement) | **70 × 13** (+2 reps) |
| Workload **Easy** but you did get sore (or recovery not rated yet) | Normal | 320 × 27 | 70 × 12 |
| Workload **Pretty good**, or no rating | Normal | 320 × 27 | 70 × 12 |
| Workload **Pushed my limit** | **Slower** — reps before weight (v1.32.0, §4.3b) | **315 × 28** (same weight, +1 rep) | **70 × 12** (the effort step is kept; before v1.32.0: 70 × 11) |
| Workload **Too much**, or joint pain 2+ | **Hold** | 315 × 27 | 70 × 11 |
| Recovery **still beat up** (soreness 3), or performance down with soreness 2+ (v1.31.0, replaces the old RIR hold §5.1) | **Hold** | 315 × 27 | 70 × 11 |

- The reason shows on the exercise, e.g. "⤴︎ This week: +10 lb, same reps — faster: last time felt easy and you never got sore" or "⏸︎ This week: Holding — you rated last time "Too much"".
- **Pump does not change the load.** Pump and cell swelling are not supported as drivers of muscle growth [14], so pump only feeds the set (volume) rules in §5, together with soreness and workload. It appears in the note as context only.
- **Why soreness counts (v1.9.1):** "Easy" alone can mean the volume was light while the muscle was still recovering. Requiring *never got sore* means the workload was clearly insufficient on both counts before the app speeds up. Soreness is a weak growth signal on its own [14], so it is used only as a brake, never as a reason to add load.
- Deload weeks are never affected.

#### 4.3a Exercise rating + muscle rating (v1.10)

How one lift's speed is decided when it has its own rating from last week:

| This exercise's rating last week | Muscle rating last week | This lift's speed | Why |
|---|---|---|---|
| Joint pain 2+ | anything | **Hold** — note suggests ⇄ swapping it | The pain was on this lift. |
| Too much | anything | **Hold** | |
| Pushed my limit | anything below Too much | **Slower** | |
| Pretty good / Easy, no pain | Too much | **Hold** | The muscle as a whole was overloaded. |
| Pretty good / Easy, no pain | Pushed my limit | **Slower** | Muscle-level cap. |
| Pretty good / Easy, **no pain** | Joint pain 2+ (on another lift) | **Slower**, not hold | Before v1.10 this held every lift for the muscle; now only the lift that hurt holds. |
| Pretty good | Pretty good / Easy | Normal | |
| **Easy, no pain** | **Easy + never got sore + no pain** | **Faster** (≤ +10 lb, §4.5) | Both levels say the work was insufficient. |
| Easy, no pain | Pretty good, or got sore | Normal | One signal isn't enough to speed up. |
| Pretty good | Easy + never sore | Normal | This lift wasn't easy. |

Examples (sled 315 × 27 at 2 RIR → 1 RIR this week, step 5 lb): exercise Easy + muscle Easy + never sore → **325**; exercise Pretty good + muscle Easy → **320**; exercise joint pain Moderate → **315** (hold). Set counts are unchanged by exercise ratings — they still come from the muscle rating (§5).

#### 4.3b "Pushed my limit" progresses conservatively; one more rep at the same target (v1.32.0, owner decision 2026-12-21)

**The owner's principle:** "Pushed my limit" means the workout was challenging. It does not mean your ability to do more hasn't improved. It is a reason to progress *conservatively*, never by itself a reason to hold both weight and reps. "Pretty good" is never less progressive than "Pushed my limit".

**What was wrong before v1.32.0.** "Pushed" took one rep off the effort step. On a week whose target moved from 2 to 1 RIR, 70 × 10 stayed 70 × 10: the target came closer to failure but the suggestion didn't move. On weeks with the same target as last week (the paired weeks of 6–8-week blocks), "Pretty good" and "Pushed" both suggested last time's set again; only "Easy" added a rep.

**Decision tree for one set** (each set on its own, from what you actually logged in that set last time; the prescribed RIR always comes from the schedule and is never changed):

1. **Protective signals first** (unchanged): joint pain 2+ on the exercise, "Too much", still beat up (soreness 3), or performance down with soreness 2+ → **hold** last time's weight and reps (§4.3, §5.1).
2. **Light week, or week 1 of a new block** → their own rules (§1.8, §4.0). No extra rep.
   2a. **A repeated decline (PRG-04, owner decision 2026-12-30)** → a conservative guard, ahead of every rating. When this lift's estimated strength fell by more than 1 % two weeks running, the weight **holds**. When it fell three weeks running, the weight goes **one load step lighter** (more assistance on an assisted lift). Reps come from the effort model at that weight and today's target, inside the rep range. The estimate is load × (1 + (reps + prescribed RIR) / 30), from the first working set, same slot, completed, light weeks excluded, and entries more than 5 reps apart end the count.
   - Because the prescribed effort is credited, a rep decrease alone is not a decline. Fewer reps at a heavier weight, or at a target closer to failure, that match the model are flat.
   - The prescribed RIR is unchanged, nothing logged is changed, and the note says why: *"Same weight — your estimated strength has dropped 2 weeks running, so the weight waits; the planned effort is unchanged"*.
   - "Easy" can't add load to a lift that keeps sliding. A protective hold (1.) keeps its own rule. Bodyweight lifts are judged on their reps (4., "fall or stay flat").
   - Example (machine 8–15, RIR 3/2/1/0): 100 × 12 → 102.5 × 10 → 105 × 9 gives estimates 150 → 143.5 → 140. Week 4 was 107.5 lb; it is now **105 × 10**, and 102.5 lb if week 4 slides again.
   - This guard covers load only. Sets follow §5 unchanged: a muscle down two separate weeks with good recovery can still get +1 set (rule 6).
3. **Target RIR closer to failure than last time** (e.g. 2 → 1): the effort step — one rep per RIR, or the lift's weight step (§4.0).
   - "Pretty good": as before.
   - "Pushed my limit": **reps at the same weight** (never weight first). If those reps would pass the top of the rep range, the **smallest** weight step instead, under the same caps.
   - "Easy" (faster): unchanged, one extra rep or step.
4. **Same target RIR as last time**: **one more rep at the same weight** for "Pretty good" and "Pushed my limit" alike, only when **all** of these hold:
   - the rating was answered (exercise rating, or the muscle's when the lift has none) and joint pain was answered **none**, with no joint pain on the muscle;
   - performance was not down, and the muscle was not still beat up;
   - last time's reps did not **fall** or **stay flat** at the same or a lighter weight and the same or a closer target (a stall means the extra rep didn't happen: match last time first instead of asking again);
   - last time's set had a prescription (a set with no RIR and no target gets no extra rep).
   - No rating at all → last time's set, as before. "Easy" keeps its own single extra rep (not two).
5. **At the top of the rep range**, the extra rep becomes the **smallest weight step** with the reps re-fitted to the heavier weight. The caps are unchanged: about 2.5 % a step, never more than +5 % a week, never past +20 % over the block's week 1, 2.5 lb grid (§4.5, §4.7). If even the smallest step is over those caps (70 → 75 lb dumbbells is +7 %), the set holds at the top of the range and the note says what the jump would take.
6. **Sets never change because of either rating** (§5: "Pushed my limit" never adds a set; sets are added only for a repeated stall with good recovery).

**Worked examples** (curl 8–15 reps, bench 6–10, leg press machine 8–15):

| Last time | This week | Rating | Before v1.32.0 | v1.32.0 | Note shown |
|---|---|---|---|---|---|
| Curl 70 × 10 @ 2 | @ 2 | Pushed my limit | 70 × 10 | **70 × 11** | "Same weight, 11 reps — one more than last time at the same effort (2 reps short); log what you actually do" |
| Curl 70 × 10 @ 2 | @ 2 | Pretty good | 70 × 10 | **70 × 11** | same |
| Curl 70 × 10 @ 2 | @ 2 | Easy | 70 × 11 | 70 × 11 | "+1 extra rep — …" |
| Curl 70 × 10 @ 2 | @ 2 | none | 70 × 10 | 70 × 10 | — |
| Curl 70 × 10 @ 2 | @ 1 | Pushed my limit | 70 × 10 | **70 × 11** | "Same weight, 11 reps — today is 1 rep short instead of 2" |
| Leg press 300 × 10 @ 2 | @ 1 | Pretty good / Pushed | 307.5 × 10 / 300 × 11 | 307.5 × 10 / 300 × 11 | Pushed: "Same weight, +1 rep — you pushed your limit …, so reps before weight" |
| Leg press 300 × 10 @ 2 | @ 2 | Pretty good / Pushed | 300 × 10 | **300 × 11** | "one more than last time at the same effort" |
| Bench 185 × 10 @ 2 (top) | @ 2 | Pretty good / Pushed | 185 × 10 | **187.5 × 9** | "Top of the 6–10 range — a small weight step instead of another rep; 9 reps at the heavier weight" |
| Bench 185 × 10 @ 2 (top) | @ 1 | Pushed my limit | 185 × 10 (note wrongly said "+1 rep") | **187.5 × 10** | "+2.5 lb, same reps — smallest step: you pushed your limit …" |
| Curl 70 × 15 @ 2 (top) | @ 2 or @ 1 | Pretty good / Pushed | 70 × 15 (Pushed's note wrongly said "+1 rep") | 70 × 15 | "top of the 8–15 range — the next weight (75 lb) is +7 %, more than the 5% the app adds in a week, so the weight holds here for safety" |
| Curl did 12 when 11 was suggested, @ 1 | @ 1 | Pretty good / Pushed | 70 × 12 | **70 × 13** | built on the 12 you actually did |
| Curl 70 × 10 @ 2 | @ 2 | Pushed + performance down | 70 × 10 | 70 × 10 | "Same weight and reps — performance dropped last time; match last time before adding more" |
| Curl 70 × 10 @ 2, reps flat or down | @ 2 | Pushed | 70 × 10 | 70 × 10 | "… your reps didn't go up / dropped last time …" |
| Curl 70 × 10 @ 2 | any | Too much / joint pain 2+ / still beat up | 70 × 10 | 70 × 10 | "Holding — …" |
| Leg press 45 × 14 @ 3 | @ 2 | Pretty good | 45 × 14 ("adding reps instead", but no rep) | **45 × 15** | "top of the 8–15 range — the next weight (47.5 lb) is +6 %, more than the 5% the app adds in a week, so the weight holds here for safety": the effort step becomes the rep instead |

**What does not change:** saved targets, logged sets and reps, the RIR schedule, the weekly and block caps, the 2.5 lb grid, the light week, set counts, and "Easy". The suggestion is only a starting value: you log what you actually did, and next week builds on that.

**Tests:** `test/progression.test.mjs` (the owner's six scenarios plus "Pretty good ≥ Pushed" over every weight, rep and target combination; 6 of its 7 sections fail on 1.31.0), `test/e2e/pushed267.py` (the workout screen, per set; 5 of its 30 checks fail on 1.31.0), and the closed-loop simulation in `test/logic.test.mjs` (a plateaued lifter is not asked for a rep they keep missing).

**Fixed in PRG-03 + #99 (owner decision 2026-12-30, Option B): "Pretty good" is never an easier set than "Pushed my limit".** The two are compared by **estimated effort** at today's target (load × (1 + (reps + RIR) / 30)), not by raw weight or reps. "Pretty good" takes the effort step as weight, and "Pushed my limit" takes it as reps at the same weight. When the cap or the 2.5 lb grid trims the weight step, the weight alone can fall short of the step. For example, 185 × 10 @ 2 → 187.5 × 10 @ 1 is easier than 185 × 11 @ 1, and the old known limitation, 67.5 × 10 @ 3 → 70 × 10 @ 1, is easier than 67.5 × 12.
- **Rule:** the reps at Pretty good's weight rise until the effort matches: **187.5 × 11**, **70 × 11**, 100 × 10 @ 3 → **102.5 × 11** @ 1. This stays inside the rep range and the +2-rep cap. If that can't match, Pushed's set is used (same weight, more reps).
- A shortfall under a quarter of a rep is rounding noise and changes nothing (a 27-rep sled at 320 lb vs 315 × 28).
- Every cap still applies: about 2.5 % a step, ≤ 5 %/week, ≤ +20 % a block, and the 2.5 lb grid. The note says what happened: *"+2.5 lb, 11 reps — the weight step was capped, so reps cover the rest of this week's effort step"*.
- **Unchanged:** holds, the light week, week 1, the decline guard (§2a), "Easy", "Too much", the RIR schedule and logged history.
- Tested on machine, cable, barbell, dumbbell, bodyweight and assisted lifts, across loads, rep counts and RIR steps (test/progression-audit, test/progression §7).

### 4.5 Injury guardrails on increases and speed

Getting stronger needs progressive load, but most non-contact soft-tissue injuries are linked to **excessive, rapid increases** in training load [38]. The ACSM recommends **2–10% load increases**, and only once you can beat the target by 1–2 reps [37]. Every suggestion passes these checks *after* the progression and speed rules (§4.0, §4.3):

| Guardrail | Rule | Example |
|---|---|---|
| **Absolute weekly step (v1.9.1; removed in v1.23.1; restored as the strict +5 lb ceiling by WL-002, §4.8)** | Every automatic raise, for **every exercise**, is at most **+5 lb (2.5 kg)** a week — normally 2.5 or 5 lb from §4.6. This covers every path: load progression, a two-RIR drop in one week, far-above-range re-solves, and "reps over the top of the range". The only exception is a *Faster* week (Easy + never sore + no joint pain), which allows **+10 lb (5 kg)**. Anything bigger is a manual bump. | Leg press 400 × 10 at 3 RIR → 1 RIR: **405**, not 410. Sled 315 Easy + never sore → up to **325**. |
| **Weekly load cap** | Also at most **+5%** over last week's weight for that set (v1.9; was 10%) — whichever limit is smaller wins. On light loads where one step is already more than 5%, one step is allowed. | Planned 100 → 120 → capped at **105**. 20 lb cable → 22.5 is allowed (one step). |
| **Meso ceiling** | At most **+20%** over that lift's week-1 weight in this meso; past it, the weight holds and **+1 rep** is suggested instead. | Week 1 = 100 lb, now 120 → stays **120 × 11**, not 125. |
| **No faster jumps at failure** | "Faster" (§4.3) is switched off in 0-RIR weeks. | Easy rating in week 4 → normal step only. |
| **No faster jumps on spinal-loading lifts** | Lifts tagged *axial* (squats, deadlifts, good mornings…) only ever take the normal step. | Easy on hack squat → +10, not +20. |
| **No faster jumps with any joint pain** | Even a joint-pain rating of 1 cancels "faster"; 2+ holds the lift. | Easy + joint pain 1 → normal. |
| **Rep jumps** | Never more than **+2 reps** a week at the same or heavier weight. | 50×8 at 3 RIR → 0 RIR = 50×10, not 50×11. |
| **Your own weight changes** | Allowed, and the automatic limit doesn't apply to them: it caps what the app *suggests*, not what you choose (weight/reps audit, 2026-12-31; before, anything past it showed a "Manual bump … injury risk" warning, even 40 → 42.5 lb). Only two cases get a note: a likely typo (≥ 1.5× or ≤ 0.5× of last time), and a big jump (at least +25 % **and** at least two of the lift's weight steps), which gets a neutral "big jump, do the reps you can and type them" note. Nothing is blocked. | 40 → 42.5, 100 → 110, 200 → 210, 20 → 25 lb dumbbells: no note. 40 → 50 lb dumbbells, 100 → 130: big-jump note. 70 → 700: typo check. |

When a guardrail trims a suggestion, the exercise note says so (e.g. "auto increases stop at +5 lb a week — go heavier by hand if you want", "capped at about +5% a week" or "at this meso's +20% ceiling — adding reps instead"). Deload weeks are never affected. **Wording (v1.16.0, audit T5):** "+5%" means *up to about 5%, except where the smallest weight step is bigger* (then one step, or reps instead). These limits are protective product rules, not physiological thresholds. The 5% and 20% limits are deliberately conservative: 5% sits at the low end of the ACSM 2–10% range and matches where one lifter's own reps held (§4.6); no trial has tested these exact caps.

### 4.6 How big a weight step is — from your own history

One lifter's logged history (2023–2026, **2,376** week-to-week changes on weighted lifts; 1,247 by adding weight, 1,129 by adding reps):

| Weight increase that week | Times | Reps held or went up |
|---|---|---|
| ≤ 2.5% | 395 | **97%** |
| 2.5–4% | 399 | **94%** |
| 4–6% | 127 | 39% |
| 6–10% | 160 | 27% |
| > 10% | 166 | 34% |

Jumps of 4% or less almost always worked; bigger jumps usually cost reps. By equipment: machines (median +5 lb, 3.0%, 78% held), cables (3.4%, 61%), barbells (5.3%, 54%), dumbbells (12.5%, 23% — the next pair up is a big jump on light dumbbells).

So, "less is more":
- **One step ≈ 2.5% of the load, rounded down** to what your gym can load, at least one increment and **never more than 5 lb (2.5 kg)** — and never more than your own usual jump for that lift. Examples: sled 315 → **320** (not 325); pec dec 185 → **187.5**; leg press 295 → **300**; 100 lb machine → 102.5.
- **Default smallest jumps:** 2.5 lb (1.25 kg) for machines, cables, barbells and sleds; 5 lb (2 kg) for dumbbells. Change them in **Settings → Smallest weight jumps** to match your gym (kept on your phone). Since v1.30.0 the pound choices are 2.5, 5 and 10 lb (no 1 lb); a 1 lb saved earlier is read as 2.5 lb, and the saved setting is only rewritten if you press Save. Kilogram choices are unchanged.
- **Weekly cap tightened to +5%** (was 10%), with one increment always allowed on light loads, and (v1.9.1) never more than +5 lb / 2.5 kg automatically. "Faster" weeks (§4.3) may add two steps (≤ +10 lb), still inside the 5% cap.
- **Light loads progress by reps:** if one step is more than ~5% of the load (e.g. 2.5 lb on a 20 lb cable, 5 lb on a 40 lb dumbbell) the lift adds reps until it reaches the top of its rep range, then takes one step.
- **Choosing weight vs reps (§4.0) now uses several signals:** the majority of this meso's week-to-week changes (latest breaks a tie), reps at the top of the range → add weight, and the light-load rule above.
- Warm-up sets still round to 5 lb / 2.5 kg plates.

**Recommended weights in pounds are multiples of 2.5 lb (v1.30.0, owner decision 2026-12-21).** This is a rule for which weight is shown, not a progression rule. The engine decides exactly as above (more, the same or less, from RIR, reps, recovery, the +5% week and the meso's +20% ceiling); a weight that **changes** is placed on the 2.5 lb grid, keeping that decision. A hold is exactly last time's weight, on the grid or not:

| The engine says | Shown | Examples |
|---|---|---|
| More | The nearest 2.5 lb (halfway rounds up), never past +5% over last time or the meso's +20% ceiling. If no 2.5 lb step fits under those limits, the weight is held (exactly last time's) and reps carry the progress. | 121 → engine 123.5 → **122.5**; 49 → engine 51.4 → **50** (52.5 would be +7%); 21 → **21**, held (22.5 would be +7%) |
| The same | Exactly last time's weight, on the grid or not (owner decision 2026-12-21, #92 review): a hold is never made heavier or lighter | 121 → **121**; 12 → **12** (not 10, which would be −16.7%); 120 → **120** |
| Less | The nearest 2.5 lb that is still lighter than last time | 121 → engine 118.9 → **120**; 120 → engine 119.8 → **117.5** |

Everything is computed from what you logged, never from an earlier suggestion, so rounding doesn't build up week to week. Weights you type are saved exactly as typed (121 stays 121 in your history), and you can always type any weight. The light week rounds down (never heavier than its plan), and "Range today" and the weight window round inward (never wider than before). Added load on bodyweight lifts follows the same grid; assisted lifts keep their machine's assistance steps, and loads under 2.5 lb are left as they are. **Kilograms are unchanged:** kg users keep their own increments (1.25 kg, 2 kg for dumbbells, or what Settings says), never 2.5 kg steps. Switching units changes nothing, because weights are stored in pounds and the suggestion is recomputed from them.

### 4.4 How this logic lines up with the research

| Rule in the app | Evidence | Strength of evidence |
|---|---|---|
| 10–20 hard sets per muscle per week, more ≈ more growth with diminishing returns (§1.1) | Dose–response meta-analyses [1, 2, 26] | Strong |
| Sets taken close to failure (0–3 RIR) | Proximity-to-failure meta-regression and RCTs [4, 5, 6] | Strong for "close to failure works"; moderate on the exact best RIR |
| Wide rep range (about 5–30) grows muscle when close to failure | Load meta-analyses [9, 25] | Strong |
| Each muscle trained about 2×/week | Frequency meta-analyses [10, 11] | Moderate (volume matters more than frequency) |
| Progressive overload week to week (add reps or load) | ACSM position stand [25] | Strong as a principle |
| RIR stepping down across a meso (3 → 0) then a deload | Common periodization practice; deload studies are mixed [17, 18, 19] | Moderate–limited; practice-based |
| Adjusting load from reported effort (§4.3) | Autoregulation reviews and network meta-analysis [16, 34, 35, 36] | Moderate (mostly strength outcomes; few hypertrophy trials) |
| By-weight vs by-reps progression (§4.0) | Both are forms of double progression [36]; no trial shows one beats the other for growth | Practice-based |
| Injury guardrails (§4.5) | ACSM 2–10% increments [37]; rapid load spikes linked to soft-tissue injury [38] | Moderate (guideline + sports-injury research); exact caps are conservative defaults |
| Pump / soreness as signals | Not reliable indicators of growth [13, 14, 15] | Used only for volume nudges, never for load |
| Lift status uses performance, not RIR-credited estimates (§6.1) | RIR self-ratings are imprecise, especially far from failure [7, 8] | Design choice to avoid false "stalled" flags |

Honest limits: most autoregulation studies measure strength, not muscle size, and the exact sizes of the steps (+1 step for Easy, smaller for Pushed) are sensible defaults, not values tested in a trial. They're kept small on purpose and can be tuned.

## 5. Set (volume) adjustment, per muscle per session

Inputs:
- **R** = recovery (0–3)
- **L** = workload (0–3)
- **J** = joint pain (0–3)
- **P** = pump (0–3)
- **F** = performance (Improving +1 / On plan 2 / No progress 0 / Down −1; "on plan" since PRG-01, below)

The rules are checked in order, and the first one that matches wins:

| # | Condition | Change to next week's sets for that muscle in that session | Why |
|---|---|---|---|
| 1 | J = 3 | −1 set, and the app flags "consider swapping this exercise" | Safety beats volume |
| 2 | R = 3 (still sore) | −1 set | Recovery is behind, so more volume adds damage without adding growth (1.6) |
| 3 | F = Down and R ≥ 2 | −1 set | Performance is dropping while recovery is only barely keeping up, which points to accumulated fatigue (1.7) |
| 4 | J = 2 | No change | Joint stress present, so hold |
| 5 | L = 3 (too much) | No change | Already at your limit |
| 6 | R ≤ 1 and L ≤ 1, and **no progress in 2+ separate weeks** in a row (PRG-06; was 2+ sessions) | +1 set; +2 only after **3+** separate weeks with R = 0, L = 0, P rated ≤ 1 and no joint pain | Recovered with room to spare but performance has stalled more than once, so add volume, the main growth lever (1.1) |
| 6a | R ≤ 1 and L ≤ 1 but performance **improved**, was **on plan** (PRG-01), has **no comparison**, stalled in **only one week**, or sets were **added last week** (v1.16.0) | No change | One session is weak evidence; an increase gets a week to show (audit T3) |
| 6b | R ≤ 1, performance **dropped** this session, or a **drop** ended the run of weeks without progress (decline vs plateau, 2026-12-30) | No change: "a drop isn't a plateau" (rules 17, 18) | A decline can mean fatigue, technique change or an unrealistic target as much as too little volume, so it never earns sets |
| 7 | Everything else (e.g., healed just in time) | No change | You're near your productive limit, so hold and let the RIR drop do the work |

**v1.16.0 — volume needs repeated evidence (audit T3).** A single flat session no longer adds sets: performance must be flat or down for **two comparable sessions in a row** (same day of the meso, light weeks excluded), with good recovery and workload. Sets are **held** while performance is improving, when there's no earlier session to compare, and for one week after an increase (so the change can show). Zero soreness or a low pump never adds sets on their own. These thresholds (2 and 3 sessions) are **product heuristics**, chosen to damp noise in a single session's numbers and in self-rated RIR; no trial has tested them. Simulated 6-week run (flat, flat, flat, up, flat, flat) → +1 only at weeks 2 and 6, no oscillation.

**v1.18.0 — what "stalled twice in a row" means (audit T1, T3).**
- **Unit of progression: the muscle**, across *all* its sessions in the order you did them. Before 1.18 it only counted the same day of the week. So "Chest flat on Monday, flat on Thursday" is two in a row, and an improvement on *any* day resets the count. Light weeks are skipped.
- **Each session's performance compares like with like.** It's the same exercise as last time, and the best sets must be within **5 reps** of each other. Otherwise it's "no comparison": a new or swapped lift, a jump from 15-rep to 5-rep work, or a bodyweight lift with added load and no known bodyweight.
- **Mixed signals aren't a stall.** If one lift went up and another down, the muscle gets no rating. A session with no comparison ends the run, so it never counts as flat.
- The ±1% band for "flat" stays. Estimated strength (Epley e1RM from reps + RIR) is a noisy estimate, which is why nothing changes on a single session.
- **These thresholds (2 / 3 sessions, 5 reps, ±1%) are product heuristics, not validated physiology.** They're checked mechanically by a 10-profile × 8-week simulation in the tests (improving novice, plateau, high fatigue, joint issue, missed sessions, mixed lifts, maxed workload, unrated pump, slow recovery). It confirms there's no add without a repeated stall and good recovery, no add for an improving lifter, at most an add every other week, and none for Maintain. It doesn't show that the rules are optimal.
- **Closed-loop simulation (v1.21.9 tests, QA audit F08):** a simulated lifter with a true strength level does as many reps as that strength allows, sometimes beating the plan. Profiles: beginner +1%/week, intermediate, advanced, plateau, and a sudden 5% dip then recovery. Noise is ±2% a day. Each runs two mesos (light week and carry-over), on a machine, dumbbell and barbell lift, in lb and kg.
  - **Checks:** the app never asks for more than 10% over the lifter's true capacity, even during the unannounced dip. Automatic raises stay within one step (5 lb / 2.5 kg). Misses never run more than 2 weeks. A beginner's performance rises over the two mesos.
  - **Set rules:** 4,000 random, often inconsistent, rating combinations confirm sets go up only for a repeated stall with good recovery (+2 only for Emphasize after 3+ stalls with full recovery), and go down only for joint pain or poor recovery.
  - These checks show the rules behave as written. They don't show the rules are optimal for any individual.

**PRG-01 — on plan is not a plateau (owner decision 2026-12-30).** Before, each session was scored only against last week, with the planned reps in reserve credited. On a week where the target RIR drops (2 → 1), doing exactly what the app suggested (70 × 10 @ 2 → 70 × 11 @ 1) scores the same estimated strength as last week, so it was saved as "flat". Two such weeks added a set to a lifter who had done everything asked. Now Finish judges each lift against **today's prescription** (the suggestion shown for each set) as well as last week:

| Outcome | When | Saved as | Effect on sets |
|---|---|---|---|
| **Improving** | about a rep or more better than prescribed (mean ≥ +2 % estimated strength over the planned sets, at the target RIR) | 1 | ends a stall run; held |
| **On plan** | within 1 % of the prescription, and the prescription asked for progress (more reps or weight, or the effort step of a lower target RIR) or was a protective hold | 2 | **neutral**: neither counts toward nor ends a stall run; held |
| **No progress** | matched last time when no progress was asked (e.g. the extra rep wasn't offered) | 0 | counts toward a stall |
| **Short** | fell short of a prescribed progression without dropping below last time: a missed opportunity | 0 | counts toward a stall |
| **Down** | fell short and the comparable estimate dropped > 1 % against last time | −1 | as before (rule 3 with poor recovery) |

- **Why "on plan" is neutral, not "improving":** in a block where the RIR drops every week, an on-plan week only shows the lifter can work closer to failure. That isn't evidence of more capacity (no set is added for it) and isn't a plateau either. A missed or flat week, then an on-plan week, then another missed week is still two separate weeks without progress. A genuine plateau still earns volume: weeks with the same target RIR (6+ week blocks, or a missed extra rep) show it directly.
- **Several lifts for one muscle:** every lift on plan → on plan; on plan plus no progress → no progress (that lift didn't progress); on plan plus down → down; one lift up and another down → no rating (as before).
- **Unchanged:** the ±1 % band, the 5-rep like-with-like rule, the light week (no rating), week 1 of a new meso (no comparison), the protective and recovery rules, and the Progress list and lift pills (they read the sets themselves, not this score).
- **Database:** the performance column allowed −1..1. The migration `20261230000000_performance_on_plan.sql` allows 2. **Until it's applied, the app saves "on plan" as 1** (improving: ends a stall run, never adds a set). That's more conservative, so nothing breaks and nothing goes to Sync problems. Older app versions read 2 like 1. Existing rows are not changed. A 0 saved before this change on an RIR-drop week can still count once toward a stall during the switch-over. **Rollback:** roll back the app only and leave the check in place (older versions read a stored 2 safely). Restoring the old check works only while no 2 is stored (PostgreSQL refuses it otherwise); rewriting stored values would change history and needs the owner's approval. **Release order:** apply the migration before the app that writes 2. That way an app rolled back with "on plan" saves still queued on a phone never meets a database that refuses them.

**PRG-06 — a plateau needs separate weeks (owner decision 2026-12-30).** v1.18.0 counted *sessions*, so a muscle trained Monday and Thursday could "stall twice" in one week and get a set the next. The run is now counted in **meso weeks**: two sessions without progress in the same week are one week of evidence. +1 needs 2 separate weeks; Emphasize +2 needs 3. The run still spans every day the muscle is trained, an improvement on any day ends it, light weeks are skipped, a missing comparison ends it, and a skipped week in between doesn't break it (weeks 2 and 4 are two separate weeks).

**A decline is not a plateau (owner decision 2026-12-30, follow-up to PRG-04/06).** The plateau run that adds sets counts only weeks of **no progress** (flat, or short of a prescribed progression). A week whose performance **fell** (−1) ends the run, as an improvement does; it never counts toward it. Good recovery with a drop holds sets, and the reason says so. Poor recovery with a drop still cuts a set (rule 3). After a drop, sets can be added again only once performance has held level for two separate weeks (a plateau at the new level).
- Before: down, down, then one flat week counted as three weeks of "plateau" → +1 set. Now: one week → held ("performance dropped in a recent week — a drop isn't a plateau, so sets are held until it stays level for two separate weeks").
- Down, flat, flat → +1 (plateau at the new level). Flat, down, flat → held. Down, on plan, flat → held.
- A genuine plateau is unchanged: +1 after 2 separate weeks (Grow/Emphasize), +2 after 3 with full recovery (Emphasize).
- The weight side of a decline is PRG-04 (§2a). The prescribed RIR is never changed.

**Simulation (PRG-01/06 tests, `test/progression-sim.test.mjs`).** A closed loop through the real engine, 72 blocks: 6 lifters (beginner, intermediate, advanced, plateauing, high fatigue, Hybrid) × 4 lifts (dumbbell, machine, barbell, a high-rep machine) × 5-, 6- and 8-week blocks. The checks:
- The +5 %/week, +20 %/meso and +2-rep caps and the RIR schedule always hold.
- A lifter keeping up with or beating the plan never gets extra sets.
- A plateaued lifter with good recovery gets +1 only after two separate weeks without progress, never two weeks running, and still gets it on 8-week blocks.
- High fatigue never gets extra sets or a heavier weight.
- A declining lifter whose ratings look fine never gets extra sets (decline vs plateau).
- Hybrid never adds sets.

These are synthetic lifters. The simulation shows the rules behave as written, not that they are optimal.

**v1.18.0 — fatigue vs a sore spot (audit T2).** The early-light-week check (§2.7) now sorts signals:
- **joint pain** belongs to that exercise (the workout already flags it with a swap option) and never counts as fatigue;
- **one very sore muscle** is handled by that muscle's own set reduction (rule 2);
- only **widespread** signs suggest a light week: very sore, or lifting less with slow recovery, across 2+ muscles (or half of 3+ rated), two weeks running.
When joint pain is present the card says so separately. With pain rated "a lot" it adds that sharp or lasting pain is worth getting checked, and it makes no diagnosis.

**v1.9 — volume follows the muscle's priority, with a weekly limit and a reason every time.**
- **Emphasize:** the rules above (+1 after a repeated stall, +2 only after 3+). Mesos with no stored priorities (imported from RP) use these rules.
- **Grow:** when recovery was good, sets are **held if performance improved** ("no extra volume is needed yet"); **+1** only after performance stalled twice in a row. Never +2. **v1.11.1 (audit):** with **no performance comparison yet** (first session of a lift, no history) sets are **held** — missing data is not a plateau.
- **Missing data is never evidence for more volume (v1.11.1).** A skipped pump or a missing performance comparison can't unlock +2; at most +1 on Emphasize. Pump is optional in the rating sheet (a growth driver it isn't, §1.6), so "All normal" really is one tap.
- **Maintain:** never adds sets (it can still remove them).
- **Weekly limit:** a muscle's weekly total can rise by at most **+2 sets** from one week to the next, however many sessions train it — two sessions can't each add +2.
- **Any joint pain** (even Low) limits an increase to +1.
- Each change explains itself, e.g. *"Chest: kept at 10 weekly sets — performance improved and recovery was good, so no extra volume is needed yet."* or *"Quads: 12 → 13 weekly sets — recovery was good but performance didn't move — one set added."*
- The change is written in **one database transaction that runs at most once per rating** (`apply_feedback_adjustment`), so a dropped connection and a retry can never apply it twice.

### 5.1 Feedback never changes the prescribed RIR (v1.31.0; replaces the old "RIR hold")

Until v1.30.1, rules 1, 2, 3 and 5 (joint pain 3, still sore, performance down with slow recovery, workload "too much") also kept that muscle's RIR for a week. **The owner policy of 2026-12-21 removes that.** The prescribed RIR always follows the schedule (§1.2). The same signals now act on the workload: the sets change as in the table above, and the next suggestion **holds last time's weight and reps** (progression speed "hold", §4.3: soreness 3, or performance down with soreness ≥ 2, join the existing joint-pain and "Too much" holds). Pain or symptoms can still mean swapping or skipping an exercise; a safety skip is not a change to the schedule.

### 5.2 When the questions appear

- **Before you start a session:** recovery questions for any muscle in today's session whose last session hasn't been rated yet. You must answer these first, because they set next week's volume for that earlier session.
- **As soon as every set for an exercise is checked off (v1.10, one sheet since v1.11):** a locked sheet asks that exercise's workload and joint pain (with its ▲ / ● / ▼ vs. last week). If it was the **last exercise for its muscle** that day, the same sheet also asks the muscle-as-a-whole questions (pump, workload, joint pain), so a muscle trained with one exercise is one pop-up, not two. With one exercise, the muscle's workload and joint pain follow the exercise's answers until you change them.
  - **✓ All normal** (one tap) = workload *Pretty good* and joint pain *None* for the exercise (and the muscle, when shown). It saves straight away (v1.11.1 — before, combined sheets still needed a pump tap). **Pump is optional**: if you don't pick it, it's saved as *not rated*, never a made-up value. Example: full-body day, 8 exercises across 7 muscles → 8 sheets, most of them one tap.
  - After saving, the card shows a small "✓ This exercise · …" / "✓ Chest overall · …" line; tap it to change the rating. Cardio is rated once per session (breathing, workload, joint pain).
- **Muscle-only sheet:** only appears if a muscle's exercises were already rated separately (for example after editing). It has the same All normal button.
- **(Before v1.11)** as soon as every set for a muscle was checked off: pump, workload and joint pain for that muscle open in a **locked** sheet. It shows each of that muscle's exercises with its progression indicator (▲ up / ● same / ▼ down vs. last week, by estimated strength), and you can't dismiss it or continue until all three are answered. Every exercise also shows its progression badge as soon as its last set is checked. Tap ✎ on any exercise to adjust ratings afterward.
- **When you tap Finish:** the app calculates performance trend per muscle and saves it.

### 5.3 Order of days

**Skip an exercise for today (v1.21.17).** Each exercise has **Skip** (and **Undo**). A skipped exercise asks no rating and isn't compared for performance; if every exercise for a muscle was skipped and nothing was done, that muscle isn't rated, so a skip never counts as a stall or adds/cuts sets. Sets already done before skipping are kept. Next week's numbers for that lift come from the last time it was done; later weeks keep the exercise.

**Inside a week, do the days in any order.** Want legs today instead of back? Home → "Do a different day this week", or tap the day on the meso page. Each day still progresses from the **same day last week** (legs from last week's legs), so the order you do them in doesn't change the numbers. **If that day was skipped last week** (or an exercise wasn't finished there), it progresses from the **last time that day was done** instead, and the line under the sets says so, e.g. "wk 1 (last done): 70×11, 70×10" (v1.21.10, owner request). Skipped days never count. The usual limits still apply: one weight step a week at most, however many weeks back the source is. Recovery questions ("how sore are you?") are about the session you **finished most recently** for that muscle.

**Which ratings decide today's hold, smaller step or extra rep (PRG-02, owner decision 2026-12-30).** The weight and reps still start from the same day last week. The *recovery signals* do not: for each exercise and each muscle, the app uses the **most recent answered rating from any finished session of this meso**, ordered by when the session was finished. That includes another day earlier this week and the recovery answer you just gave at today's check-in (it is saved on the session you finished most recently for that muscle). Example: bench on Monday and Thursday. Monday's bench had joint pain 2 → Thursday's bench holds at last Thursday's numbers ("Holding — joint pain…"), even though last Thursday was pain-free. Before this change, Thursday only read last Thursday's ratings, while the heads-up banner on the same screen already showed Monday's pain.
- A **newer answered rating replaces an older one**, so an old pain report doesn't hold the lift forever: Monday pain 2, then a pain-free Thursday → next Monday progresses again.
- An **unanswered** (missing) rating never replaces an answered one: missing is not recovery.
- The exercise's rating and the muscle's rating can come from different sessions; when they disagree, the more protective one decides (as before, §4.5).
- If the newer ratings can't be read (no signal), the same-day ratings decide, and the workout still opens.

**Missing feedback never earns the extra rep (PRG-05, owner decision 2026-12-30).** The same-target extra rep (§4.8) needs the muscle's rating to exist with the recovery question answered and joint pain answered 0. A missing muscle rating, or "how recovered?" left unanswered, gives last time's set with the note "Same weight and reps — recovery wasn't recorded last time…". The prescribed RIR change still happens (2 → 1 still asks for the effort step). Performance down with recovery unanswered → the smaller step (reps before weight), not the normal one.

**Weeks go in order.** A day in a later week can't be started while an earlier week still has open days — you can log those or skip them. You can still **look** at any later day: "Just look at…" opens a read-only preview (nothing can be logged and the day isn't started).

**One workout at a time.** If another day is in progress with nothing logged yet, you can switch to the day you want instead; if sets are already logged there, finish or skip it first (or preview the other day).

### 5.3a Replacing an exercise mid-meso

Tap **⇄** on an exercise in a workout → pick another exercise for the same muscle (favorites first; excluded / unavailable ones hidden) → choose:
- **Just today** — only this workout changes.
- **Today and every later week (this day)** — this day's later weeks switch too; finished days are never changed.

Logged sets of the old exercise on today's workout are removed (you're told first). The new exercise starts fresh: the first time you pick the weight, then it progresses normally.

**Safeguards (v1.22.2, independent audit 2026-12-08 F04).** Replace is still several separate requests, so: (1) sets of that exercise still waiting on your phone are sent first, and if they can't be, nothing is changed; (2) with logged sets you confirm a message that says how many sets (and the rating) will be removed; (3) with no signal it stops before removing anything; (4) the removed sets and rating are kept and **put back with the same ids** if the switch then fails, so you never end up with neither; (5) if only the later weeks fail, today stays replaced and the message says the later weeks still have the old exercise. Making it one all-or-nothing database call is proposed (needs an approved migration).

### 5.3a-2 Adding or removing an exercise mid-meso (v1.15.0)

**+ Add an exercise** (above Finish) → pick a muscle, an exercise and 1–5 sets → choose **Just today** or **Today and every later week (this day)**. The same filters as Replace apply (excluded, equipment, injury areas), and exercises already in today's workout aren't offered.
- Target effort is the meso's normal target for that week (§3). If the meso was built with "main lifts ≥1 rep short of failure", an added main lift keeps that floor.
- The light (deload) week gets 70% of the sets, rounded (the same rule as §5).
- It starts fresh like a replacement: you pick the weight the first time, then it progresses normally. Its sets count toward the muscle's weekly volume like any other.

**Remove … from today** (in the ⇄ sheet) appears only when the exercise has no logged sets. It removes it from this workout only; later weeks keep it.

### 5.3b RIR is the prescription (v1.23.1, owner's rule)

RIR is the effort the plan prescribes, not a number you correct. You train each set to the target reps-in-reserve and correct the **reps** you did; the set is saved as those reps at the prescribed RIR (90 × 10 suggested at 2 RIR, 14 done → saved 90 × 14 at 2 RIR). There is no RIR picker (the set-1 "reps left" picker was removed in v1.23.1, see §4.7). Sets logged before v1.23.1 have no RIR stored, are never back-filled, and are read at their week's prescribed RIR (v1.30.1). The next suggestion starts from the reps you actually did at the RIR prescribed then: 90 × 10 suggested at 2, 12 done, next week at 1 → 90 × 13 ("Same weight, 13 reps — today is 1 rep short instead of 2"). Two extra reps are never re-read as a different RIR.

**Minimum RIR for compounds (builder option):** "Keep main (compound) lifts at least 1 rep from failure" — compounds stop at 1 RIR in the hardest week; isolations still reach 0.

### 5.4 Slip warnings (week over week)

The app watches for early signs that training is slipping and shows them on Home, on the mesocycle page, and at the top of any workout that trains an affected muscle:

| Signal | Level | Meaning |
|---|---|---|
| Fewer sets done than planned in an exercise's latest session | Warn (Bad if half or fewer) | Sets aren't getting hit |
| Estimated strength down vs. last week (doc 1.7) | Warn | Reps or load slipped |
| Estimated strength down two weeks in a row | Bad | A real downward trend, not one rough day |
| "Still sore" at the last session (two in a row = Bad) | Warn / Bad | Recovery isn't keeping up (1.6) |
| Joint pain moderate or worse | Warn / Bad | Safety signal |
| Workload "too much" twice in a row | Warn | Volume is above what you can recover from |
| 3+ muscles slipping in the same week | Bad | Accumulated, systemic fatigue. Consider deloading early (1.8) |

Deload weeks and cardio are excluded from these checks.

### 5.5 Cardio inside workouts

Cardio can be added as an exercise in any workout (muscle group "Cardio"), logged as minutes + session RPE per bout. It can also be logged on its own from the Cardio page. Both count toward the dashboard's weekly cardio minutes and load (1.9). Cardio is never used in strength trends, volume or set adjustments.

**Cardio ratings are different from lifting ratings.** When every bout of cardio in a workout is checked off, a locked sheet asks:

| Rating | Scale | Why |
|---|---|---|
| **Breathing (talk test)** — replaces pump | 0 Could sing · 1 Talked easily · 2 Short phrases · 3 Couldn't talk | Comfortable speech is possible below the ventilatory/lactate threshold and not above it, so it works as a valid, practical intensity check across walking, jogging, cycling, elliptical and stairs. It's less practical for HIIT. Reed & Pipe 2014, *Curr Opin Cardiol* [doi:10.1097/HCO.0000000000000097](https://doi.org/10.1097/HCO.0000000000000097); Foster et al. 2008, *J Cardiopulm Rehabil Prev* [doi:10.1097/01.HCR.0000311504.41775.78](https://doi.org/10.1097/01.HCR.0000311504.41775.78) |
| Workload | Same 0–3 scale as lifting | |
| Joint pain | Same 0–3 scale as lifting | |
| Recovery / soreness | Asked at your next session with cardio | |

The cardio **progression indicator** compares session load (minutes × RPE) with last time. Cardio ratings are recorded and feed the watch list. They don't change lifting sets.

### 5.6 Carry-over between mesocycles

**Progression always comes from the meso before.**
- **Weeks 2+** progress week over week inside the current meso: each set's target comes from the same set last week (§4).
- **Week 1** of a new meso progresses from your **previous meso** only — the one you trained most recently, finished or not — using its last working (non-deload) week for that exercise. The reps are set back to the new week-1 RIR target. Example: Meso B ends with bent-over row 70 × 12 at 0 RIR → Meso C week 1 starts from that. **If the exercise was on more than one day that week, week 1 takes it from the same day as today** (v1.21.18). Example: low-incline DB press at 75 lb on the chest day and 60 lb on the upper day → the new chest day starts from the 75s, the new upper day from the 60s. Only when today's day had no session of it does the most recent one count.
- **Run it again from a chosen week.** On a meso's page, "↻ Run it again" copies the plan and asks which week to start from: the last working week before the deload, or up to two weeks before it (weeks with nothing logged can't be picked). The new meso's week 1 then starts from **that week's** logged weights and reps and progresses week over week from there. Example: a 7-week meso (week 7 = deload) where weeks 5–6 went badly → pick **week 4**. If week 4 was 70 × 12 at 1 RIR, the new week 1 (3 RIR) starts at 70 lb for about 10 reps, then builds back past where you stalled. "Don't carry weights" leaves week 1 for you to fill in.
- **An exercise that wasn't in the previous meso gets no auto weight.** If a meso changes completely there is no reliable way to translate one exercise into another, so you pick the weight. Older history for that exact exercise is shown for reference only, e.g. "No (bending, twisting…) wk 3 (70×30, 70×30) — not in your last meso, so not used". Mesos are labelled by name and week, never calendar dates.
- **Historical notice.** If last week's strength estimate is more than 5% below your all-time best for that lift, the exercise shows "📌 N% below your all-time best estimate — for reference only". It never changes the targets. Example: Incline press last week ≈106, all-time best ≈130 → "18% below".

- **Far outside the rep range.** If the carried-over reps are more than 3 outside the exercise's range (e.g. 30 reps on an 8–15 lift), adding one weight step isn't enough. The app re-solves the weight so the reps land at the edge of the range, using the strength estimate from §1.7 with reps + RIR capped at 20, because that formula overstates strength from very high-rep sets. Example: 70 × 30 → **75 × 15** at 3 RIR (not 75 × 26). It errs light; your first session's feedback corrects it.

**Limits on changes:**
- At most **12 sets per muscle in one session**.
- At most **22 sets per muscle per week** (diminishing returns, 1.1).
- Every exercise keeps **at least 1 set**.
- Added sets go to the **last exercise for that muscle** in the session. Removed sets come off the last exercise that still has more than one set.
- **No adjustments during the deload week.**

---

### 5.7 RIR & recovery policy and its test matrix (owner policy 2026-12-21)

Authoritative: the owner's "Approved RIR & Recovery Progression Policy" (Drive, 2026-12-21). Decision order for every suggestion:

1. **Plan:** the prescribed RIR comes from the goal, effort style, week, exercise kind/muscle and light week (`rirSchedule`, `rirForWeek`, `targetRir`, `effortRir` in `logic.js`). It is stored on each future workout when the plan is built; nothing else writes it.
2. **Evidence:** last time's sets, matched by set number (`prevSetFor`), at their actual weight and reps, with the RIR prescribed then (an older set without a stored RIR reads its week's target; with no target known either, it is treated as unknown and the weight holds).
3. **Base suggestion:** the usual weight/rep progression at the new prescribed RIR, inside the rep range, the 2.5 lb grid and the +5 % automatic limit (`suggestSet`).
4. **Recovery:** joint pain, poor recovery, "Too much" and performance down with poor recovery hold the weight and reps (`progressionSpeed`/`liftSpeed`), trim sets (`setAdjustment`), or flag a swap. They never write `target_rir`.
5. **Explain:** the note separates the scheduled step ("today is 1 rep short instead of 3") from recovery ("Holding — you were still beat up …").
6. **Save:** the reps you did, at the prescribed RIR. No RIR input anywhere.

**Existing plans.** Plans keep the targets stored when they were built. Updating the future, unstarted workouts of existing plans to this schedule is a separate reconciliation (PR D) that needs the owner's production approval. Completed and started workouts, and their sets, are never changed.

**Test matrix** (`test/rirpolicy.test.mjs` unless noted):

| ID | What | Where |
|---|---|---|
| RIR-01 | Exact sequences 3–8 weeks; exactly one 0; light week last; every goal × effort style × main/accessory × lower/upper keeps its floor and never rises | rirpolicy, logic.test (schedule) |
| RIR-02 | The four recovery cases never change RIR; the feedback write sends no `target_rir`; no "RIR held" toast | rirpolicy |
| RIR-03 | 90 × 12 at 0 → the next 0-RIR exposure matches the 12 you did | rirpolicy |
| RIR-04 | 90 × 12 at 2 → next at 1 is 90 × 13; two extra reps never push past +5 % or +2 reps | rirpolicy |
| RIR-05 | Sets 1/2/3 each from their own set (150 × 7/6/6); editing one changes no other | rirpolicy, logset250 (e2e) |
| RIR-06 | Repeated targets (6–8 weeks) add no reps or load by themselves | rirpolicy |
| RIR-07 | 2.5 lb grid, exact holds off the grid, +5 % cap | rirpolicy, lbgrid.test |
| RIR-08 | Older sets without RIR read at their week's target; unknown stays unknown | logic.test (v1.30.1 section) |
| RIR-09 | Recovery holds weight and reps while RIR follows the schedule | rirpolicy |
| RIR-10 | Completed, started, skipped, superseded, queued and paused cases in the reconciliation | PR D (database checks) |
| RIR-11 | Idempotent replay, rollback of only changed targets, race with starting a workout, account isolation | PR D (database checks) |
| RIR-12 | Notes never ask for an RIR and their numbers match the suggestion | rirpolicy |
| RIR-13 | Blank reps need a confirming tap; typed reps persist, unclamped; set RIR kept on edit/undo | logset250 (e2e) |
| RIR-14 | Targets come from the stored plan, not the phone's current effort setting | PR C |
| RIR-15 | Deterministic, plausible, capped suggestions (property cases) | rirpolicy |

## 6. Things the app tracks for you to review

- **Home:** next workout, this week's progress, recovery questions waiting for an answer, weekly cardio load.
- **History:** every finished session, with sets, ratings and cardio.
- **Exercise progress:** each exercise's best estimated strength per session over time.
- **Muscle volume:** sets per muscle per week (direct + 0.5× indirect), compared with the target bands. Under 4 is maintenance or below, 10–20 is the productive range, over 22 gets flagged.
- **Cardio:** sessions, minutes, RPE and load per week.

---

### 6.0 Home drill-downs

Every number on Home opens the data behind it, counted the same way as the tile:
- **Hard sets** = completed lifting sets, not warm-ups and not cardio, grouped by Mon–Sun week.
- **Workouts** = finished workout days, skipped days not counted.
- **Cardio minutes** = cardio sessions plus cardio done inside workouts; load = RPE × minutes.
- **PRs this meso** = the §6.1 rule (a week's best strength estimate beats every earlier one by more than 1%).

Example: Home shows "Sets this week 42" → tap → Quads 12, Back 10, … → tap Quads → Hack Squat 4 sets, best 230×10 → tap → its chart.

### 6.1 Lift status flags (home screen, chart, and in the workout)

**Why this changed in 1.4.0.** In a mesocycle the target RIR drops every week (3 → 2 → 1 → 0). Following the plan exactly means adding about one rep, or a little weight, each week. The strength estimate in §1.7 gives credit for reps left in the tank, so +1 rep at 1 less RIR comes out **flat**. The old rule read that as "Stalled" — it was flagging people for doing exactly what the program asked.

Example from real data (bent-over row, Meso B): 70×9 @3 → 70×10 @2 → 70×11 @1 → 70×12 @0. Estimate = 70 × (1 + 12/30) = 98 every week → old rule: **Stalled**. New rule: performance 91 → 93 → 96 → 98 → **On track**, and vs Meso A week 4 (70×11 @0): **+1 rep at the same weight**.

**How a lift is judged now:**
- **Inside the current meso**, by meso week (not calendar dates): **performance** = weight × (1 + reps/30), with no RIR credit. That rises when you add reps or weight. Each meso week uses its best session. Deload weeks, warm-ups and myo-rep mini-sets are left out.
- **Against the previous meso**: the same meso week, so the same target RIR (Meso B week 4 vs Meso A week 4). This is where real strength gains show. It's shown under the status, e.g. "vs Meso A week 4: +1 rep at the same weight".
- **PRs** still use the RIR-credited estimate (§1.7): a true strength record that beats every earlier one by more than 1%.

Rules, checked in this order:

| Status | Rule | What the app tells you to do |
|---|---|---|
| 🏆 PR | Latest week's strength estimate beats every earlier one by more than 1% | Keep the plan — add a rep or a small weight jump as RIR drops. |
| 📉 Down | The last 2 meso weeks are both more than 3% below your best week earlier in this meso | Usually fatigue. Keep the weight, match last week's reps, rate recovery honestly so the set rules (§5) can trim volume; if it drops again, take the deload early. |
| ⚠️ Stalled | 3+ meso weeks and **no gain two weeks in a row** (each week within 1% of the one before, while the target got harder) | Keep the weight, go for +1 rep on the first set. Still flat? The deload is the fix — then start the next meso a week or two back ("Run it again", §5.6). |
| Dipped | Latest week more than 1% below last week (one week only) | One week isn't a trend. Last week's weight, match its reps. No flag in the workout. |
| On track | Latest week beat last week (any added rep or weight) | Keep going. |
| Held / New | Same as last week, or first week of the meso | Aim for +1 rep. Week 1 shows the comparison to the last meso. |

**Recommended weight range (v1.21.0).** Under each weighted lift's last set the app shows "Range today X–Y". X is one normal step below last week (lighter is fine; reps go up to match, via the same equal-effort estimate as §4.1), and Y is the automatic-increase guardrail (≤ +5 lb / 2.268 kg and ≈ +5% a week, §4.8). Both ends stay inside the weights where the exercise's rep range still works, and today's suggestion is always inside. It is guidance only and changes nothing else: suggestions, reps re-targeting, manual bumps and set counts are unchanged.

**What the app shows (v1.20.6).** The statuses above are unchanged; the words on screen say what to do next, and Home lists wins first: PR → **PR**, On track → **On track**, Held → **Holding**, Dipped → **Off week**, Stalled → **Ready for +1 rep**, Down → **Recover first** (amber, not red). The percentage stays wherever there is one, so nothing is hidden — the app reports dips honestly but frames them as the normal ups and downs of training, with the next step.

**Meso B check (Nov 21, 2026).** Under the old rule 6 lifts read Stalled (bent-over row, overhead triceps extension, lying curl, preacher curl, Pallof press, pec dec) — all of them were +1 rep/week exactly on plan. Under the new rule they're On track, and each is ahead of Meso A's same week (e.g. preacher curl 35×10 vs 35×9, Pallof 25×24 vs 25×23). Leg extension (200×8 → 205×5) and machine lateral raise (105×7 → 105×5) show **Dipped** for week 4.

**Chart page** has two views: **Performance** (default; what you lifted, rises through each meso and resets a little at each easier week 1) and **Strength estimate** (with RIR credit; flat when you hit the plan, steps up meso to meso).

**Where it shows:**
- **Home:** "This meso's lifts", with lifts that need attention listed first, and "PRs this meso". Tap any lift to open its chart.
- **Chart page:** the status and recommendation at the top; a This meso / 3 months / All range; 🏆 PR markers; and a dashed line where the meso started.
- **Workout:** a flag on the lift itself for Stalled, Down or last-time PR. Tap it for the full recommendation and a link to the chart. Today's unfinished session is left out, so the flag is about how the lift went in earlier sessions.

### 6.2 Progress screen: which percentages are shown where (v1.11.2)

A percentage only means something against a recent, comparable starting point. So:
- **This meso** (default view): lifts planned in the current meso; change = latest meso week vs. **week 1 of this meso**, on performance (load × reps, no RIR credit), light weeks excluded. One week logged → no number yet.
- **All time**: every lift, sessions logged and **last done** date. **No percentages**: "first session ever vs. latest" mixes years of history, layoffs and a different measure, so it reads as current progress when it isn't. Lifts not trained in **8 weeks** are greyed (a judgement call: about two mesos).
- **One lift's page**: if the lift isn't in the current meso, the status badge and % change are replaced by "Not in this meso · last done …". The chart and table still show the full history.
- Unchanged: the workout screen (vs. last week / same week last meso), Home's "This meso's lifts", "PRs this meso", and with no active meso, the 8-week trend and 14-day PRs. These already compare against recent data.

## 7. Sources (all retrieved from PubMed)

1. Schoenfeld BJ et al. Dose-response relationship between weekly resistance training volume and increases in muscle mass. *J Sports Sci* 2017. https://doi.org/10.1080/02640414.2016.1210197
2. Pelland JC et al. The Resistance Training Dose Response: Meta-Regressions Exploring the Effects of Weekly Volume and Frequency. *Sports Med* 2026. https://doi.org/10.1007/s40279-025-02344-w
3. Bickel CS et al. Exercise dosing to retain resistance training adaptations in young and older adults. *Med Sci Sports Exerc* 2011. https://doi.org/10.1249/MSS.0b013e318207c15d
4. Robinson ZP et al. Exploring the Dose-Response Relationship Between Estimated Resistance Training Proximity to Failure, Strength Gain, and Muscle Hypertrophy. *Sports Med* 2024. https://doi.org/10.1007/s40279-024-02069-2
5. Refalo MC et al. Similar muscle hypertrophy following eight weeks of resistance training to momentary muscular failure or with repetitions-in-reserve. *J Sports Sci* 2024. https://doi.org/10.1080/02640414.2024.2321021
6. Hermann et al. Without Fail: Muscular Adaptations in Single-Set Resistance Training Performed to Failure or with Repetitions-in-Reserve. *Med Sci Sports Exerc* 2025. https://doi.org/10.1249/MSS.0000000000003728
7. Refalo MC et al. Accuracy of Intraset Repetitions-in-Reserve Predictions During the Bench Press. *J Strength Cond Res* 2024. https://doi.org/10.1519/JSC.0000000000004653
8. Pelland JC et al. Methods for Controlling and Reporting Resistance Training Proximity to Failure. *Sports Med* 2022. https://doi.org/10.1007/s40279-022-01667-2
9. Schoenfeld BJ et al. Strength and Hypertrophy Adaptations Between Low- vs. High-Load Resistance Training. *J Strength Cond Res* 2017. https://doi.org/10.1519/JSC.0000000000002200
10. Schoenfeld BJ et al. How many times per week should a muscle be trained to maximize muscle hypertrophy? *J Sports Sci* 2019. https://doi.org/10.1080/02640414.2018.1555906
11. Schoenfeld BJ et al. Effects of Resistance Training Frequency on Measures of Muscle Hypertrophy. *Sports Med* 2016. https://doi.org/10.1007/s40279-016-0543-8
12. Kassiano W et al. Does Varying Resistance Exercises Promote Superior Muscle Hypertrophy and Strength Gains? *J Strength Cond Res* 2022. https://doi.org/10.1519/JSC.0000000000004258
13. Damas et al. Resistance training-induced changes in integrated myofibrillar protein synthesis are related to hypertrophy only after attenuation of muscle damage. *J Physiol* 2016. https://doi.org/10.1113/JP272472
14. Van Every et al. Load-induced human skeletal muscle hypertrophy: Mechanisms, myths, and misconceptions. *J Sport Health Sci* 2025. https://doi.org/10.1016/j.jshs.2025.101104
15. Hotfiel et al. Advances in Delayed-Onset Muscle Soreness (DOMS): Part I. *Sportverletz Sportschaden* 2018. https://doi.org/10.1055/a-0753-1884
16. Helms ER et al. Methods for Regulating and Monitoring Resistance Training. *J Hum Kinet* 2020. https://doi.org/10.2478/hukin-2020-0011
17. Coleman et al. Gaining more from doing less? The effects of a one-week deload period during supervised resistance training. *PeerJ* 2024. https://doi.org/10.7717/peerj.16777
18. Pancar et al. Effects of deload periods in resistance training on muscle hypertrophy and strength endurance in untrained young men. *Sci Rep* 2026. https://doi.org/10.1038/s41598-026-40612-5
19. De Marco et al. Resistance Training Prescription During Planned Deloading Periods: A Survey of Strength and Conditioning Coaches. *J Strength Cond Res* 2024. https://doi.org/10.1519/JSC.0000000000004932
20. Held S et al. Maximizing Adaptations in Concurrent Training: An Umbrella Review of Meta-analyses. *Sports Med* 2026. https://doi.org/10.1007/s40279-026-02401-y
21. Lundberg TR et al. The Effects of Concurrent Aerobic and Strength Training on Muscle Fiber Hypertrophy. *Sports Med* 2022. https://doi.org/10.1007/s40279-022-01688-x
22. Haddad M et al. Session-RPE Method for Training Load Monitoring: Validity, Ecological Usefulness, and Influencing Factors. *Front Neurosci* 2017. https://doi.org/10.3389/fnins.2017.00612

23. Reed JL, Pipe AL. The talk test: a useful tool for prescribing and monitoring exercise intensity. *Curr Opin Cardiol* 2014. https://doi.org/10.1097/HCO.0000000000000097
24. Foster C et al. The talk test as a marker of exercise training intensity. *J Cardiopulm Rehabil Prev* 2008. https://doi.org/10.1097/01.HCR.0000311504.41775.78
25. Currier BS et al. American College of Sports Medicine Position Stand: Resistance Training Prescription for Muscle Function, Hypertrophy, and Physical Performance in Healthy Adults. *Med Sci Sports Exerc* 2026. https://doi.org/10.1249/MSS.0000000000003897
26. Ralston GW et al. The Effect of Weekly Set Volume on Strength Gain: A Meta-Analysis. *Sports Med* 2017. https://doi.org/10.1007/s40279-017-0762-7
27. Schoenfeld BJ et al. Longer Interset Rest Periods Enhance Muscle Strength and Hypertrophy in Resistance-Trained Men. *J Strength Cond Res* 2016. https://doi.org/10.1519/JSC.0000000000001272
28. Bull FC et al. World Health Organization 2020 guidelines on physical activity and sedentary behaviour. *Br J Sports Med* 2020. https://doi.org/10.1136/bjsports-2020-102955
29. Milanović Z et al. Effectiveness of High-Intensity Interval Training (HIT) and Continuous Endurance Training for VO2max Improvements. *Sports Med* 2015. https://doi.org/10.1007/s40279-015-0365-0
30. Oliver JL et al. The Effects of Strength, Plyometric and Combined Training on Strength, Power and Speed Characteristics in High-Level Male Youth Soccer Players. *Sports Med* 2024. https://doi.org/10.1007/s40279-023-01944-8
31. Zheng T et al. Effects of plyometric training on jump, sprint, and change of direction performance in adolescent soccer players. *PLoS One* 2025. https://doi.org/10.1371/journal.pone.0319548

Sources 25–31 back the in-app **Learn** pages (goal guides for strength, athleticism, maintenance and cardio).
32. Kłobuchowski W et al. Exercise-Based Strategies from Warm-Up to Training: A Systematic Review of Performance Enhancement and Injury Prevention. *Sports (Basel)* 2026. https://doi.org/10.3390/sports14050187
33. Xu K et al. Optimizing Post-activation Performance Enhancement in Athletic Tasks: A Systematic Review with Meta-analysis. *Sports Med* 2025. https://doi.org/10.1007/s40279-024-02170-6
34. Huang Z et al. Autoregulated resistance training for maximal strength enhancement: A systematic review and network meta-analysis. *J Exerc Sci Fit* 2025. https://doi.org/10.1016/j.jesf.2025.07.006
35. Mann JB et al. The effect of autoregulatory progressive resistance exercise vs. linear periodization on strength improvement in college athletes. *J Strength Cond Res* 2010. https://doi.org/10.1519/JSC.0b013e3181def4a6
36. Suchomel TJ et al. Training for Muscular Strength: Methods for Monitoring and Adjusting Training Intensity. *Sports Med* 2021. https://doi.org/10.1007/s40279-021-01488-9
37. American College of Sports Medicine. Position stand: Progression models in resistance training for healthy adults. *Med Sci Sports Exerc* 2009. https://doi.org/10.1249/MSS.0b013e3181915670
38. Gabbett TJ. The training-injury prevention paradox: should athletes be training smarter and harder? *Br J Sports Med* 2016. https://doi.org/10.1136/bjsports-2015-095788


## §4.7 v1.23.1 — adaptive steps, pain first, missing ≠ good, logged RIR (audits 2026-12-19)

**What is evidence and what is a setting.** Research supports progressing by load *or* reps (Plotkin 2022), training near but not necessarily to failure (Robinson 2024; Refalo 2024), individualised progression (ACSM 2009/2026: roughly 2–10 % when target reps are exceeded — conditional, not a weekly mandate) and autoregulation (Helms 2020). The numbers below are **product settings** chosen from the owner's own logs, not proven injury thresholds.

**1. Weight steps scale with the load (LOG-01, owner's choice).**
- One step ≈ **2.5 % of the weight**, rounded down to your gym's increment (at least one increment), never bigger than your usual jump on that lift.
- Automatic raises: **one step a week, two on a "faster" week, never more than +5 %**. There is no flat 5 lb limit any more. *(Superseded by §4.8: since WL-002 an automatic raise is also never more than +5 lb / 2.268 kg, and the faster step needs logged improvement.)*
- If the next available weight is **more than 5 % heavier**, there's no automatic jump: the lift adds reps inside its range, and at the top it holds and says why ("top of the 8–15 range — the next weight (35 lb) is +17%, more than the 5% the app adds in a week, so the weight holds here for safety"). Reps are never pushed past the range. **PRG-07 (owner decision 2026-12-30):** the hold is kept, and its note no longer suggests stepping up by hand (before: "step up by hand when 15 feels easy — about 11 reps there"). Any change to the hold itself (e.g. allowing one bigger step at the top of the range) is a separate proposal.
- Basis: the owner's history — reps held 94–97 % of the time on jumps ≤ 4 %, 27–39 % above it.

| Last week | Next (normal week) | Why |
|---|---|---|
| Leg press 300 × 10 | 307.5 | 2.5 % = 7.5 lb |
| Bench 185 × 8 | 187.5 | 2.5 % = 4.6 → 2.5 lb (gym step) |
| Leg press 400 × 10 | 410 | 2.5 % = 10 lb (was capped at 405) |
| DB curl 40 × 15 (top of 8–15) | 40 × 15, hold | 45 is +12.5 %: by hand |
| Lateral raise 15 × 12 | 15 × 13 | 20 is +33 %: reps instead |

**2. Pain comes first (LOG-02).** Joint pain 2+ on an exercise holds it even when that exercise's workload answer is missing (before, a missing workload made the app ignore the pain).

**3. Missing is not "good" (LOG-03; review R75-01).** Sets are added only when joint pain was **answered 0** (plus the existing good-recovery, manageable-workload and repeated-stall rules). A "faster" week also needs pain answered as none. Missing pain → sets held: "joint pain wasn't recorded — sets held until it is" (rule 14). Any pain at all (1) → sets held: "some joint discomfort — sets held" (rule 15). Pain 2 holds (rule 4) and 3 removes a set (rule 1), as before.

**4. One short session doesn't drop the weight (LOG-06, a lifter's report: hip thrust 90 → 85 after one session).**
- Top set below the rep range once (within 3 reps of the minimum) → **same weight**, aim for the bottom of the range: "only comes down if it happens again".
- Below the range **two sessions running** → a little lighter. The two sessions must be **comparable** (review R75-02a): the same lift in the same day's slot, within one weight increment of today's starting weight, completed, not a deload week, target RIR within 1 of each other, and with an RIR on record. A session that isn't comparable stops the count — 60 × 7 then 90 × 7 is one short session at 90, not two.
- Last week's numbers for today's set come from the set with the **same set number** (review R75-02b). If that set was skipped, the nearest logged set before it is used (then the first set), never a later set.
- A rise in planned reps-in-reserve mid-block → same weight, however big (review R75-02c). "Far below the range" is judged on the reps you **performed**, not on the reps the RIR change predicts: 90 × 8 at 0 RIR followed by a 5-RIR week stays at 90, aiming for the bottom of the range.
- Still lowered at once: deload weeks (on purpose), a weight far below the range (3 reps on an 8–15 lift — a mismatched weight), and week 1 of a new block that asks for 2+ more RIR than the last block ended at (0 → 3).

**5. RIR is the prescribed effort, never a number you correct (LOG-07 / UX-19, owner's rule 2026-12-19).** You correct the **reps performed at the prescribed RIR**, and the set is saved as those reps with the prescribed RIR:
- 90 × 10 recommended at 0 RIR, 12 performed → saved **90 × 12 at 0 RIR**
- 90 × 10 at 2 RIR, 14 performed → **90 × 14 at 2 RIR**
- 90 × 10 at 1 RIR, 8 performed → **90 × 8 at 1 RIR**

The actual reps plus the prescribed RIR are the baseline for the next recommendation. There are no RIR selectors, prompts or extra steps: logging stays one tap ("Log 90 lb × 12 at 0 RIR"). The set-1 "reps left" picker was removed. Sets logged before v1.23.1 have no RIR stored and are never back-filled; the engine reads them at that week's prescribed RIR (§5a).

**5a. A missing RIR is that week's prescription (v1.30.1, owner rule 2026-12-21; replaces LOG-04 / review R75-04).** RIR is the prescribed effort, never a number the lifter sets, so a set saved before v1.23.1 (no RIR stored) was done at its week's target RIR and is read that way: every suggestion, the short-session count (`shortStreak`) and the weight window are the same as for a set that stored the target. The stored set is never changed. Only when there is no stored RIR **and** no target for that week does the weight hold ("Same weight, N reps" / "Same weight — aim for N reps"). When the reps rise only because this week's target is closer to failure, the note says so: "Same weight, 8 reps — today is 1 rep short instead of 3" (owner report 2026-12-21: 3 → 1 reps short gives +2 reps at the same weight).

**5b. Suggested reps stay inside the prescribed range (LOG-01, review R75-05).** On every path except the deload week (which keeps its own plan), the suggested reps are clamped to the exercise's rep range. When the weekly cap stops the weight short of where last time's effort would land in range, you get the top of the range at the capped weight plus a note: 300 × 20 → **307.5 × 15**, "matching last time's effort needs a bigger jump than the automatic 5% — about 340 lb would fit 8–15; go heavier by hand if you want". If an automatic raise would leave the reps under the range, the weight stays where it was. **Pain, an excessive workload and poor recovery come before the minimum** (owner review): only a normal, well-recovered session may jump more than +2 reps to reach the bottom of the range (200 × 7 on 10–20 → 200 × 10). A hold — joint pain 2+, or "Too much" on the exercise or the muscle — keeps the reps you did (200 × 7 → 200 × 7, "reps stay under the 10–20 range until this feels manageable"), and poor recovery (the muscle still beat up, recovery 3) keeps the reps at the same weight. The prescribed RIR stays the effort target; the deload week keeps its own plan. This replaces the v1.11.1 rule "reps never below last week at a heavier weight" where the two conflict. Only the suggestion is clamped: the reps you log are saved as typed (25 on an 8–15 lift is saved as 25).

**6. Sprints and HIIT (SPR-01, APP-02, HYB-01).** A session's drop-off uses **one** metric for every rep (watts, or calories per second, never both; split or watts on an erg); zero or invalid numbers are left out. A rep counts only with its required numbers (distance + time; speed + seconds; seconds + watts …). Sprints logged anywhere count for the Hybrid next-day check and "impact paused" rule; the plan's gates are advice and never block logging what you did. The 10 % stop is a coaching setting.

## §4.8 WL-002–005 — the automatic +5 lb ceiling and the evidence gate (owner decisions 2027-01-02)

**Why.** v1.23.1 scaled each step with the load (§4.7) and dropped the flat 5 lb limit, so automatic raises reached +7.5 lb at 300 lb, +12.5 lb at 500 lb and up to +25 lb on a faster week (16.5 % of automatic lb suggestions in a sweep of main 496709a were over +5 lb). The docs still described a +5 lb limit (WL-028). The owner made +5 lb a requirement (D1–D5, recorded in the Master Roadmap and the LIVE backlog).

**1. The ceiling (D2).** No automatic suggestion raises a weight by more than **5 lb**, or in kilograms the strict equivalent **2.268 kg** (5 × 0.45359237), rounded **down** to whole equipment increments: 1.25 kg plates → +1.25 kg, 2 kg dumbbells → +2 kg. **+2.5 kg (5.51 lb) is never automatic.** An increment bigger than the ceiling (a 2.5 kg or 10 lb custom step) gives no automatic raise: the lift progresses by reps, and at the top of the range it holds and says why ("…is +2.5 kg, more than the 2.27 kg (5 lb) the app adds automatically"). It is the strictest of: one step (§4.7), +5 % a week, +5 lb / 2.268 kg, and the meso's +20 %. It covers every automatic path (the RIR step, a same-RIR weight step, far-above-range re-solves, week 1 of a block, faster weeks) and added load on bodyweight lifts; assisted lifts already moved ≤ 2.5 lb. The 2.5 lb grid never rounds past it (121.5 → 125, not 127.5). **Weights you type yourself are never capped** (#115).

**2. Dumbbells (D1).** A dumbbell lift's number is **per dumbbell**; the weight column reads **"lb each" / "kg each"**. Logged history is unchanged (it was already per dumbbell: the 5 lb / 2 kg dumbbell increment is a pair step).

**3. The faster step needs logged evidence (D3).** "Faster" (Easy + never sore + no joint pain, §4.3) used to double the step on a rating alone. Now it also needs `fastEvidence`: the two latest comparable first working sets of this lift (same slot, completed, not a light week, prescribed RIR within 1) show real improvement — more reps at the same weight, or a heavier weight with at least as many reps — **beyond what the planned change in prescribed RIR alone would give**, the latest reps at least the rep minimum, and (with a third comparable week) no drop the week before. Prescribed RIR is the plan, not proof of effort: it only decides which sets are comparable. Without that evidence an "Easy" week is a normal week — never less than "Pretty good" (the same-RIR extra rep stays available). Under the ceiling a faster week can only mean **+5 instead of +2.5 lb**, and only where a step is 2.5 lb (about 100–199 lb on plates and machines).

**4. Goal exceptions (D4).** No faster step on **Athleticism compound lifts** or **Hybrid leg and core lifts**. Their fixed-RIR weeks progress through the extra rep (§4.3 addRep); whether that is enough without ratings is audited separately (WL-030).

**5. Notes (WL-029).** "automatic increases are about 2.5% (up to 5% on an easy week)" became "automatic increases are at most 5 lb and 5% a week — +x lb here; go heavier by hand if you want" (kg: "at most 2.27 kg (5 lb)"). A note's "N reps at the heavier weight" always names the reps suggested (it could say 5 or 6 above a different suggestion after a cap or the range clamp).

| Last time | This week | Before | Now |
|---|---|---|---|
| Leg press 400×15 @2 | @2, faster + evidence | 410×14 | **405×15** |
| Bench 315×6 @2 (3–6) | @1 | 322.5×5 | **320×6** |
| Squat (axial) 405×6 @2 | @1 | 415×5 | **410×6** |
| Leg press 400×10 @3 | @1 | 410 | **405×12** (reps cover the rest of the effort step) |
| Sled 315×27 @1 | @0 | 322.5×27 | **320×27** |
| kg leg press 180×10 @3 | @1 | 183.75 | **181.25** |
| Machine 150×20 @2, Easy, no evidence | @1 | 155 | **152.5** (with evidence: 155) |
| 100×10 @2 / 200×10 @2 | @1 | 102.5 / 205 | unchanged |

Tests: `test/autocap.test.mjs` (8 million suggestions over every goal's rep ranges, equipment, lb and kg, loads, RIR transitions, ratings, faster evidence, week 1 and meso start; evidence cases; a closed-loop meso per goal showing each week moves weight or reps and every lift ends stronger), and `test/e2e/autocap290.py`.

