import assert from 'node:assert/strict';
import * as L from '../logic.js';
import { readFileSync } from 'node:fs';

let id = 0;
const lib = [];
const add = (name, m, kind = 'compound', load_type = 'weighted', equipment = 'Machine', rep_min = 8, rep_max = 15) =>
  lib.push({ id: 'e' + (++id), name, muscle_group: m, kind, load_type, equipment, rep_min, rep_max, owner_id: null });
for (const m of L.MUSCLES) for (let i = 1; i <= 5; i++) add(`${m} ${i}`, m, i <= 2 ? 'compound' : 'isolation');
add('Incline Dumbbell Press', 'Chest', 'compound', 'weighted', 'Dumbbell', 6, 15);

// RIR schedule
assert.deepEqual([1, 2, 3, 4, 5].map(w => L.rirForWeek(w, 5).rir), [3, 2, 1, 0, 4]);
assert.equal(L.rirForWeek(5, 5).deload, true);
assert.deepEqual([1, 2, 3, 4].map(w => L.rirForWeek(w, 4).rir), [3, 2, 0, 4]);   // v1.31.0 owner schedule (was 3, 1, 0, 4)

// Templates & autofill
for (const focus of ['upper', 'lower', 'whole']) {
  for (const days of [3, 4, 5, 6]) {
    const pr = L.templatePriorities(focus);
    const plan = Array.from({ length: days }, (_, i) => ({ label: 'Day ' + (i + 1), slots: [] }));
    const out = L.autofill({ plan, priorities: pr, focus, library: lib, mode: 'all' });
    const placed = L.placedSets(out), tg = L.weeklyTargets(pr, focus);
    for (const m of L.MUSCLES) assert.equal(placed[m], tg[m], `${focus}/${days} ${m} placed ${placed[m]} vs ${tg[m]}`);
    for (const m of L.MUSCLES) {
      const daysWith = out.filter(d => d.slots.some(s => s.muscle === m)).length;
      if (pr[m] === 'focus') assert.ok(daysWith >= 2, `${focus}/${days} ${m} only ${daysWith}x`);
      for (const d of out) {
        const s = d.slots.filter(x => x.muscle === m).reduce((a, x) => a + x.sets, 0);
        assert.ok(s <= 6, `${focus}/${days} ${m} ${s} sets in one day`);
      }
    }
    for (const d of out) {
      const ids = d.slots.map(s => s.exerciseId);
      assert.equal(new Set(ids).size, ids.length, 'duplicate exercise in a day');
      assert.ok(ids.every(Boolean));
    }
    const loads = out.map(d => d.slots.reduce((a, s) => a + s.sets, 0));
    console.log(focus, days, 'day sets', loads.join('/'));
  }
}
// Fill what's left keeps user picks and only adds the remainder
{
  const pr = L.templatePriorities('upper');
  const plan = [{ label: 'D1', slots: [{ muscle: 'Chest', exerciseId: 'e1', sets: 4 }, { muscle: 'Back', exerciseId: null, sets: 3 }] },
    { label: 'D2', slots: [] }, { label: 'D3', slots: [] }, { label: 'D4', slots: [] }];
  const out = L.autofill({ plan, priorities: pr, focus: 'upper', library: lib, mode: 'fill' });
  assert.ok(out[0].slots.some(s => s.exerciseId === 'e1' && s.sets === 4));
  assert.ok(out[0].slots.find(s => s.muscle === 'Back').exerciseId);
  assert.equal(L.placedSets(out).Chest, 10);
}

// Load progression (doc §4 examples)
const bench = { load_type: 'weighted', equipment: 'Barbell', rep_min: 5, rep_max: 12 };
assert.deepEqual(L.suggestSet({ prev: { weight: 185, reps: 10, rir: 3 }, ex: bench, targetRir: 2, unit: 'lb' }), { weight: 185, reps: 11, note: 'Same weight, 11 reps — today is 2 reps short instead of 3' });
assert.deepEqual(L.suggestSet({ prev: { weight: 185, reps: 12, rir: 3 }, ex: bench, targetRir: 2, prevTargetRir: 3, unit: 'lb' }), { weight: 187.5, reps: 11 });
// v1.30.1 (owner rule, replaces R75-04): a set saved without RIR counts at its week's target — same as a recorded one
assert.deepEqual([187.5, 11], (r => [r.weight, r.reps])(L.suggestSet({ prev: { weight: 185, reps: 12, rir: null }, ex: bench, targetRir: 2, prevTargetRir: 3, unit: 'lb' })));
// …and with no target known for that week either, it holds
assert.deepEqual([185, 12], (r => [r.weight, r.reps])(L.suggestSet({ prev: { weight: 185, reps: 12, rir: null }, ex: bench, targetRir: 2, unit: 'lb' })));
assert.equal(L.suggestSet({ prev: { weight: 185, reps: 10 }, ex: bench, targetRir: 2, prevTargetRir: 3, jointHold: true, unit: 'lb' }).weight, 185);
assert.equal(L.suggestSet({ prev: null, ex: bench, targetRir: 2 }), null);
const assisted = { load_type: 'assisted', equipment: 'Machine', rep_min: 8, rep_max: 15 };
assert.equal(L.suggestSet({ prev: { weight: 50, reps: 15, rir: 2 }, ex: assisted, targetRir: 1, prevTargetRir: 2, unit: 'lb' }).weight, 47.5);
assert.equal(L.suggestSet({ prev: { weight: 50, reps: 15 }, ex: assisted, targetRir: 1, prevTargetRir: 2, unit: 'lb' }).weight, 47.5, 'v1.30.1: no RIR stored → read at the week target, same as recorded');
assert.equal(L.suggestSet({ prev: { weight: 50, reps: 15 }, ex: assisted, targetRir: 1, unit: 'lb' }).weight, 50, 'no RIR and no target → assistance held');

// Set adjustment (doc §5)
assert.deepEqual(L.setAdjustment({ R: 0, L: 0, J: 0, P: 1, F: 0, stalls: 3 }).delta, 2);
assert.equal(L.setAdjustment({ R: 1, L: 1, J: 0, P: 3, F: 0, stalls: 2 }).delta, 1);
assert.equal(L.setAdjustment({ R: 3, L: 0, J: 0 }).delta, -1);
assert.equal(L.setAdjustment({ R: 2, L: 1, J: 0, F: -1 }).delta, -1);
assert.equal(L.setAdjustment({ R: 0, L: 0, J: 3 }).flag != null, true);
assert.equal(L.setAdjustment({ R: 0, L: 0, J: 2 }).delta, 0);
assert.equal(L.setAdjustment({ R: 2, L: 1, J: 0, F: 1 }).delta, 0);
assert.equal(L.setAdjustment({ R: 1, L: 3, J: 0 }).holdRir, undefined, 'v1.31.0: feedback never holds RIR');

// Distribute with caps
assert.deepEqual(L.distributeDelta([{ id: 'a', target_sets: 3 }, { id: 'b', target_sets: 2 }], 1, { sessionTotal: 5, weeklyTotal: 10 }), [{ id: 'b', target_sets: 3 }]);
assert.deepEqual(L.distributeDelta([{ id: 'a', target_sets: 3 }, { id: 'b', target_sets: 1 }], -1, { sessionTotal: 4, weeklyTotal: 10 }), [{ id: 'a', target_sets: 2 }]);
assert.deepEqual(L.distributeDelta([{ id: 'a', target_sets: 6 }], 2, { sessionTotal: 11, weeklyTotal: 15 }), [{ id: 'a', target_sets: 7 }]);
assert.deepEqual(L.distributeDelta([{ id: 'a', target_sets: 6 }], 2, { sessionTotal: 6, weeklyTotal: 22 }), []);
assert.equal(L.deloadSets(5), 4, 'v1.21.4: 70% of 5 = 3.5 → 4');

// Performance
const ex = { load_type: 'weighted' };
assert.equal(L.performanceTrend(L.bestE1rm([{ weight: 195, reps: 10, rir: 1 }], ex), L.bestE1rm([{ weight: 185, reps: 10, rir: 2 }], ex)), 1);
assert.equal(L.performanceTrend(100, 100.5), 0);
assert.equal(L.combineTrends([1, -1, -1]), null, 'v1.18: one lift up, others down = mixed, not a trend');
assert.equal(L.combineTrends([0, -1, -1]), -1);
console.log('ALL LOGIC TESTS PASSED');

// Slip warnings
{
  const ex = { load_type: 'weighted' };
  const wk = (week, w, r, target = 3, n = 3) => ({ week, targetSets: target, ex, sets: Array.from({ length: n }, () => ({ weight: w, reps: r, rir: 2 })) });
  const warns = L.slipWarnings({
    exercises: [
      { name: 'Bench', muscle: 'Chest', weeks: [wk(1, 100, 10), wk(2, 100, 9), wk(3, 100, 8)] },
      { name: 'Row', muscle: 'Back', weeks: [wk(1, 100, 10), wk(2, 100, 11, 3, 1)] },
      { name: 'Curl', muscle: 'Biceps', weeks: [wk(1, 30, 10), wk(2, 30, 9)] },
      { name: 'Squat', muscle: 'Quads', weeks: [wk(1, 200, 10), wk(2, 200, 8)] },
    ],
    feedback: [{ muscle: 'Chest', soreness: 3 }, { muscle: 'Chest', soreness: 3, joint_pain: 2 }],
  });
  const kinds = warns.map(w => w.kind);
  assert.ok(kinds.includes('strength-2wk')); assert.ok(kinds.includes('missed-sets'));
  assert.ok(kinds.includes('recovery')); assert.ok(kinds.includes('joints')); assert.equal(kinds[0], 'systemic');
  assert.deepEqual(L.slipWarnings({ exercises: [{ name: 'A', muscle: 'Chest', weeks: [wk(1, 100, 10), wk(2, 100, 11)] }] }), []);
}
console.log('SLIP TESTS PASSED');

// Equivalent-effort reps when the weight changes (doc §4.1)
{
  const ex = { load_type: 'weighted', rep_min: 8, rep_max: 30 };
  const prev = { weight: 200, reps: 15, rir: 2 };              // e1RM ≈ 313
  const same = L.repsAtLoad({ prev, ex, weight: 200, targetRir: 2 });
  assert.deepEqual([same.lo, same.hi], [15, 16]);              // same load, same RIR → match 15, aim 16
  const drop = L.repsAtLoad({ prev, ex, weight: 180, targetRir: 2 });
  assert.ok(drop.lo >= 19 && drop.lo <= 21 && !drop.outside);  // lighter → more reps
  const closer = L.repsAtLoad({ prev, ex, weight: 200, targetRir: 1 });
  assert.equal(closer.lo, 16);                                 // 1 RIR closer to failure → +1 rep
  assert.equal(L.repsAtLoad({ prev, ex, weight: 290, targetRir: 2 }).outside, 'heavy');
  assert.equal(L.repsAtLoad({ prev, ex, weight: 100, targetRir: 2 }).outside, 'light');
  const wr = L.weightRange({ prev, ex, targetRir: 2, unit: 'lb' });
  assert.ok(wr.light < 200 && wr.heavy > 200 && wr.heavy % 2.5 === 0 && wr.light % 2.5 === 0);
  // round-trip: the ends of the window land inside the rep range
  assert.ok(L.repsAtLoad({ prev, ex, weight: wr.heavy, targetRir: 2 }).lo >= 8);
  assert.ok(L.repsAtLoad({ prev, ex, weight: wr.light, targetRir: 2 }).lo <= 30);
  assert.equal(L.weightRange({ prev, ex: { load_type: 'bodyweight' }, targetRir: 2 }), null);
}
console.log('RANGE TESTS PASSED');

// Units: canonical pounds, lossless round trips, repeated switching never drifts
{
  for (let kg = 0; kg <= 300; kg += 0.25) assert.equal(L.toUnit(L.fromUnit(kg, 'kg'), 'kg'), Math.round(kg * 100) / 100);
  for (let lb = 0; lb <= 700; lb += 2.5) assert.equal(L.fromUnit(L.toUnit(lb, 'lb'), 'lb'), lb);
  assert.equal(L.fromUnit(100, 'kg'), 220.46);
  assert.equal(L.toUnit(220.46, 'kg'), 100);
  // switch lb → kg → lb → kg 10× : stored value untouched, displays stable
  let stored = 225; for (let i = 0; i < 10; i++) { const kg = L.toUnit(stored, 'kg'); stored = L.fromUnit(kg, 'kg'); }
  assert.ok(Math.abs(stored - 225) < 0.01);
  assert.equal(L.toUnit(null, 'kg'), null); assert.equal(L.fromUnit('', 'kg'), null);
}
console.log('UNIT TESTS PASSED');

// Goals (doc §1.10): hypertrophy unchanged; strength/athletic change reps, RIR and volume only
{
  for (let weeks = 3; weeks <= 8; weeks++) for (let w = 1; w <= weeks; w++) for (const kind of ['compound', 'isolation']) {
    assert.deepEqual(L.targetRir(w, weeks, 'hypertrophy', kind), L.rirForWeek(w, weeks), 'hypertrophy RIR identical');
    assert.deepEqual(L.targetRir(w, weeks, undefined, kind), L.rirForWeek(w, weeks), 'missing goal = hypertrophy');
    const s = L.targetRir(w, weeks, 'strength', kind), a = L.targetRir(w, weeks, 'athletic', kind);
    if (w === weeks) { assert.ok(s.deload && a.deload); continue; }
    assert.ok(s.rir >= 1, 'strength never to failure');
    assert.equal(L.targetRir(w, weeks, 'athletic', 'compound').rir, 3, 'power lifts held at 3 RIR');
    assert.ok(L.targetRir(w, weeks, 'athletic', 'isolation').rir >= 2);
  }
  const press = { kind: 'compound', load_type: 'weighted', rep_min: 8, rep_max: 15 }, curl = { kind: 'isolation', load_type: 'weighted', rep_min: 10, rep_max: 20 };
  assert.deepEqual(L.repRange(press, 'hypertrophy'), { rep_min: 8, rep_max: 15 });
  assert.deepEqual(L.repRange(press, 'strength'), { rep_min: 3, rep_max: 6 });
  assert.deepEqual(L.repRange(curl, 'strength'), { rep_min: 6, rep_max: 12 });
  assert.deepEqual(L.repRange(press, 'athletic'), { rep_min: 3, rep_max: 5 });
  assert.deepEqual(L.repRange({ load_type: 'cardio', rep_min: 1, rep_max: 60 }, 'strength'), { rep_min: 1, rep_max: 60 });
  for (const m of L.MUSCLES) for (const pr of ['focus', 'maintain', 'skip']) for (const f of ['upper', 'lower', 'whole']) {
    const h = L.weeklyTarget(m, pr, f, 'hypertrophy');
    assert.equal(h, L.weeklyTarget(m, pr, f), 'hypertrophy volume identical');
    if (h) { assert.ok(L.weeklyTarget(m, pr, f, 'strength') <= h && L.weeklyTarget(m, pr, f, 'athletic') <= L.weeklyTarget(m, pr, f, 'strength')); }
  }
  assert.equal(L.weeklyTarget('Chest', 'focus', 'upper', 'strength'), 8); // 10 × 0.75
  // strength progression: 3–6 range → weight goes up once reps pass 6
  const sg = L.suggestSet({ prev: { weight: 300, reps: 6, rir: 2 }, ex: { ...press, ...L.repRange(press, 'strength'), equipment: 'Barbell' }, targetRir: 1, prevTargetRir: 2, unit: 'lb' });
  assert.ok(sg.weight > 300 && sg.reps <= 6, 'strength adds load instead of chasing reps');
}
console.log('GOAL TESTS PASSED');

// Preferences (doc §2.2): exclusions, axial avoidance, equipment, favorites/substitutes ranked first
{
  const lib = [
    { id: 'sq', name: 'Back Squat', muscle_group: 'Quads', kind: 'compound', equipment: 'Barbell', load_type: 'weighted', tags: ['axial'] },
    { id: 'hk', name: 'Hack Squat', muscle_group: 'Quads', kind: 'compound', equipment: 'Machine', load_type: 'weighted', tags: ['axial'] },
    { id: 'lp', name: 'Leg Press', muscle_group: 'Quads', kind: 'compound', equipment: 'Machine', load_type: 'weighted', tags: [] },
    { id: 'le', name: 'Leg Extension', muscle_group: 'Quads', kind: 'isolation', equipment: 'Machine', load_type: 'weighted', tags: [] },
    { id: 'bs', name: 'Bulgarian Split Squat', muscle_group: 'Quads', kind: 'compound', equipment: 'Dumbbell', load_type: 'weighted', tags: [] },
    { id: 'rdl', name: 'Romanian Deadlift', muscle_group: 'Hamstrings', kind: 'compound', equipment: 'Barbell', load_type: 'weighted', tags: ['axial'] },
    { id: 'lc', name: 'Lying Leg Curl', muscle_group: 'Hamstrings', kind: 'isolation', equipment: 'Machine', load_type: 'weighted', tags: [] },
    { id: 'bk', name: 'Bike', muscle_group: 'Cardio', kind: 'isolation', equipment: 'Bike', load_type: 'cardio', tags: [] },
  ];
  const none = L.applyPreferences(lib);
  assert.equal(none.library.length, lib.length, 'no prefs → nothing removed');
  const ax = L.applyPreferences(lib, { avoidTags: ['axial'] });
  assert.deepEqual(ax.library.map(e => e.id).sort(), ['bk', 'bs', 'lc', 'le', 'lp']);
  assert.ok(ax.removed.every(e => e.why === 'avoided'));
  const keepHack = L.applyPreferences(lib, { avoidTags: ['axial'], prefs: [{ exercise_id: 'hk', pref: 'favorite' }] });
  assert.ok(!keepHack.library.some(e => e.id === 'hk') && keepHack.removed.find(e => e.id === 'hk').favorite, 'v1.15.1: an avoided area beats a favorite');
  const okHack = L.applyPreferences(lib, { avoidTags: ['axial', 'allow:hk'], prefs: [{ exercise_id: 'hk', pref: 'favorite' }] });
  assert.ok(okHack.library.find(e => e.id === 'hk')?.kept, 'an explicit OK brings it back, marked');
  assert.equal(L.candidatesFor('Quads', okHack.library, okHack.favorites)[0].id, 'hk', 'favorites rank first');
  const sub = L.applyPreferences(lib, { prefs: [{ exercise_id: 'lp', pref: 'exclude', substitute_id: 'bs' }] });
  assert.ok(!sub.library.some(e => e.id === 'lp') && L.candidatesFor('Quads', sub.library, sub.favorites)[0].id === 'bs', 'substitute replaces excluded lift');
  const eq = L.applyPreferences(lib, { equipment: ['Machine'] });
  assert.ok(eq.library.some(e => e.id === 'bk'), 'cardio never equipment-filtered');
  assert.ok(!eq.library.some(e => e.equipment === 'Barbell' || e.equipment === 'Dumbbell'));
  // autofill with axial avoidance never schedules a tagged lift, and still covers the muscles
  const plan = [{ label: 'A', slots: [] }, { label: 'B', slots: [] }];
  const pr = Object.fromEntries(L.MUSCLES.map(m => [m, ['Quads', 'Hamstrings'].includes(m) ? 'focus' : 'skip']));
  const out = L.autofill({ plan, priorities: pr, focus: 'lower', library: ax.library, favorites: ax.favorites, mode: 'all' });
  const ids = out.flatMap(d => d.slots.map(s => s.exerciseId));
  assert.ok(ids.length && !ids.some(id => ['sq', 'hk', 'rdl'].includes(id)), 'no axial lifts generated');
  assert.ok(out.some(d => d.slots.some(s => s.muscle === 'Quads')) && out.some(d => d.slots.some(s => s.muscle === 'Hamstrings')), 'coverage kept');
  // hypertrophy autofill unchanged when no prefs are given
  const a1 = L.autofill({ plan, priorities: pr, focus: 'lower', library: lib, mode: 'all' });
  const a2 = L.autofill({ plan, priorities: pr, focus: 'lower', library: none.library, favorites: none.favorites, mode: 'all' });
  assert.deepEqual(a1, a2, 'empty preferences change nothing');
}
console.log('PREFERENCE TESTS PASSED');

// Warm-ups (doc §4.2): ramp below working weight, rounded to plate jumps, short for isolation, none counted
{
  const squat = { kind: 'compound', load_type: 'weighted', equipment: 'Barbell' };
  const w = L.warmupPlan({ ex: squat, workWeight: 225, unit: 'lb' });
  assert.deepEqual(w.map(x => [x.weight, x.reps]), [[115, 8], [160, 4], [190, 2]]);
  assert.ok(w.every(x => x.weight < 225 && x.weight % 5 === 0));
  assert.ok(L.warmupPlan({ ex: squat, workWeight: 60, unit: 'lb' }).every(x => x.weight >= 45), 'never below the empty bar');
  const curl = { kind: 'isolation', load_type: 'weighted', equipment: 'Dumbbell' };
  assert.equal(L.warmupPlan({ ex: curl, workWeight: 30 }).length, 2);
  assert.equal(L.warmupPlan({ ex: curl, workWeight: 30, firstForMuscle: false })[0].weight, null);
  const kg = L.warmupPlan({ ex: squat, workWeight: 100, unit: 'kg' });
  assert.ok(kg.every(x => x.weight % 2.5 === 0 && x.weight >= 20 && x.weight < 100));
  assert.equal(L.warmupPlan({ ex: { load_type: 'bodyweight' }, workWeight: 0 })[0].reps, 8);
  assert.equal(L.warmupPlan({ ex: { load_type: 'cardio' } })[0].weight, null);
}
console.log('WARM-UP TESTS PASSED');

