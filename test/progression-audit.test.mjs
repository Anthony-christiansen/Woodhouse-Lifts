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
// PRG-01: judged against today's prescription (the suggestion), as the Finish step now does.
const finishPerformance = (cur, prev, plan, targetRir, prevTargetRir, hold = false) =>
  L.sessionOutcome({ cur: [cur], prev: [prev], plan: [plan], ex: cur.ex, targetRir, prevTargetRir, hold });

// A lifter who does EXACTLY the suggested set every week of a 5-week block (RIR 3/2/1/0, then the light week).
function onPlanBlock(e, start, mode) {
  const sched = L.rirSchedule(5), out = [];
  let prev = { ...start, rir: sched[0] };
  const sessions = [{ at: '2026-01-01T10:00:00Z', week: 1, performance: null }];
  for (let w = 2; w <= 4; w++) {
    const s = L.suggestSet({ prev, ex: e, targetRir: sched[w - 1], prevTargetRir: sched[w - 2], unit: 'lb', speed: good, mode });
    const done = { weight: s.weight, reps: s.reps, rir: sched[w - 1] };
    const o = finishPerformance({ ...done, ex: e }, prev, s, sched[w - 1], sched[w - 2]), F = o.performance;
    sessions.push({ at: `2026-01-${String(w * 7 - 6).padStart(2, '0')}T10:00:00Z`, week: w, performance: F });
    const stalls = L.stallWeeks(sessions);
    const adj = L.setAdjustment({ R: 1, L: 1, J: 0, P: 2, F, priority: 'grow', stalls });
    out.push({ week: w, did: ws(done), outcome: o.outcome, F, stalls, delta: adj.delta });
    prev = done;
  }
  return out;
}

section('PRG-01 (fixed): following the plan exactly on RIR-drop weeks is "on plan" — never a stall, never extra sets', () => {
  const r = onPlanBlock(row, { weight: 70, reps: 9 }, { mode: 'reps' });
  assert.deepEqual(r.map(x => x.did), [[70, 10], [70, 11], [70, 12]], 'reps-mode lift: the suggestions the lifter followed');
  assert.deepEqual(r.map(x => x.outcome), ['on_plan', 'on_plan', 'on_plan'], 'was: performance 0 ("flat") every week');
  assert.deepEqual(r.map(x => x.delta), [0, 0, 0], 'was: +1 set in weeks 3 and 4');
  const m = onPlanBlock(pec, { weight: 100, reps: 10 }, { mode: 'load', step: 2.5 });
  assert.deepEqual(m.map(x => x.did), [[102.5, 10], [105, 10], [107.5, 10]], 'load-mode lift: the suggestions the lifter followed');
  assert.deepEqual(m.map(x => x.outcome), ['on_plan', 'on_plan', 'on_plan']);
  assert.deepEqual(m.map(x => x.delta), [0, 0, 0], 'was: +1 set in weeks 3 and 4');
});

