// v1.32.0 (owner decision 2026-12-21): "Pushed my limit" means progress conservatively, not stop progressing; and
// "Pretty good" is never less progressive than "Pushed". Each section below is one of the owner's required scenarios.
// Run against an older engine to see which fail there: LOGIC=/path/to/old/logic.js node test/progression.test.mjs
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const L = await import(process.env.LOGIC ? pathToFileURL(process.env.LOGIC).href : '../logic.js');

const curl = { name: 'DB Curl', load_type: 'weighted', equipment: 'Dumbbell', kind: 'isolation', muscle_group: 'Biceps', rep_min: 8, rep_max: 15, tags: [] };
const bench = { name: 'Bench', load_type: 'weighted', equipment: 'Barbell', kind: 'compound', muscle_group: 'Chest', rep_min: 6, rep_max: 10, tags: [] };
const press = { name: 'Leg Press', load_type: 'weighted', equipment: 'Machine', kind: 'compound', muscle_group: 'Quads', rep_min: 8, rep_max: 15, tags: [] };
const M = { workload: 1, joint_pain: 0, soreness: 1, performance: 0 };   // the muscle: rated, recovered, no pain
const R = {
  good: L.liftSpeed({ workload: 1, joint_pain: 0 }, M),
  pushed: L.liftSpeed({ workload: 2, joint_pain: 0 }, M),
  pushedMuscleOnly: L.liftSpeed(null, { ...M, workload: 2 }),
  easy: L.liftSpeed({ workload: 0, joint_pain: 0 }, { workload: 0, joint_pain: 0, soreness: 0 }),
  none: L.liftSpeed(null, null),
  tooMuch: L.liftSpeed({ workload: 3, joint_pain: 0 }, M),
  jointPain: L.liftSpeed({ workload: 2, joint_pain: 2 }, M),
  mildPain: L.liftSpeed({ workload: 2, joint_pain: 1 }, M),
  beatUp: L.liftSpeed({ workload: 2, joint_pain: 0 }, { ...M, soreness: 3 }),
  perfDown: L.liftSpeed({ workload: 2, joint_pain: 0 }, { ...M, performance: -1 }),
  painUnanswered: L.liftSpeed({ workload: 2 }, { workload: 2, soreness: 1 }),
};
const sug = (ex, prev, from, to, k, extra = {}) => L.suggestSet({ prev: { ...prev, rir: from }, ex, targetRir: to, prevTargetRir: from, unit: 'lb', speed: R[k],
  mode: L.progressionMode([{ weight: prev.weight, reps: prev.reps }], ex, 'lb'), ...extra });
const ws = s => [s.weight, s.reps];

const results = [];
const section = (name, fn) => { try { fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, e.message]); } };

section('1. same target RIR, normal performance: "Pushed my limit" and "Pretty good" offer +1 rep, never an automatic hold', () => {
  for (const k of ['pushed', 'good', 'pushedMuscleOnly']) assert.deepEqual(ws(sug(curl, { weight: 70, reps: 10 }, 2, 2, k)), [70, 11], `curl 70×10 @2 → @2 [${k}]`);
  for (const k of ['pushed', 'good']) assert.deepEqual(ws(sug(press, { weight: 300, reps: 10 }, 2, 2, k)), [300, 11], `machine 300×10 @2 → @2 [${k}]: a rep before weight`);
  assert.match(sug(curl, { weight: 70, reps: 10 }, 2, 2, 'pushed').note, /one more than last time at the same effort/);
  // "Easy" keeps its own (unchanged) extra rep and does not stack a second one at the same target
  assert.deepEqual(ws(sug(curl, { weight: 70, reps: 10 }, 2, 2, 'easy')), [70, 11], 'easy, same target: +1 (unchanged)');
  // no rating at all: no evidence that recovery supports more — last time's set (unchanged)
  assert.deepEqual(ws(sug(curl, { weight: 70, reps: 10 }, 2, 2, 'none')), [70, 10], 'no rating: match last time');
});