// Lift status (doc §6.1)
{
  const ser = (...v) => v.map((e, i) => ({ e, date: `2026-10-${10 + i}` }));
  assert.equal(L.liftStatus(ser(100)).status, 'new');
  assert.equal(L.liftStatus(ser(100, 102, 104, 106.5)).status, 'pr');
  assert.equal(L.liftStatus(ser(100, 110, 105, 106)).status, 'regressing');          // 105, 106 both >3% under 110
  assert.equal(L.liftStatus(ser(100, 105, 105.4, 104.8, 105.2)).status, 'stalled');   // best of last 3 within 1% of earlier best
  assert.equal(L.liftStatus(ser(100, 103, 102.5)).status, 'progressing');             // not a PR (103 > 102.5), up vs first
  assert.equal(L.liftStatus(ser(100, 100.5)).status, 'steady');
  // older history counts: a "PR" in the window that doesn't beat the all-time best isn't a PR
  assert.notEqual(L.liftStatus(ser(100, 102, 104), 120).status, 'pr');
  assert.notEqual(L.liftStatus(ser(100, 102, 104), 120).status, 'regressing', 'an old peak alone is not a recent drop');
  // one odd high week long ago doesn't make a steady lift "down" (Pallof Press case)
  assert.notEqual(L.liftStatus(ser(47, 45, 45, 45, 45, 45, 45, 45, 45, 45, 45)).status, 'regressing');
  assert.equal(L.liftStatus(ser(47, 45, 45, 45, 45, 45, 45, 45, 45, 45, 45)).status, 'stalled');
  const st = L.liftStatus(ser(100, 105, 105, 105, 105), null, { name: 'Leg Extension', rir: 2 });
  assert.ok(st.rec.includes('add 1 rep'), 'stalled recommendation is concrete');
  assert.ok(L.liftStatus(ser(100, 110, 105, 106), null, { rir: 1 }).rec.includes('1 RIR'));
}
console.log('LIFT STATUS TESTS PASSED');
{
  const ser = (...v) => v.map((e, i) => ({ e, date: `2026-10-${10 + i}` }));
  assert.equal(L.prsSince(ser(100, 105, 104, 110), null, '2026-10-11').count, 2);   // 105 and 110
  assert.equal(L.prsSince(ser(100, 105, 104, 110), 120, '2026-10-01').count, 0);    // older best of 120 not beaten
  assert.equal(L.prsSince(ser(100, 105, 104, 110), null, '2026-10-13').count, 1);   // only 110 is inside the meso
}
console.log('PR COUNT TESTS PASSED');

// Weekly bests (doc §6.1): heavy/light days don't read as ups and downs; an unfinished light week is ignored
{
  const S = (d, e) => ({ date: d, e });
  const alt = [S('2026-10-05', 256), S('2026-10-08', 233), S('2026-10-12', 256), S('2026-10-15', 238), S('2026-10-19', 263), S('2026-10-22', 244),
               S('2026-10-26', 263), S('2026-10-29', 240), S('2026-11-02', 260), S('2026-11-05', 239)];
  const wb = L.weeklyBest(alt, new Date('2026-11-20T12:00:00'));
  assert.deepEqual(wb.map(x => x.e), [256, 256, 263, 263, 260]);
  assert.ok(!['regressing', 'stalled'].includes(L.liftStatus(wb).status), 'alternating days never read as down');
  const wb2 = L.weeklyBest([...alt, S('2026-11-09', 262), S('2026-11-12', 240)], new Date('2026-11-20T12:00:00'));
  assert.equal(L.liftStatus(wb2).status, 'stalled', 'three flat weeks after the best → stalled');
  const partial = [S('2026-11-09', 260), S('2026-11-17', 230)];   // this week only the light day so far
  assert.deepEqual(L.weeklyBest(partial, new Date('2026-11-18T12:00:00')).map(x => x.e), [260], 'light current week dropped');
  const better = [S('2026-11-09', 260), S('2026-11-17', 270)];
  assert.equal(L.weeklyBest(better, new Date('2026-11-18T12:00:00')).length, 2, 'current week kept when it is already better');
}
console.log('WEEKLY BEST TESTS PASSED');

// Splits (doc §2.0)
{
  const lib = L.MUSCLES.flatMap(m => [0, 1, 2].map(k => ({ id: m + k, name: m + ' ' + k, muscle_group: m, kind: k ? 'isolation' : 'compound', load_type: 'weighted', equipment: 'Machine' })));
  const pr = L.templatePriorities('whole');
  const mk = (split, n) => L.autofill({ plan: Array.from({ length: n }, (_, i) => ({ label: 'Day ' + (i + 1), slots: [] })), priorities: pr, focus: 'whole', library: lib, mode: 'all', split });
  const musclesOn = d => new Set(d.slots.map(s => s.muscle));
  // PPL x6: push days hold only push muscles, etc.; every muscle trained 2×
  const ppl = mk('ppl', 6);
  assert.deepEqual(ppl.map(d => d.label), ['Push', 'Pull', 'Legs', 'Push', 'Pull', 'Legs']);
  for (const d of ppl) for (const m of musclesOn(d)) assert.ok(({ Push: ['Chest', 'Shoulders', 'Triceps'], Pull: ['Back', 'Biceps', 'Traps', 'Forearms'], Legs: ['Quads', 'Hamstrings', 'Glutes', 'Calves', 'Abs'] })[d.label].includes(m), `${m} on ${d.label}`);
  for (const m of ['Chest', 'Back', 'Quads']) assert.equal(ppl.filter(d => musclesOn(d).has(m)).length, 2, `${m} 2×/week on PPL`);
  // Upper/Lower x4
  const ul = mk('upper_lower', 4);
  assert.deepEqual(ul.map(d => d.label), ['Upper', 'Lower', 'Upper', 'Lower']);
  assert.ok(!musclesOn(ul[0]).has('Quads') && !musclesOn(ul[1]).has('Chest'));
  // Full body: every focus muscle on every day
  const fb = mk('full_body', 3);
  for (const d of fb) for (const m of ['Chest', 'Back', 'Quads', 'Hamstrings', 'Glutes', 'Shoulders']) assert.ok(musclesOn(d).has(m), `${m} every day on full body`);
  // Full-body split (default): days differ, big muscles 2×
  const fbs = mk('full_body_split', 4);
  assert.ok(fbs.some(d => !musclesOn(d).has('Chest')), 'not every muscle every day');
  for (const m of ['Chest', 'Back', 'Quads']) assert.ok(fbs.filter(d => musclesOn(d).has(m)).length >= 2);
  // weekly volume identical across splits for the same plan
  const tot = days => days.reduce((a, d) => a + d.slots.reduce((b, s) => b + s.sets, 0), 0);
  assert.equal(tot(mk('ppl', 6)), tot(mk('full_body_split', 6)));
  // recommendations by days available
  assert.equal(L.defaultSplit(6), 'full_body_split'); assert.equal(L.defaultSplit(4), 'full_body_split'); assert.equal(L.defaultSplit(2), 'full_body');
  assert.ok(L.splitsFor(5).some(x => x.id === 'ppl_ul') && !L.splitsFor(5).some(x => x.id === 'ppl'));
  // no split param → original behaviour
  assert.deepEqual(L.autofill({ plan: [{ label: 'Day 1', slots: [] }, { label: 'Day 2', slots: [] }], priorities: pr, focus: 'whole', library: lib, mode: 'all' }).map(d => d.label), ['Day 1', 'Day 2']);
}
console.log('SPLIT TESTS PASSED');

// Weight guardrails
{
  assert.equal(L.weightSanity(225, 2250).kind, 'high'); assert.equal(L.weightSanity(225, 22.5).kind, 'low');
  assert.equal(L.weightSanity(225, 245), null); assert.equal(L.weightSanity(null, 100), null);
  const bb = { kind: 'compound', load_type: 'weighted', equipment: 'Barbell', rep_min: 8, rep_max: 12 };
  const sg = L.suggestSet({ prev: { weight: 45, reps: 3, rir: 0 }, ex: bb, targetRir: 3, prevTargetRir: 3, unit: 'lb' });
  assert.ok(sg.weight >= 45, 'never below the empty bar');
}
console.log('GUARDRAIL TESTS PASSED');

// --- Far-outside-range carry-over re-solves the load (doc §4) ---
{
  const ex = { load_type: 'weighted', equipment: 'Machine', rep_min: 8, rep_max: 15 };
  const a = L.suggestSet({ prev: { weight: 70, reps: 30, rir: 1 }, ex, targetRir: 3, prevTargetRir: 1, unit: 'lb' });
  assert.deepEqual([a.weight, a.reps], [72.5, 15], '70×30 rehab set → 72.5×15 (re-solved, then the +5% weekly cap), not 75×26');
  const a0 = L.suggestSet({ prev: { weight: 70, reps: 30, rir: null }, ex, targetRir: 3, prevTargetRir: 1, unit: 'lb' });
  assert.deepEqual([a0.weight, a0.reps], [a.weight, a.reps], 'v1.30.1: the same set with no RIR stored → same as recorded at its target');
  const a00 = L.suggestSet({ prev: { weight: 70, reps: 30, rir: null }, ex, targetRir: 3, unit: 'lb' });
  assert.deepEqual([a00.weight, a00.reps], [70, 15], 'no RIR and no target → same weight, reps back in range');
  const b = L.suggestSet({ prev: { weight: 200, reps: 3, rir: 1 }, ex, targetRir: 2, unit: 'lb' });
  assert.equal(b.reps, 8); assert.ok(b.weight < 200);
  const c = L.suggestSet({ prev: { weight: 70, reps: 11, rir: 1 }, ex: { ...ex, rep_min: 6, rep_max: 20 }, targetRir: 0, unit: 'lb' });
  assert.deepEqual([c.weight, c.reps], [70, 12], 'normal week unchanged');
  const d = L.suggestSet({ prev: { weight: 100, reps: 17, rir: 2 }, ex, targetRir: 1, unit: 'lb' });
  assert.ok(d.weight === 102.5 && !/Re-set/.test(d.note || ''), 'small overshoot still uses the one-step rule');
  assert.equal(d.reps, 15, 'R75-05: …and the suggested reps stay inside 8–15 (was 16)');
  console.log('RE-SOLVE TESTS PASSED');
}

// --- Meso-aware lift status (doc §6.1 v1.4): hitting the RP plan must never read as "stalled" ---
{
  const ex = { load_type: 'weighted' };
  const mk = (meso, rows) => rows.map(([week, w, r, rir], i) => ({ meso, mesoName: meso, week, date: `2026-${meso === 'VI' ? '09' : '10'}-${String(10 + i * 5).padStart(2, '0')}`,
    e: L.e1rm({ weight: w, reps: r, rir }, ex), raw: L.e1rm({ weight: w, reps: r, rir: 0 }, ex), top: { weight: w, reps: r } }));
  // A real logged bent-over row: +1 rep a week as RIR drops 3→0, both mesos
  const row = [...mk('VI', [[1, 65, 11, 3], [2, 65, 12, 2], [3, 70, 10, 1], [4, 70, 11, 0]]), ...mk('VII', [[1, 70, 9, 3], [2, 70, 10, 2], [3, 70, 11, 1], [4, 70, 12, 0]])];
  const old = L.liftStatus(row.filter(x => x.meso === 'VII').map(x => ({ e: x.e, date: x.date })), null);
  assert.equal(old.status, 'stalled', 'the OLD rule called this stalled — the bug');
  const st = L.mesoStatus(row, null, { name: 'Row' });
  assert.equal(st.status, 'progressing', 'hitting +1 rep/week as RIR drops = On track');
  assert.equal(st.vs.text, 'vs VI week 4: +1 rep at the same weight.');
  // genuinely flat for 2 weeks while RIR dropped → stalled
  assert.equal(L.mesoStatus(mk('X', [[1, 100, 10, 3], [2, 100, 10, 2], [3, 100, 10, 1]])).status, 'stalled');
  // one flat week → Held; one bad week → Dipped (no flag)
  assert.equal(L.mesoStatus(mk('X', [[1, 100, 10, 3], [2, 100, 10, 2]])).status, 'steady');
  assert.equal(L.mesoStatus(mk('X', [[1, 100, 10, 3], [2, 105, 10, 2], [3, 105, 8, 1]])).status, 'dip');
  // two weeks well below the meso's best → Down
  assert.equal(L.mesoStatus(mk('X', [[1, 100, 12, 3], [2, 100, 10, 2], [3, 100, 10, 1]])).status, 'regressing');
  // first week of a new meso → New, with the comparison to last meso
  const nw = L.mesoStatus([...mk('VI', [[1, 65, 11, 3], [4, 70, 11, 0]]), ...mk('VII', [[1, 70, 8, 3]])]);
  assert.equal(nw.status, 'new'); assert.ok(nw.vs && nw.vs.week === 1);
  // PRs counted inside one meso on the RIR-adjusted estimate
  assert.equal(L.prsInMeso(row, null, 'VII').count, 1, 'Meso B week 1 (70×9 @3) beat Meso A best (70×11 @0) on the RIR-adjusted estimate');
  assert.equal(L.prsInMeso([...row, ...mk('VII', [[5, 80, 12, 0]])], null, 'VII').count, 2);
  console.log('MESO STATUS TESTS PASSED');
}

// --- Load vs rep progression (doc §4.0), from a real logged meso ---
{
  const sled = { name: 'Sled push', load_type: 'weighted', equipment: 'Barbell', rep_min: 5, rep_max: 30 };
  const m = L.progressionMode([{ weight: 305, reps: 27 }, { weight: 315, reps: 27 }], sled, 'lb');
  assert.deepEqual(m, { mode: 'load', step: 7.5 }, 'his jump was +10; v1.23.1: a step is ~2.5% of the load (315 → 7.5 lb), no flat 5 lb limit');
  const a = L.suggestSet({ prev: { weight: 315, reps: 27, rir: 1 }, ex: sled, targetRir: 0, unit: 'lb', mode: m });
  // WL-002 (owner decision 2027-01-02): the step is still 7.5 lb here, but no automatic raise passes +5 lb (was 322.5 × 27)
  assert.deepEqual([a.weight, a.reps], [320, 27], 'sled: 315×27 → 320×27 (+5 lb ceiling; the 7.5 lb step is cut to 5)');
  const row = { name: 'Barbell Bent Over Row', load_type: 'weighted', equipment: 'Barbell', rep_min: 6, rep_max: 20 };
  const r = L.suggestSet({ prev: { weight: 70, reps: 11, rir: 1 }, ex: row, targetRir: 0, unit: 'lb', mode: L.progressionMode([{ weight: 70, reps: 10 }, { weight: 70, reps: 11 }], row, 'lb') });
  assert.deepEqual([r.weight, r.reps], [70, 12], 'row keeps adding reps');
  const pd = { name: 'Pec Dec Flye', load_type: 'weighted', equipment: 'Machine', rep_min: 8, rep_max: 15 };
  const p = L.suggestSet({ prev: { weight: 185, reps: 8, rir: 1 }, ex: pd, targetRir: 0, unit: 'lb', mode: L.progressionMode([{ weight: 180, reps: 8 }, { weight: 185, reps: 8 }], pd, 'lb') });
  // PRG-03 (2026-12-30): 187.5 × 8 @ 0 would be easier than "Pushed"'s 185 × 9 @ 0 — the capped step's remainder is a rep
  assert.deepEqual([p.weight, p.reps], [187.5, 9], 'pec dec: 185×8 → 187.5×9 (2.5% of 185 rounds down to 2.5 lb; the rest of the effort step as a rep)');
  // several changes: majority decides; reps at the top of the range force weight; tiny loads use reps
  assert.equal(L.progressionMode([{ weight: 100, reps: 8 }, { weight: 105, reps: 8 }, { weight: 105, reps: 9 }, { weight: 110, reps: 9 }], pd, 'lb').mode, 'load');
  assert.equal(L.progressionMode([{ weight: 100, reps: 13 }, { weight: 100, reps: 15 }], pd, 'lb').mode, 'load', 'at rep max → add weight');
  assert.equal(L.progressionMode([{ weight: 20, reps: 10 }, { weight: 22.5, reps: 10 }], pd, 'lb').mode, 'reps', '2.5 lb is >5% of 22.5 lb → reps');
  assert.equal(L.loadStep(315, sled, 'lb'), 7.5, 'v1.23.1: 2.5% of 315, no flat 5 lb'); assert.equal(L.loadStep(400, pd, 'lb'), 10, '2.5% of 400'); assert.equal(L.loadStep(100, pd, 'lb'), 2.5); assert.equal(L.loadStep(100, pd, 'kg'), 2.5);
  assert.equal(L.loadStep(400, pd, 'lb', 2.5), 2.5, 'never more than his usual jump');
  assert.equal(L.progressionMode([], pd, 'lb').mode, 'load'); assert.equal(L.progressionMode([], row, 'lb').mode, 'reps');
  const d = L.suggestSet({ prev: { weight: 315, reps: 27, rir: 0 }, ex: sled, targetRir: 4, deload: true, unit: 'lb', mode: m });
  assert.equal(d.weight, 250, 'deload, first day for the muscle: 80% of 315 = 252 → 250 (5 lb steps), never heavier');
  assert.equal(d.reps, 14, 'deload, first day: half the reps (27 → 14)');
  console.log('PROGRESSION MODE TESTS PASSED');
}

