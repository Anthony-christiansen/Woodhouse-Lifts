// v1.31.0 — owner's "Approved RIR & Recovery Progression Policy" (2026-12-21). Test IDs follow its §6 matrix (RIR-xx).
// Engine-level only; the stored-plan reconciliation (RIR-10/11) has its own database checks. Synthetic numbers.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as L from '../logic.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

// ---- RIR-01: the schedule, by meso length, goal, effort mode, main/accessory, lower/upper ----
const WANT = { 3: [3, 0, 4], 4: [3, 2, 0, 4], 5: [3, 2, 1, 0, 4], 6: [3, 3, 2, 1, 0, 4], 7: [3, 3, 2, 2, 1, 0, 4], 8: [3, 3, 2, 2, 1, 1, 0, 4] };
for (const [W, seq] of Object.entries(WANT).map(([k, v]) => [Number(k), v])) {
  eq(L.rirSchedule(W), seq, `RIR-01 ${W} weeks`);
  eq(Array.from({ length: W }, (_, i) => L.rirForWeek(i + 1, W).rir), seq, `RIR-01 rirForWeek ${W} weeks`);
  eq(Array.from({ length: W }, (_, i) => L.rirForWeek(i + 1, W).deload), seq.map((_, i) => i === W - 1), `RIR-01 only the last week is light (${W})`);
  ok(seq.filter(x => x === 0).length === 1 && seq[W - 2] === 0, `RIR-01 exactly one 0, right before the light week (${W})`);
  for (let i = 1; i < W - 1; i++) ok(seq[i] <= seq[i - 1], `RIR-01 never rises across hard weeks (${W})`);
  for (const goal of ['hypertrophy', 'strength', 'athletic', 'hybrid', undefined])
    for (const mode of ['standard', 'main1', 'conservative'])
      for (const kind of ['compound', 'isolation'])
        for (const muscle of ['Quads', 'Chest', null]) {
          const all = Array.from({ length: W }, (_, i) => L.effortRir(i + 1, W, goal, kind, mode, muscle));
          ok(all[W - 1].deload && all.slice(0, -1).every(r => !r.deload), `RIR-01 light week last (${goal} ${mode})`);
          const floor = L.EFFORT_MODES[mode].floor[kind];
          for (let i = 0; i < W - 1; i++) {
            const r = all[i].rir;
            ok(Number.isInteger(r) && r >= 0 && r <= 4, 'RIR in 0–4');
            ok(r >= floor, `RIR-01 effort floor kept (${goal} ${mode} ${kind} w${i + 1}: ${r} < ${floor})`);
            ok(r >= seq[i], `RIR-01 never below the schedule (${goal} ${mode} ${kind} w${i + 1})`);
            if (i > 0) ok(r <= all[i - 1].rir, `RIR-01 never rises (${goal} ${mode} ${kind} ${muscle})`);
          }
          if ((goal === 'hypertrophy' || goal == null) && mode === 'standard') eq(all.map(r => r.rir), seq, 'RIR-01 standard hypertrophy = the owner schedule');
          // the intentional exceptions stay: Hybrid legs 3 short, strength ≥1, athletic main lifts 3
          if (goal === 'hybrid' && muscle === 'Quads') ok(all.slice(0, -1).every(r => r.rir >= 3), 'Hybrid legs stay ≥3 short');
          if (goal === 'strength') ok(all.slice(0, -1).every(r => r.rir >= 1), 'Strength never to failure');
          if (goal === 'athletic' && kind === 'compound') ok(all.slice(0, -1).every(r => r.rir === 3), 'Athletic main lifts 3 short');
        }
}