section('2. target RIR drops 2 → 1: "Pushed my limit" keeps the effort step (never cancels it)', () => {
  for (const k of ['pushed', 'good']) assert.deepEqual(ws(sug(curl, { weight: 70, reps: 10 }, 2, 1, k)), [70, 11], `curl 70×10 @2 → @1 [${k}]`);
  assert.deepEqual(ws(sug(bench, { weight: 185, reps: 8 }, 2, 1, 'pushed')), [185, 9], 'bench 185×8 @2 → @1 [pushed]');
  // machines: "Pretty good" takes the step as weight; "Pushed" as a rep at the same weight (more conservative, still progress)
  // WL-002: the 7.5 lb step at 300 lb is cut to the +5 lb ceiling; the effort match then rounds the reps up (was 307.5 × 10)
  assert.deepEqual(ws(sug(press, { weight: 300, reps: 10 }, 2, 1, 'good')), [305, 11]);
  assert.deepEqual(ws(sug(press, { weight: 300, reps: 10 }, 2, 1, 'pushed')), [300, 11]);
  // two-step drop (e.g. 3 → 1 in a 4-week block's week 2 → 3): both reps
  assert.deepEqual(ws(sug(curl, { weight: 70, reps: 10 }, 2, 0, 'pushed')), [70, 12], 'curl 70×10 @2 → @0 [pushed]: +2');
  // WL-003 (D3): "Easy" alone is the same as "Pretty good" (was [70, 12]); with logged improvement (fastOk) the
  // faster week's extra rep on top of the step comes back
  assert.deepEqual(ws(sug(curl, { weight: 70, reps: 10 }, 2, 1, 'easy')), [70, 11]);
  assert.deepEqual(ws(sug(curl, { weight: 70, reps: 10 }, 2, 1, 'easy', { fastOk: true })), [70, 12]);
});

section('3. top of the rep range: the smallest safe weight step, inside the existing caps; otherwise an accurate hold', () => {
  for (const k of ['pushed', 'good']) {
    const a = sug(bench, { weight: 185, reps: 10 }, 2, 2, k);
    assert.deepEqual(ws(a), [187.5, 9], `bench 185×10 (top of 6–10) @2 → @2 [${k}]: +2.5 lb, reps re-fit`);
    assert.match(a.note, /Top of the 6–10 range — a small weight step/);
    assert.deepEqual(ws(sug(bench, { weight: 185, reps: 10 }, 2, 1, k)), [187.5, 10], `bench 185×10 @2 → @1 [${k}]`);
  }
  assert.match(sug(bench, { weight: 185, reps: 10 }, 2, 1, 'pushed').note, /smallest step/);
  // dumbbells where the next weight is +7 %: no automatic jump, the reps stay at the top, and the note says so (it never
  // claims a rep that isn't there)
  for (const k of ['pushed', 'good']) for (const to of [2, 1]) {
    const c = sug(curl, { weight: 70, reps: 15 }, 2, to, k);
    assert.deepEqual(ws(c), [70, 15], `curl 70×15 (top) @2 → @${to} [${k}]`);
    assert.match(c.note, /more than the 5% the app adds in a week, so the weight holds here for safety/);   // PRG-07 wording
    assert.doesNotMatch(c.note, /\+1 rep/);
  }
  // never past the weekly or block caps
  for (const k of ['pushed', 'good']) for (const w0 of [45, 95, 135, 225, 315, 405]) {
    const s = sug(bench, { weight: w0, reps: 10 }, 2, 2, k, { mesoStart: w0 });
    assert.ok(s.weight - w0 <= L.safeMax(w0, bench, 'lb') - w0 + 1e-9 && s.weight <= w0 * 1.05 + 1e-9, `weekly cap ${w0} [${k}] → ${s.weight}`);
  }
  const ceil = sug(bench, { weight: 240, reps: 10 }, 2, 2, 'pushed', { mesoStart: 200 });
  assert.ok(ceil.weight <= 240, 'at the block\'s +20 % ceiling: no raise');
});