// --- Feedback sets the progression speed (doc §4.3) ---
{
  const sled = { name: 'Sled push', load_type: 'weighted', equipment: 'Barbell', rep_min: 5, rep_max: 30 };
  const m = { mode: 'load', step: 5 }, prev = { weight: 315, reps: 27, rir: 1 }, base = { prev, ex: sled, targetRir: 0, unit: 'lb', mode: m };
  const S = fb => L.progressionSpeed(fb);
  assert.equal(S(null).speed, 'normal'); assert.equal(S({ workload: 1, pump: 2 }).speed, 'normal');
  assert.equal(S({ workload: 0, pump: 0, soreness: 0, joint_pain: 0 }).speed, 'fast'); assert.equal(S({ workload: 2 }).speed, 'slow');
  assert.equal(S({ workload: 0, pump: 0, soreness: 0 }).speed, 'normal', 'v1.23.1: joint pain not answered → no faster progression');
  assert.equal(S({ workload: 3 }).speed, 'hold'); assert.equal(S({ workload: 0, joint_pain: 2 }).speed, 'hold');
  const n = L.suggestSet({ ...base, speed: S({ workload: 1 }) }), f = L.suggestSet({ ...base, speed: S({ workload: 0, pump: 0, soreness: 0, joint_pain: 0 }) });
  const sl = L.suggestSet({ ...base, speed: S({ workload: 2 }) }), h = L.suggestSet({ ...base, speed: S({ workload: 3 }) });
  assert.deepEqual([n.weight, n.reps], [320, 27], 'normal: +5 lb');
  assert.deepEqual([f.weight, f.reps], [320, 27], 'easy but a 0-RIR week: no faster jump (guardrail)');
  const f1 = L.suggestSet({ ...base, prev: { weight: 315, reps: 27, rir: 2 }, targetRir: 1, speed: S({ workload: 0, pump: 0, soreness: 0, joint_pain: 0 }) });
  // WL-002/003: was 325 × 27 (+10 lb, two 5 lb steps). Now "Easy" alone gives one step, and even a cleared faster week
  // (logged improvement, fastOk) stops at the +5 lb ceiling.
  assert.deepEqual([f1.weight, f1.reps], [320, 27], 'easy at 1 RIR: +5 lb (the ceiling)');
  const f2 = L.suggestSet({ ...base, prev: { weight: 315, reps: 27, rir: 2 }, targetRir: 1, fastOk: true, speed: S({ workload: 0, pump: 0, soreness: 0, joint_pain: 0 }) });
  assert.deepEqual([f2.weight, f2.reps], [320, 27], 'easy at 1 RIR with logged improvement: still +5 lb at most');
  assert.deepEqual([sl.weight, sl.reps], [315, 28], 'pushed limit: same weight, +1 rep');
  assert.deepEqual([h.weight, h.reps], [315, 27], 'too much: hold');
  const row = { name: 'Row', load_type: 'weighted', equipment: 'Barbell', rep_min: 6, rep_max: 20 }, rb = { prev: { weight: 70, reps: 11, rir: 1 }, ex: row, targetRir: 0, unit: 'lb', mode: { mode: 'reps', step: 5 } };
  assert.equal(L.suggestSet({ ...rb, speed: S({ workload: 1 }) }).reps, 12);
  assert.equal(L.suggestSet({ ...rb, speed: S({ workload: 0 }) }).reps, 12, 'easy but 0 RIR week: normal +1');
  // WL-003 (D3): "Easy" alone gives the normal +1 (was 13); with logged improvement (fastOk) the faster +2
  assert.equal(L.suggestSet({ ...rb, prev: { weight: 70, reps: 11, rir: 2 }, targetRir: 1, speed: S({ workload: 0, soreness: 0, joint_pain: 0 }) }).reps, 12, 'easy at 1 RIR, no logged evidence: +1 rep');
  assert.equal(L.suggestSet({ ...rb, prev: { weight: 70, reps: 11, rir: 2 }, targetRir: 1, fastOk: true, speed: S({ workload: 0, soreness: 0, joint_pain: 0 }) }).reps, 13, 'easy at 1 RIR with logged improvement: +2 reps');
  // v1.32.0 (owner decision 2026-12-21): "Pushed my limit" no longer cancels the effort step (it used to keep 11).
  assert.equal(L.suggestSet({ ...rb, speed: S({ workload: 2 }) }).reps, 12, 'pushed limit: the effort step is kept (+1 rep at 0 RIR)');
  const small = L.suggestSet({ prev: { weight: 50, reps: 10, rir: 2 }, ex: { load_type: 'weighted', equipment: 'Machine', rep_min: 8, rep_max: 15 }, targetRir: 1, unit: 'lb', mode: { mode: 'load', step: 2.5 }, speed: S({ workload: 0, soreness: 0, joint_pain: 0 }) });
  assert.equal(small.weight, 52.5, 'fast never jumps more than ~5% (50 → 52.5, not 55)');
  assert.equal(L.suggestSet({ ...base, deload: true, targetRir: 4, speed: S({ workload: 0 }) }).weight, 250, 'deload unaffected by speed');
  // v1.9.1: faster only when too easy AND never sore; every automatic raise ≤ 5 lb (10 lb on a faster week)
  assert.equal(S({ workload: 0, pump: 0 }).speed, 'normal', 'easy but soreness unknown → normal');
  assert.equal(S({ workload: 0, soreness: 1 }).speed, 'normal', 'easy but got sore → normal');
  assert.equal(S({ workload: 0, soreness: 0, joint_pain: 0 }).speed, 'fast');
  const heavy = { name: 'Leg press', load_type: 'weighted', equipment: 'Machine', rep_min: 8, rep_max: 15 };
  const drop2 = L.suggestSet({ prev: { weight: 400, reps: 10, rir: 3 }, ex: heavy, targetRir: 1, unit: 'lb', mode: { mode: 'load', step: 5 } });
  // v1.23.1 (owner choice, audit LOG-01): no flat 5 lb limit — a step is ~2.5% of the load, never more than +5% a week
  // WL-002 (owner decision 2027-01-02): the 2.5% step (10 lb at 400) is cut to the +5 lb ceiling (was 410); reps cover the rest
  assert.deepEqual([drop2.weight, drop2.reps], [405, 12], 'two-RIR drop on 400 lb: +5 lb, reps cover the rest of the effort step');
  const big10 = L.suggestSet({ prev: { weight: 400, reps: 10, rir: 3 }, ex: heavy, targetRir: 1, unit: 'lb', mode: { mode: 'load', step: 10 } });
  assert.equal(big10.weight, 405, 'a big observed step is held to the +5 lb ceiling (was 410)');
  const fastHeavy = L.suggestSet({ prev: { weight: 400, reps: 10, rir: 3 }, ex: heavy, targetRir: 1, unit: 'lb', mode: { mode: 'load', step: 5 }, fastOk: true, speed: S({ workload: 0, soreness: 0, joint_pain: 0 }) });
  assert.equal(fastHeavy.weight, 405, 'a cleared faster week: still +5 lb at most (was up to 420), got ' + fastHeavy.weight);
  const over = L.suggestSet({ prev: { weight: 400, reps: 25, rir: 1 }, ex: heavy, targetRir: 0, unit: 'lb', mode: { mode: 'reps', step: 5 } });
  assert.ok(over.weight - 400 <= 5, 'far above the rep range: still ≤ +5 lb, got ' + over.weight);
  const kg = L.suggestSet({ prev: { weight: 180, reps: 10, rir: 3 }, ex: heavy, targetRir: 1, unit: 'kg', mode: { mode: 'load', step: 5 } });
  // WL-002 (D2): the strict 5 lb equivalent is 2.268 kg → one 1.25 kg step (was 183.75)
  assert.equal(kg.weight, 181.25, 'kg: +1.25 kg (2.268 kg ceiling, gym steps of 1.25)');
  // the owner's examples: 300 lb leg press, 185 bench, 40 lb curl, 15 lb lateral raise
  const lp = L.suggestSet({ prev: { weight: 300, reps: 10, rir: 3 }, ex: heavy, targetRir: 2, unit: 'lb', mode: { mode: 'load', step: 7.5 } });
  assert.equal(lp.weight, 305, 'leg press 300 → 305 (the 7.5 lb step is cut to the +5 lb ceiling; was 307.5)');
  const bench = { name: 'Bench', load_type: 'weighted', equipment: 'Barbell', rep_min: 6, rep_max: 10 };
  assert.equal(L.suggestSet({ prev: { weight: 185, reps: 8, rir: 3 }, ex: bench, targetRir: 2, unit: 'lb', mode: { mode: 'load', step: 2.5 } }).weight, 187.5, 'bench 185 → 187.5');
  const curl = { name: 'DB curl', load_type: 'weighted', equipment: 'Dumbbell', rep_min: 8, rep_max: 15 };
  const cu = L.suggestSet({ prev: { weight: 40, reps: 15, rir: 2 }, ex: curl, targetRir: 1, unit: 'lb', mode: { mode: 'load', step: 5 } });
  assert.equal(cu.weight, 40, 'curl 40 → 45 is +12.5%: no automatic jump');
  assert.ok(/more than the 5% the app adds in a week, so the weight holds here for safety/.test(cu.note || '') && cu.reps === 15, 'and it says why, holding at the top: ' + cu.note);
  assert.equal(L.safeMax(15, curl, 'lb'), 15, 'lateral raise 15 → 20 (+33%): no automatic jump');
  assert.ok(L.loadJumpTooBig(40, curl, 'lb') && !L.loadJumpTooBig(300, heavy, 'lb'));
  assert.equal(L.safeMax(300, { ...heavy, equipment: 'Machine' }, 'lb'), 305, 'WL-002: was 307.5');
  console.log('PROGRESSION SPEED TESTS PASSED');
}

// --- Injury guardrails (doc §4.5) ---
{
  const m = { load_type: 'weighted', equipment: 'Machine', rep_min: 8, rep_max: 15 };
  const S = fb => L.progressionSpeed(fb);
  // weekly cap: +5% (or one step on light loads)
  const big = L.suggestSet({ prev: { weight: 100, reps: 10, rir: 3 }, ex: m, targetRir: 1, unit: 'lb', mode: { mode: 'load', step: 10 } });
  assert.equal(big.weight, 102.5, 'v1.23.1: +20 lb planned on 100 → one ~2.5% step'); assert.match(big.note, /^\+2\.5 lb.*at most 5 lb and 5% a week/);
  const light = L.suggestSet({ prev: { weight: 20, reps: 10, rir: 1 }, ex: m, targetRir: 0, unit: 'lb', mode: { mode: 'load', step: 2.5 } });
  assert.equal(light.weight, 20, 'v1.23.1 (owner choice): a step that is >5% of a light load is not automatic — reps instead');
  // meso ceiling: +20% over week 1, then reps instead
  const ce = L.suggestSet({ prev: { weight: 120, reps: 10, rir: 1 }, ex: m, targetRir: 0, unit: 'lb', mode: { mode: 'load', step: 2.5 }, mesoStart: 100 });
  assert.deepEqual([ce.weight, ce.reps], [120, 11], 'at the +20% ceiling → reps instead'); assert.match(ce.note, /ceiling/);
  // no faster jumps on spinal-loading lifts or with any joint pain
  const ax = L.suggestSet({ prev: { weight: 200, reps: 8, rir: 2 }, ex: { ...m, tags: ['axial'] }, targetRir: 1, unit: 'lb', mode: { mode: 'load', step: 5 }, speed: S({ workload: 0, soreness: 0 }) });
  assert.equal(ax.weight, 205, 'axial lift: normal step only');
  assert.equal(S({ workload: 0, joint_pain: 1 }).speed, 'normal', 'any joint pain → no faster jumps');
  // rep jump never more than +2 at the same or heavier weight
  const r = L.suggestSet({ prev: { weight: 50, reps: 8, rir: 3 }, ex: { ...m, equipment: 'Dumbbell' }, targetRir: 0, unit: 'lb' });
  assert.equal(r.reps, 10, '+3 RIR drop would be +3 reps → capped at +2');
  console.log('INJURY GUARDRAIL TESTS PASSED');
}

// --- Review #2: low joint pain limits volume increases ---
{
  assert.equal(L.setAdjustment({ R: 0, L: 0, J: 0, P: 0, F: 0, stalls: 3 }).delta, 2, 'long stall, everything great → +2');
  assert.equal(L.setAdjustment({ R: 0, L: 0, J: 1, P: 0, F: 0, stalls: 3 }).delta, 0, 'any joint pain → no set added (R75-01: was at most +1)');
  console.log('JOINT PAIN VOLUME TESTS PASSED');
}

// --- v1.9 training engine: priorities, time fitting, weekly volume cap, explanations, step sizes ---
{
  // priorities
  assert.deepEqual(L.PRIORITIES, ['emphasize', 'grow', 'maintain', 'skip']);
  assert.equal(L.normPriority('focus', 'upper'), 'emphasize'); assert.equal(L.normPriority('focus', 'whole'), 'grow');
  assert.equal(L.weeklyTarget('Chest', 'emphasize', 'custom', 'hypertrophy'), 10);
  assert.equal(L.weeklyTarget('Chest', 'grow', 'custom', 'hypertrophy'), 8);
  assert.equal(L.weeklyTarget('Chest', 'maintain', 'custom', 'hypertrophy'), 4);
  // volume rules by priority
  const good = { R: 0, L: 1, J: 0, P: 2, F: 0, stalls: 2 };
  assert.equal(L.setAdjustment({ ...good, priority: 'emphasize' }).delta, 1);
  assert.equal(L.setAdjustment({ ...good, priority: 'grow' }).delta, 1, 'grow: performance flat → +1');
  const g = L.setAdjustment({ ...good, F: 1, priority: 'grow' });
  assert.equal(g.delta, 0, 'grow: performance up → hold'); assert.match(g.why, /no extra volume is needed yet/);
  assert.equal(L.setAdjustment({ ...good, priority: 'maintain' }).delta, 0);
  assert.equal(L.setAdjustment({ R: 0, L: 0, J: 0, P: 0, F: 0, stalls: 5, priority: 'grow' }).delta, 1, 'grow never jumps +2');
  assert.ok(L.setAdjustment({ R: 3 }).why.length > 10, 'every rule explains itself');
  // weekly cap: two sessions can't add 4 sets in one week
  const ex = [{ id: 'a', target_sets: 3 }];
  assert.deepEqual(L.distributeDelta(ex, 2, { sessionTotal: 3, weeklyTotal: 10, prevWeeklyTotal: 8 }), [], 'already +2 this week → nothing more');
  assert.equal(L.distributeDelta(ex, 2, { sessionTotal: 3, weeklyTotal: 9, prevWeeklyTotal: 8 })[0].target_sets, 4, 'room for +1 only');
  // time fitting on every split, 2–6 days, 60/75/90 minutes
  const lib = []; let k = 0;
  for (const m of L.MUSCLES) for (const kind of ['compound', 'isolation', 'isolation']) lib.push({ id: 'x' + k++, name: m + k, muscle_group: m, kind, load_type: 'weighted' });
  for (const days of [2, 3, 4, 5, 6]) for (const sp of L.splitsFor(days)) for (const focus of ['whole', 'upper', 'lower']) for (const minutes of [60, 75, 90]) {
    const pr = L.templatePriorities(focus);
    const raw = L.autofill({ plan: Array.from({ length: days }, (_, i) => ({ label: 'Day ' + (i + 1), slots: [] })), priorities: pr, focus, library: lib, mode: 'all', goal: 'hypertrophy', split: sp.id });
    const f = L.fitToTime(raw, { minutes, priorities: pr, focus, library: lib });
    for (const [i, d] of f.days.entries()) {
      assert.ok(f.minutes[i] <= minutes + 2, `${days}d ${sp.id} ${focus} ${minutes}min: day ${i + 1} is ${f.minutes[i]} min`);
      const per = {}; for (const s of d.slots) per[s.muscle] = (per[s.muscle] || 0) + s.sets;
      assert.ok(Object.values(per).every(n => n <= L.SESSION_MUSCLE_CAP), 'no muscle over 10 sets in a session');
    }
  }
  // lowest priority is trimmed first
  const pr = { ...L.templatePriorities('upper') };
  const raw = L.autofill({ plan: [{ label: 'A', slots: [] }, { label: 'B', slots: [] }], priorities: pr, focus: 'upper', library: lib, mode: 'all', goal: 'hypertrophy', split: 'full_body' });
  const f = L.fitToTime(raw, { minutes: 75, priorities: pr, focus: 'upper', library: lib });
  const placedBefore = L.placedSets(raw), placedAfter = L.placedSets(f.days);
  assert.equal(placedAfter.Chest, placedBefore.Chest, 'emphasized chest untouched while maintain muscles can be cut');
  assert.ok(Object.keys(f.trimmed).every(m => L.normPriority(pr[m], 'upper') !== 'emphasize'));
  console.log('V1.9 ENGINE TESTS PASSED');
}

// --- v1.10: per-exercise feedback combined with the muscle rating (doc §4.3) ---
{
  const S = L.liftSpeed, sp = (e, m) => S(e, m).speed;
  const mOk = { workload: 1, joint_pain: 0, soreness: 1 }, mEasy = { workload: 0, joint_pain: 0, soreness: 0 };
  assert.equal(sp(null, mOk), 'normal', 'no exercise rating → muscle only');
  assert.equal(sp(null, { workload: 0, joint_pain: 0, soreness: 0 }), 'fast', 'old data: muscle-only fast still works');
  assert.equal(sp({ workload: 1, joint_pain: 0 }, mOk), 'normal');
  assert.equal(sp({ workload: 2, joint_pain: 0 }, mOk), 'slow', 'pushed on this exercise → slower');
  assert.equal(sp({ workload: 3, joint_pain: 0 }, mOk), 'hold', 'too much on this exercise → hold');
  assert.equal(sp({ workload: 1, joint_pain: 2 }, mOk), 'hold', 'joint pain on this exercise → hold');
  assert.match(S({ workload: 1, joint_pain: 2 }, mOk).why, /this exercise/);
  // muscle joint pain that belonged to another lift: this pain-free lift slows, it doesn't hold
  assert.equal(sp({ workload: 1, joint_pain: 0 }, { workload: 1, joint_pain: 2 }), 'slow');
  assert.equal(sp({ workload: 1, joint_pain: 2 }, { workload: 1, joint_pain: 2 }), 'hold', 'the lift that hurt holds');
  assert.equal(sp({ workload: 1, joint_pain: 0 }, { workload: 3, joint_pain: 0 }), 'hold', 'muscle "Too much" holds every lift');
  assert.equal(sp({ workload: 0, joint_pain: 0 }, { workload: 2, joint_pain: 0 }), 'slow', 'muscle pushed caps an easy exercise');
  // faster needs both easy + never sore + no pain anywhere
  assert.equal(sp({ workload: 0, joint_pain: 0 }, mEasy), 'fast');
  assert.equal(sp({ workload: 0, joint_pain: 0 }, mOk), 'normal', 'exercise easy, muscle not → normal');
  assert.equal(sp({ workload: 1, joint_pain: 0 }, mEasy), 'normal', 'muscle easy, exercise not → normal');
  assert.equal(sp({ workload: 0, joint_pain: 1 }, mEasy), 'normal', 'any exercise joint pain → no faster');
  assert.equal(sp({ workload: 0, joint_pain: 0 }, { ...mEasy, soreness: 2 }), 'normal', 'got sore → no faster');
  // plugs into suggestSet
  const sled = { name: 'Sled push', load_type: 'weighted', equipment: 'Barbell', rep_min: 5, rep_max: 30 };
  const base = { prev: { weight: 315, reps: 27, rir: 2 }, ex: sled, targetRir: 1, unit: 'lb', mode: { mode: 'load', step: 5 } };
  // WL-002/003 (was 325, +10): at 315 lb the +5 lb ceiling leaves no room for a faster step, with or without evidence
  assert.equal(L.suggestSet({ ...base, speed: S({ workload: 0, joint_pain: 0 }, mEasy) }).weight, 320, 'both easy + never sore → +5 (ceiling)');
  assert.equal(L.suggestSet({ ...base, fastOk: true, speed: S({ workload: 0, joint_pain: 0 }, mEasy) }).weight, 320, 'and with logged improvement → still +5');
  // where the step is 2.5 lb (150 lb), the faster week is +5 instead of +2.5 — only with logged improvement (fastOk)
  const b150 = { ...base, prev: { weight: 150, reps: 20, rir: 2 }, mode: { mode: 'load', step: 2.5 } };
  assert.equal(L.suggestSet({ ...b150, speed: S({ workload: 0, joint_pain: 0 }, mEasy) }).weight, 152.5, 'Easy alone at 150 lb → +2.5');
  assert.equal(L.suggestSet({ ...b150, fastOk: true, speed: S({ workload: 0, joint_pain: 0 }, mEasy) }).weight, 155, 'Easy + logged improvement at 150 lb → +5');
  assert.equal(L.suggestSet({ ...base, speed: S({ workload: 1, joint_pain: 0 }, mEasy) }).weight, 320, 'normal → +5');
  assert.equal(L.suggestSet({ ...base, speed: S({ workload: 1, joint_pain: 2 }, mOk) }).weight, 315, 'exercise joint pain → hold');
  console.log('EXERCISE FEEDBACK TESTS PASSED');
}

// ---------- v1.11.1: RP comparison + audit fixes ----------
{
  // Audit B: templates never emphasize more than MAX_EMPHASIZE muscles.
  for (const f of ['upper', 'lower', 'whole', 'custom']) {
    const n = Object.values(L.templatePriorities(f)).filter(p => p === 'emphasize').length;
    assert.ok(n <= L.MAX_EMPHASIZE, `${f} emphasizes ${n}`);
  }
  assert.equal(L.templatePriorities('upper').Biceps, 'grow');
  assert.equal(L.templatePriorities('upper').Quads, 'maintain');
  assert.equal(L.templatePriorities('lower').Calves, 'grow');

  // Audit A: missing performance is not a plateau.
  assert.equal(L.setAdjustment({ R: 0, L: 1, J: 0, P: 2, F: null, priority: 'grow' }).delta, 0, 'grow + no F → hold');
  assert.equal(L.setAdjustment({ R: 0, L: 1, J: 0, P: 2, F: 0, stalls: 2, priority: 'grow' }).delta, 1, 'grow + flat F twice → +1');
  // +2 needs a rated low pump and a performance comparison; a skipped pump is not "low stimulus".
  assert.equal(L.setAdjustment({ R: 0, L: 0, J: 0, P: null, F: 0, stalls: 3 }).delta, 1, 'pump not rated → +1 max');
  assert.equal(L.setAdjustment({ R: 0, L: 0, J: 0, P: 1, F: null, stalls: 3 }).delta, 0, 'no performance → hold (v1.16)');
  assert.equal(L.setAdjustment({ R: 0, L: 0, J: 0, P: 1, F: 0, stalls: 3 }).delta, 2);

  // RP comparison (a real meso's wk 3, deadlift): a capped "re-set" must re-solve reps for the capped weight.
  const dl = { name: 'Deadlift', load_type: 'weighted', equipment: 'Barbell', kind: 'compound', rep_min: 3, rep_max: 8, tags: ['axial'] };
  const s = L.suggestSet({ prev: { weight: 95, reps: 12, rir: 1 }, ex: dl, targetRir: 0, prevTargetRir: 1, unit: 'lb',
    mode: L.progressionMode([{ weight: 105, reps: 7 }, { weight: 95, reps: 12 }], dl, 'lb'), speed: { speed: 'normal' }, mesoStart: 105 });
  // R75-05 (LOG-01): suggested reps stay inside 3–8 even here (was ≥ 12); the note says what weight would match by hand
  assert.equal(s.weight, 97.5); assert.equal(s.reps, 8, `reps ${s.reps} stay inside the 3–8 range`);
  assert.match(s.note || '', /bigger jump than the app makes automatically \(at most 5 lb and 5% a week\) — about \d+(\.\d+)? lb would fit 3–8/);
  assert.ok(!/Re-set/.test(s.note), 'no contradictory "re-set" note once capped');
  // the window includes the reps you actually work at
  const w = L.weightRange({ prev: { weight: 95, reps: 12, rir: 1 }, ex: dl, targetRir: 0, unit: 'lb' });
  assert.ok(w.light <= 97.5 && w.heavy >= 97.5, JSON.stringify(w));
  // a load step on a light dumbbell re-targets reps; a small step (rounding noise) keeps them
  const row = { name: 'DB row', load_type: 'weighted', equipment: 'Dumbbell', kind: 'compound', rep_min: 6, rep_max: 12, tags: [] };
  const r1 = L.suggestSet({ prev: { weight: 45, reps: 12, rir: 2 }, ex: row, targetRir: 1, unit: 'lb', mode: { mode: 'load', step: 5 }, speed: { speed: 'normal' } });
  assert.deepEqual([r1.weight, r1.reps], [45, 12], 'v1.23.1: 45 → 50 is +11%: hold at the top of the range, no reps past it');
  // PRG-07 (2026-12-30): the safe hold explains itself and no longer suggests a manual increase
  assert.ok(/the next weight \(50 lb\) is \+11%, more than the 5% the app adds in a week, so the weight holds here for safety/.test(r1.note), r1.note);
  assert.ok(!/by hand|step up|go heavier/i.test(r1.note), 'PRG-07: no manual-increase suggestion — ' + r1.note);
  const cr = { name: 'Rope crunch', load_type: 'weighted', equipment: 'Cable', kind: 'isolation', rep_min: 6, rep_max: 20, tags: [] };
  const r2 = L.suggestSet({ prev: { weight: 57.5, reps: 7, rir: 1 }, ex: cr, targetRir: 0, unit: 'lb', mode: { mode: 'load', step: 2.5 }, speed: { speed: 'normal' } });
  assert.deepEqual([r2.weight, r2.reps], [60, 7]);
  console.log('V1.11.1 FIX TESTS PASSED');
}