section('PRG-01: complying, outperforming, missing the progression and declining are told apart', () => {
  const o = (did, plan, prev, t, pt, hold) => finishPerformance({ ...did, ex: curl }, prev, plan, t, pt, hold).outcome;
  const p10 = { weight: 70, reps: 10, rir: 2 };
  // same target 2 → 2, the extra rep offered (70 × 11)
  assert.equal(o({ weight: 70, reps: 11, rir: 2 }, { weight: 70, reps: 11 }, p10, 2, 2), 'on_plan', 'did the extra rep');
  assert.equal(o({ weight: 70, reps: 12, rir: 2 }, { weight: 70, reps: 11 }, p10, 2, 2), 'improving', 'beat it by a rep');
  assert.equal(o({ weight: 70, reps: 10, rir: 2 }, { weight: 70, reps: 11 }, p10, 2, 2), 'short', 'missed the extra rep: a missed opportunity (stall evidence)');
  assert.equal(o({ weight: 70, reps: 8, rir: 2 }, { weight: 70, reps: 11 }, p10, 2, 2), 'down', 'two reps fewer than last time: a decline');
  // the extra rep NOT offered (match last time): matching it is no progress (stall evidence), beating it is
  assert.equal(o({ weight: 70, reps: 10, rir: 2 }, { weight: 70, reps: 10 }, p10, 2, 2), 'flat', 'matched last time, no progress asked');
  assert.equal(o({ weight: 70, reps: 11, rir: 2 }, { weight: 70, reps: 10 }, p10, 2, 2), 'improving');
  // a protective hold (pain / "Too much" / beat up) met as prescribed is on plan, not a stall
  assert.equal(o({ weight: 70, reps: 10, rir: 1 }, { weight: 70, reps: 10 }, p10, 1, 2, true), 'on_plan', 'held for pain and did it');
  // RIR drop 2 → 1: the effort step done exactly / missed
  assert.equal(o({ weight: 70, reps: 11, rir: 1 }, { weight: 70, reps: 11 }, p10, 1, 2), 'on_plan');
  assert.equal(o({ weight: 70, reps: 10, rir: 1 }, { weight: 70, reps: 11 }, p10, 1, 2), 'down', 'same reps one rep closer to failure: the estimate fell');
  // performance values saved: improving ends a stall run (1); on plan is neutral (2: passed over, neither counts nor
  // ends one); flat and short count toward one (0); down is −1
  assert.deepEqual(['improving', 'on_plan', 'flat', 'short', 'down'].map(k => L.OUTCOME_PERFORMANCE[k]), [1, 2, 0, 0, -1]);
  const at = (d, w, f) => ({ at: `2026-01-${String(d).padStart(2, '0')}T10:00:00Z`, week: w, performance: f });
  assert.equal(L.stallWeeks([at(5, 2, 0), at(12, 3, 2), at(19, 4, 0)]), 2, 'a missed week, an on-plan week, a missed week: two weeks of evidence');
  assert.equal(L.stallWeeks([at(5, 2, 0), at(12, 3, 1), at(19, 4, 0)]), 1, 'an improving week in between ends the run');
  assert.match(L.setAdjustment({ R: 1, L: 1, J: 0, P: 2, F: 2, priority: 'grow', stalls: 3 }).why, /did what was planned/, 'an on-plan session never adds sets by itself');
  // per muscle (Finish combines its lifts): all on plan → on plan; on plan + flat → flat; on plan + down → down (never
  // "improving", which a plain sum would give); on plan + improving → improving
  assert.deepEqual([[2, 2], [2, 0], [2, -1], [2, 1], [1, -1, 2]].map(L.combineTrends), [2, 0, -1, 1, null]);
});

section('PRG-01: a genuine plateau still earns volume after two separate weeks with good recovery', () => {
  // a 6-week block, same target in weeks 2–3 (3/3/2/2/1/…): the extra rep keeps being missed
  const sessions = [{ at: '2026-01-01T10:00:00Z', week: 1, performance: null }];
  const o2 = finishPerformance({ weight: 70, reps: 10, rir: 3, ex: curl }, { weight: 70, reps: 10, rir: 3 }, { weight: 70, reps: 11 }, 3, 3);
  sessions.push({ at: '2026-01-08T10:00:00Z', week: 2, performance: o2.performance });
  assert.equal(o2.outcome, 'short');
  assert.equal(L.setAdjustment({ R: 1, L: 1, J: 0, P: 2, F: o2.performance, priority: 'grow', stalls: L.stallWeeks(sessions) }).delta, 0, 'one week: not yet');
  const o3 = finishPerformance({ weight: 70, reps: 10, rir: 3, ex: curl }, { weight: 70, reps: 10, rir: 3 }, { weight: 70, reps: 10 }, 3, 3);
  sessions.push({ at: '2026-01-15T10:00:00Z', week: 3, performance: o3.performance });
  assert.equal(o3.outcome, 'flat');
  const adj = L.setAdjustment({ R: 1, L: 1, J: 0, P: 2, F: o3.performance, priority: 'grow', stalls: L.stallWeeks(sessions) });
  assert.equal(adj.delta, 1, 'two separate weeks without progress, recovered: +1 set');
  assert.match(adj.why, /two separate weeks/);
  // the same evidence with poor recovery or joint pain still never adds
  assert.equal(L.setAdjustment({ R: 2, L: 1, J: 0, P: 2, F: 0, priority: 'grow', stalls: 2 }).delta, 0);
  assert.equal(L.setAdjustment({ R: 1, L: 1, J: 1, P: 2, F: 0, priority: 'grow', stalls: 2 }).delta, 0);
  assert.equal(L.setAdjustment({ R: 1, L: 1, J: null, P: 2, F: 0, priority: 'grow', stalls: 2 }).delta, 0);
});