section('4. protective signals take precedence over "Pushed my limit"', () => {
  const p = { weight: 70, reps: 10 };
  for (const [k, re] of [['tooMuch', /Too much/], ['jointPain', /joint pain/], ['beatUp', /still beat up/]])
    for (const to of [2, 1]) { const s = sug(curl, p, 2, to, k); assert.deepEqual(ws(s), [70, 10], `${k} @2 → @${to}`); assert.match(s.note, re); }
  // performance down, any joint discomfort, or the pain question unanswered: no extra rep at the same target
  for (const [k, re] of [['perfDown', /performance dropped/], ['mildPain', /joint discomfort/]]) { const s = sug(curl, p, 2, 2, k); assert.deepEqual(ws(s), [70, 10], k); assert.match(s.note, re); }
  assert.deepEqual(ws(sug(curl, p, 2, 2, 'painUnanswered')), [70, 10], 'joint pain not answered: no extra rep');
  // reps fell, or stayed flat (the extra rep didn't happen) at the same weight and target: match last time first
  for (const [d, re] of [['down', /reps dropped/], ['flat', /didn’t go up/]]) {
    const s = sug(curl, p, 2, 2, 'pushed', { declining: d }); assert.deepEqual(ws(s), [70, 10], d); assert.match(s.note, re);
  }
  // L.declining reads the trail (first working set per week)
  const T = (...a) => a.map(([weight, reps, rir]) => ({ weight, reps, rir, targetRir: rir, completed: true, same: true, deload: false }));
  assert.equal(L.declining(T([70, 11, 2], [70, 10, 2]), curl), 'down');
  assert.equal(L.declining(T([70, 10, 2], [70, 10, 2]), curl), 'flat');
  assert.equal(L.declining(T([70, 10, 2], [70, 10, 1]), curl), 'flat', 'flat reps while the target came closer to failure');
  assert.equal(L.declining(T([70, 10, 2], [70, 11, 2]), curl), null, 'up');
  assert.equal(L.declining(T([70, 11, 1], [70, 10, 3]), curl), null, 'fewer reps at a planned higher RIR is not a decline');
  assert.equal(L.declining(T([70, 11, 2], [75, 9, 2]), curl), null, 'fewer reps at a heavier weight is not a decline');
  assert.equal(L.declining(T([70, 10, 2]), curl), null, 'one week: nothing to compare');
  // the effort step on a drop week is still the prescription's: a stall doesn't cancel it (only the same-target extra rep)
  assert.deepEqual(ws(sug(curl, p, 2, 1, 'pushed', { declining: 'flat' })), [70, 11]);
  // light week, week 1 of a block, a set logged with no prescription: never the extra rep
  assert.equal(sug(bench, { weight: 185, reps: 8 }, 0, 4, 'pushed', { deload: true }).weight < 185, true, 'light week lighter');
  assert.deepEqual(ws(sug(bench, { weight: 185, reps: 8 }, 3, 3, 'pushed', { firstWeek: true })), [185, 8], 'week 1 of a block');
  const noRx = L.suggestSet({ prev: { weight: 70, reps: 10, rir: null }, ex: curl, targetRir: 2, prevTargetRir: null, unit: 'lb', speed: R.pushed, mode: { mode: 'reps', step: 2.5 } });
  assert.equal(noRx.reps, 10, 'no prescription known for last time: no extra rep');
});

section('5. actual reps, not the suggestion, are the base for the next recommendation', () => {
  // suggested 11, did 12 → next week builds on 12
  for (const k of ['pushed', 'good']) {
    assert.deepEqual(ws(sug(curl, { weight: 70, reps: 12 }, 1, 1, k)), [70, 13], `did 12 @1 → @1 [${k}]`);
    assert.deepEqual(ws(sug(curl, { weight: 70, reps: 12 }, 1, 0, k)), [70, 13], `did 12 @1 → @0 [${k}]`);
  }
  // each set on its own: set 1 did 11, set 2 did 10, set 3 did 15 (top) — three independent suggestions
  const sets = [{ weight: 70, reps: 11 }, { weight: 70, reps: 10 }, { weight: 70, reps: 15 }].map(p => ws(sug(curl, p, 2, 2, 'pushed')));
  assert.deepEqual(sets, [[70, 12], [70, 11], [70, 15]], 'per set');
});