// ---------- Longitudinal simulation (audit §6): 10 profiles × 6 weeks ----------
// A simulated lifter does exactly what's suggested and reports a feedback profile. Invariants:
//  - an automatic weekly raise is ≤ 5 lb (≤ 10 lb only on a "faster" week), ≤ +20% over week 1
//  - reps never jump more than +2 at a weight that isn't lighter
//  - the demand (e1RM needed to hit the suggestion at target RIR) never rises more than ~8% in a week
//  - a weight increase never comes with fewer reps unless the effort model says it's equivalent or easier
//  - joint pain / "too much" never gets a heavier weight; the deload is never heavier or longer than last week
{
  const e1 = (w, r, rir) => w * (1 + (r + rir) / 30);
  const exs = [
    { name: 'Pec deck', load_type: 'weighted', equipment: 'Machine', kind: 'isolation', rep_min: 8, rep_max: 15, tags: [] },
    { name: 'Row', load_type: 'weighted', equipment: 'Dumbbell', kind: 'compound', rep_min: 6, rep_max: 12, tags: [] },
    { name: 'Squat', load_type: 'weighted', equipment: 'Barbell', kind: 'compound', rep_min: 5, rep_max: 10, tags: ['axial'] },
    { name: 'Lateral raise', load_type: 'weighted', equipment: 'Dumbbell', kind: 'isolation', rep_min: 10, rep_max: 20, tags: [] },
    { name: 'Deadlift (worked high)', load_type: 'weighted', equipment: 'Barbell', kind: 'compound', rep_min: 3, rep_max: 8, tags: ['axial'] },
  ];
  const profiles = [
    { name: 'beginner, easy', start: [100, 10], fb: () => ({ workload: 0, joint_pain: 0, soreness: 0 }) },
    { name: 'normal', start: [135, 8], fb: () => ({ workload: 1, joint_pain: 0, soreness: 1 }) },
    { name: 'pushed', start: [60, 12], fb: () => ({ workload: 2, joint_pain: 0, soreness: 1 }) },
    { name: 'too much', start: [200, 6], fb: () => ({ workload: 3, joint_pain: 0, soreness: 2 }) },
    { name: 'joint pain wk3+', start: [80, 9], fb: wk => ({ workload: 1, joint_pain: wk >= 3 ? 2 : 0, soreness: 1 }) },
    { name: 'no feedback', start: [45, 11], fb: () => null },
    { name: 'light dumbbell', start: [15, 12], fb: () => ({ workload: 1, joint_pain: 0, soreness: 1 }) },
    { name: 'high reps', start: [95, 12], fb: () => ({ workload: 1, joint_pain: 0, soreness: 1 }) },
    { name: 'heavy', start: [315, 5], fb: () => ({ workload: 1, joint_pain: 0, soreness: 1 }) },
    { name: 'mixed', start: [120, 9], fb: wk => (wk % 2 ? { workload: 0, joint_pain: 0, soreness: 0 } : { workload: 2, joint_pain: 1, soreness: 2 }) },
  ];
  let checks = 0;
  for (const P of profiles) for (const ex of exs) {
    if (ex.equipment === 'Barbell' && P.start[0] < 45) continue;   // no barbell is lighter than the bar
    const weeks = 6, trail = [];
    let prev = { weight: P.start[0], reps: P.start[1], rir: L.rirForWeek(1, weeks).rir };
    trail.push({ weight: prev.weight, reps: prev.reps });
    for (let wk = 2; wk <= weeks; wk++) {
      const t = L.rirForWeek(wk, weeks), fb = P.fb(wk - 1);
      const speed = L.liftSpeed(fb, fb);
      const s = L.suggestSet({ prev, ex, targetRir: t.rir, prevTargetRir: prev.rir, deload: t.deload, unit: 'lb',
        mode: L.progressionMode(trail, ex, 'lb'), speed, mesoStart: trail[0].weight });
      const tag = `${P.name} / ${ex.name} wk${wk}: ${prev.weight}×${prev.reps} → ${s.weight}×${s.reps}`;
      assert.ok(s && s.weight != null && s.reps >= 1, tag);
      if (t.deload) { assert.ok(s.weight <= prev.weight && s.reps <= prev.reps && s.reps >= 1, 'deload ' + tag); checks++; break; }
      const up = s.weight - prev.weight;
      // v1.32.0: the engine's real weekly limit (safeMax, v1.23.1: one ~2.5 % step, two on a faster week, never over +5 %).
      // The old flat "≤ 5 lb" check predates it and was only never reached: the same-target extra rep now brings a
      // 315 lb deadlift to the top of its range, where one 2.5 % step is +7.5 lb (still ≤ +5 %).
      assert.ok(up <= L.safeMax(prev.weight, ex, 'lb', speed.speed === 'fast') - prev.weight + 1e-9 && up <= prev.weight * 0.05 + 1e-9, 'weekly cap ' + tag);
      assert.ok(s.weight <= Math.max(prev.weight, trail[0].weight * 1.2) + 1e-9, 'meso ceiling ' + tag);
      // R75-05: the one exception — a normal session under the range is brought up to rep_min (never past it).
      // A hold (pain, "Too much") never raises reps to reach the minimum (owner review).
      const held = speed.speed === 'hold';
      if (s.weight >= prev.weight) assert.ok(s.reps <= (held ? prev.reps : Math.max(prev.reps + L.GUARD.maxRepJump, ex.rep_min)), 'rep jump ' + tag);
      assert.ok(s.reps <= ex.rep_max && (held ? s.reps >= Math.min(ex.rep_min, prev.reps) : s.reps >= ex.rep_min), 'R75-05 reps inside the range ' + tag);
      const demand = e1(s.weight, s.reps, t.rir) / e1(prev.weight, prev.reps, prev.rir);
      assert.ok(demand <= 1.08, `demand +${((demand - 1) * 100).toFixed(1)}% ` + tag);
      if (up > 0 && s.reps < prev.reps) assert.ok(demand <= 1.06, 'heavier + fewer reps must be near-equivalent ' + tag);
      if (speed.speed === 'hold') assert.ok(s.weight <= prev.weight, 'hold never adds weight ' + tag);
      checks += 6;
      prev = { weight: s.weight, reps: s.reps, rir: t.rir };
      trail.push({ weight: s.weight, reps: s.reps });
    }
  }
  console.log(`LONGITUDINAL SIM PASSED (${profiles.length} profiles × ${exs.length} lifts, ${checks} checks)`);
}

// ---------- v1.11.2: Progress views ----------
{
  const es = [{ meso: 'old', week: 1, raw: 50 }, { meso: 'm', week: 1, raw: 100 }, { meso: 'm', week: 2, raw: 102 }, { meso: 'm', week: 3, raw: 104 }];
  assert.deepEqual(L.mesoChange(es, 'm'), { weeks: 3, fromWeek: 1, toWeek: 3, pct: 4 }, 'week 1 → latest of THIS meso only (old meso ignored)');
  assert.equal(L.mesoChange([{ meso: 'm', week: 2, raw: 100 }], 'm').pct, null, 'one week: no % yet');
  assert.equal(L.mesoChange(es, 'none'), null);
  const now = new Date('2026-11-22T12:00:00Z');
  assert.equal(L.isStale('2026-07-01', now), true, 'months ago → not current');
  assert.equal(L.isStale('2026-11-01', now), false);
  assert.equal(L.isStale(null, now), true);
  console.log('V1.11.2 PROGRESS TESTS PASSED');
}

// ---------- v1.11.4: in-app "How it works" page renderer (md.js) ----------
{
  const MD = await import('../md.js');
  const { html } = MD.mdToHtml('# T\n\nHi <script>alert(1)</script> **b** [x](javascript:alert(1)) [ok](https://pubmed.ncbi.nlm.nih.gov/1/) `<i>`\n\n| a | b |\n|---|---|\n| 1 | <img src=x onerror=alert(1)> |\n\n- one\n  - two\n');
  assert.ok(!/<script|<img|onerror=|javascript:/i.test(html.replace(/&lt;[^]*?&gt;/g, '')), 'no live markup or js links: ' + html);
  assert.ok(html.includes('&lt;script&gt;') && html.includes('&lt;img'), 'escaped, shown as text');
  assert.ok(html.includes('<a href="https://pubmed.ncbi.nlm.nih.gov/1/" target="_blank" rel="noopener noreferrer">ok</a>'), html);
  assert.ok(html.includes('<b>b</b>') && html.includes('<code>&lt;i&gt;</code>') && html.includes('<table>') && html.replace(/\n/g, '').includes('<ul><li>one<ul><li>two'), html);
  const doc = MD.mdToHtml((await import('node:fs')).readFileSync(new URL('../docs/training-logic.md', import.meta.url), 'utf8'));
  assert.ok(doc.toc.length >= 7 && /<table>/.test(doc.html), 'the real doc renders with contents and tables');
  console.log('V1.11.4 MD RENDER TESTS PASSED');
}

// ---------- v1.11.5: the builder is maximized for the days and time you have ----------
{
  let n = 0; const lib2 = [];
  for (const m of L.MUSCLES) for (let i = 1; i <= 5; i++) lib2.push({ id: 'b' + (++n), name: `${m} ${i}`, muscle_group: m, kind: i <= 2 ? 'compound' : 'isolation', load_type: 'weighted', equipment: 'Machine', rep_min: 8, rep_max: 15 });
  let checked = 0;
  for (const days of [2, 3, 4, 5, 6]) for (const split of L.splitsFor(days).map(x => x.id)) for (const goal of ['hypertrophy', 'strength', 'athletic'])
    for (const focus of ['whole', 'upper', 'lower']) for (const minutes of [45, 60, 75, 90, null]) {
      const pr = L.templatePriorities(focus), tag = `${days}d ${split} ${goal} ${focus} ${minutes}`;
      const r = L.fitPlan({ plan: Array.from({ length: days }, () => ({ label: 'Day', slots: [] })), priorities: pr, focus, goal, split, library: lib2, minutes });
      const got = L.placedSets(r.days);
      for (const m of L.MUSCLES) {
        const p = L.normPriority(r.priorities[m], focus), f = r.days.filter(d => d.slots.some(s => s.muscle === m)).length;
        if (p === 'maintain') assert.ok(got[m] >= L.MAINTAIN_WEEK_MIN, `${tag}: Maintain ${m} must never be 0`);
        // muscles you grow are trained 2×/week (PPL and 2-day Upper/Lower train each muscle once by design)
        if ((p === 'grow' || p === 'emphasize') && !(split === 'ppl' && days === 3) && !(split === 'upper_lower' && days === 2)) assert.ok(f >= 2, `${tag}: ${m} only ${f}×/week`);
        if (L.normPriority(pr[m], focus) === 'emphasize') assert.equal(L.normPriority(r.priorities[m], focus), 'emphasize', `${tag}: Emphasize is never moved`);
      }
      for (const m of r.demoted) assert.ok(['Calves', 'Biceps', 'Triceps', 'Shoulders'].includes(m) && L.normPriority(pr[m], focus) === 'grow', `${tag}: only small Grow muscles move to Maintain (${m})`);
      // the usual 3-day setup grows everything it says it grows
      if (days === 3 && split === 'full_body_split' && [60, 75, 90].includes(minutes)) assert.deepEqual(r.under, [], `${tag}: ${JSON.stringify(r.under)}`);
      checked++;
    }
  // 3 days × 60 min, Balanced hypertrophy: big muscles at a growth level, not 4/8 as before
  const r = L.fitPlan({ plan: [1, 2, 3].map(() => ({ label: 'D', slots: [] })), priorities: L.templatePriorities('whole'), focus: 'whole', goal: 'hypertrophy', split: 'full_body_split', library: lib2, minutes: 60 });
  const got = L.placedSets(r.days);
  for (const m of ['Chest', 'Back', 'Quads', 'Hamstrings', 'Glutes']) assert.ok(got[m] >= 6, `${m} ${got[m]}`);
  console.log(`V1.11.5 BUILDER TESTS PASSED (${checked} day/split/goal/template/time combinations)`);
}

// ---------- v1.12.0: template library + one-tap Suggested ----------
{
  // Old template ids keep their exact priorities (saved mesos and templates read the same as before).
  const up = L.templatePriorities('upper'), lo = L.templatePriorities('lower'), wh = L.templatePriorities('whole');
  assert.deepEqual(['Chest', 'Back', 'Shoulders'].map(m => up[m]), ['emphasize', 'emphasize', 'emphasize']);
  assert.equal(up.Biceps, 'grow'); assert.equal(up.Quads, 'maintain'); assert.equal(up.Calves, 'maintain'); assert.equal(up.Abs, 'maintain');
  assert.equal(lo.Calves, 'grow'); assert.equal(lo.Chest, 'maintain'); assert.equal(lo.Glutes, 'emphasize');
  assert.ok(L.MUSCLES.every(m => wh[m] === (L.MINOR.includes(m) ? 'maintain' : 'grow')));
  assert.deepEqual(L.templatePriorities('custom'), wh, 'custom starts from Balanced');
  for (const [id, f] of Object.entries(L.FOCI)) {
    const p = L.presetPriorities(id);
    assert.ok(f.emphasize.length <= L.MAX_EMPHASIZE, `${id}: ≤${L.MAX_EMPHASIZE} emphasized`);
    assert.equal(L.matchPreset(p), id, `${id} round-trips`);
    assert.ok(['upper', 'lower', 'whole', 'custom'].includes(f.db), `${id}: saves a focus the database allows`);
  }
  assert.equal(L.matchPreset({ ...wh, Chest: 'emphasize' }), null, 'an adjusted set of priorities is not a preset');

  // The library: lots of templates, filtered to the days you train. v1.16.0: 2× is ranked first, 1× templates say which muscles get one day.
  let n = 0; const lib2 = [];
  for (const m of L.MUSCLES) for (let i = 1; i <= 5; i++) lib2.push({ id: 'c' + (++n), name: `${m} ${i}`, muscle_group: m, kind: i <= 2 ? 'compound' : 'isolation', load_type: 'weighted', equipment: 'Machine', rep_min: 8, rep_max: 15 });
  let total = 0, runs = 0;
  for (const days of [2, 3, 4, 5, 6]) {
    const cat = L.templateCatalog(days); total += cat.length;
    assert.ok(cat.length >= 14, `${days} days: ${cat.length} templates`);
    assert.equal(new Set(cat.map(t => t.id)).size, cat.length, 'ids are unique');
    for (const t of cat) {
      assert.deepEqual(L.templateById(t.id), t, 'templateById finds it again');
      assert.ok(L.splitsFor(days).some(s => s.id === t.split), `${t.id}: split fits ${days} days`);
      const pr = L.presetPriorities(t.preset);
      for (const goal of ['hypertrophy', 'strength', 'athletic']) for (const minutes of [45, 60, 90]) {
        const r = L.fitPlan({ plan: Array.from({ length: days }, () => ({ label: 'D', slots: [] })), priorities: pr, focus: t.focus, goal, split: t.split, library: lib2, minutes });
        const got = L.placedSets(r.days);
        for (const m of L.MUSCLES) {
          const p = L.normPriority(r.priorities[m], t.focus), freq = r.days.filter(d => d.slots.some(s => s.muscle === m)).length;
          if ((p === 'emphasize' || p === 'grow') && !t.once.includes(m)) assert.ok(freq >= 2, `${t.id} ${goal} ${minutes}: ${m} trained ${freq}×/week`);
          if ((p === 'emphasize' || p === 'grow') && t.once.includes(m)) assert.ok(freq >= 1 && got[m] >= 1, `${t.id}: 1× ${m} still placed`);
          if (p === 'maintain') assert.ok(got[m] >= 1, `${t.id} ${goal} ${minutes}: Maintain ${m} never 0`);
          if (pr[m] === 'emphasize') assert.equal(p, 'emphasize', `${t.id}: emphasized muscles are never moved`);
        }
        runs++;
      }
    }
  }
  assert.ok(total >= 80, `library size ${total}`);
  // v1.16.0: once-a-week set-ups are offered (marked, ranked last) instead of hidden.
  const ppl3 = L.templateCatalog(3).filter(t => t.split === 'ppl');
  assert.ok(ppl3.length && ppl3.every(t => t.once.length && !t.recommended), '3-day PPL offered, marked 1×');

  // Suggested: fresh → Balanced on the recommended split; carries on from the last meso's choices or focus.
  const s0 = L.suggestPlan({ days: 3 });
  assert.equal(s0.split, L.defaultSplit(3)); assert.equal(s0.preset, 'balanced'); assert.equal(s0.from, 'new'); assert.equal(s0.weeks, 5);
  const s1 = L.suggestPlan({ days: 4, last: { name: 'Meso B', focus: 'lower', weeks: 6, priorities: {} } });
  assert.equal(s1.preset, 'lower'); assert.equal(s1.focus, 'lower'); assert.equal(s1.weeks, 6); assert.ok(s1.reasons[0].includes('Meso B'));
  const s2 = L.suggestPlan({ days: 4, last: { focus: 'custom', weeks: 12, priorities: { Chest: 'emphasize', Back: 'emphasize', Biceps: 'emphasize', Calves: 'emphasize', Quads: 'skip' } } });
  assert.equal(L.MUSCLES.filter(m => s2.priorities[m] === 'emphasize').length, L.MAX_EMPHASIZE, 'never more than 3 emphasized');
  assert.equal(s2.priorities.Calves, 'grow', 'the smallest extra emphasized muscle goes back to Grow');
  assert.equal(s2.priorities.Quads, 'skip', 'your own Skip is kept'); assert.equal(s2.weeks, 5, 'odd lengths fall back to 5');
  assert.equal(L.suggestPlan({ days: 4, last: { focus: 'lower', priorities: {} }, fresh: true }).preset, 'balanced', 'Start fresh ignores the last meso');
  assert.equal(L.suggestPlan({ days: 4, last: { focus: 'whole', priorities: { Chest: 'focus' } } }).priorities.Chest, 'grow', 'pre-1.9 "focus" reads correctly');
  // Which meso it carries on from: active/planned first, never an abandoned one.
  assert.equal(L.lastMesoFor([{ id: 'a', status: 'abandoned' }, { id: 'b', status: 'completed' }, { id: 'c', status: 'active' }]).id, 'c');
  assert.equal(L.lastMesoFor([{ id: 'a', status: 'abandoned' }, { id: 'b', status: 'completed' }]).id, 'b');
  assert.equal(L.lastMesoFor([]), null);
  console.log(`V1.12.0 TEMPLATE LIBRARY TESTS PASSED (${total} templates, ${runs} template/goal/time builds)`);
}