// ---- RIR-02 / RIR-09: recovery never changes the prescribed RIR; it holds weight and reps ----
for (const R of [null, 0, 1, 2, 3]) for (const Lw of [null, 0, 1, 2, 3]) for (const J of [null, 0, 1, 2, 3]) for (const F of [null, -1, 0, 1]) {
  const a = L.setAdjustment({ R, L: Lw, J, P: 1, F, stalls: 3 });
  ok(!('holdRir' in a) && !('target_rir' in a) && !('rir' in a), `RIR-02 setAdjustment carries no RIR change (${R},${Lw},${J},${F})`);
}
const wsrc = readFileSync(new URL('../screens/workout.js', import.meta.url), 'utf8');
ok(!/patch\.target_rir|holdRir|RIR held/.test(wsrc), 'RIR-02 the feedback write sends no target_rir and the toast never says "RIR held"');
const m815 = { name: 'Leg Press', load_type: 'weighted', equipment: 'Machine', rep_min: 8, rep_max: 15, muscle_group: 'Quads' };
const recov = [
  ['severe joint pain (exercise)', { joint_pain: 3, workload: 1 }, null],
  ['joint pain (muscle)', null, { joint_pain: 2, workload: 1, soreness: 1 }],
  ['still beat up', null, { soreness: 3, workload: 1, joint_pain: 0 }],
  ['performance down + poor recovery', null, { soreness: 2, performance: -1, workload: 1, joint_pain: 0 }],
  ['workload too much (exercise)', { workload: 3, joint_pain: 0 }, null],
  ['workload too much (muscle)', null, { workload: 3, joint_pain: 0, soreness: 1 }],
];
for (const [name, exFb, mFb] of recov) {
  const speed = L.liftSpeed(exFb, mFb);
  eq(speed.speed, 'hold', `RIR-09 ${name} → a weight/reps hold`);
  for (const [pt, t] of [[3, 2], [2, 1], [1, 0], [3, 3]]) for (const reps of [8, 10, 12, 15]) {
    const s = L.suggestSet({ prev: { weight: 100, reps, rir: pt }, ex: m815, targetRir: t, prevTargetRir: pt, unit: 'lb', speed });
    eq([s.weight, s.reps], [100, reps], `RIR-09 ${name}: ${pt}→${t} short, 100×${reps} → same weight and reps (got ${s.weight}×${s.reps})`);
    ok(/Holding/.test(s.note || ''), 'says it is holding: ' + s.note);
  }
}

// ---- RIR-03 / RIR-04: actual reps are the baseline at the prescribed RIR (never re-read as another RIR) ----
{
  const ex = { name: 'Machine Row', load_type: 'weighted', equipment: 'Machine', rep_min: 8, rep_max: 15 };
  // suggested 90 × 10 @ 2, did 12 → next @ 1: 13 at 90 (12 + one rep for the step), not a re-read "12 = 4 RIR"
  const s4 = L.suggestSet({ prev: { weight: 90, reps: 12, rir: 2 }, ex, targetRir: 1, prevTargetRir: 2, unit: 'lb' });
  eq([s4.weight, s4.reps], [90, 13], 'RIR-04 90×12 @2 → @1: 90 × 13');
  eq(s4.note, 'Same weight, 13 reps — today is 1 rep short instead of 2');
  const did10 = L.suggestSet({ prev: { weight: 90, reps: 10, rir: 2 }, ex, targetRir: 1, prevTargetRir: 2, unit: 'lb' });
  ok(s4.reps > did10.reps, 'RIR-04 two extra reps carry forward (12 → 13 vs 10 → 11)');
  // 90 × 12 @ 0, next exposure also @ 0 (e.g. a second session the same week): same weight, 12 — the bar is your 12
  const s3 = L.suggestSet({ prev: { weight: 90, reps: 12, rir: 0 }, ex, targetRir: 0, prevTargetRir: 0, unit: 'lb' });
  eq([s3.weight, s3.reps], [90, 12], 'RIR-03 90×12 @0 → @0: match the 12 you did');
  // at the top of the range the actual reps move the weight (≤ +5 %), and the reps fit the new weight
  const top = L.suggestSet({ prev: { weight: 90, reps: 15, rir: 2 }, ex, targetRir: 1, prevTargetRir: 2, unit: 'lb' });
  ok(top.weight > 90 && top.weight <= 94.5 && top.reps >= 8 && top.reps <= 15, `RIR-04 top of range → small raise, reps in range (${top.weight}×${top.reps})`);
  // two extra reps never make next week's jump bigger than the automatic limit
  for (const reps of [10, 11, 12, 13, 14, 15, 16, 17]) for (const [pt, t] of [[3, 2], [2, 1], [1, 0], [2, 2]]) for (const mode of [null, { mode: 'load', step: 2.5 }, { mode: 'reps', step: 2.5 }]) {
    const s = L.suggestSet({ prev: { weight: 90, reps, rir: pt }, ex, targetRir: t, prevTargetRir: pt, unit: 'lb', mode });
    ok(s.weight <= 90 * 1.05 + 1e-9, `RIR-04 ≤ +5 % (${reps} reps ${pt}→${t} ${mode?.mode}: ${s.weight})`);
    ok(s.reps <= reps + 2 || s.weight < 90, 'reps never jump more than +2');
  }
}