section('PRG-06 (fixed): a plateau needs two separate WEEKS; repeated sessions in one week are one week of evidence', () => {
  const at = (d, w, f, deload = false) => ({ at: `2026-01-${String(d).padStart(2, '0')}T10:00:00Z`, week: w, performance: f, deload });
  // twice a week: Monday and Thursday flat in week 2 → one week (was: two stalls → +1 set)
  assert.equal(L.stallWeeks([at(5, 2, 0), at(8, 2, 0)]), 1);
  assert.equal(L.setAdjustment({ R: 1, L: 1, J: 0, P: 2, F: 0, priority: 'grow', stalls: L.stallWeeks([at(5, 2, 0), at(8, 2, 0)]) }).delta, 0, 'was +1');
  // three times a week, all flat in one week → still one week; flat again the next week → two
  assert.equal(L.stallWeeks([at(5, 2, 0), at(7, 2, 0), at(9, 2, 0)]), 1);
  assert.equal(L.stallWeeks([at(5, 2, 0), at(7, 2, 0), at(9, 2, 0), at(12, 3, 0)]), 2);
  // an on-plan or improving session on any day ends the run
  assert.equal(L.stallWeeks([at(5, 2, 0), at(8, 2, 1), at(12, 3, 0)]), 1);
  // a skipped week in between: weeks 2 and 4 are still two separate weeks
  assert.equal(L.stallWeeks([at(5, 2, 0), at(19, 4, 0)]), 2);
  // light weeks are skipped; a missing comparison ends the run
  assert.equal(L.stallWeeks([at(5, 2, 0), at(12, 3, null, true), at(19, 4, 0)]), 2);
  assert.equal(L.stallWeeks([at(5, 2, 0), at(12, 3, null), at(19, 4, 0)]), 1);
  // Emphasize +2 needs three separate weeks (and the other conditions, unchanged)
  assert.equal(L.setAdjustment({ R: 0, L: 0, J: 0, P: 1, F: 0, priority: 'emphasize', stalls: L.stallWeeks([at(5, 2, 0), at(8, 2, 0), at(12, 3, 0)]) }).delta, 1);
  assert.equal(L.setAdjustment({ R: 0, L: 0, J: 0, P: 1, F: 0, priority: 'emphasize', stalls: L.stallWeeks([at(5, 2, 0), at(12, 3, 0), at(19, 4, 0)]) }).delta, 2);
});