// ---------- v1.14.0: injuries & sore spots (7 general areas) ----------
{
  const { seedLibrary } = await import('./seedlib.mjs');
  const lib = seedLibrary();
  const has = (n, a) => L.exerciseAreas({ name: n }).has(a);
  // examples per area, including imported "Name (Equipment)" formats with no tags
  assert.ok(has('Back Squat', 'knees') && has('Squat (Barbell)', 'lower_back') && has('Bulgarian Split Squat', 'hips'));
  assert.ok(!has('Leg Press', 'knees') && !has('Leg Extension', 'knees'), 'knees keeps leg press and leg extension');
  assert.ok(has('Overhead Press', 'shoulders') && has('Dips', 'shoulders') && has('Bench Press (Medium Grip)', 'shoulders') && !has('Dumbbell Bench Press', 'shoulders'));
  assert.ok(has('EZ Bar Skullcrusher', 'elbows_wrists') && has('Bench Press (Narrow Grip)', 'elbows_wrists') && !has('Triceps Pushdown', 'elbows_wrists'));
  assert.ok(has('Bent Over Row (Barbell)', 'upper_back') && has('Barbell Shrug', 'neck') && !has('Lat Pulldown', 'upper_back'));
  assert.ok(has('Back Raise (45 degree)', 'lower_back') && L.exerciseAreas({ name: 'Mystery', tags: ['axial'] }).has('lower_back'), 'axial tag = lower back');
  // Lower back is stored as the old 'axial' tag, so pre-1.14 settings carry over unchanged.
  assert.equal(L.BODY_AREAS.lower_back.tag, 'axial'); assert.deepEqual(L.avoidedAreas(['axial']), ['lower_back']);
  assert.deepEqual(L.avoidedAreas(['area:knees', 'axial', 'something-else']).sort(), ['knees', 'lower_back']);
  const muscles = [...new Set(lib.map(e => e.muscle_group))];
  for (const a of Object.keys(L.BODY_AREAS)) {
    const P = L.applyPreferences(lib, { avoidTags: [L.BODY_AREAS[a].tag] });
    assert.ok(P.removed.length > 0, `${a}: leaves something out`);
    // v1.15.1: nothing restricted comes back on its own; an emptied muscle is reported, with options
    for (const e of P.library) assert.ok(!L.exerciseAreas(e).has(a), `${a}: ${e.name} should be out`);
    for (const m of muscles) assert.ok(P.library.some(e => e.muscle_group === m) || P.blocked.some(b => b.muscle === m && b.options.length), `${a}: ${m} has an exercise or a choice`);
  }
  // all areas at once: still no restricted exercise; every emptied muscle is in blocked, gentler options first
  const all = L.applyPreferences(lib, { avoidTags: Object.values(L.BODY_AREAS).map(x => x.tag) });
  const allAreas = Object.keys(L.BODY_AREAS);
  for (const e of all.library) assert.ok(![...L.exerciseAreas(e)].some(a => allAreas.includes(a)) || e.kept, `all areas: ${e.name} restored without an OK`);
  for (const b of all.blocked) { const g = b.options.findIndex(e => !/Machine|Cable/.test(e.equipment || '')); if (g > 0) assert.ok(b.options.slice(0, g).every(e => /Machine|Cable/.test(e.equipment || '')), `${b.muscle}: gentler first`); }
  const squat = lib.find(e => e.name === 'Back Squat');
  assert.ok(!L.applyPreferences(lib, { avoidTags: ['area:knees'], prefs: [{ exercise_id: squat.id, pref: 'favorite' }] }).library.some(e => e.id === squat.id), 'a starred exercise no longer slips past Knees');
  assert.ok(L.applyPreferences(lib, { avoidTags: ['area:knees', 'allow:' + squat.id] }).library.some(e => e.id === squat.id && e.kept), 'an OK does');
  // equipment you don't have is never offered as an option
  const eqOnly = L.applyPreferences(lib, { avoidTags: Object.values(L.BODY_AREAS).map(x => x.tag), equipment: ['Dumbbell'] });
  for (const b of eqOnly.blocked) for (const e of b.options) assert.ok(!e.equipment || e.load_type === 'cardio' || ['Dumbbell', 'Bodyweight'].includes(e.equipment), 'no equipment mismatch in options');
  // the builder respects it end to end
  const P = L.applyPreferences(lib, { avoidTags: ['area:knees', 'axial'] });
  const r = L.fitPlan({ plan: Array.from({ length: 3 }, () => ({ label: 'D', slots: [] })), priorities: L.presetPriorities('balanced'), focus: 'whole', goal: 'hypertrophy', split: 'full_body_split', library: P.library, minutes: 75 });
  const byId = new Map(lib.map(e => [e.id, e]));
  for (const d of r.days) for (const s of d.slots) { const e = byId.get(s.exerciseId); if (e) assert.ok(!['knees', 'lower_back'].some(a => L.exerciseAreas(e).has(a)), `built plan avoids ${e.name}`); }
  // v1.14.1: chest, arms, legs, abs
  assert.equal(Object.keys(L.BODY_AREAS).length, 11);
  assert.ok(has('Barbell Bench Press', 'chest') && has('Dumbbell Fly', 'chest') && !has('Machine Chest Press', 'chest') && !has('Cable Fly', 'chest'));
  assert.ok(has('EZ-Bar Curl', 'arms') && has('Chin-Up', 'arms') && !has('Cable Curl', 'arms') && !has('Triceps Pushdown', 'arms'));
  assert.ok(has('Back Squat', 'legs') && has('Deadlift', 'legs') && !has('Leg Press', 'legs') && !has('Belt Squat', 'legs') && !has('Lying Leg Curl', 'legs'));
  assert.ok(has('Hanging Leg Raise', 'abs') && has('Ab Wheel Rollout', 'abs') && !has('Plank (sec)', 'abs') && !has('Pallof Press', 'abs'));
  console.log('V1.14.0 BODY AREA TESTS PASSED (11 areas × 13 muscles on the shared library)');
}

// --- v1.16.0: audit training-logic changes (T1 frequency, T3 repeated stalls, T4 effort modes, T7 demotion consent) ---
{
  // T3 longitudinal: one flat session holds; a repeat adds; improving / missing / just-added hold; soreness or pump alone never adds
  const base = { R: 0, L: 1, J: 0, P: 2, F: 0, priority: 'grow' };
  assert.equal(L.setAdjustment(base).delta, 0, 'single flat session → hold (default stalls = 1)');
  assert.match(L.setAdjustment(base).why, /isn.t a plateau yet/);
  assert.equal(L.setAdjustment({ ...base, stalls: 2 }).delta, 1, 'second flat session in a row → +1');
  assert.equal(L.setAdjustment({ ...base, stalls: 2, justAdded: true }).delta, 0, 'cooldown after an increase');
  assert.equal(L.setAdjustment({ ...base, F: 1, stalls: 4 }).delta, 0, 'improving → hold, however long');
  assert.equal(L.setAdjustment({ ...base, F: null, stalls: 4 }).delta, 0, 'no comparison → hold');
  assert.equal(L.setAdjustment({ R: 0, L: 0, J: 0, P: 0, F: 1, stalls: 9, priority: 'emphasize' }).delta, 0, 'zero soreness + low pump alone never add');
  assert.equal(L.setAdjustment({ R: 0, L: 0, J: 0, P: 0, F: 0, stalls: 2, priority: 'emphasize' }).delta, 1, 'emphasize: +2 needs 3+ stalls');
  assert.equal(L.setAdjustment({ R: 2, L: 1, J: 0, P: 0, F: 0, stalls: 3 }).delta, 0, 'recovery not good → no add');
  assert.equal(L.setAdjustment({ R: 0, L: 1, J: 3, F: 0, stalls: 3 }).delta, -1, 'joint pain still reduces');
  // simulated 6 weeks for one muscle: flat, flat, flat(just added), up, flat, flat → adds only at weeks 2 and 6
  const seq = [0, 0, 0, 1, 0, 0]; let run = 0, added = false; const deltas = [];
  for (const F of seq) { run = F <= 0 ? run + 1 : 0; const d = L.setAdjustment({ ...base, F, stalls: run, justAdded: added }).delta; deltas.push(d); added = d > 0; }
  assert.deepEqual(deltas, [0, 1, 0, 0, 0, 1], 'no oscillation: ' + deltas);
  // T1: 1x templates kept, after 2x ones, and say which muscles get one day
  for (const d of [2, 3, 4, 5, 6]) { const cat = L.templateCatalog(d);
    const firstOnce = cat.findIndex(t => t.once.length);
    for (const f of Object.keys(L.FOCI)) { const c = cat.filter(t => t.preset === f); const i = c.findIndex(t => t.once.length);
      if (i >= 0) assert.ok(c.slice(i).every(t => t.once.length), `${d}d ${f}: 2× templates first`); }
    assert.ok(cat.every(t => !t.recommended || !t.once.length), 'a 1× template is never the recommended one');
    if (firstOnce >= 0) assert.ok(cat[firstOnce].once.every(m => L.MUSCLES.includes(m)));
  }
  assert.ok(L.templateCatalog(3).some(t => t.once.length), '3 days: some 1× templates now offered');
  const sg = L.suggestPlan({ days: 3, last: null, fresh: true }); const tpl = sg?.templateId ? L.templateById(sg.templateId) : null;
  if (tpl) assert.equal(tpl.once.length, 0, 'the suggestion stays 2× where it can');
  // T4: effort modes
  assert.equal(L.effortRir(5, 6, 'hypertrophy', 'compound', 'standard').rir, L.targetRir(5, 6, 'hypertrophy', 'compound').rir);
  assert.equal(L.effortRir(5, 6, 'hypertrophy', 'compound', 'main1').rir, Math.max(1, L.targetRir(5, 6, 'hypertrophy', 'compound').rir));
  for (let w = 1; w <= 5; w++) { const c = L.effortRir(w, 6, 'hypertrophy', 'compound', 'conservative'), i = L.effortRir(w, 6, 'hypertrophy', 'isolation', 'conservative');
    assert.ok(c.rir >= 2 && i.rir >= 1, `conservative wk${w}: ${c.rir}/${i.rir}`); }
  assert.ok(L.effortRir(6, 6, 'hypertrophy', 'compound', 'conservative').deload, 'light week unchanged');
  assert.equal(L.effortOf('nonsense'), 'standard');
  // T7: demotion is a proposal — fitPlan with demote:false never changes priorities
  const lib = (await import('./seedlib.mjs')).seedLibrary();
  const pr = L.presetPriorities('balanced');
  const r1 = L.fitPlan({ plan: Array.from({ length: 2 }, () => ({ label: 'D', slots: [] })), priorities: pr, focus: 'whole', goal: 'hypertrophy', split: 'full_body_split', library: lib, minutes: 45, demote: false });
  assert.deepEqual(r1.demoted, []); assert.deepEqual(r1.priorities, pr);
  const r2 = L.fitPlan({ plan: Array.from({ length: 2 }, () => ({ label: 'D', slots: [] })), priorities: pr, focus: 'whole', goal: 'hypertrophy', split: 'full_body_split', library: lib, minutes: 45 });
  assert.ok(r2.demoted.length > 0, 'the proposal still exists when time is short');
  console.log('V1.16.0 TRAINING-LOGIC TESTS PASSED (stalls, cooldown, 1× templates, effort modes, demotion consent)');
}

// --- v1.17.0: the three remaining audit items (T4 deload by trend, T9 indirect sets, T10 goals) ---
{
  // T4: fatigue check — suggests only, needs broad + repeated signs, never weeks 1–2 or when the light week is next
  const r = (week, muscle, recovery, joint_pain = 0, performance = 0) => ({ week, muscle, recovery, joint_pain, performance });
  const ok = [r(2, 'Chest', 1), r(2, 'Back', 1), r(3, 'Chest', 1), r(3, 'Back', 2)];
  assert.equal(L.fatigueCheck(ok, { week: 4, weeks: 6 }).suggest, false, 'normal ratings → no');
  const rough1 = [r(2, 'Chest', 1), r(3, 'Chest', 3), r(3, 'Back', 3), r(3, 'Quads', 1)];
  assert.equal(L.fatigueCheck(rough1, { week: 4, weeks: 6 }).suggest, false, 'one rough week → no');
  const rough2 = [r(2, 'Quads', 3), r(3, 'Chest', 3), r(3, 'Back', 2, 0, -1), r(3, 'Quads', 1)];
  const f = L.fatigueCheck(rough2, { week: 4, weeks: 6 });
  assert.equal(f.suggest, true, 'two muscles now + one before → suggest'); assert.deepEqual(f.muscles.sort(), ['Back', 'Chest']); assert.match(f.why, /week 3/);
  assert.equal(L.fatigueCheck([r(2, 'Chest', 3), r(3, 'Chest', 3)], { week: 4, weeks: 6 }).suggest, false, 'one muscle only → no');
  assert.equal(L.fatigueCheck([r(2, 'Chest', 2, 0, -1), r(3, 'Chest', 2, 0, -1), r(3, 'Back', 3)], { week: 4, weeks: 6 }).suggest, true, 'performance down + slow recovery counts');
  assert.equal(L.fatigueCheck([r(2, 'Chest', 1, 0, -1), r(3, 'Chest', 1, 0, -1), r(3, 'Back', 1, 0, -1)], { week: 4, weeks: 6 }).suggest, false, 'down with good recovery alone → no');
  assert.equal(L.fatigueCheck(rough2, { week: 2, weeks: 6 }).suggest, false, 'never in weeks 1–2');
  assert.equal(L.fatigueCheck(rough2, { week: 5, weeks: 6 }).suggest, false, 'light week already next');
  assert.equal(L.fatigueCheck(rough2, { week: 3, weeks: 3 }).suggest, false, 'short meso');
  // T9: indirect sets — fixtures, tunable fraction, never double counted
  const lib = new Map([
    ['bench', { id: 'bench', name: 'Barbell Bench Press', muscle_group: 'Chest', kind: 'compound', load_type: 'weighted' }],
    ['pd', { id: 'pd', name: 'Lat Pulldown', muscle_group: 'Back', kind: 'compound', load_type: 'weighted' }],
    ['sq', { id: 'sq', name: 'Back Squat', muscle_group: 'Quads', kind: 'compound', load_type: 'weighted' }],
    ['fly', { id: 'fly', name: 'Cable Fly', muscle_group: 'Chest', kind: 'isolation', load_type: 'weighted' }],
    ['tri', { id: 'tri', name: 'Triceps Pushdown', muscle_group: 'Triceps', kind: 'isolation', load_type: 'weighted' }],
  ]);
  assert.deepEqual(L.indirectShares(lib.get('bench')), { Triceps: 1, Shoulders: 1 });
  assert.deepEqual(L.indirectShares(lib.get('pd')), { Biceps: 1 });
  assert.deepEqual(L.indirectShares(lib.get('sq')), { Glutes: 1 });
  assert.deepEqual(L.indirectShares(lib.get('fly')), {}, 'isolation → no indirect');
  const plan = [{ slots: [{ muscle: 'Chest', exerciseId: 'bench', sets: 4 }, { muscle: 'Triceps', exerciseId: 'tri', sets: 3 }, { muscle: 'Back', exerciseId: 'pd', sets: 4 }] },
                { slots: [{ muscle: 'Quads', exerciseId: 'sq', sets: 3 }, { muscle: 'Chest', exerciseId: 'fly', sets: 2 }] }];
  const half = L.setBreakdown(plan, lib), none = L.setBreakdown(plan, lib, 0), full = L.setBreakdown(plan, lib, 1);
  assert.equal(half.Triceps.direct, 3); assert.equal(half.Triceps.indirect, 2); assert.equal(full.Triceps.indirect, 4); assert.equal(none.Triceps.indirect, 0);
  assert.equal(half.Biceps.indirect, 2); assert.equal(half.Glutes.indirect, 1.5); assert.equal(half.Chest.direct, 6);
  assert.deepEqual(Object.fromEntries(L.MUSCLES.map(m => [m, half[m].direct])), L.placedSets(plan), 'direct = the plan’s own counts (unchanged)');
  const tot = o => L.MUSCLES.reduce((a, m) => a + o[m].direct, 0);
  assert.equal(tot(half), 16, 'each set counted once as direct');
  // T10: goals — strength load specificity, athletic far from failure, transitions
  const S = L.GOALS.strength, A = L.GOALS.athletic;
  assert.ok(S.reps.compound[1] <= 6 && L.repRange({ kind: 'compound' }, 'strength').rep_max <= 6, 'strength: main lifts heavy (≤6 reps)');
  for (let w = 1; w <= 4; w++) { assert.ok(L.effortRir(w, 5, 'strength', 'compound', 'standard').rir >= 1, 'strength never to failure');
    assert.ok(L.effortRir(w, 5, 'athletic', 'compound', 'standard').rir >= 3, 'athletic main lifts far from failure');
    assert.ok(L.effortRir(w, 5, 'athletic', 'isolation', 'standard').rir >= 2); }
  assert.ok(A.experimental && /experimental/i.test(A.name), 'athletic marked experimental');
  assert.ok(L.GOALS.hypertrophy.volume > S.volume && S.volume > A.volume, 'volume: hypertrophy > strength > athletic');
  const bench = { name: 'Barbell Bench Press', muscle_group: 'Chest', kind: 'compound', load_type: 'weighted', equipment: 'Barbell', ...L.repRange({ kind: 'compound' }, 'strength') };
  const t1 = L.suggestSet({ prev: { weight: 185, reps: 10, rir: 2 }, ex: bench, unit: 'lb', targetRir: 2, firstWeek: true });
  assert.ok(t1.reps <= 6 && t1.weight - 185 <= 5, `hyp→strength week 1 stays in range, ≤ +5 lb: ${JSON.stringify(t1)}`);
  assert.match(t1.note, /new 3–6 rep range/); assert.match(t1.note, /match your last effort/);
  const t2 = L.suggestSet({ prev: { weight: 185, reps: 10, rir: 2 }, ex: bench, unit: 'lb', targetRir: 2 });
  // R75-05 (LOG-01): mid-meso too, the suggestion stays inside 3–6 (was ≥ 10); the note says what would match by hand
  assert.ok(t2.reps >= 3 && t2.reps <= 6 && t2.weight - 185 <= 185 * 0.05, `mid-meso stays inside the range: ${JSON.stringify(t2)}`);
  assert.match(t2.note || '', /go heavier by hand/);
  const hyp = { ...bench, rep_min: 8, rep_max: 12 };
  const t3 = L.suggestSet({ prev: { weight: 225, reps: 4, rir: 2 }, ex: hyp, unit: 'lb', targetRir: 2, firstWeek: true });
  assert.ok(t3.weight < 225 && t3.reps >= 8 && t3.reps <= 12, `strength→hyp re-sets lighter into range: ${JSON.stringify(t3)}`);
  console.log('V1.17.0 AUDIT TESTS PASSED (fatigue check, indirect sets, goal checks)');
}

// --- v1.18.0: audit PR-B (T1 stall unit, T2 local vs widespread, T3 comparability, T4 unknown names, T5 profiles) ---
{
  // T1: stalls follow the muscle across all its sessions in the order done — not the weekly day index
  const S = (day, at, performance, deload = false) => ({ day, at: `2026-11-${String(at).padStart(2, '0')}T18:00:00Z`, performance, deload });
  assert.equal(L.stallRun([S(1, 1, 0), S(2, 3, 0)]), 2, 'flat on Mon then flat on Thu = 2 in a row');
  assert.equal(L.stallRun([S(1, 1, 0), S(2, 3, 1), S(1, 8, 0)]), 1, 'improved on the other day in between → run resets');
  assert.equal(L.stallRun([S(1, 8, 0), S(2, 3, 0), S(1, 1, 0)]), 3, 'order by when it was done, not input order');
  assert.equal(L.stallRun([S(1, 1, 0), S(1, 5, null), S(1, 8, 0)]), 1, 'a session with no comparison (new/swapped lift) ends the run');
  assert.equal(L.stallRun([S(1, 1, 0), S(1, 5, 0, true), S(1, 8, 0)]), 2, 'light weeks are skipped, not counted');
  assert.equal(L.stallRun([S(1, 1, -1), S(2, 3, -1)]), 2);
  assert.equal(L.stallRun([]), 0);
  // out-of-order days, two sessions a week, missed week, mixed trajectories → never a spurious +set
  const base = { R: 0, L: 1, J: 0, P: 2, priority: 'grow' };
  const trace = sess => sess.map((_, i) => { const run = L.stallRun(sess.slice(0, i + 1)); return L.setAdjustment({ ...base, F: sess[i].performance, stalls: run }).delta; });
  assert.deepEqual(trace([S(2, 1, 0), S(1, 2, 1), S(2, 8, 0), S(1, 9, 1)]), [0, 0, 0, 0], 'alternating up/flat across days: no adds');
  assert.deepEqual(trace([S(1, 1, 0), S(1, 15, 0)]), [0, 1], 'missed a week in between: still two comparable sessions in a row');
  assert.deepEqual(trace([S(1, 1, null), S(1, 8, 0), S(1, 15, 0)]), [0, 0, 1], 'new exercise first: needs two real comparisons');
  // T3: comparability
  const exw = { load_type: 'weighted' };
  assert.equal(L.comparableTrend([{ weight: 200, reps: 5, rir: 2 }], [{ weight: 150, reps: 15, rir: 2 }], exw), null, '5 vs 15 reps: insufficient comparison');
  assert.equal(L.comparableTrend([{ weight: 190, reps: 10, rir: 2 }], [{ weight: 185, reps: 10, rir: 2 }], exw), 1);
  assert.equal(L.comparableTrend([{ weight: 185, reps: 10, rir: 2 }], [{ weight: 185, reps: 10, rir: 2 }], exw), 0);
  assert.equal(L.comparableTrend([], [{ weight: 185, reps: 10, rir: 2 }], exw), null, 'one side empty → null');
  assert.equal(L.comparableTrend([{ weight: 185.5, reps: 10, rir: 2 }], [{ weight: 185, reps: 10, rir: 2 }], exw), 0, '±1% noise band: flat');
  const bw = { load_type: 'bodyweight' };
  assert.equal(L.comparableTrend([{ weight: 25, reps: 8, rir: 2 }], [{ weight: 0, reps: 8, rir: 2 }], bw, null), null, 'bodyweight lift, added load, unknown bodyweight → null');
  assert.equal(L.comparableTrend([{ weight: 0, reps: 10, rir: 2 }], [{ weight: 0, reps: 8, rir: 2 }], bw, null), 1, 'same added load: reps decide');
  // T2: local vs widespread
  const r = (week, muscle, recovery, joint_pain = 0, performance = 0) => ({ week, muscle, recovery, joint_pain, performance });
  const shoulder = L.fatigueCheck([r(2, 'Shoulders', 1, 3), r(3, 'Shoulders', 1, 3), r(3, 'Chest', 1, 2)], { week: 4, weeks: 6 });
  assert.equal(shoulder.suggest, false, 'joint pain is never "fatigue"');
  assert.deepEqual(shoulder.local.joint.sort(), ['Chest', 'Shoulders']); assert.deepEqual(shoulder.local.severeJoint, ['Shoulders']);
  const oneSore = L.fatigueCheck([r(2, 'Quads', 3), r(3, 'Quads', 3), r(3, 'Chest', 1)], { week: 4, weeks: 6 });
  assert.equal(oneSore.suggest, false, 'one very sore muscle → that muscle, not the whole program'); assert.deepEqual(oneSore.local.muscle, ['Quads']);
  const wide = L.fatigueCheck([r(2, 'Back', 2, 0, -1), r(3, 'Chest', 2, 0, -1), r(3, 'Back', 2, 0, -1), r(3, 'Quads', 3)], { week: 4, weeks: 6 });
  assert.equal(wide.suggest, true, 'widespread: performance down + slow recovery across muscles, two weeks'); assert.doesNotMatch(wide.why, /joint/);
  assert.equal(L.fatigueCheck([r(2, 'Back', null), r(3, 'Chest', null)], { week: 4, weeks: 6 }).suggest, false, 'missing ratings → no suggestion');
  const after = L.fatigueCheck([r(2, 'Back', 3), r(3, 'Chest', 3), r(3, 'Back', 3), r(4, 'Chest', 0, 0, 1), r(4, 'Back', 1, 0, 1)], { week: 5, weeks: 7 });
  assert.equal(after.suggest, false, 'recovered (latest week fine) → no suggestion');
  // T4: indirect estimate — unknown names are a safe "unknown"; the fraction never changes a prescription
  for (const name of ['Grandma’s Special', 'Machine Thing 3000', 'Press', 'row']) {
    const e = { name, muscle_group: 'Calves', kind: 'compound', load_type: 'weighted' };
    assert.deepEqual(L.indirectShares(e), {}, `unknown/mismatched "${name}" → no credit`); }
  assert.deepEqual(L.indirectShares({ name: 'Bench Press', muscle_group: 'Chest', kind: 'isolation', load_type: 'weighted' }), {}, 'mislabelled isolation → none');
  const libT = (await import('./seedlib.mjs')).seedLibrary();
  const args = { plan: Array.from({ length: 3 }, () => ({ label: 'D', slots: [] })), priorities: L.presetPriorities('balanced'), focus: 'whole', goal: 'hypertrophy', split: 'full_body_split', library: libT, minutes: 75, demote: false };
  const p0 = JSON.stringify(L.fitPlan(args).days);
  L.setBreakdown(L.fitPlan(args).days, new Map(libT.map(e => [e.id, e])), 1); L.setBreakdown(L.fitPlan(args).days, new Map(libT.map(e => [e.id, e])), 0);
  assert.equal(JSON.stringify(L.fitPlan(args).days), p0, 'computing indirect estimates at any fraction leaves the plan unchanged');
  // T5: longitudinal profiles × 8 weeks — no unsupported escalation
  const PROFILES = {
    novice_improving: w => ({ F: 1, R: 0, L: 1, J: 0, P: 2 }),
    intermediate_plateau: w => ({ F: w >= 3 ? 0 : 1, R: 0, L: 1, J: 0, P: 2 }),
    experienced_flat: w => ({ F: 0, R: 1, L: 1, J: 0, P: 1 }),
    high_fatigue: w => ({ F: w >= 2 ? -1 : 0, R: w >= 2 ? 3 : 2, L: 2, J: 0, P: 2 }),
    joint_issue: w => ({ F: 0, R: 1, L: 1, J: w >= 3 ? 3 : 0, P: 2 }),
    missed_sessions: w => ({ F: w % 2 ? null : 0, R: 0, L: 1, J: 0, P: 2 }),
    low_equipment_mixed: w => ({ F: w % 2 ? 1 : 0, R: 0, L: 1, J: 0, P: 2 }),
    workload_maxed: w => ({ F: 0, R: 1, L: 3, J: 0, P: 2 }),
    unrated_pump: w => ({ F: 0, R: 0, L: 0, J: 0, P: null }),
    slow_recovery: w => ({ F: 0, R: 2, L: 1, J: 0, P: 2 }),
  };
  for (const [name, at] of Object.entries(PROFILES)) for (const priority of ['grow', 'emphasize', 'maintain']) {
    let sets = 4, run = 0, added = false; const log = [];
    for (let w = 1; w <= 8; w++) {
      const x = at(w); run = x.F == null || x.F > 0 ? 0 : run + 1;
      const d = L.setAdjustment({ ...x, priority, stalls: run, justAdded: added }).delta;
      log.push(d); sets = Math.max(1, sets + d); added = d > 0;
      assert.ok(d <= 2 && !(priority === 'grow' && d > 1), `${name}/${priority} wk${w}: +${d}`);
      if (d > 0) { assert.ok(x.F != null && x.F <= 0 && run >= 2, `${name}/${priority} wk${w}: add needs a repeated stall`);
        assert.ok(x.R <= 1 && x.L <= 1 && !(x.J >= 2), `${name}/${priority} wk${w}: add needs good recovery`); }
      if (priority === 'maintain') assert.ok(d <= 0, `${name}: maintain never adds`);
    }
    const adds = log.filter(d => d > 0).length;
    assert.ok(adds <= 4, `${name}/${priority}: at most every other week (${log})`);
    if (name === 'novice_improving') assert.equal(adds, 0, 'improving lifter: no extra volume');
    if (name === 'high_fatigue' || name === 'joint_issue') assert.ok(log.slice(3).every(d => d <= 0), `${name}: no adds once signs appear (${log})`);
  }
  console.log('V1.18.0 PROGRESSION TESTS PASSED (stall unit, mixed/insufficient comparisons, local vs widespread, unknown names, 10 profiles × 3 priorities × 8 weeks)');
}

