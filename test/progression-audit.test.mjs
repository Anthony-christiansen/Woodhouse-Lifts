// Progression audit 2026-12-30 (PRG-01 … PRG-06): what the engine does TODAY in each scenario the audit found.
// These are characterization tests: each section asserts the current behaviour, including the behaviour the owner
// approved changing. The PR that fixes a finding changes that section's expected values, so the diff shows the old
// recommendation next to the new one, and the new expectations fail on the old engine.
// All data is synthetic. Run against another engine: LOGIC=/path/to/logic.js node test/progression-audit.test.mjs
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const L = await import(process.env.LOGIC ? pathToFileURL(process.env.LOGIC).href : '../logic.js');

const ex = (name, equipment, kind, mg, rep_min, rep_max, load_type = 'weighted') => ({ name, equipment, kind, muscle_group: mg, rep_min, rep_max, load_type, tags: [] });
const curl = ex('DB Curl', 'Dumbbell', 'isolation', 'Biceps', 8, 15);
const row = ex('DB Row', 'Dumbbell', 'compound', 'Back', 8, 15);
const pec = ex('Pec Deck', 'Machine', 'isolation', 'Chest', 8, 15);
const M = { workload: 1, joint_pain: 0, soreness: 1, performance: 0 };   // muscle: rated, recovered, pain-free
const good = L.liftSpeed({ workload: 1, joint_pain: 0 }, M), pushed = L.liftSpeed({ workload: 2, joint_pain: 0 }, M);
const ws = s => [s.weight, s.reps];
const sug = (e, prev, from, to, speed, extra = {}) => L.suggestSet({ prev: { ...prev, rir: from }, ex: e, targetRir: to, prevTargetRir: from, unit: 'lb', speed,
  mode: L.progressionMode([{ weight: prev.weight, reps: prev.reps }], e, 'lb'), ...extra });

const results = [];
const section = (name, fn) => { try { fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, e.message]); } };

// What the app computes at Finish for one lift (screens/workout.js, Finish → muscle_feedback.performance) and what the
// recovery answer next session then decides for sets (applyAdjustment → stallRun → setAdjustment).
const finishPerformance = (cur, prev) => L.comparableTrend([cur], [prev], cur.ex);

// A lifter who does EXACTLY the suggested set every week of a 5-week block (RIR 3/2/1/0, then the light week).
function onPlanBlock(e, start, mode) {
  const sched = L.rirSchedule(5), out = [];
  let prev = { ...start, rir: sched[0] };
  const sessions = [{ at: '2026-01-01T10:00:00Z', week: 1, performance: null }];
  for (let w = 2; w <= 4; w++) {
    const s = L.suggestSet({ prev, ex: e, targetRir: sched[w - 1], prevTargetRir: sched[w - 2], unit: 'lb', speed: good, mode });
    const done = { weight: s.weight, reps: s.reps, rir: sched[w - 1] };
    const F = finishPerformance({ ...done, ex: e }, prev);
    sessions.push({ at: `2026-01-${String(w * 7 - 6).padStart(2, '0')}T10:00:00Z`, week: w, performance: F });
    const stalls = L.stallRun(sessions);
    const adj = L.setAdjustment({ R: 1, L: 1, J: 0, P: 2, F, priority: 'grow', stalls });
    out.push({ week: w, did: ws(done), F, stalls, delta: adj.delta });
    prev = done;
  }
  return out;
}

section('PRG-01 (current): following the plan exactly on RIR-drop weeks is scored flat (0) and adds sets from week 3', () => {
  const r = onPlanBlock(row, { weight: 70, reps: 9 }, { mode: 'reps' });
  assert.deepEqual(r.map(x => x.did), [[70, 10], [70, 11], [70, 12]], 'reps-mode lift: the suggestions the lifter followed');
  assert.deepEqual(r.map(x => x.F), [0, 0, 0], 'every on-plan week is saved as performance 0 ("flat")');
  assert.deepEqual(r.map(x => x.delta), [0, 1, 1], 'current: +1 set in weeks 3 and 4 ("performance stalled twice in a row")');
  const m = onPlanBlock(pec, { weight: 100, reps: 10 }, { mode: 'load', step: 2.5 });
  assert.deepEqual(m.map(x => x.did), [[102.5, 10], [105, 10], [107.5, 10]], 'load-mode lift: the suggestions the lifter followed');
  assert.deepEqual(m.map(x => x.delta), [0, 1, 1], 'current: the same false stall on a load-progressed lift');
});

section('PRG-06 (current): two flat sessions of one muscle in the SAME week count as two stalls', () => {
  const sessions = [{ at: '2026-01-05T10:00:00Z', week: 2, performance: 0 }, { at: '2026-01-08T10:00:00Z', week: 2, performance: 0 }];
  assert.equal(L.stallRun(sessions), 2);
  assert.equal(L.setAdjustment({ R: 1, L: 1, J: 0, P: 2, F: 0, priority: 'grow', stalls: 2 }).delta, 1, 'current: +1 set after one week of evidence');
});

