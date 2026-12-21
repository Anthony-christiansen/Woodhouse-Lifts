// v1.32.0 (owner decision 2026-12-21): recommended weights in pounds are multiples of 2.5 lb. A weight-selection rule,
// not a progression rule: the engine's decision (more, the same, less) and its limits are kept; only the final number
// moves to the 2.5 lb grid. Run: node test/lbgrid.test.mjs
import assert from 'node:assert/strict';
import * as L from '../logic.js';

const on = w => Math.abs(w / 2.5 - Math.round(w / 2.5)) < 1e-9;
const eq = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m}: ${a} vs ${b}`);

// ---------- 1. rounding: the owner's table, up and down, exact halfway ----------
for (const [x, want] of [[121, 120], [121.5, 122.5], [123.4, 122.5], [124, 125], [125, 125], [120, 120], [0.9, 0], [247.6, 247.5]])
  eq(L.lbNearest(x), want, `nearest ${x}`);
for (const [x, want] of [[121.25, 122.5], [123.75, 125], [1.25, 2.5], [101.25, 102.5]]) eq(L.lbNearest(x), want, `halfway ${x} rounds up`);
eq(L.lbDown(127.05), 125, 'down'); eq(L.lbUp(116.9), 117.5, 'up'); eq(L.lbDown(125), 125, 'down on the grid'); eq(L.lbUp(125), 125, 'up on the grid');

// ---------- 2. the decision is kept ----------
const R = (raw, w0, o) => L.lbRecommended(raw, w0, o);
// more
eq(R(123.5, 121).weight, 122.5, 'more: 121 + 2.5 → 123.5 → 122.5');
eq(R(121.25, 120).weight, 122.5, 'more: halfway rounds up');
eq(R(101, 100).weight, 102.5, 'more: nearest would be 100 (a hold) → the next 2.5 lb up, still under +5 %');
eq(R(105, 100).weight, 105, 'more: exactly +5 % is allowed');
// the 5 % cap: rounding never goes past it
eq(R(51.4, 49).weight, 50, 'cap: 52.5 would be +7.1 % → 50 (+2.0 %)');
assert.deepEqual(R(22, 21), { weight: 20, held: true }, 'cap: no 2.5 lb step fits under +5 % of 21 → held (nearest not heavier: 20)');
assert.deepEqual(R(41, 40), { weight: 40, held: true }, 'cap: 40 → 42.5 is +6.25 % → held at 40');
eq(R(118, 110, { mesoStart: 97 }).weight, 115, 'meso ceiling: 97 × 1.2 = 116.4 → never above 115');
eq(R(17, 12, { capPct: null }).weight, 17.5, 'added load on a bodyweight lift: no weekly % limit in the engine, none added here');
// the same: never heavier
eq(R(121, 121).weight, 120, 'hold 121 → 120');
eq(R(123.75, 123.75).weight, 122.5, 'hold at a halfway weight never rounds up (123.75 → 122.5, not 125)');
eq(R(121.25, 121.25).weight, 120, 'hold 121.25 → 120');
eq(R(122.5, 122.5).weight, 122.5, 'hold on the grid: unchanged');
// less
eq(R(118.9, 121).weight, 120, 'less: 118.9 → 120, still under 121');
eq(R(120.2, 120).weight, 122.5, 'more by a hair: still an increase → 122.5 (+2.1 %)');
eq(R(119.8, 120).weight, 117.5, 'less: nearest is 120 (= last time) → the next 2.5 lb down');
eq(R(95.7, 120).weight, 95, 'less: a bigger drop rounds normally');
// tiny loads never round to nothing
eq(R(1, 1).weight, 1, 'under 2.5 lb: no grid weight to go to, left as it is');
eq(R(2, 2.5).weight, 2, 'under 2.5 lb: left as it is');

// ---------- 3. property: every recommendation on the grid, decision and cap kept, reps untouched ----------
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = a => a[Math.floor(rnd() * a.length)];
const EQUIP = ['Barbell', 'Dumbbell', 'Machine', 'Cable'];
let n = 0, held = 0, ups = 0, downs = 0, holds = 0, offGrid = 0;
for (const inc of [null, { lb: { other: 1, Dumbbell: 1 } }, { lb: { other: 5, Dumbbell: 10 } }]) {
  L.setIncrements(inc || {});
  for (let i = 0; i < 40000; i++) {
    const eqp = pick(EQUIP), lt = rnd() < 0.85 ? 'weighted' : 'bodyweight', min = pick([3, 5, 6, 8, 10, 12]), max = min + pick([2, 4, 6, 8, 10]);
    const ex = { load_type: lt, equipment: eqp, rep_min: min, rep_max: max, kind: pick(['compound', 'isolation']), tags: rnd() < 0.2 ? ['axial'] : [] };
    const base = lt === 'bodyweight' ? pick([0, 10, 25, 45, 12, 21.5]) : eqp === 'Barbell' ? 45 + Math.floor(rnd() * 120) * 2.5 : 5 + Math.floor(rnd() * 100) * 2.5;
    const w0 = rnd() < 0.35 ? Math.round((base + rnd() * 4.9) * 10) / 10 : base;   // a third typed by hand off the grid (121, 63.4 …)
    if (!on(w0)) offGrid++;
    const prev = { weight: w0, reps: 1 + Math.floor(rnd() * 25), rir: rnd() < 0.15 ? null : Math.floor(rnd() * 5) };
    const fb = rnd() < 0.3 ? null : { workload: Math.floor(rnd() * 4), joint_pain: Math.floor(rnd() * 4), soreness: Math.floor(rnd() * 4) };
    const trail = rnd() < 0.5 ? [{ weight: w0 - 2.5, reps: prev.reps }, { weight: w0, reps: prev.reps }] : [{ weight: w0, reps: prev.reps - 1 }, { weight: w0, reps: prev.reps }];
    const args = { prev, ex, unit: 'lb', targetRir: Math.floor(rnd() * 4), prevTargetRir: Math.floor(rnd() * 4), speed: L.liftSpeed(fb, fb),
      mode: L.progressionMode(trail, ex, 'lb'), mesoStart: rnd() < 0.5 ? Math.max(5, w0 - 10) : null, firstWeek: rnd() < 0.1, poorRecovery: rnd() < 0.1 };
    const before = JSON.stringify(args);
    const e = L.suggestSetEngine(args), s = L.suggestSet(args);
    assert.equal(JSON.stringify(args), before, 'the logged set is never changed');
    if (!e) { assert.equal(s, e); continue; }
    n++;
    if (!(e.weight >= 2.5) || w0 < 2.5) { assert.deepEqual(s, e, 'no weight to round (none, or under 2.5 lb)'); continue; }
    const ctx = () => JSON.stringify({ w0, e, s, inc });
    assert.ok(on(s.weight), `on the grid ${ctx()}`);
    // the engine's limits: +5 % a week and the meso's +20 % on weighted lifts; added load on bodyweight lifts has none
    const cap = lt === 'weighted' ? w0 * 1.05 + 1e-9 : Infinity, ceil = lt === 'weighted' && args.mesoStart ? args.mesoStart * 1.2 + 1e-9 : Infinity;
    if (s.weight > w0 + 1e-9) assert.ok(s.weight <= cap && s.weight <= Math.max(ceil, w0), `never past +5 % or the meso ceiling ${ctx()}`);
    if (e.weight > w0 + 1e-9) {
      ups++;
      if (s.weight > w0 + 1e-9) assert.ok(Math.abs(s.weight - e.weight) <= 2.5 + 1e-9, `close to the engine ${ctx()}`);
      else {   // held: only when no 2.5 lb step fits under the limits
        held++;
        const next = L.lbDown(w0) + 2.5;
        assert.ok(next > cap || next > ceil, `held only when the next step breaks a limit ${ctx()}`);
        assert.ok(s.weight <= w0 && w0 - s.weight < 2.5, `held = the same weight on the grid ${ctx()}`);
        assert.ok(s.reps >= Math.min(prev.reps, max) && s.reps <= max, `held: reps stay in range, never fewer than last time ${ctx()}`);
        assert.match(s.note, /^Same weight — the next 2\.5 lb step/);
      }
    } else if (e.weight < w0 - 1e-9) { downs++; assert.ok(s.weight < w0 - 1e-9, `a decrease stays a decrease ${ctx()}`); assert.equal(s.reps, e.reps); }
    else { holds++; assert.ok(s.weight <= w0 + 1e-9 && w0 - s.weight < 2.5, `a hold never becomes an increase ${ctx()}`); assert.equal(s.reps, e.reps); }
    if (s.weight > w0 + 1e-9) assert.equal(s.reps, e.reps, 'reps unchanged when the decision is kept');
  }
}
L.setIncrements({});
assert.ok(ups > 1000 && downs > 100 && holds > 1000 && offGrid > 10000, JSON.stringify({ ups, downs, holds, offGrid }));

// ---------- 4. examples through the whole engine ----------
const machine = { load_type: 'weighted', equipment: 'Machine', rep_min: 8, rep_max: 12, kind: 'compound' };
const lat = { load_type: 'weighted', equipment: 'Dumbbell', rep_min: 12, rep_max: 20, kind: 'isolation' };
// typed 121 by hand: a weight increase lands on 122.5 (never 123.5)
{ const s = L.suggestSet({ prev: { weight: 121, reps: 10, rir: 3 }, ex: machine, unit: 'lb', targetRir: 2, prevTargetRir: 3, mode: { mode: 'load', step: 2.5 } });
  assert.equal(s.weight, 122.5); assert.match(s.note || '', /\+1\.5 lb/, 'the note says what is really added'); }
// holding (joint pain): 121 → 120, never up
{ const s = L.suggestSet({ prev: { weight: 121, reps: 10, rir: 2 }, ex: machine, unit: 'lb', targetRir: 2, speed: { speed: 'hold', why: 'joint pain last time' } });
  assert.equal(s.weight, 120); assert.equal(s.reps, L.suggestSetEngine({ prev: { weight: 121, reps: 10, rir: 2 }, ex: machine, unit: 'lb', targetRir: 2, speed: { speed: 'hold', why: 'joint pain last time' } }).reps); }
// small isolation: 15 lb lateral raise at the top of its range — the engine adds reps; still 15 (on the grid)
{ const s = L.suggestSet({ prev: { weight: 15, reps: 16, rir: 2 }, ex: lat, unit: 'lb', targetRir: 1, prevTargetRir: 2 }); assert.equal(s.weight, 15); }
// small isolation typed off the grid (12 lb dumbbells): a hold goes to the lighter grid weight, never up
{ const s = L.suggestSet({ prev: { weight: 12, reps: 14, rir: 2 }, ex: lat, unit: 'lb', targetRir: 1, prevTargetRir: 2 }); assert.ok(on(s.weight) && s.weight <= 12, JSON.stringify(s)); }
// the light week: on the grid, never heavier than its plan
for (const w0 of [121, 100, 63.4, 46, 12]) for (const exposure of ['first', 'later']) {
  const a = { prev: { weight: w0, reps: 10, rir: 2 }, ex: machine, unit: 'lb', targetRir: 4, deload: true, deloadExposure: exposure };
  const e = L.suggestSetEngine(a), s = L.suggestSet(a);
  assert.ok(on(s.weight) && s.weight <= e.weight && on(s.low) && on(s.high) && s.high <= e.high && s.low <= s.high, JSON.stringify({ w0, e, s }));
}
// ranges shown on the card: on the grid, never wider than before
for (const w0 of [121, 100, 185, 63.4]) {
  const prev = { weight: w0, reps: 10, rir: 2 }, args = { prev, ex: machine, targetRir: 2, unit: 'lb' };
  const win = L.weightRange(args); assert.ok(win && on(win.light) && on(win.heavy), JSON.stringify(win));
  const rr = L.recommendedRange({ prevWeight: w0, suggested: L.suggestSet(args).weight, window: win, ex: machine, unit: 'lb' });
  if (rr) assert.ok(on(rr.low) && on(rr.high) && rr.high <= w0 * 1.05 + 1e-9, JSON.stringify(rr));
}

// ---------- 5. kilograms: their own increments, no 2.5 kg steps ----------
for (let i = 0; i < 20000; i++) {
  const ex = { load_type: 'weighted', equipment: pick(EQUIP), rep_min: 6, rep_max: 12, kind: 'compound' };
  const args = { prev: { weight: Math.round((20 + rnd() * 120) * 4) / 4, reps: 4 + Math.floor(rnd() * 12), rir: Math.floor(rnd() * 4) }, ex, unit: 'kg',
    targetRir: Math.floor(rnd() * 4), prevTargetRir: 3, speed: L.liftSpeed(null, null), mode: L.progressionMode([], ex, 'kg') };
  assert.deepEqual(L.suggestSet(args), L.suggestSetEngine(args), 'kg: unchanged');
}
assert.equal(L.suggestSet({ prev: { weight: 60, reps: 10, rir: 3 }, ex: machine, unit: 'kg', targetRir: 2, prevTargetRir: 3, mode: { mode: 'load', step: 1.25 } }).weight, 61.25, 'kg keeps 1.25 kg steps');

// ---------- 6. switching units changes nothing: weights are stored in lb and always recomputed from them ----------
{
  const stored = { weight: 121, reps: 10, rir: 3 };   // in lb, as the database keeps it
  const lb = () => L.suggestSet({ prev: stored, ex: machine, unit: 'lb', targetRir: 2, prevTargetRir: 3, mode: { mode: 'load', step: 2.5 } });
  const first = lb();
  const kg = L.suggestSet({ prev: { ...stored, weight: L.toUnit(stored.weight, 'kg') }, ex: machine, unit: 'kg', targetRir: 2, prevTargetRir: 3, mode: { mode: 'load', step: 1.25 } });
  assert.ok(kg.weight > L.toUnit(121, 'kg'), 'kg: its own suggestion, in kg');
  assert.deepEqual(lb(), first, 'back in lb: the same suggestion as before the switch');
  assert.equal(stored.weight, 121, 'the stored weight is never touched');
}

console.log(`LB GRID TESTS PASSED (owner's table, halfway, more/same/less, +5 % cap, meso ceiling, small lifts, light week, ranges; ${n} engine cases (${ups} up, ${holds} same, ${downs} down, ${held} held at a limit; ${offGrid} typed off the grid); kg unchanged; unit switch)`);