// v1.20.4 — "On plan" pill: the owner's Cable Overhead Triceps Extension, week 3 → week 4 (1 → 0 reps left).
{
  const ex = { load_type: 'weighted' };
  const prev = [{ weight: 22.5, reps: 14, rir: 1 }, { weight: 22.5, reps: 10, rir: 1 }, { weight: 22.5, reps: 10, rir: 1 }];
  const cur = [{ weight: 22.5, reps: 15, rir: 0 }, { weight: 22.5, reps: 11, rir: 0 }, { weight: 22.5, reps: 11, rir: 0 }];
  assert.equal(L.performanceTrend(L.bestE1rm(cur, ex), L.bestE1rm(prev, ex)), 0, 'planned +1 rep at one less RIR = flat estimate');
  assert.equal(L.changeLabel(L.rawChange(cur, prev)), '+1 rep/set');
  assert.equal(L.changeLabel(L.rawChange(cur, prev), 'kg'), '+1 rep/set');
  assert.equal(L.changeLabel(L.rawChange([{ weight: 25, reps: 13 }, { weight: 25, reps: 13 }], [{ weight: 22.5, reps: 14 }, { weight: 22.5, reps: 14 }])), '+2.5 lb, −1 rep/set');
  assert.equal(L.changeLabel(L.rawChange([{ weight: 50, reps: 12 }, { weight: 50, reps: 10 }], [{ weight: 50, reps: 10 }, { weight: 50, reps: 10 }])), '+2 reps', 'uneven changes: total');
  assert.equal(L.changeLabel(L.rawChange([{ weight: 50, reps: 9 }], [{ weight: 50, reps: 10 }])), '−1 rep/set');
  assert.equal(L.changeLabel(L.rawChange([{ weight: 50, reps: 10 }], [{ weight: 50, reps: 10 }])), '', 'no change: empty');
  assert.equal(L.rawChange([], prev), null); assert.equal(L.changeLabel(null), '');
  // matched by position: an extra set this week doesn't count as a change
  assert.equal(L.changeLabel(L.rawChange([...cur, { weight: 22.5, reps: 9 }], prev)), '+1 rep/set');
  console.log('V1.20.4 ON-PLAN PILL TESTS PASSED');
}

// v1.21.0 — recommended weight range on the card: one step below last week … the automatic-increase limit.
{
  const m = { load_type: 'weighted', equipment: 'Machine' }, c = { load_type: 'weighted', equipment: 'Cable' }, b = { load_type: 'weighted', equipment: 'Barbell' };
  assert.deepEqual(L.recommendedRange({ prevWeight: 100, suggested: 102.5, ex: m }), { low: 97.5, high: 105 });
  assert.deepEqual(L.recommendedRange({ prevWeight: 22.5, suggested: 22.5, ex: c }), { low: 20, high: 22.5 }, 'owner\'s triceps cable: 25 is +11%, not automatic (v1.23.1)');
  for (const w0 of [20, 45, 100, 135, 225, 315, 405]) for (const ex of [m, c, b]) {
    const r = L.recommendedRange({ prevWeight: w0, suggested: w0, ex });
    assert.ok(r && r.low < w0 && (L.loadJumpTooBig(w0, ex, 'lb') ? r.high === w0 : r.high > w0), `range brackets last week unless one step is > 5% (${w0} → ${r?.high})`);
    assert.ok(r.high <= w0 * 1.05 + 1e-9, `top never more than +5% over last week (${w0} → ${r.high})`);
    assert.ok(r.high <= L.safeMax(w0, ex, 'lb', true), 'top within the automatic-increase guardrail');
  }
  // today's suggestion is always inside, even on a "faster" week (two steps)
  const fast = L.recommendedRange({ prevWeight: 100, suggested: 110, ex: m });
  assert.ok(fast.low <= 110 && fast.high >= 110, 'suggestion inside the range');
  // the rep-range window narrows it, never widens it
  assert.deepEqual(L.recommendedRange({ prevWeight: 100, suggested: 100, ex: m, window: { light: 100, heavy: 102.5 } }), { low: 100, high: 102.5 });
  assert.equal(L.recommendedRange({ prevWeight: 100, suggested: 100, ex: m, window: { light: 100, heavy: 100 } }), null, 'no range when only one weight works');
  assert.equal(L.recommendedRange({ prevWeight: 0, ex: m }), null, 'no history: no range');
  assert.equal(L.recommendedRange({ prevWeight: 50, ex: { load_type: 'bodyweight' } }), null, 'weighted lifts only');
  const kg = L.recommendedRange({ prevWeight: 60, suggested: 60, ex: m, unit: 'kg' });
  assert.ok(kg.high - 60 <= 2.5 + 1e-9, 'kg: top within +2.5 kg');
  console.log('V1.21.0 WEIGHT RANGE TESTS PASSED');
}

// --- v1.21.4 (owner's rule): light week by day — first day for a muscle 80% weight / half reps; later days half weight / same reps ---
{
  const ex = { load_type: 'weighted', equipment: 'Machine', rep_min: 8, rep_max: 15 };
  const a = L.deloadPlan({ prev: { weight: 100, reps: 10, rir: 0 }, ex, unit: 'lb', exposure: 'first' });
  assert.deepEqual([a.weight, a.reps, a.high], [80, 5, 80], 'first day: 100 × 10 → 80 × 5');
  assert.ok(a.low < a.high && a.low >= 75, 'band: about 5% under the target, target is the top');
  const b = L.deloadPlan({ prev: { weight: 100, reps: 10, rir: 0 }, ex, unit: 'lb', exposure: 'later' });
  assert.deepEqual([b.weight, b.reps], [50, 10], 'later day: 100 × 10 → 50 × 10 (same reps)');
  assert.equal(L.deloadPlan({ prev: { weight: 100, reps: 11 }, ex, exposure: 'first' }).reps, 6, 'half of 11 rounds to 6');
  assert.equal(L.deloadPlan({ prev: { weight: 100, reps: 1 }, ex, exposure: 'first' }).reps, 1, 'never 0 reps');
  const old = L.suggestSet({ prev: { weight: 100, reps: 5, rir: 0 }, ex, targetRir: 4, prevTargetRir: 0, deload: true, unit: 'lb' });
  assert.deepEqual([old.weight, old.reps], [80, 3], 'suggestSet defaults to the first-day rule');
  const lat = L.suggestSet({ prev: { weight: 100, reps: 12, rir: 0 }, ex, targetRir: 4, prevTargetRir: 0, deload: true, deloadExposure: 'later', unit: 'lb' });
  assert.deepEqual([lat.weight, lat.reps], [50, 12], 'suggestSet passes the later-day rule through');
  const bar = L.deloadPlan({ prev: { weight: 65, reps: 10 }, ex: { load_type: 'weighted', equipment: 'Barbell', rep_min: 8, rep_max: 12 }, unit: 'lb', exposure: 'later' });
  assert.equal(bar.weight, 45, 'never below the empty bar');
  assert.equal(L.deloadPlan({ prev: { weight: 40, reps: 10 }, ex: { load_type: 'assisted' }, exposure: 'later' }).weight, 40, 'assisted: same assistance');
  const bw = L.deloadPlan({ prev: { weight: 0, reps: 12 }, ex: { load_type: 'bodyweight' }, exposure: 'first' });
  assert.deepEqual([bw.weight, bw.reps], [0, 6], 'bodyweight: reps only');
  const kg = L.deloadPlan({ prev: { weight: 60, reps: 10 }, ex, unit: 'kg', exposure: 'first' });
  assert.ok(kg.weight <= 48 && kg.weight >= 45, 'kg: 80% rounded down to the increment');
  assert.equal(L.deloadPlan({ prev: { weight: 100, reps: null }, ex }), null, 'no reps last week → no plan');
  assert.deepEqual([6, 5, 4, 3, 2, 1].map(L.deloadSets), [4, 4, 3, 2, 1, 1], 'sets: 70%, rounded, at least 1');
  // whole-day rule on the owner's 5-day split: legs / chest+tri / back+bi / legs / upper (abs every day)
  const D = (...xs) => xs.map(([muscle, sets]) => ({ muscle, sets }));
  const days = [D(['Quads', 6], ['Hamstrings', 2], ['Glutes', 2], ['Calves', 2], ['Abs', 4]), D(['Chest', 5], ['Triceps', 5], ['Shoulders', 3], ['Abs', 4], ['Cardio', 2]),
    D(['Back', 5], ['Biceps', 6], ['Shoulders', 4], ['Forearms', 3], ['Abs', 4]), D(['Quads', 6], ['Hamstrings', 2], ['Glutes', 2], ['Calves', 2], ['Abs', 4]),
    D(['Chest', 4], ['Back', 4], ['Biceps', 6], ['Triceps', 6], ['Shoulders', 6], ['Forearms', 3], ['Abs', 4])];
  const seen = new Set(), got = days.map(d => { const e = L.deloadDayExposure(d, seen); d.forEach(x => seen.add(x.muscle)); return e; });
  assert.deepEqual(got, ['first', 'first', 'first', 'later', 'later'], 'Workouts 1–3 first days (abs/shoulders repeating don\'t flip them); 4–5 repeat days');
  console.log('V1.21.4 DELOAD TESTS PASSED');
}
// --- v1.21.5 (QA audit P1, deload consistency): edge cases for the by-day light week ---
{
  const legs = ['Quads', 'Hamstrings', 'Glutes', 'Calves', 'Abs'], chest = ['Chest', 'Triceps', 'Shoulders', 'Abs'];
  const day = (i, muscles, extra = {}) => ({ id: 'd' + i, day_index: i, muscles, ...extra });
  const D = ms => ms.map(m => ({ muscle: m, sets: 2 }));
  // skipped first leg day: the second leg day becomes the FIRST leg day of the week (80% / half reps)
  let e = L.earlierMuscles([day(1, legs, { skipped_at: 'x' }), day(2, chest), day(3, ['Back', 'Biceps'])], day(4, legs));
  assert.equal(L.deloadDayExposure(D(legs), e), 'first', 'skipped Workout 1 → Workout 4 legs are the first legs this week');
  // a day hidden by an early light week never counts
  e = L.earlierMuscles([day(1, legs, { superseded_at: 'x' })], day(4, legs));
  assert.equal(L.deloadDayExposure(D(legs), e), 'first', 'hidden days don\'t count');
  // the normal week: Workout 4 repeats Workout 1
  e = L.earlierMuscles([day(1, legs), day(2, chest), day(3, ['Back', 'Biceps'])], day(4, legs));
  assert.equal(L.deloadDayExposure(D(legs), e), 'later', 'Workout 4 repeats the legs from Workout 1');
  // a later day number never counts as "earlier", even if done first (Workout order, not the order you trained)
  e = L.earlierMuscles([day(4, legs, { completed_at: 'x' })], day(1, legs));
  assert.equal(L.deloadDayExposure(D(legs), e), 'first', 'Workout 1 stays a first day even if Workout 4 was done before it');
  // the day itself is ignored
  assert.equal(L.earlierMuscles([day(4, legs)], day(4, legs)).size, 0);
  // a day of only cardio, or an empty day, is a first day (nothing to repeat)
  assert.equal(L.deloadDayExposure([{ muscle: 'Cardio', sets: 2 }], new Set(['Quads'])), 'first');
  assert.equal(L.deloadDayExposure([], new Set(['Quads'])), 'first');
  // exactly half repeating is NOT a repeat day (needs more than half)
  assert.equal(L.deloadDayExposure([{ muscle: 'Quads', sets: 2 }, { muscle: 'Chest', sets: 2 }], new Set(['Quads'])), 'first');
  // no history for a lift → no light-week suggestion (the app asks you to pick a weight)
  assert.equal(L.suggestSet({ prev: null, ex: { load_type: 'weighted' }, targetRir: 4, deload: true, deloadExposure: 'later', unit: 'lb' }), null);
  // minimum increments: a light dumbbell where 50% can't go below one increment
  const db5 = { load_type: 'weighted', equipment: 'Dumbbell', rep_min: 8, rep_max: 15 };
  const small = L.deloadPlan({ prev: { weight: 10, reps: 12 }, ex: db5, unit: 'lb', exposure: 'later' });
  assert.ok(small.weight >= L.increment(db5, 'lb') && small.weight <= 10, 'never below one increment: ' + small.weight);
  // a lift already at one increment stays there (can't go lighter)
  assert.equal(L.deloadPlan({ prev: { weight: L.increment(db5, 'lb'), reps: 12 }, ex: db5, unit: 'lb', exposure: 'later' }).weight, L.increment(db5, 'lb'));
  // QA audit F02: low reps, kg bar floor, assisted/bodyweight/unloaded fallbacks, same exercise twice a week
  const m8 = { load_type: 'weighted', equipment: 'Machine', rep_min: 8, rep_max: 15 };
  assert.deepEqual([2, 1].map(r => L.deloadPlan({ prev: { weight: 100, reps: r }, ex: m8, exposure: 'first' }).reps), [1, 1], 'half of 2 → 1, half of 1 → 1 (never 0)');
  const kbar = { load_type: 'weighted', equipment: 'Barbell', rep_min: 5, rep_max: 10 };
  assert.equal(L.deloadPlan({ prev: { weight: 30, reps: 8 }, ex: kbar, unit: 'kg', exposure: 'later' }).weight, 20, 'kg: never under the 20 kg bar');
  assert.equal(L.deloadPlan({ prev: { weight: 20, reps: 8 }, ex: kbar, unit: 'kg', exposure: 'first' }).weight, 20, 'kg: an empty bar stays an empty bar');
  assert.equal(L.deloadPlan({ prev: { weight: 50, reps: 8 }, ex: kbar, unit: 'lb', exposure: 'later' }).weight, 45, 'lb: never under the 45 lb bar');
  const asst = L.deloadPlan({ prev: { weight: 60, reps: 10 }, ex: { load_type: 'assisted', rep_min: 6, rep_max: 12 }, exposure: 'first' });
  assert.deepEqual([asst.weight, asst.reps, asst.low ?? null], [60, 5, null], 'assisted: same assistance, half the reps, no weight band');
  const bwl = L.deloadPlan({ prev: { weight: 25, reps: 10 }, ex: { load_type: 'bodyweight', rep_min: 6, rep_max: 15 }, exposure: 'later' });
  assert.deepEqual([bwl.weight, bwl.reps], [12.5, 10], 'bodyweight with added load: the added load halves, reps the same');
  assert.deepEqual(Object.values(L.deloadPlan({ prev: { weight: null, reps: 12 }, ex: { load_type: 'bodyweight' }, exposure: 'first' })).slice(0, 1), [6], 'unloaded: reps only');
  // the same exercise on two days: day rule, so Workout 1 and Workout 4 give different targets for the same lift
  const w1 = L.suggestSet({ prev: { weight: 100, reps: 10, rir: 0 }, ex: m8, targetRir: 4, deload: true, deloadExposure: 'first', unit: 'lb' });
  const w4 = L.suggestSet({ prev: { weight: 100, reps: 10, rir: 0 }, ex: m8, targetRir: 4, deload: true, deloadExposure: 'later', unit: 'lb' });
  assert.deepEqual([w1.weight, w1.reps, w4.weight, w4.reps], [80, 5, 50, 10], 'same lift twice: 80 × 5 on the first day, 50 × 10 on the repeat day');
  // a planned-but-not-started earlier day still counts (the owner's rule is by Workout order; only skipped/hidden don't)
  assert.equal(L.deloadDayExposure(D(legs), L.earlierMuscles([day(1, legs)], day(4, legs))), 'later', 'Workout 1 not started yet → Workout 4 is still the repeat leg day');
  console.log('V1.21.5 DELOAD EDGE-CASE TESTS PASSED');
}