// ---- RIR-05: sets 1/2/3 matched by set_index with their own actual reps; editing one leaves the others ----
{
  const lp = { name: 'Leg Press', load_type: 'weighted', equipment: 'Machine', rep_min: 8, rep_max: 20 };
  const sets = [{ set_index: 1, weight: 150, reps: 7, rir: 3 }, { set_index: 2, weight: 150, reps: 6, rir: 3 }, { set_index: 3, weight: 150, reps: 6, rir: 3 }];
  const sug = ss => [1, 2, 3].map(i => L.suggestSet({ prev: L.prevSetFor(ss.map(z => ({ ...z, completed_at: 'x' })), i), ex: lp, targetRir: 2, prevTargetRir: 3, unit: 'lb' }).reps);
  eq(sug(sets), [8, 8, 8], 'RIR-05 7/6/6 @3 → @2: each set +1, floor of the 8–20 range');
  const edited = sets.map(z => (z.set_index === 2 ? { ...z, reps: 7 } : z));
  const a = sug(sets), b = sug(edited);
  eq([a[0], a[2]], [b[0], b[2]], 'RIR-05 editing set 2 changes no other set');
}

// ---- RIR-06: repeated targets (6–8 week mesos) never invent extra reps or load ----
{
  const ex = { name: 'Curl', load_type: 'weighted', equipment: 'Dumbbell', rep_min: 8, rep_max: 15 };
  for (const t of [3, 2, 1]) for (const reps of [8, 10, 12, 14]) {
    const s = L.suggestSet({ prev: { weight: 30, reps, rir: t }, ex, targetRir: t, prevTargetRir: t, unit: 'lb' });
    eq([s.weight, s.reps], [30, reps], `RIR-06 ${t}→${t} short: 30×${reps} stays (got ${s.weight}×${s.reps})`);
  }
}

// ---- RIR-12: the note never asks for an RIR and never contradicts the numbers ----
// ---- RIR-15: plausible, deterministic, capped ----
{
  const exs = [
    { load_type: 'weighted', equipment: 'Machine', rep_min: 8, rep_max: 15 },
    { load_type: 'weighted', equipment: 'Barbell', rep_min: 5, rep_max: 10 },
    { load_type: 'weighted', equipment: 'Dumbbell', rep_min: 10, rep_max: 20 },
    { load_type: 'weighted', equipment: 'Cable', rep_min: 6, rep_max: 20 },
  ];
  const speeds = [null, { speed: 'slow', why: 'x' }, { speed: 'fast', why: 'x' }, { speed: 'hold', why: 'x' }];
  let c = 0;
  for (const ex of exs) for (const w0 of [5, 25, 47.5, 90, 121, 150, 225]) for (const reps of [4, 6, 8, 10, 12, 15, 18, 22]) for (const [pt, t] of [[3, 3], [3, 2], [2, 1], [1, 0], [3, 0], [0, 4]]) for (const speed of speeds) for (const rir of [pt, null]) {
    const args = { prev: { weight: w0, reps, rir }, ex, targetRir: t, prevTargetRir: pt, unit: 'lb', speed, deload: t === 4 };
    const s = L.suggestSet(args), s2 = L.suggestSet(args);
    eq(s, s2, 'RIR-15 deterministic');
    ok(Number.isFinite(s.weight) && s.weight >= 0 && Number.isInteger(s.reps) && s.reps >= 1, `RIR-15 plausible (${JSON.stringify(s)})`);
    if (!args.deload) ok(s.weight <= Math.max(w0 * 1.05, w0) + 1e-9, `RIR-15 ≤ +5 % (${w0}→${s.weight})`);
    if (!args.deload && s.weight !== w0 && w0 >= 2.5) ok(Math.abs(s.weight / 2.5 - Math.round(s.weight / 2.5)) < 1e-9, `RIR-07 a changed lb weight is on the 2.5 lb grid (${s.weight})`);
    const note = s.note || '';
    ok(!/recorded|reps-left|rate (your )?RIR|how many reps (you had )?left/i.test(note), 'RIR-12 never asks for an RIR: ' + note);
    if (/^Same weight/.test(note)) ok(s.weight === w0 || /next/.test(note), `RIR-12 "Same weight" means the same weight (${w0}→${s.weight}: ${note})`);
    const m = note.match(/^Same weight, (\d+) reps/); if (m) ok(Number(m[1]) === s.reps, `RIR-12 the note's reps match (${note} vs ${s.reps})`);
    const t2 = note.match(/today is (\d+) reps? short instead of (\d+)/); if (t2) ok(Number(t2[1]) === t && Number(t2[2]) === pt, 'RIR-12 the note names the real targets');
    c++;
  }
  ok(c === 4 * 7 * 8 * 6 * 4 * 2, 'case count');
}