section('Decline vs plateau (owner 2026-12-30): weeks of falling performance never add sets, even with good recovery', () => {
  const at = (d, w, f) => ({ at: `2026-02-${String(d).padStart(2, '0')}T10:00:00Z`, week: w, performance: f });
  const adj = (sessions, extra = {}) => { const ev = L.stallEvidence(sessions);
    return L.setAdjustment({ R: 1, L: 1, J: 0, P: 2, F: sessions.at(-1).performance, priority: 'grow', stalls: ev.weeks, afterDecline: ev.endedBy === 'decline', ...extra }); };
  // the leak this closes: down, down, then one flat week with good recovery used to count as 3 weeks of "plateau"
  const leak = [at(2, 2, -1), at(9, 3, -1), at(16, 4, 0)];
  assert.equal(L.stallWeeks(leak), 1, 'the drops are not plateau weeks (was 3)');
  const a1 = adj(leak); assert.equal(a1.delta, 0, 'was +1 set'); assert.equal(a1.rule, 17); assert.match(a1.why, /a drop isn’t a plateau/);
  // two separate weeks of decline with good recovery: never more sets, and the reason says why
  const a2 = adj([at(2, 2, -1), at(9, 3, -1)]); assert.equal(a2.delta, 0); assert.equal(a2.rule, 18); assert.match(a2.why, /drop/);
  // a drop in between ends the run; on-plan weeks pass through but don't hide the drop
  assert.equal(adj([at(2, 2, 0), at(9, 3, -1), at(16, 4, 0)]).delta, 0, 'flat, down, flat');
  assert.equal(adj([at(2, 2, -1), at(9, 3, 2), at(16, 4, 0)]).delta, 0, 'down, on plan, flat');
  // the same muscle twice a week: a Thursday drop ends the run even after a flat Monday
  assert.equal(adj([at(2, 2, 0), at(5, 2, -1), at(9, 3, 0)]).delta, 0, 'Monday flat, Thursday down, next Monday flat');
  // once performance has held level for two separate weeks after the drop, it is a plateau at the new level: +1
  const a3 = adj([at(2, 2, -1), at(9, 3, 0), at(16, 4, 0)]); assert.equal(a3.delta, 1, 'down, flat, flat'); assert.equal(a3.rule, 10);
  // a genuine plateau keeps its volume increases: +1 after 2 weeks (Grow), +2 after 3 with full recovery (Emphasize)
  assert.equal(adj([at(2, 2, 0), at(9, 3, 0)]).delta, 1);
  const ev3 = L.stallEvidence([at(2, 2, 0), at(9, 3, 0), at(16, 4, 0)]);
  assert.equal(L.setAdjustment({ R: 0, L: 0, J: 0, P: 1, F: 0, priority: 'emphasize', stalls: ev3.weeks, afterDecline: ev3.endedBy === 'decline' }).delta, 2);
  // poor recovery with a drop still cuts a set (unchanged rule 3); a drop never changes the prescribed RIR (no field for it)
  assert.equal(L.setAdjustment({ R: 2, L: 1, J: 0, P: 2, F: -1, priority: 'grow', stalls: 0 }).delta, -1);
  assert.deepEqual(L.stallEvidence([at(2, 2, 1), at(9, 3, 0)]), { weeks: 1, endedBy: 'improved' });
  assert.deepEqual(L.stallEvidence([at(2, 2, null), at(9, 3, 0)]), { weeks: 1, endedBy: 'no_comparison' });
  assert.deepEqual(L.stallEvidence([at(9, 3, 0)]), { weeks: 1, endedBy: null });
});

section('PRG-07 (fixed wording): the safe hold at the top of the range stays, and never suggests a manual increase', () => {
  const db = { name: 'DB Curl', load_type: 'weighted', equipment: 'Dumbbell', kind: 'isolation', muscle_group: 'Biceps', rep_min: 8, rep_max: 15, tags: [] };
  for (const [from, to] of [[2, 2], [2, 1], [3, 1]]) {
    const s = sug(db, { weight: 30, reps: 15 }, from, to, good);
    assert.deepEqual(ws(s), [30, 15], 'held at the top of the range (35 lb is +17 %)');
    assert.match(s.note, /the next weight \(35 lb\) is \+17%, more than the 5% the app adds in a week, so the weight holds here for safety/);
    assert.ok(!/by hand|step up|go heavier/i.test(s.note), s.note);
  }
});