section('PRG-05 (fixed): missing or unanswered feedback never earns the optional extra rep; protective answers still act', () => {
  const ex1 = { workload: 1, joint_pain: 0 };
  // was: addRep true and 70×10 @2 → 70×11 in each of these
  assert.equal(L.liftSpeed(ex1, null).addRep, false, 'no muscle row');
  assert.equal(L.liftSpeed(ex1, { workload: 1, joint_pain: 0, soreness: null, performance: 0 }).addRep, false, 'recovery unanswered');
  assert.equal(L.liftSpeed(ex1, { workload: 1, joint_pain: null, soreness: 1, performance: 0 }).addRep, false, 'muscle joint pain unanswered');
  assert.equal(L.liftSpeed({ workload: 1, joint_pain: null }, M).addRep, false, 'exercise joint pain unanswered (unchanged)');
  assert.equal(L.liftSpeed(null, null).addRep, false, 'nothing rated (unchanged)');
  const s03b = sug(curl, { weight: 70, reps: 10 }, 2, 2, L.liftSpeed(ex1, null));
  assert.deepEqual(ws(s03b), [70, 10], 'S03b: 70×10 @2 → 70×10 (was 70×11)');
  assert.match(s03b.note, /recovery wasn’t recorded last time/);
  // the prescribed RIR change still happens: target 2 → 1 still asks for the effort step
  assert.deepEqual(ws(sug(curl, { weight: 70, reps: 10 }, 2, 1, L.liftSpeed(ex1, null))), [70, 11], 'RIR 2 → 1: the effort step is kept');
  // performance down with the recovery question unanswered: the smaller step (was a normal step: 102.5×10)
  const s07j = L.liftSpeed(ex1, { workload: 1, joint_pain: 0, soreness: null, performance: -1 });
  assert.equal(s07j.speed, 'slow');
  assert.deepEqual(ws(sug(pec, { weight: 100, reps: 10 }, 2, 1, s07j)), [100, 11], 'S07j (load mode): reps before weight');
  // answered and favourable: unchanged, the extra rep is offered
  assert.deepEqual(ws(sug(curl, { weight: 70, reps: 10 }, 2, 2, good)), [70, 11]);
  assert.equal(L.liftSpeed(ex1, { ...M, soreness: 0 }).addRep, true, 'recovered and answered: allowed');
});

section('PRG-03 / #99 (current): "Pretty good" can ask for less than "Pushed my limit" on load-progressed lifts', () => {
  const e = s => L.e1rm({ ...s, rir: 1 }, pec);
  const g = sug(pec, { weight: 185, reps: 10 }, 2, 1, good), p = sug(pec, { weight: 185, reps: 10 }, 2, 1, pushed);
  assert.deepEqual([ws(g), ws(p)], [[187.5, 10], [185, 11]], 'pec deck 185×10 @2 → @1');
  assert.ok(e(g) < e(p), 'current: Pretty good is the easier set (by estimated effort)');
  // #99: a two-step drop with the weight capped at one step
  const g2 = sug(pec, { weight: 100, reps: 10 }, 3, 1, good), p2 = sug(pec, { weight: 100, reps: 10 }, 3, 1, pushed);
  assert.deepEqual([ws(g2), ws(p2)], [[102.5, 10], [100, 12]], 'pec deck 100×10 @3 → @1');
  // across a grid of machine loads and drops, inversions exist today
  let inv = 0;
  for (const w of [40, 70, 100, 150, 185, 220]) for (const r of [8, 10, 12]) for (const [a, b] of [[3, 2], [2, 1], [1, 0], [3, 1]]) {
    const x = sug(pec, { weight: w, reps: r }, a, b, good), y = sug(pec, { weight: w, reps: r }, a, b, pushed);
    if (L.e1rm({ ...y, rir: b }, pec) > L.e1rm({ ...x, rir: b }, pec) * 1.005) inv++;
  }
  assert.ok(inv > 0, `current: ${inv} machine cases where Pretty good is easier than Pushed`);
});

section('PRG-04 (current): the weight keeps rising on RIR-drop weeks while the reps fall 12 → 10 → 9 → 8', () => {
  const sched = [3, 2, 1, 0], actual = [12, 10, 9, 8];
  let prev = { weight: 100, reps: 12, rir: 3 }; const trail = [{ week: 1, weight: 100, reps: 12, rir: 3, targetRir: 3, completed: true }], got = [];
  for (let i = 1; i < 4; i++) {
    const s = L.suggestSet({ prev, ex: pec, targetRir: sched[i], prevTargetRir: sched[i - 1], unit: 'lb', speed: good,
      mode: L.progressionMode(trail, pec, 'lb'), declining: L.declining(trail, pec, { inc: 2.5 }), mesoStart: 100 });
    got.push(s.weight);
    prev = { weight: s.weight, reps: actual[i], rir: sched[i] };
    trail.push({ week: i + 1, weight: s.weight, reps: actual[i], rir: sched[i], targetRir: sched[i], completed: true });
  }
  assert.deepEqual(got, [102.5, 105, 107.5], 'current: +2.5 lb every week although the strength estimate fell each week');
});

section('Unchanged behaviour the fixes must keep', () => {
  // actual reps are the baseline; pain and "Too much" hold; the prescribed RIR schedule is untouched
  assert.deepEqual(ws(sug(curl, { weight: 70, reps: 12 }, 2, 2, good)), [70, 13]);
  assert.deepEqual(ws(sug(curl, { weight: 70, reps: 10 }, 2, 1, L.liftSpeed({ workload: 1, joint_pain: 2 }, M))), [70, 10]);
  assert.deepEqual(ws(sug(curl, { weight: 70, reps: 10 }, 2, 1, L.liftSpeed({ workload: 3, joint_pain: 0 }, M))), [70, 10]);
  assert.deepEqual(L.rirSchedule(5), [3, 2, 1, 0, 4]);
  assert.deepEqual(L.rirSchedule(4), [3, 2, 0, 4]);
});

for (const [s, n, m] of results) console.log(`${s}  ${n}${m ? `\n      ${m}` : ''}`);
const failed = results.filter(r => r[0] === 'FAIL').length;
console.log(`\nprogression-audit: ${results.length - failed}/${results.length} sections pass`);
if (failed) process.exit(1);