// --- v1.21.7 (QA audit v1.21.4 F05): the light-week suggestion only uses RECENT ratings ---
{
  const r = (week, muscle, recovery, joint_pain = 0, performance = 0) => ({ week, muscle, recovery, joint_pain, performance });
  const rough = (w1, w2) => [r(w1, 'Chest', 3), r(w1, 'Back', 3), r(w2, 'Chest', 3), r(w2, 'Back', 3), r(w2, 'Quads', 3)];
  // weeks 1–2 were rough, nothing rated since: in week 5 that's old news, not today's readiness
  const stale = L.fatigueCheck(rough(1, 2), { week: 5, weeks: 7 });
  assert.equal(stale.suggest, false, 'weeks 1–2 rough, weeks 3–4 unrated → no suggestion in week 5');
  assert.equal(stale.reason, 'not enough recent ratings');
  // the same pattern in weeks 3–4 IS recent in week 5
  assert.equal(L.fatigueCheck(rough(3, 4), { week: 5, weeks: 7 }).suggest, true, 'weeks 3–4 rough → suggest in week 5');
  // ratings from a LATER week (out-of-order data) never count toward this week's check
  assert.equal(L.fatigueCheck(rough(5, 6), { week: 4, weeks: 8 }).suggest, false, 'future weeks ignored');
  // sparse: one muscle rated, even if very sore twice
  assert.equal(L.fatigueCheck([r(3, 'Chest', 3), r(4, 'Chest', 3)], { week: 5, weeks: 7 }).suggest, false, 'one muscle → no');
  // ratings with no recovery or performance (skipped questions) are not evidence
  assert.equal(L.fatigueCheck([r(3, 'Chest', null, 0, null), r(3, 'Back', null, 0, null), r(4, 'Chest', null, 0, null), r(4, 'Back', null, 0, null)], { week: 5, weeks: 7 }).suggest, false, 'unrated rows → no');
  // a skipped week in between (week 4 has nothing): last rated week 3 is two weeks back → not recent
  assert.equal(L.fatigueCheck(rough(2, 3), { week: 5, weeks: 7 }).suggest, false, 'gap week → not recent');
  console.log('V1.21.7 FATIGUE RECENCY TESTS PASSED');
}

// --- QA audit v1.21.4 F08: closed-loop lifters over two mesos, and a randomized check of the set rules ---
// The engine suggests; a simulated lifter with a TRUE strength level (that grows, stalls or dips, with ±2% day-to-day
// noise) does as many reps as that strength allows at the target effort; the app plans from what was actually done.
{
  let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const e1 = (w, r, rir = 0) => w * (1 + (r + rir) / 30);
  const lifts = [
    { name: 'Machine press', load_type: 'weighted', equipment: 'Machine', kind: 'compound', rep_min: 8, rep_max: 15, tags: [] },
    { name: 'DB row', load_type: 'weighted', equipment: 'Dumbbell', kind: 'compound', rep_min: 6, rep_max: 12, tags: [] },
    { name: 'Barbell squat', load_type: 'weighted', equipment: 'Barbell', kind: 'compound', rep_min: 5, rep_max: 10, tags: ['axial'] },
  ];
  const growth = { beginner: w => 1 + 0.01 * w, intermediate: w => 1 + 0.005 * w, advanced: w => 1 + 0.0015 * w, plateau: () => 1,
    'dip then recover': w => (w === 3 || w === 4 ? 0.95 : 1 + 0.004 * w) };
  let checks = 0;
  for (const [who, cap] of Object.entries(growth)) for (const ex of lifts) for (const unit of ['lb', 'kg']) {
    const base = unit === 'kg' ? (ex.equipment === 'Barbell' ? 80 : 40) : (ex.equipment === 'Barbell' ? 185 : 90), weeks = 6;
    const startReps = Math.round((ex.rep_min + ex.rep_max) / 2);
    let prev = { weight: base, reps: startReps, rir: 3 }, trail = [{ weight: base, reps: startReps, rir: 3 }], streak = 0, first = null, last = null;
    for (let meso = 1; meso <= 2; meso++) {
      for (let wk = 2; wk <= weeks; wk++) {
        const gw = (meso - 1) * weeks + wk, t = L.rirForWeek(wk, weeks);
        const s = L.suggestSet({ prev, ex, targetRir: t.rir, prevTargetRir: prev.rir, deload: t.deload, unit, mode: L.progressionMode(trail, ex, unit),
          speed: L.liftSpeed({ workload: 1, joint_pain: 0 }, { workload: 1, joint_pain: 0, soreness: 1 }), mesoStart: trail[0].weight,
          declining: L.declining(trail, ex, { unit }) });   // v1.32.0: as screens/workout.js passes it
        const tag = `${who} / ${ex.name} / ${unit} meso ${meso} wk ${wk}: ${prev.weight}×${prev.reps} → ${s.weight}×${s.reps}`;
        const capacity = e1(base, startReps, 3) * cap(gw) * (0.98 + rnd() * 0.04);
        // the lifter logs what they really did: short of the plan when weaker, up to 2 reps over it when stronger
        const done = Math.max(1, Math.min(s.reps + 2, Math.floor(30 * (capacity / s.weight - 1) - t.rir)));
        if (t.deload) { assert.ok(s.weight <= prev.weight && s.reps <= prev.reps, 'light week lighter ' + tag); checks++; break; }
        // never prescribe far beyond what the lifter can do: ≤ 10% over true capacity, even in a sudden, unannounced 5% dip
        // with ±2% day-to-day noise (the app can only react the week after)
        assert.ok(e1(s.weight, s.reps, t.rir) <= capacity * 1.10, `demand ${(e1(s.weight, s.reps, t.rir) / capacity).toFixed(3)} ` + tag);
        // automatic weekly raise is capped at one step (5 lb / 2.5 kg)
        assert.ok(s.weight - prev.weight <= (unit === 'kg' ? 2.5 : 5) + 1e-9, 'step cap ' + tag);
        // misses don't snowball: never more than 2 weeks running below the suggestion
        streak = done < s.reps ? streak + 1 : 0; assert.ok(streak <= 2, 'misses snowball ' + tag);
        first ??= e1(s.weight, done); last = e1(s.weight, done);
        prev = { weight: s.weight, reps: done, rir: t.rir }; trail.push({ weight: s.weight, reps: done, rir: t.rir }); checks += 3;
      }
      // next meso: week 1 is planned from the last working week (its real effort) at the new week-1 target, like the app
      if (meso === 1) {
        const r1 = L.rirForWeek(1, weeks).rir, gw = weeks + 1;
        const s1 = L.suggestSet({ prev, ex, targetRir: r1, prevTargetRir: prev.rir, deload: false, unit, mode: L.progressionMode(trail, ex, unit), firstWeek: true });
        const capacity = e1(base, startReps, 3) * cap(gw) * (0.98 + rnd() * 0.04);
        assert.ok(e1(s1.weight, s1.reps, r1) <= capacity * 1.10, `new meso week 1 demand ${(e1(s1.weight, s1.reps, r1) / capacity).toFixed(3)} ${who} ${ex.name} ${unit}`);
        const done = Math.max(1, Math.min(s1.reps + 2, Math.floor(30 * (capacity / s1.weight - 1) - r1)));
        prev = { weight: s1.weight, reps: done, rir: r1 }; trail = [{ weight: s1.weight, reps: done, rir: r1 }]; checks++;
        // v1.32.0: the miss count is per block. A light week and a new block's week 1 (a fresh baseline, not checked
        // here) sit in between, so a miss in block 1's last hard week and one in block 2's week 2 are not a snowball.
        // (Found when the same-target extra rep was added: a plateaued lifter's ±2 % noise made a run span two blocks.)
        streak = 0;
      }
    }
    if (who === 'beginner') { assert.ok(last > first * 1.04, `beginner ${ex.name} ${unit} progresses over two mesos (${first.toFixed(0)} → ${last.toFixed(0)})`); checks++; }
  }
  // the set rules (§5) under 4,000 random — often inconsistent — ratings: volume only goes up for a repeated stall
  // with good recovery, never by more than 2, and +2 only for Emphasize after 3+ stalls with full recovery.
  const pick = a => a[Math.floor(rnd() * a.length)];
  for (let i = 0; i < 4000; i++) {
    const a = { R: pick([null, 0, 1, 2, 3]), L: pick([null, 0, 1, 2, 3]), J: pick([null, 0, 1, 2, 3]), P: pick([null, 0, 1, 2, 3]), F: pick([null, -1, 0, 1]),
      priority: pick(['emphasize', 'grow', 'maintain', 'skip']), stalls: pick([null, 0, 1, 2, 3, 4]), justAdded: rnd() < 0.2 };
    const d = L.setAdjustment(a).delta, tag = JSON.stringify(a) + ' → ' + d;
    assert.ok(d >= -1 && d <= 2, 'range ' + tag);
    if (d > 0) assert.ok(a.F === 0 && a.stalls >= 2 && !a.justAdded && a.R != null && a.R <= 1 && a.L != null && a.L <= 1 && !(a.J >= 2)
      && (a.priority === 'grow' || a.priority === 'emphasize'), 'sets added only for a repeated stall with good recovery ' + tag);
    if (d === 2) assert.ok(a.priority === 'emphasize' && a.stalls >= 3 && a.R === 0 && a.L === 0 && a.P != null && a.P <= 1 && !(a.J >= 1), '+2 rule ' + tag);
    if (d < 0) assert.ok(a.J === 3 || a.R === 3 || (a.F === -1 && a.R >= 2), 'sets removed only for joint pain / poor recovery ' + tag);
    checks++;
  }
  console.log(`V1.21.10 LONG-TERM SIM PASSED (5 lifters × 3 lifts × lb/kg × 2 mesos + 4,000 random ratings, ${checks} checks)`);
}

// --- v1.21.10 (owner request): a skipped day falls back to the last time that day was done ---
{
  const set = (i, w, r, done = true) => ({ set_index: i, weight: w, reps: r, completed_at: done ? 'x' : null });
  const row = (week, ex, sets, skipped = false, rir = 2) => ({ exercise_id: ex, target_rir: rir, week, skipped, sets });
  // normal: last week wins
  let p = L.previousSessions([row(1, 'a', [set(1, 100, 10)]), row(2, 'a', [set(1, 105, 10)])], 3);
  assert.deepEqual([p.a.week, p.a.sets[0].weight], [2, 105], 'last week when it was done');
  // last week skipped → the week before
  p = L.previousSessions([row(1, 'a', [set(1, 100, 10)]), row(2, 'a', [], true)], 3);
  assert.deepEqual([p.a.week, p.a.sets[0].weight], [1, 100], 'skipped week 2 → week 1');
  // skipped even if it somehow has sets: skipped days never count
  p = L.previousSessions([row(1, 'a', [set(1, 100, 10)]), row(2, 'a', [set(1, 999, 1)], true)], 3);
  assert.equal(p.a.week, 1, 'a skipped day never counts');
  // last week opened but nothing finished for this exercise → further back
  p = L.previousSessions([row(1, 'a', [set(1, 100, 10)]), row(2, 'a', [set(1, 110, 8, false)])], 3);
  assert.equal(p.a.week, 1, 'unfinished sets don\'t count');
  // per exercise: one lift done last week, another only two weeks ago
  p = L.previousSessions([row(1, 'a', [set(1, 100, 10)]), row(1, 'b', [set(1, 50, 12)]), row(2, 'a', [set(1, 105, 10)]), row(2, 'b', [])], 3);
  assert.deepEqual([p.a.week, p.b.week], [2, 1], 'each exercise finds its own last session');
  // never from this week or later; nothing at all → no suggestion
  assert.deepEqual(L.previousSessions([row(3, 'a', [set(1, 100, 10)])], 3), {}, 'only earlier weeks');
  assert.deepEqual(L.previousSessions([], 3), {});
  // sets come back in order, finished only; the source week's target RIR is kept (so the plan counts the RIR change)
  p = L.previousSessions([row(1, 'a', [set(2, 100, 9), set(1, 100, 10), set(3, 100, 8, false)], false, 3)], 3);
  assert.deepEqual(p.a.sets.map(z => z.set_index), [1, 2]); assert.equal(p.a.rir, 3);
  // the suggestion from a 2-weeks-old session still respects the weekly cap (one step, ≤ 5 lb)
  const ex = { load_type: 'weighted', equipment: 'Machine', rep_min: 8, rep_max: 15 };
  const s = L.suggestSet({ prev: { weight: 100, reps: 10, rir: 3 }, ex, targetRir: 1, prevTargetRir: 3, unit: 'lb', mode: { mode: 'load', step: 2.5 } });
  assert.ok(s.weight - 100 <= 5, 'two weeks of RIR change still ≤ one step: ' + s.weight);
  console.log('V1.21.10 SKIPPED-DAY FALLBACK TESTS PASSED');
  // v1.21.12 (QA 1.21.11 P2): more edge cases
  // two skipped weeks in a row → three weeks back
  p = L.previousSessions([row(1, 'a', [set(1, 90, 12)]), row(2, 'a', [], true), row(3, 'a', [], true)], 4);
  assert.deepEqual([p.a.week, p.a.sets[0].weight], [1, 90], 'two skipped weeks → week 1');
  // a skipped week followed by an unfinished one → still the last finished week
  p = L.previousSessions([row(1, 'a', [set(1, 90, 12)]), row(2, 'a', [], true), row(3, 'a', [set(1, 95, 9, false)])], 4);
  assert.equal(p.a.week, 1, 'skipped then unfinished → week 1');
  // week 1 of a meso: nothing earlier → no fallback (the app's carry-over handles a new meso)
  assert.deepEqual(L.previousSessions([row(1, 'a', [set(1, 90, 12)])], 1), {}, 'week 1 has no earlier week');
  // rows in any order give the same answer
  const rows = [row(2, 'a', [set(1, 105, 10)]), row(1, 'a', [set(1, 100, 10)]), row(3, 'a', [], true)];
  assert.equal(L.previousSessions(rows, 4).a.week, 2, 'unsorted rows');
  assert.equal(L.previousSessions([...rows].reverse(), 4).a.week, 2, 'reversed rows');
  // the same lift twice on one day: an unfinished copy doesn't hide the finished one in the same week
  p = L.previousSessions([row(1, 'a', [set(1, 100, 10)]), row(2, 'a', []), row(2, 'a', [set(1, 105, 9)])], 3);
  assert.deepEqual([p.a.week, p.a.sets[0].weight], [2, 105], 'same lift twice in a week: the finished copy counts');
  // missing or null set lists and null rows are tolerated
  assert.deepEqual(L.previousSessions([{ exercise_id: 'a', week: 1, target_rir: 2 }], 2), {}, 'no sets field');
  assert.deepEqual(L.previousSessions(null, 2), {}, 'null rows');
  // a lift swapped in mid-meso has no history of its own → "first time", it never borrows the old lift's numbers
  p = L.previousSessions([row(1, 'old', [set(1, 100, 10)]), row(2, 'old', [set(1, 105, 10)])], 3);
  assert.equal(p.new, undefined, 'a swapped-in lift starts fresh');
  // three weeks of RIR change behind a skipped stretch: still at most one step (≤ 5 lb) up
  const s3 = L.suggestSet({ prev: { weight: 100, reps: 10, rir: 3 }, ex, targetRir: 0, prevTargetRir: 3, unit: 'lb', mode: { mode: 'load', step: 2.5 } });
  assert.ok(s3.weight - 100 <= 5, 'three weeks of RIR change still ≤ one step: ' + s3.weight);
  const s3kg = L.suggestSet({ prev: { weight: 45.36, reps: 10, rir: 3 }, ex, targetRir: 0, prevTargetRir: 3, unit: 'kg', mode: { mode: 'load', step: 2.5 } });
  assert.ok(s3kg.weight - 45.36 <= 2.5 * 2.2046 + 1e-6, 'kg: still ≤ one step: ' + s3kg.weight);
  // v1.22.4 (bug report: a light-week EZ-bar preacher curl suggested 45 lb after 20 × 6)
{
  const ez = { name: 'EZ Bar Preacher Curl', load_type: 'weighted', kind: 'isolation', rep_min: 6, rep_max: 20, equipment: 'Barbell', muscle_group: 'Biceps' };
  const set = w => ({ set_index: 1, weight: w, reps: 6, completed_at: 'x' }), mode = { mode: 'reps', step: 2.5 };
  const dl = L.suggestSet({ prev: set(20), ex: ez, targetRir: 4, prevTargetRir: 0, deload: true, unit: 'lb', mode });
  assert.ok(dl.weight <= 20 && dl.weight === 15, `light week from 20 lb goes DOWN (got ${dl.weight})`);
  const hard = L.suggestSet({ prev: set(20), ex: ez, targetRir: 1, prevTargetRir: 2, deload: false, unit: 'lb', mode });
  assert.ok(hard.weight < 45, `a hard week from 20 lb is not forced to the Olympic bar (got ${hard.weight})`);
  const bb = { ...ez, name: 'Bench Press', kind: 'compound', rep_min: 5, rep_max: 10, muscle_group: 'Chest' };
  const dl2 = L.suggestSet({ prev: { ...set(50), reps: 8 }, ex: bb, targetRir: 4, prevTargetRir: 0, deload: true, unit: 'lb', mode: { mode: 'load', step: 5 } });
  assert.equal(dl2.weight, 45, 'a lift done on the 45 lb bar still never goes under the empty bar');
  assert.equal(L.barFloor(ez, 'lb', 20), 0); assert.equal(L.barFloor(ez, 'lb', 95), 45); assert.equal(L.barFloor(ez, 'lb'), 45); assert.equal(L.barFloor(ez, 'kg', 15), 0);
  console.log('V1.22.4 BAR FLOOR PASSED (EZ bar under 45 lb: light week goes down 20 → 15; Olympic-bar lifts still floor at 45)');
}
console.log('V1.21.12 SKIPPED-DAY EDGE CASES PASSED (two skipped weeks, week 1, unsorted, duplicate lift, missing sets, swapped lift, cap)');
}

// --- v1.23.1 (audit 2026-12-19 P0): pain first, missing ≠ good, one short session isn't a weight drop ---
{
  // LOG-02: exercise joint pain holds the lift even when its workload answer is missing
  assert.equal(L.liftSpeed({ workload: null, joint_pain: 3 }, { workload: 1, joint_pain: 0, soreness: 1 }).speed, 'hold', 'pain=3, workload missing → hold');
  assert.equal(L.liftSpeed({ workload: null, joint_pain: 2 }, null).speed, 'hold');
  assert.equal(L.liftSpeed({ workload: null, joint_pain: null }, { workload: 0, joint_pain: 0, soreness: 0 }).speed, 'fast', 'nothing on the exercise: the muscle decides');
  assert.equal(L.liftSpeed({ workload: 0, joint_pain: null }, { workload: 0, joint_pain: 0, soreness: 0 }).speed, 'normal', 'exercise pain not answered → no faster jump');
  // LOG-03: sets are only added on an answered "no joint pain"
  assert.equal(L.setAdjustment({ R: 0, L: 0, J: null, P: 0, F: 0, stalls: 3 }).delta, 0, 'pain missing → sets held (was +2)');
  assert.equal(L.setAdjustment({ R: 0, L: 0, J: null, P: 0, F: 0, stalls: 3 }).rule, 14);
  assert.equal(L.setAdjustment({ R: 0, L: 0, J: null, P: 0, F: 0, stalls: 2, priority: 'grow' }).delta, 0);
  assert.equal(L.setAdjustment({ R: 0, L: 0, J: 0, P: 0, F: 0, stalls: 3 }).delta, 2, 'answered pain-free, long stall → +2 (unchanged)');
  assert.equal(L.setAdjustment({ R: null, L: 0, J: 0, P: 0, F: 0, stalls: 3 }).delta, 0, 'recovery missing → held (unchanged)');
  assert.equal(L.setAdjustment({ R: 0, L: 0, J: 3, P: 0, F: 0 }).delta, -1, 'high pain still removes a set');
  // LOG-06 (a lifter's report, reproduced with simulated hip-thrust data): 90 → 85 after one session
  const ht = { name: 'Hip Thrust', load_type: 'weighted', equipment: 'Barbell', rep_min: 8, rep_max: 12 };
  const s1 = (prev, t, ptr, streak) => L.suggestSet({ prev, ex: ht, targetRir: t, prevTargetRir: ptr ?? t, unit: 'lb', shortStreak: streak });
  assert.deepEqual([s1({ weight: 90, reps: 10, rir: 2 }, 2).weight, s1({ weight: 90, reps: 10, rir: 2 }, 2).reps], [90, 10], '90×10 @2 → 90×10');
  for (const [prev, t, ptr] of [[{ weight: 90, reps: 8, rir: 1 }, 2], [{ weight: 90, reps: 7 }, 2, 1], [{ weight: 90, reps: 8, rir: 1 }, 3]]) {
    const r = s1(prev, t, ptr, 1);
    assert.equal(r.weight, 90, `one short / tough session keeps 90 lb (${JSON.stringify(prev)} @ target ${t}) — got ${r.weight}`);
    assert.ok(r.reps >= 8 && r.reps <= 12 && /Same weight/.test(r.note || ''), 'aims inside the range and says why: ' + r.note);
  }
  assert.equal(s1({ weight: 90, reps: 7 }, 2, 1, null).weight, 90, 'no streak info: hold (never drop on one session)');
  const two = s1({ weight: 90, reps: 7 }, 2, 1, 2);
  assert.ok(two.weight < 90 && /two sessions running/.test(two.note), 'under the range two sessions running → a little lighter: ' + JSON.stringify(two));
  assert.equal(L.shortStreak([{ weight: 90, reps: 9, rir: 2 }, { weight: 90, reps: 7, rir: 2 }, { weight: 90, reps: 7, rir: 2 }], ht), 2);   // R75-02a: entries carry their RIR
  assert.equal(L.shortStreak([{ weight: 90, reps: 7, rir: 2 }, { weight: 90, reps: 9, rir: 2 }], ht), 0);
  // far below the range (a mismatched weight, not one off day) still re-solves at once
  assert.ok(L.suggestSet({ prev: { weight: 200, reps: 3, rir: 1 }, ex: { ...ht, equipment: 'Machine', rep_max: 15 }, targetRir: 2, unit: 'lb', shortStreak: 1 }).weight < 200);
  // deload weeks still lower on purpose
  assert.ok(L.suggestSet({ prev: { weight: 90, reps: 10, rir: 2 }, ex: ht, targetRir: 4, deload: true, unit: 'lb' }).weight < 90);
  console.log('AUDIT 2026-12-19 P0 TESTS PASSED (pain first, missing ≠ pain-free, % steps, no drop after one short session)');
}
{
  // week 1 of a new block asking for 2+ more RIR (0 → 3) re-solves lighter; mid-block it holds
  const ex = { name: 'Curl', load_type: 'weighted', equipment: 'Dumbbell', rep_min: 8, rep_max: 15 };
  assert.ok(L.suggestSet({ prev: { weight: 35, reps: 9, rir: 0 }, ex, targetRir: 3, unit: 'lb', firstWeek: true }).weight < 35, 'new block, 0 → 3 RIR: lighter');
  assert.equal(L.suggestSet({ prev: { weight: 35, reps: 9, rir: 0 }, ex, targetRir: 3, unit: 'lb', firstWeek: false, shortStreak: 0 }).weight, 35, 'mid-block: same weight');
  console.log('NEW-BLOCK RE-SOLVE TESTS PASSED');
}