// ---- RIR-14: the overview shows the SAVED targets, the same numbers the workout screen uses ----
{
  // an existing 4-week meso created before 1.31.0 keeps its stored targets (old 3,1,0,4); the overview must agree
  const old = [3, 1, 0, 4], rows = [];
  for (let w = 1; w <= 4; w++) for (const kind of ['compound', 'compound', 'isolation']) rows.push({ week: w, target_rir: old[w - 1], kind });
  rows.push({ week: 2, target_rir: 9, kind: 'cardio', load_type: 'cardio' });
  for (let w = 1; w <= 4; w++) { const r = L.weekRirFromTargets(rows, w, 4, 'hypertrophy');
    ok(r.rir === old[w - 1] && r.stored, `old meso week ${w}: overview ${r.rir} = saved ${old[w - 1]}`); ok(r.deload === (w === 4), `week ${w} deload flag`); }
  ok(L.targetRir(2, 4, 'hypertrophy', 'compound').rir === 2, 'the 1.31 schedule alone would say 2 for week 2 (the conflict this prevents)');
  // effort mode floors (conservative) and goals live in the saved targets too
  const cons = [{ week: 3, target_rir: 2, kind: 'compound' }, { week: 3, target_rir: 1, kind: 'isolation' }];
  ok(L.weekRirFromTargets(cons, 3, 5, 'hypertrophy').rir === 2, 'main lift wins over accessory');
  ok(L.weekRirFromTargets([{ week: 1, target_rir: 1, kind: 'isolation' }], 1, 5, 'hypertrophy').rir === 1, 'accessory only: accessory target');
  ok(L.weekRirFromTargets([{ week: 2, target_rir: 2, kind: 'compound' }, { week: 2, target_rir: 3, kind: 'compound' }], 2, 5, 'hypertrophy').rir === 3, 'tie: the more conservative value');
  ok(L.weekRirFromTargets([{ week: 2, target_rir: null, kind: 'compound' }], 2, 5, 'hypertrophy').stored === false, 'no saved target: schedule fallback');
  // Hybrid weeks: main lifts saved at different targets (legs 3, upper body 2) -> the overview carries the saved range
  const hyb = L.weekRirFromTargets([{ week: 2, target_rir: 3, kind: 'compound' }, { week: 2, target_rir: 2, kind: 'compound' }, { week: 2, target_rir: 2, kind: 'compound' }, { week: 2, target_rir: 0, kind: 'isolation' }], 2, 5, 'hybrid');
  ok(hyb.lo === 2 && hyb.hi === 3 && hyb.stored, 'hybrid week: saved main-lift range 2–3 (accessories do not widen it) ' + JSON.stringify(hyb));
  const one = L.weekRirFromTargets(rows, 2, 4, 'hypertrophy'); ok(one.lo === one.hi && one.lo === one.rir, 'one saved value: lo = hi = rir');
  const none = L.weekRirFromTargets([], 2, 5, 'hypertrophy'); ok(none.lo === none.rir && none.hi === none.rir && !none.stored, 'fallback: lo = hi = schedule');
  // an exercise added mid-plan takes the saved target of its kind (never a second number for one kind in a day)
  const day = [{ target_rir: 1, kind: 'compound' }, { target_rir: 1, kind: 'compound' }, { target_rir: 3, kind: 'compound' }, { target_rir: 0, kind: 'isolation' },
    { target_rir: 2, kind: 'isolation', load_type: 'cardio' }, { target_rir: 4, muscle_group: 'Cardio', kind: 'isolation' }];
  ok(L.savedRirFor(day, 'compound') === 1 && L.savedRirFor(day, 'isolation') === 0, 'added lift: most common saved target of its kind; cardio ignored');
  ok(L.savedRirFor([{ target_rir: 2, kind: 'compound' }, { target_rir: 3, kind: 'compound' }], 'compound') === 3, 'added lift: tie -> the higher');
  ok(L.savedRirFor([{ target_rir: 2, kind: 'compound' }], 'isolation') === null && L.savedRirFor([], 'compound') === null, 'none of that kind saved -> null (schedule fallback)');
  // a meso built by 1.31.0 shows exactly the schedule (fresh mesos are already consistent)
  for (const W of [3, 4, 5, 6, 7, 8]) for (let w = 1; w <= W; w++) {
    const rws = [{ week: w, target_rir: L.targetRir(w, W, 'hypertrophy', 'compound').rir, kind: 'compound' }];
    ok(L.weekRirFromTargets(rws, w, W, 'hypertrophy').rir === L.targetRir(w, W, 'hypertrophy', 'compound').rir, `fresh ${W}wk week ${w}`);
  }
}

console.log(`RIR POLICY TESTS PASSED (RIR-01/02/03/04/05/06/07/09/12/14/15: ${n} checks)`);