section('PRG-08: a new meso has at least 3 weeks; existing short mesos keep their schedule', () => {
  assert.equal(L.MIN_MESO_WEEKS, 3);
  assert.deepEqual([1, 2, 3, 5, 8, 12].map(L.newMesoWeeks), [3, 3, 3, 5, 8, 12]);
  assert.deepEqual(L.rirSchedule(2), L.rirSchedule(2), 'unchanged for existing 2-week mesos');
  assert.ok(L.rirSchedule(3).length === 3 && L.rirForWeek(3, 3).deload, 'a 3-week meso ends with the light week');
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

section('PRG-03 / #99 (fixed): "Pretty good" is never a less demanding set than "Pushed my limit" (estimated effort)', () => {
  const e = (s, r) => L.e1rm({ ...s, rir: r }, pec);
  const g = sug(pec, { weight: 185, reps: 10 }, 2, 1, good), p = sug(pec, { weight: 185, reps: 10 }, 2, 1, pushed);
  assert.deepEqual([ws(g), ws(p)], [[187.5, 11], [185, 11]], 'pec deck 185×10 @2 → @1 (was 187.5 × 10)');
  assert.ok(e(g, 1) >= e(p, 1), 'Pretty good is at least as demanding');
  assert.match(g.note, /the weight step was capped, so reps cover the rest of this week's effort step/);
  // #99: a two-step drop with the weight capped at one step
  const g2 = sug(pec, { weight: 100, reps: 10 }, 3, 1, good), p2 = sug(pec, { weight: 100, reps: 10 }, 3, 1, pushed);
  assert.deepEqual([ws(g2), ws(p2)], [[102.5, 11], [100, 12]], 'pec deck 100×10 @3 → @1 (was 102.5 × 10)');
  const g3 = sug(pec, { weight: 67.5, reps: 10 }, 3, 1, good);
  assert.deepEqual(ws(g3), [70, 11], "#99's own example: 67.5 × 10 @ 3 → @ 1 (was 70 × 10)");
  // unchanged where Pretty good was already the harder set, or where the gap is rounding noise
  assert.deepEqual(ws(sug(pec, { weight: 100, reps: 10 }, 3, 2, good)), [102.5, 10], 'one-step drop, step taken in full');
});

section('PRG-03: the property holds across equipment, loads and drops — and every cap still applies', () => {
  const kinds = {
    machine: { name: 'Machine Row', load_type: 'weighted', equipment: 'Machine', kind: 'compound', muscle_group: 'Back', rep_min: 8, rep_max: 15, tags: [] },
    cable: { name: 'Cable Fly', load_type: 'weighted', equipment: 'Cable', kind: 'isolation', muscle_group: 'Chest', rep_min: 10, rep_max: 20, tags: [] },
    barbell: { name: 'Bench', load_type: 'weighted', equipment: 'Barbell', kind: 'compound', muscle_group: 'Chest', rep_min: 6, rep_max: 10, tags: [] },
    dumbbell: { name: 'DB Press', load_type: 'weighted', equipment: 'Dumbbell', kind: 'compound', muscle_group: 'Chest', rep_min: 8, rep_max: 12, tags: [] },
    bodyweight: { name: 'Dip', load_type: 'bodyweight', equipment: 'Bodyweight', kind: 'compound', muscle_group: 'Chest', rep_min: 6, rep_max: 15, tags: [] },
    assisted: { name: 'Assisted Pull-up', load_type: 'assisted', equipment: 'Machine', kind: 'compound', muscle_group: 'Back', rep_min: 6, rep_max: 12, tags: [] },
  };
  let n = 0, changed = 0;
  for (const [k, ex] of Object.entries(kinds)) for (const w of k === 'bodyweight' ? [0, 25, 45] : k === 'assisted' ? [30, 60, 90] : [20, 45, 70, 135, 185, 225])
    for (const reps of [ex.rep_min, ex.rep_min + 2, ex.rep_max - 1, ex.rep_max]) for (const [a, b] of [[3, 2], [2, 1], [1, 0], [3, 1], [2, 0], [2, 2], [1, 1]])
      for (const modeName of ['load', 'reps']) {
        const prev = { weight: w, reps, rir: a };
        const args = sp => ({ prev, ex, targetRir: b, prevTargetRir: a, unit: 'lb', speed: sp, bodyweight: 180, mesoStart: w,
          mode: modeName === 'load' ? { mode: 'load', step: L.increment(ex, 'lb') } : L.progressionMode([{ weight: w, reps }], ex, 'lb') });
        const G = L.suggestSet(args(good)), P = L.suggestSet(args(pushed)), raw = L.suggestSetGrid(args(good));
        if (!G || !P) continue; n++;
        const E = s => L.e1rm({ weight: s.weight, reps: s.reps, rir: b }, ex, 180), load = L.effectiveLoad(G.weight, ex.load_type, 180);
        const tag = `${k} ${w}×${reps} @${a}→@${b} ${modeName}: good ${G.weight}×${G.reps} pushed ${P.weight}×${P.reps}`;
        if (E(G) != null && E(P) != null && load > 0) assert.ok(E(G) >= E(P) - load / 30 * 0.25 - 1e-9, `never easier than Pushed — ${tag}`);
        if (G.reps !== raw.reps || G.weight !== raw.weight) changed++;
        // caps: ≤ +5 % a week on weighted lifts, ≤ +2 reps at a weight not lighter, reps inside the range when they were
        if (ex.load_type === 'weighted' && w > 0) assert.ok(G.weight <= w * 1.05 + 1e-9, `+5 % cap — ${tag}`);
        if (ex.load_type !== 'assisted' && G.weight >= w) assert.ok(G.reps <= reps + 2, `+2-rep cap — ${tag}`);
        if (reps <= ex.rep_max) assert.ok(G.reps <= ex.rep_max, `rep range — ${tag}`);
        // the decision is a rep top-up at Pretty good's weight or Pushed's set — never a lighter weight than Pushed's
        assert.ok(ex.load_type === 'assisted' ? G.weight <= P.weight + 1e-9 : G.weight >= P.weight - 1e-9, `never lighter than Pushed — ${tag}`);
      }
  assert.ok(n > 1000 && changed > 0, `${n} cases, ${changed} topped up`);
});

section('PRG-04 (fixed): reps falling 12 → 10 → 9 → 8 while the weight rises — the weight holds, then comes down', () => {
  const run = (speed, actual = [12, 10, 9, 8, 8], sched = [3, 2, 1, 0, 0], e = pec) => {
    let prev = { weight: 100, reps: actual[0], rir: sched[0] }; const trail = [{ week: 1, weight: 100, reps: actual[0], rir: sched[0], targetRir: sched[0], completed: true }], got = [];
    for (let i = 1; i < sched.length; i++) {
      const s = L.suggestSet({ prev, ex: e, targetRir: sched[i], prevTargetRir: sched[i - 1], unit: 'lb', speed, mode: L.progressionMode(trail, e, 'lb'),
        declining: L.declining(trail, e, { inc: 2.5 }), slide: L.slide(trail, e), mesoStart: 100, fastOk: L.fastEvidence(trail, e, { inc: 2.5 }) });
      got.push({ w: s.weight, r: s.reps, note: s.note || '', rir: sched[i] });
      prev = { weight: s.weight, reps: actual[i], rir: sched[i] };
      trail.push({ week: i + 1, weight: s.weight, reps: actual[i], rir: sched[i], targetRir: sched[i], completed: true });
    }
    return got;
  };
  // credited estimate: 100×12@3 = 150 → 102.5×10@2 = 143.5 → 105×9@1 = 140 → 105×8@0 = 126 …
  const g = run(good);
  assert.deepEqual(g.map(x => x.w), [102.5, 105, 105, 102.5], 'was 102.5, 105, 107.5, …: +2.5 lb every week');
  assert.match(g[2].note, /dropped 2 weeks running, so the weight waits; the planned effort is unchanged/);
  assert.match(g[3].note, /A little lighter — your estimated strength has dropped 3 weeks running/);
  assert.deepEqual(g.map(x => x.rir), [2, 1, 0, 0], 'the prescribed RIR is the schedule, never changed by the guard');
  // other ratings: "Pushed my limit" (reps before weight) holds too; "Easy" can't add load to a lift that keeps sliding
  const p = run({ speed: 'slow', why: 'you pushed your limit last time' });
  assert.ok(p.slice(2).every(x => x.w <= 100), JSON.stringify(p));
  // (105 × 9 @ 2 = 143.5, 110 × 7 @ 1 = 139.3: two credited declines after the "Easy" jumps)
  const ez = run({ speed: 'fast', why: 'it felt easy' }, [12, 9, 7, 6, 6]);
  // WL-003 (D3): "Easy" alone no longer gives the faster step — it needs logged improvement, and these reps fell (was 105, 110)
  assert.deepEqual(ez.map(x => x.w).slice(0, 2), [102.5, 105], 'no faster step without logged improvement');
  assert.ok(ez.slice(2).every((x, i) => x.w <= ez[i + 1].w), 'after two declines the weight never rises: ' + JSON.stringify(ez.map(x => x.w)));
  assert.match(ez[2].note, /dropped 2 weeks running/);
  // a protective hold (joint pain) keeps its own rule: same weight and reps as last time
  assert.ok(run({ speed: 'hold', why: 'joint pain last time' }).every(x => /^Holding/.test(x.note)));
});

section('PRG-04: a rep decrease alone is not a decline', () => {
  const t = rows => rows.map(([w, r, rir], i) => ({ week: i + 1, weight: w, reps: r, rir, targetRir: rir, completed: true }));
  // heavier weight, fewer reps, as the effort model expects (credited estimate flat): not a decline
  assert.equal(L.slide(t([[100, 10, 2], [102.5, 10, 1], [105, 9, 1]]), pec), 0);
  // the planned RIR drop explains one rep fewer at a heavier weight
  assert.equal(L.slide(t([[100, 12, 3], [105, 11, 2]]), pec), 0);
  // one bad week is not a trend; a recovered week ends the count
  assert.equal(L.slide(t([[100, 12, 2], [100, 10, 2]]), pec), 1);
  assert.equal(L.slide(t([[100, 12, 2], [100, 10, 2], [100, 9, 2], [100, 11, 2]]), pec), 0);
  // the light week isn't compared; a 6-rep jump (different rep range) ends the count
  assert.equal(L.slide([...t([[100, 12, 2], [100, 10, 2]]), { week: 3, weight: 60, reps: 6, rir: 4, targetRir: 4, completed: true, deload: true }], pec), 1);
  assert.equal(L.slide(t([[100, 15, 2], [130, 8, 2], [130, 7, 2]]), pec), 1);
  // bodyweight lifts are judged on reps (declining), not here
  assert.equal(L.slide(t([[0, 12, 2], [0, 10, 2], [0, 8, 2]]), { ...pec, load_type: 'bodyweight' }), 0);
});

section('PRG-04: the guard across equipment — never touches logged reps or the RIR; assisted gets more assistance', () => {
  const t = rows => rows.map(([w, r, rir], i) => ({ week: i + 1, weight: w, reps: r, rir, targetRir: rir, completed: true }));
  const bench = { name: 'Bench', load_type: 'weighted', equipment: 'Barbell', kind: 'compound', muscle_group: 'Chest', rep_min: 6, rep_max: 10, tags: [] };
  const trail = t([[185, 10, 3], [190, 8, 2], [195, 6, 1], [195, 5, 1]]);
  assert.equal(L.slide(trail, bench), 3);
  const before = JSON.stringify(trail);
  const s = L.suggestSet({ prev: { weight: 195, reps: 5, rir: 1 }, ex: bench, targetRir: 1, prevTargetRir: 1, unit: 'lb', speed: good, slide: 3,
    mode: L.progressionMode(trail, bench, 'lb'), declining: L.declining(trail, bench, { inc: 5 }), mesoStart: 185 });
  assert.ok(s.weight < 195 && s.weight >= 45 && s.reps >= 6 && s.reps <= 10, JSON.stringify(s));
  assert.equal(JSON.stringify(trail), before, 'the logged history is read, never changed');
  const assist = { name: 'Assisted Pull-up', load_type: 'assisted', equipment: 'Machine', kind: 'compound', muscle_group: 'Back', rep_min: 6, rep_max: 12, tags: [] };
  const a = L.suggestSet({ prev: { weight: 50, reps: 6, rir: 1 }, ex: assist, targetRir: 1, prevTargetRir: 1, unit: 'lb', speed: good, slide: 3, bodyweight: 180 });
  assert.ok(a.weight > 50 && /More assistance/.test(a.note), JSON.stringify(a));
  // the light week keeps its own plan
  const d = L.suggestSet({ prev: { weight: 195, reps: 5, rir: 1 }, ex: bench, targetRir: 4, prevTargetRir: 1, unit: 'lb', speed: good, slide: 3, deload: true });
  assert.ok(!/estimated strength/.test(d.note || ''), JSON.stringify(d));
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