// --- v1.23.1 (review R75, 2026-12-19): sets need pain answered 0; drops need comparable evidence; null RIR never
//     raises; suggested reps stay inside the range ---
{
  // R75-01 (LOG-03): a set is added only when joint pain was answered 0
  for (const priority of ['grow', 'emphasize']) for (const J of [null, 0, 1, 2, 3]) {
    const a = L.setAdjustment({ R: 0, L: 0, J, P: 0, F: 0, stalls: 3, priority });
    if (J === 0) assert.ok(a.delta >= 1, `${priority}, J=0 → a set added (${a.delta})`);
    else assert.ok(a.delta <= 0, `${priority}, J=${J} → no set added (got ${a.delta}, rule ${a.rule})`);
  }
  const j1 = L.setAdjustment({ R: 0, L: 0, J: 1, P: 0, F: 0, stalls: 3 });
  assert.equal(j1.rule, 15); assert.match(j1.why, /some joint discomfort — sets held/);
  assert.equal(L.setAdjustment({ R: 0, L: 0, J: 2, P: 0, F: 0, stalls: 3 }).rule, 4, 'J=2 keeps rule 4');
  assert.equal(L.setAdjustment({ R: 0, L: 0, J: 3, P: 0, F: 0, stalls: 3 }).rule, 1, 'J=3 keeps rule 1');

  // R75-02a (LOG-06): shortStreak counts only comparable, confirmed exposures
  const ht = { name: 'Hip Thrust', load_type: 'weighted', equipment: 'Barbell', rep_min: 8, rep_max: 12 };
  const E = (weight, reps, o = {}) => ({ weight, reps, rir: 2, targetRir: 2, same: true, completed: true, deload: false, ...o });
  assert.ok(L.shortStreak([{ weight: 60, reps: 7 }, { weight: 90, reps: 7 }], { rep_min: 8 }) < 2, 'the audit repro: 60 then 90 is not two comparable sessions');
  assert.equal(L.shortStreak([E(60, 7), E(90, 7)], ht, { weight: 90 }), 1, 'a much lighter session resets the streak');
  assert.equal(L.shortStreak([E(90, 7), E(90, 7)], ht, { weight: 90 }), 2, 'same load twice → 2');
  assert.equal(L.shortStreak([E(87.5, 7), E(90, 7)], ht, { weight: 90, inc: 2.5 }), 2, 'within one increment → comparable');
  assert.equal(L.shortStreak([E(90, 7, { rir: null }), E(90, 7)], ht, { weight: 90 }), 2, 'v1.30.1: an older set counts at its week target');
  assert.equal(L.shortStreak([E(90, 7, { rir: null, targetRir: null }), E(90, 7)], ht, { weight: 90 }), 1, 'no RIR and no target is not confirmed evidence');
  assert.equal(L.shortStreak([E(90, 7, { deload: true }), E(90, 7)], ht, { weight: 90 }), 1, 'a deload week is not comparable');
  assert.equal(L.shortStreak([E(90, 7, { completed: false }), E(90, 7)], ht, { weight: 90 }), 1, 'an unfinished set is not comparable');
  assert.equal(L.shortStreak([E(90, 7, { same: false }), E(90, 7)], ht, { weight: 90 }), 1, 'another day’s slot is not comparable');
  assert.equal(L.shortStreak([E(90, 7, { targetRir: 4 }), E(90, 7, { targetRir: 1 })], ht, { weight: 90 }), 1, 'targets 3 RIR apart are not comparable');
  assert.equal(L.shortStreak([E(90, 7, { targetRir: 2 }), E(90, 7, { targetRir: 1 })], ht, { weight: 90 }), 2, 'targets 1 apart are comparable');
  assert.equal(L.shortStreak([E(90, 7), E(90, 7)], ht, { weight: 120 }), 0, 'today’s base far heavier → none of it applies');
  // …and a 1-of-2 streak never lowers the weight
  assert.equal(L.suggestSet({ prev: { weight: 90, reps: 7, rir: 2 }, ex: ht, targetRir: 2, prevTargetRir: 2, unit: 'lb',
    shortStreak: L.shortStreak([E(60, 7), E(90, 7)], ht, { weight: 90 }) }).weight, 90, '60×7 then 90×7 → 90 holds');

  // R75-02b: last week's set by set_index — a skipped slot never borrows another set's numbers
  const ps = [{ set_index: 1, weight: 70, reps: 11, rir: 2 }, { set_index: 3, weight: 100, reps: 8, rir: 2 }];
  assert.equal(L.prevSetFor(ps, 2).set_index, 1, 'set 2 skipped → nearest lower logged set (1), never set 3');
  assert.equal(L.prevSetFor(ps, 3).set_index, 3, 'same set_index');
  assert.equal(L.prevSetFor(ps, 1).set_index, 1);
  assert.equal(L.prevSetFor(ps, 5).set_index, 3, 'beyond the last logged → nearest lower (3)');
  assert.equal(L.prevSetFor([{ set_index: 2, weight: 80, reps: 9, rir: 2 }], 1).set_index, 2, 'nothing lower → the top logged set');
  assert.equal(L.prevSetFor([{ set_index: 1, weight: 80, reps: 9, rir: 2, completed_at: null }], 1), null, 'an unlogged slot is never used');
  assert.equal(L.prevSetFor([], 1), null);

  // R75-02c: a shortfall from a higher target RIR alone never lowers the weight within a block
  const m815 = { name: 'Leg Press', load_type: 'weighted', equipment: 'Machine', rep_min: 8, rep_max: 15 };
  const c = L.suggestSet({ prev: { weight: 90, reps: 8, rir: 0 }, ex: m815, targetRir: 5, prevTargetRir: 0, unit: 'lb', firstWeek: false, shortStreak: 0 });
  assert.equal(c.weight, 90, `90×8 @0 → target 5 within a block holds 90 (got ${c.weight}×${c.reps})`);
  assert.ok(c.reps >= 8 && c.reps <= 15 && /Same weight/.test(c.note || ''), 'aims inside the range and explains: ' + c.note);
  // intentional reductions stay: new block +2 RIR, deload, a genuinely mismatched weight
  assert.ok(L.suggestSet({ prev: { weight: 90, reps: 8, rir: 0 }, ex: m815, targetRir: 3, prevTargetRir: 0, unit: 'lb', firstWeek: true }).weight < 90, 'new block 0 → 3 RIR still lighter');
  assert.ok(L.suggestSet({ prev: { weight: 200, reps: 3, rir: 1 }, ex: m815, targetRir: 2, unit: 'lb', shortStreak: 1 }).weight < 200, '200×3 on 8–15 still re-solves');
  assert.ok(L.suggestSet({ prev: { weight: 90, reps: 10, rir: 2 }, ex: m815, targetRir: 4, deload: true, unit: 'lb' }).weight < 90, 'deload lowers');

  // v1.30.1 (owner rule 2026-12-21, replaces R75-04): RIR is the prescription, never a number the lifter sets. A set
  // saved before 1.23.1 (RIR null) is read at its week's target RIR — every suggestion equals the recorded one.
  const rep04 = L.suggestSet({ prev: { weight: 90, reps: 15, rir: null }, ex: m815, targetRir: 1, prevTargetRir: 2, unit: 'lb' });
  assert.ok(rep04.weight > 90, `90×15 at the top of the range, week target 2 → raise like a recorded set (got ${rep04.weight}×${rep04.reps})`);
  assert.doesNotMatch(rep04.note || '', /recorded/);
  const nullModes = [null, { mode: 'reps', step: 2.5 }, { mode: 'load', step: 2.5 }];
  const speeds = [null, { speed: 'normal', why: null }, { speed: 'slow', why: 'x' }, { speed: 'fast', why: 'x' }, { speed: 'hold', why: 'x' }];
  let nNull = 0;
  for (const unit of ['lb', 'kg']) for (const mode of nullModes) for (const speed of speeds) for (const reps of [6, 8, 10, 12, 15, 18, 22]) for (const [pt, t] of [[2, 1], [3, 0], [3, 1], [2, 2], [1, 3]]) for (const streak of [0, 1, 2]) {
    const w0 = unit === 'kg' ? 40 : 90;
    const args = { ex: m815, targetRir: t, prevTargetRir: pt, unit, mode, speed, shortStreak: streak };
    const a = L.suggestSet({ ...args, prev: { weight: w0, reps, rir: null } });
    const b = L.suggestSet({ ...args, prev: { weight: w0, reps, rir: pt } });
    assert.deepEqual(a, b, `null RIR = recorded at the week target (${unit} ${mode?.mode} ${speed?.speed} ${w0}×${reps} ${pt}→${t} s${streak})`);
    assert.doesNotMatch(a?.note || '', /recorded|reps-left/, 'never asks about a recorded RIR: ' + a?.note);
    assert.ok(b.weight <= w0 * 1.05 + 1e-9, `raises ≤ 5% (${b.weight})`);
    nNull++;
  }
  assert.equal(nNull, 2 * 3 * 5 * 7 * 5 * 3);
  // No RIR stored AND no target known → still no evidence: never raises, and in range never lowers on its own
  for (const unit of ['lb', 'kg']) for (const mode of nullModes) for (const speed of speeds) for (const reps of [6, 8, 10, 12, 15, 18, 22]) for (const t of [0, 1, 2, 3]) {
    const w0 = unit === 'kg' ? 40 : 90;
    const a = L.suggestSet({ prev: { weight: w0, reps, rir: null }, ex: m815, targetRir: t, unit, mode, speed, shortStreak: 1 });
    assert.ok(a.weight <= w0, `no RIR, no target never raises (${unit} ${mode?.mode} ${speed?.speed} ${w0}×${reps} →${t}: ${a.weight}×${a.reps})`);
    if (reps >= 8 && reps <= 15) assert.ok(a.weight >= w0, `…and in range never lowers on its own (${a.weight})`);
    assert.doesNotMatch(a.note || '', /recorded|reps-left/, 'never asks about a recorded RIR: ' + a.note);
  }
  // Owner report 2026-12-21 (fails on 1.30.0): last week 3 reps short, today 1 → +2 reps at the same weight, and the
  // note names the prescription change instead of "last time's reps-left wasn't recorded"
  const lat = { name: 'Cable Lateral Raise', load_type: 'weighted', equipment: 'Cable', rep_min: 6, rep_max: 20 };
  const lp = { name: 'Leg Press', load_type: 'weighted', equipment: 'Machine', rep_min: 8, rep_max: 20 };
  for (const [ex, w, r, want] of [[lat, 5, 6, 8], [lp, 150, 7, 9], [lp, 150, 6, 8]]) for (const rir of [null, 3]) {
    const s = L.suggestSet({ prev: { weight: w, reps: r, rir }, ex, targetRir: 1, prevTargetRir: 3, unit: 'lb' });
    assert.deepEqual([s.weight, s.reps], [w, want], `${ex.name} ${w}×${r} (RIR ${rir}) 3 → 1 short: ${s.weight}×${s.reps}`);
    assert.equal(s.note, `Same weight, ${want} reps — today is 1 rep short instead of 3`);
  }
  assert.equal(L.suggestSet({ prev: { weight: 5, reps: 6, rir: null }, ex: lat, targetRir: 1, prevTargetRir: 2, unit: 'lb' }).note, 'Same weight, 7 reps — today is 1 rep short instead of 2');
  assert.equal(L.suggestSet({ prev: { weight: 5, reps: 6, rir: null }, ex: lat, targetRir: 2, prevTargetRir: 3, unit: 'lb' }).note, 'Same weight, 7 reps — today is 2 reps short instead of 3');
  // No screen or engine text tells the lifter their RIR "wasn't recorded" (they never set it)
  for (const f of ['logic.js', 'app.js', 'screens/workout.js', 'screens/home.js', 'screens/hybrid.js', 'whatsnew.js'].map(x => new URL('../' + x, import.meta.url)))
    assert.doesNotMatch(readFileSync(f, 'utf8'), /reps-left wasn’t recorded|RIR wasn’t recorded/, f.pathname);

  // R75-05 (LOG-01): suggested reps always inside the prescribed range
  const big = L.suggestSet({ prev: { weight: 300, reps: 20, rir: 2 }, ex: m815, targetRir: 1, prevTargetRir: 2, unit: 'lb' });
  assert.ok(big.reps >= 8 && big.reps <= 15, `the audit repro: 300×20 → reps in 8–15 (got ${big.weight}×${big.reps})`);
  assert.ok(big.weight <= 315, 'still ≤ +5%');
  assert.match(big.note || '', /bigger jump than the app makes automatically.*about \d+(\.\d+)? lb would fit 8–15/);
  // property test: every combination stays inside the range, ≤ +5 %, no NaN, never under the bar floor
  const rangesP = [[6, 10], [8, 15], [15, 30]], modesP = ['load', 'reps', null], speedsP = ['normal', 'slow', 'fast', 'hold'];
  let nCase = 0;
  for (const [lo, hi] of rangesP) for (const unit of ['lb', 'kg']) for (const inc of [1.25, 2.5, 5, 10]) for (const equipment of ['Machine', 'Barbell']) {
    L.setIncrements({ [unit]: { other: inc } });
    const ex = { name: 'P', load_type: 'weighted', equipment, rep_min: lo, rep_max: hi };
    for (const w0 of equipment === 'Barbell' ? [95, 225] : [40, 90, 300]) for (const mm of modesP) for (const sp of speedsP)
      for (let reps = lo - 4; reps <= hi + 8; reps++) for (let d = -2; d <= 3; d++) for (const ft of [false, true]) {
        if (reps < 1) continue;
        const pt = Math.max(0, Math.min(4, 2 - Math.min(0, d))), t = Math.max(0, pt + d) > 5 ? 5 : Math.max(0, pt + d);
        const mode = mm ? { mode: mm, step: L.loadStep(w0, ex, unit) } : null;
        const r = L.suggestSet({ prev: { weight: w0, reps, rir: pt }, ex, targetRir: t, prevTargetRir: pt, unit, mode, speed: { speed: sp, why: 'x' }, shortStreak: 1, firstWeek: ft });
        nCase++;
        const tag = `${unit} inc ${inc} ${equipment} ${lo}–${hi} ${mm} ${sp} ${w0}×${reps}@${pt}→${t}${ft ? ' wk1' : ''}: ${r?.weight}×${r?.reps}`;
        assert.ok(r && Number.isFinite(r.weight) && Number.isFinite(r.reps), 'no NaN: ' + tag);
        // a hold never raises reps to reach the minimum: it keeps what you did (capped at the top of the range)
        if (sp === 'hold') assert.ok(r.reps <= hi && r.reps === Math.min(hi, reps) && r.weight <= w0, 'hold keeps the reps you did: ' + tag);
        else assert.ok(r.reps >= lo && r.reps <= hi, 'reps inside the range: ' + tag);
        assert.ok(r.weight <= w0 * 1.05 + 1e-9, '≤ +5%: ' + tag);
        assert.ok(r.weight >= L.barFloor(ex, unit, w0), 'never under the bar floor: ' + tag);
      }
  }
  L.setIncrements(null);
  // Owner review (R75-05 follow-up): pain, "Too much" and poor recovery outrank the minimum rep range.
  const lr = { name: 'Lateral raise', load_type: 'weighted', equipment: 'Machine', rep_min: 10, rep_max: 20 };
  const under = { weight: 200, reps: 7, rir: 2 };
  const nrm = L.suggestSet({ prev: under, ex: lr, targetRir: 2, prevTargetRir: 2, unit: 'lb', shortStreak: 1, speed: L.liftSpeed({ workload: 1, joint_pain: 0 }, { workload: 1, joint_pain: 0, soreness: 1 }) });
  assert.deepEqual([nrm.weight, nrm.reps], [200, 10], 'normal, well-recovered: 200×7 → 200×10 (may exceed +2 to reach the minimum)');
  const hfb = [
    ['exercise "Too much"', { workload: 3, joint_pain: 0 }, { workload: 1, joint_pain: 0, soreness: 1 }],
    ['exercise joint pain 2', { workload: 1, joint_pain: 2 }, { workload: 1, joint_pain: 0, soreness: 1 }],
    ['exercise joint pain 3, workload missing', { workload: null, joint_pain: 3 }, null],
    ['muscle "Too much" (poor recovery)', { workload: 1, joint_pain: 0 }, { workload: 3, joint_pain: 0, soreness: 3 }],
  ];
  for (const [what, exFb, mFb] of hfb) for (const [w, r, rir] of [[200, 7, 2], [200, 6, 2], [90, 5, 0]]) for (const unit of ['lb', 'kg']) {
    const sp = L.liftSpeed(exFb, mFb);
    assert.equal(sp.speed, 'hold', what);
    const h = L.suggestSet({ prev: { weight: w, reps: r, rir }, ex: lr, targetRir: 1, prevTargetRir: 2, unit, shortStreak: 1, speed: sp });
    assert.deepEqual([h.weight, h.reps], [w, r], `${what}: ${w}×${r} holds — reps are not raised to 10 (got ${h.weight}×${h.reps})`);
    assert.match(h.note || '', /Holding/); assert.match(h.note, /reps stay under the 10–20 range/);
  }
  // poor recovery (recovery answer 3, not a weight hold): reps under the range aren't raised to reach the minimum
  for (const [w, r] of [[200, 7], [200, 9], [90, 6]]) {
    const pr = L.suggestSet({ prev: { weight: w, reps: r, rir: 2 }, ex: lr, targetRir: 2, prevTargetRir: 2, unit: 'lb', shortStreak: 1, poorRecovery: true, speed: { speed: 'normal', why: null } });
    // at the same weight the reps stay; far below the range (90×6) the weight re-solves LIGHTER instead, as before
    if (pr.weight === w) { assert.equal(pr.reps, r, `poor recovery: ${w}×${r} → reps stay ${r} (got ${pr.reps})`); assert.match(pr.note, /still beat up/); }
    else assert.ok(pr.weight < w, `poor recovery never adds weight (${pr.weight}×${pr.reps})`);
  }
  const prIn = L.suggestSet({ prev: { weight: 200, reps: 12, rir: 2 }, ex: lr, targetRir: 1, prevTargetRir: 2, unit: 'lb', poorRecovery: true });
  assert.deepEqual([prIn.weight, prIn.reps], [200, 13], 'poor recovery inside the range: weight rules unchanged (only the reach-the-minimum raise is blocked)');
  const jh = L.suggestSet({ prev: { weight: 200, reps: 6, rir: 2 }, ex: lr, targetRir: 2, unit: 'lb', jointHold: true });
  assert.deepEqual([jh.weight, jh.reps], [200, 6], 'jointHold: 200×6 → 200×6, not 200×10');
  // the effort target is untouched by a hold; deload keeps its own plan
  const dlh = L.suggestSet({ prev: { weight: 200, reps: 6, rir: 2 }, ex: lr, targetRir: 4, deload: true, unit: 'lb', speed: { speed: 'hold', why: 'x' } });
  const dlp = L.deloadPlan({ prev: { weight: 200, reps: 6, rir: 2 }, ex: lr, unit: 'lb' });
  assert.deepEqual([dlh.weight, dlh.reps], [dlp.weight, dlp.reps], 'deload under a hold is still the deload plan');
  // bodyweight and assisted lifts clamp too; deload keeps its own plan
  for (const load_type of ['bodyweight', 'assisted']) for (const reps of [3, 10, 25]) {
    const r = L.suggestSet({ prev: { weight: load_type === 'assisted' ? 50 : 0, reps, rir: 2 }, ex: { ...m815, load_type }, targetRir: 1, prevTargetRir: 2, unit: 'lb', shortStreak: 1 });
    assert.ok(r.reps >= 8 && r.reps <= 15, `${load_type} ${reps} → reps in range (${r.reps})`);
  }
  const dl = L.suggestSet({ prev: { weight: 90, reps: 25, rir: 2 }, ex: m815, targetRir: 4, deload: true, unit: 'lb' });
  assert.deepEqual([dl.weight, dl.reps], [L.deloadPlan({ prev: { weight: 90, reps: 25, rir: 2 }, ex: m815, unit: 'lb' }).weight, L.deloadPlan({ prev: { weight: 90, reps: 25, rir: 2 }, ex: m815, unit: 'lb' }).reps], 'deload keeps its own plan');
  console.log(`R75 CORRECTIONS PASSED (sets need pain = 0, comparable drops, set_index matching, an older set reads at its week target, reps inside the range: ${nCase} property cases)`);
}