section('6. no change to stored RIR, logged sets, the schedule or set counts', () => {
  const prev = Object.freeze({ weight: 70, reps: 10, rir: 2 });
  const args = Object.freeze({ prev, ex: Object.freeze({ ...curl }), targetRir: 2, prevTargetRir: 2, unit: 'lb', speed: R.pushed, mode: { mode: 'reps', step: 2.5 } });
  const s = L.suggestSet(args);
  assert.ok(!('rir' in s) && !('target_rir' in s) && !('targetRir' in s), 'a suggestion never carries an RIR');
  assert.deepEqual(prev, { weight: 70, reps: 10, rir: 2 }, 'the logged set is not changed');
  // the schedule is not an input this change reads or alters
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map(w => L.rirForWeek(w, 8).rir), [3, 3, 2, 2, 1, 1, 0, 4]);
  // sets: "Pushed my limit" (workload 2) never adds a set, whatever else was rated; "Pretty good" adds one only for a
  // repeated stall with good recovery (the existing §5 rule — never because of the rating itself)
  for (const R0 of [null, 0, 1, 2, 3]) for (const J of [null, 0, 1, 2, 3]) for (const P of [null, 0, 1, 2, 3]) for (const F of [null, -1, 0, 1]) for (const stalls of [0, 1, 2, 3, 4])
    for (const priority of ['emphasize', 'grow']) {
      assert.ok(L.setAdjustment({ R: R0, L: 2, J, P, F, priority, stalls }).delta <= 0, `pushed never adds sets ${JSON.stringify({ R0, J, P, F, stalls, priority })}`);
      if (L.setAdjustment({ R: R0, L: 1, J, P, F, priority, stalls }).delta > 0) assert.ok(stalls >= 2 && F === 0, 'pretty good: sets only for a repeated stall');
    }
});

section('7. "Pretty good" is never less progressive than "Pushed my limit": never lighter, and at the same weight never fewer reps (all combinations)', () => {
  let n = 0;
  for (const ex of [curl, bench, press]) for (let w0 = 45; w0 <= 315; w0 += 22.5) for (let r = ex.rep_min - 1; r <= ex.rep_max; r++)
    for (const [from, to] of [[3, 3], [3, 2], [2, 2], [2, 1], [1, 1], [1, 0], [3, 1]]) {
      if (ex.equipment === 'Barbell' && w0 < 45) continue;
      const g = sug(ex, { weight: w0, reps: r }, from, to, 'good', { mesoStart: w0 }), p = sug(ex, { weight: w0, reps: r }, from, to, 'pushed', { mesoStart: w0 });
      // conservative = reps before weight: "Pushed" is never heavier, and at the same weight never more reps
      assert.ok(p.weight <= g.weight + 1e-9, `pushed never heavier than pretty good ${ex.name} ${w0}×${r} @${from} → @${to}: good ${ws(g)} vs pushed ${ws(p)}`);
      if (Math.abs(p.weight - g.weight) < 1e-9) assert.ok(p.reps <= g.reps, `same weight: pushed never more reps ${ex.name} ${w0}×${r} @${from} → @${to}: good ${ws(g)} vs pushed ${ws(p)}`);
      // and "Pushed" never holds both weight and reps when the target came closer to failure and there was room
      if (to < from && r + (from - to) <= ex.rep_max && r >= ex.rep_min) assert.ok(p.weight > w0 || p.reps > r, `pushed progresses ${ex.name} ${w0}×${r} @${from} → @${to}: ${ws(p)}`);
      // #99 / PRG-03 (2026-12-30): …and never an EASIER set, by estimated effort at today's target (load × (1 + (reps +
      // RIR) / 30)) — a heavier weight with too few reps used to pass the two checks above (67.5 × 10 @ 3 → 70 × 10 @ 1
      // vs "Pushed" 67.5 × 12). A shortfall under a quarter of a rep is rounding noise.
      const E = s => L.e1rm({ weight: s.weight, reps: s.reps, rir: to }, ex);
      assert.ok(E(g) >= E(p) - g.weight / 30 * 0.25 - 1e-9, `#99 pretty good never easier than pushed ${ex.name} ${w0}×${r} @${from} → @${to}: good ${ws(g)} vs pushed ${ws(p)}`);
      n++;
    }
  assert.ok(n > 1000);
  // #99's own example, on a machine (load-progressed): 67.5 × 10 @ 3 → @ 1
  const m = { ...press, equipment: 'Machine' };
  const g99 = sug(m, { weight: 67.5, reps: 10 }, 3, 1, 'good', { mesoStart: 67.5, mode: { mode: 'load', step: 2.5 } });
  assert.deepEqual(ws(g99), [70, 11], '#99: 67.5 × 10 @ 3 → 70 × 11 @ 1 (was 70 × 10, easier than Pushed’s 67.5 × 12)');
});

for (const r of results) console.log(...r);
const fails = results.filter(r => r[0] === 'FAIL');
if (fails.length) { console.log(`PROGRESSION TESTS FAILED (${fails.length} of ${results.length} sections)`); process.exit(1); }
console.log(`PROGRESSION TESTS PASSED (${results.length} sections: same-target +1, RIR drop, top of range, protective holds, actual reps, nothing stored changes, Pretty good ≥ Pushed)`);
