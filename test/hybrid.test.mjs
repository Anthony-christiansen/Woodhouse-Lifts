// v1.22.0 hybrid rules (hybrid.js). Run: node test/hybrid.test.mjs
import assert from 'node:assert/strict';
import * as H from '../hybrid.js';

// A 5-day split like the owner's kind of week (generic names): legs / push / pull / legs / upper, 5-week meso.
const day = (di, xs) => xs.map(([muscle, sets, extra = {}], i) => ({ day_index: di, position: i + 1, muscle, target_sets: sets, target_rir: 2, load_type: 'weighted', secondary: [], ...extra }));
const week = w => [
  ...day(1, [['Quads', 3], ['Calves', 2], ['Quads', 2], ['Glutes', 2, { secondary: ['Hamstrings'] }], ['Hamstrings', 1, { load_type: 'bodyweight' }], ['Abs', 2], ['Abs', 2, { load_type: 'bodyweight' }]]),
  ...day(2, [['Chest', 3], ['Chest', 2], ['Triceps', 2], ['Triceps', 3], ['Shoulders', 3], ['Abs', 2], ['Abs', 2], ['Cardio', 2, { load_type: 'cardio' }]]),
  ...day(3, [['Back', 2, { load_type: 'assisted' }], ['Back', 2], ['Biceps', 3], ['Biceps', 3], ['Shoulders', 3], ['Forearms', 3], ['Abs', 2], ['Abs', 2], ['Cardio', 2, { load_type: 'cardio' }]]),
  ...day(4, [['Quads', 3], ['Glutes', 2, { secondary: ['Hamstrings'] }], ['Hamstrings', 2], ['Quads', 2], ['Calves', 2], ['Abs', 2], ['Abs', 2, { load_type: 'bodyweight' }]]),
  ...day(5, [['Shoulders', 3], ['Shoulders', 3], ['Triceps', 2], ['Triceps', 2], ['Chest', 2], ['Biceps', 3], ['Biceps', 3], ['Back', 3], ['Forearms', 3], ['Abs', 2], ['Abs', 2], ['Cardio', 2, { load_type: 'cardio' }]]),
].map(r => ({ ...r, week: w, id: `w${w}d${r.day_index}p${r.position}`, target_rir: w === 5 ? 4 : r.target_rir }));
const rows = [2, 3, 4, 5].flatMap(week);
const { plan, weeks } = H.hybridPlan(rows, { startWeek: 2, weeks: 5, mode: 'percent' });
const get = id => plan.find(p => p.source_we === id);
const src = id => rows.find(r => r.id === id);

// cardio rows untouched (conditioning is separate); every lift has a plan row
assert.equal(plan.length, rows.filter(r => r.load_type !== 'cardio').length, 'one plan row per lift, cardio left alone');
assert.ok(!plan.some(p => src(p.source_we).load_type === 'cardio'));
// (9) min 1 set, never more than the source; RIR floors
for (const p of plan) {
  const s = src(p.source_we);
  assert.ok(p.target_sets >= 1 && p.target_sets <= s.target_sets, `sets ${s.id}`);
  assert.ok(p.target_rir >= 2, `RIR ≥ 2 ${s.id}`);
  if (H.kindOf(s.muscle) === 'lower' && s.week < 5) assert.equal(p.target_rir, 3, 'lower body RIR 3');
}
assert.equal(get('w2d2p1').target_rir, 3, 'upper body RIR 3 in hybrid week 1');
assert.equal(get('w3d2p1').target_rir, 2, 'upper body RIR 2 after that');
assert.equal(get('w5d2p1').target_rir, 4, 'light week keeps its RIR');
// percentages per muscle (week 2): quads 10 → 6 (≈55 %), chest 7 → 6 (≈80 %), biceps 12 → 10, abs 20 → 11
const wk2 = Object.fromEntries(weeks[2].muscles.map(m => [m.muscle, m]));
assert.equal(wk2.Quads.before, 10); assert.equal(wk2.Quads.after, 6);
assert.equal(wk2.Chest.after, 6); assert.equal(wk2.Biceps.after, 10); assert.equal(wk2.Abs.after, 11);
assert.equal(wk2.Abs.within, false, 'core above the 4–6 guide is shown as a variance, not hidden');
assert.equal(wk2.Hamstrings.after, 2 + 0.5 * 2, 'effective sets count secondary work at 0.5×');
// allocation stays proportional and keeps every exercise: quads LP3/LE2/LP3/LE2 → 2/1/2/1
assert.deepEqual(['w2d1p1', 'w2d1p3', 'w2d4p1', 'w2d4p4'].map(i => get(i).target_sets), [2, 1, 2, 1]);
// light week: 70 % of the hybrid week before it (not of the original), min 1
assert.equal(get('w5d1p1').target_sets, Math.max(1, Math.round(get('w4d1p1').target_sets * 0.7)));
// (10) no recursion: planning from an already-planned (hybrid) week reduces again — so the fork refuses hybrids;
// and the plan itself is a pure function of the SOURCE sets (same input → same output)
assert.deepEqual(H.hybridPlan(rows, { startWeek: 2, weeks: 5, mode: 'percent' }).plan, plan, 'deterministic');
// guidance mode holds muscles inside the guide where the exercise list allows
// 'retain' (default): per muscle the larger of percent and guide — never above the source, ≥1 per lift
{ const r = H.hybridPlan(rows, { startWeek: 2, weeks: 5 }).weeks[2].muscles, p = weeks[2].muscles, gg = H.hybridPlan(rows, { startWeek: 2, weeks: 5, mode: 'guide' }).weeks[2].muscles;
  for (const m of r) { const a = p.find(x => x.muscle === m.muscle), b = gg.find(x => x.muscle === m.muscle);
    assert.ok(m.after >= Math.min(a.after, b.after) && m.after <= m.before, `retain ${m.muscle}: ${m.after} vs percent ${a.after} / guide ${b.after}`); } }
// Hybrid as a goal (mode): isHybrid follows meso.goal; a fork is also hybrid
assert.equal(H.isHybrid({ goal: 'hybrid' }), true); assert.equal(H.isHybrid({ goal: 'athletic' }), false); assert.equal(H.isHybrid({ variant: 'hybrid_soccer' }), true);
const g = H.hybridPlan(rows, { startWeek: 2, weeks: 5, mode: 'guide' }).weeks[2].muscles;
const gm = Object.fromEntries(g.map(m => [m.muscle, m]));
assert.equal(gm.Biceps.after, 6, 'guide mode: biceps down to 6'); assert.equal(gm.Abs.after, 10, 'guide mode: core can only go to one set per exercise (10)');
// allocate: min one each, caps respected, exact total
assert.deepEqual(H.allocate([{ target_sets: 3 }, { target_sets: 2 }, { target_sets: 2 }], 6), [2, 2, 2]);
assert.deepEqual(H.allocate([{ target_sets: 1 }, { target_sets: 1 }], 1), [1, 1], 'never below one set each');
assert.deepEqual(H.allocate([{ target_sets: 2 }], 9), [2], 'never above the source');

// (11) conditioning starts at phase 1 at the fork's first week, whatever the meso week
const meso = { variant: 'hybrid_soccer', hybrid: { start_week: 2 } };
assert.equal(H.conditioningPhase(meso, 1), null); assert.equal(H.conditioningPhase(meso, 2), 1); assert.equal(H.conditioningPhase(meso, 4), 3);
assert.equal(H.isHybrid(meso), true); assert.equal(H.isHybrid({ variant: null }), false);
// phase 1, not cleared: easy aerobic 25 min on upper days, warm-up + walking on lower days, no impact anywhere
const up1 = H.conditioningFor(1, 'upper'), lo1 = H.conditioningFor(1, 'lower1'), lo2 = H.conditioningFor(1, 'lower2');
assert.deepEqual(up1.map(i => [i.kind, i.minutes]), [['aerobic', 25]]);
assert.ok(!lo1.concat(lo2).some(i => ['walk_jog', 'accel', 'plyo'].includes(i.kind)), 'no impact until cleared');
assert.equal(H.weeklyAerobic(1), 75, 'weeks 1–2: 75 min easy aerobic (+ walking)');
// cleared: walk-jog in phase 1, no sprints before phase 3, then low-intensity accelerations
assert.ok(H.conditioningFor(1, 'lower1', { cleared: true }).some(i => i.kind === 'walk_jog'));
assert.ok(!H.conditioningFor(2, 'lower1', { cleared: true }).some(i => i.kind === 'accel'), 'no sprints in phase 1–2');
assert.match(H.conditioningFor(3, 'lower1', { cleared: true }).find(i => i.kind === 'accel').detail, /15 m at 60–70%/);
assert.match(H.conditioningFor(5, 'lower1', { cleared: true }).find(i => i.kind === 'accel').detail, /20 m at 70–80%/);
assert.equal(H.weeklyAerobic(3), 90); assert.equal(H.weeklyAerobic(5), 120); assert.equal(H.weeklyAerobic(7), 135);
// plyos on the second lower day only when cleared; low-amplitude first
assert.match(H.conditioningFor(1, 'lower2', { cleared: true }).find(i => i.kind === 'plyo').detail, /pogo jumps 2 × 10, snap-down landings 2 × 5/);
assert.ok(!/depth|weighted/i.test(JSON.stringify(H.conditioningFor(12, 'lower2', { cleared: true }))), 'no depth or weighted jumps');
// recovery-aware: worse next-day symptoms, poor sleep, light week → no accelerations / jumps
for (const f of [{ worse: true }, { poorSleep: true }, { deload: true }]) {
  assert.ok(!H.conditioningFor(5, 'lower1', { cleared: true, ...f }).some(i => i.kind === 'accel'), 'no accel ' + JSON.stringify(f));
}
assert.ok(!H.conditioningFor(5, 'lower2', { cleared: true, worse: true }).some(i => i.kind === 'plyo'));
assert.equal(H.conditioningFor(5, 'upper', { deload: true })[0].minutes, 28, 'light week: aerobic ×0.7');
// slots and day kinds
assert.deepEqual(H.slotsFor([{ day_index: 1, kind: 'lower' }, { day_index: 2, kind: 'upper' }, { day_index: 4, kind: 'lower' }]), { 1: 'lower1', 2: 'upper', 4: 'lower2' });
assert.equal(H.dayKind(week(2).filter(r => r.day_index === 1)), 'lower'); assert.equal(H.dayKind(week(2).filter(r => r.day_index === 3)), 'upper');
// Hybrid Soccer as a goal in the engine (logic.js)
{ const L = await import('../logic.js');
  assert.equal(L.goalOf('hybrid'), 'hybrid');
  for (let w = 1; w <= 4; w++) { assert.equal(L.targetRir(w, 5, 'hybrid', 'compound', 'Quads').rir, 3, `legs 3 RIR wk ${w}`); assert.equal(L.targetRir(w, 5, 'hybrid', 'isolation', 'Abs').rir, 3);
    assert.ok(L.targetRir(w, 5, 'hybrid', 'compound', 'Chest').rir >= 2, `upper ≥2 wk ${w}`); }
  assert.equal(L.targetRir(4, 5, 'hypertrophy', 'compound', 'Quads').rir, L.targetRir(4, 5, 'hypertrophy', 'compound').rir, 'other goals ignore the muscle');
  assert.ok(L.targetRir(5, 5, 'hybrid', 'compound', 'Quads').deload, 'light week stays light');
  assert.ok(L.weeklyTarget('Quads', 'grow', 'whole', 'hybrid') < L.weeklyTarget('Quads', 'grow', 'whole', 'hypertrophy') * 0.6 + 1, 'legs ≈55%');
  assert.equal(L.weeklyTarget('Chest', 'grow', 'whole', 'hybrid'), Math.max(2, Math.round(L.weeklyTarget('Chest', 'grow', 'whole', 'hypertrophy') * 0.8)), 'upper ≈80%');
  assert.deepEqual(L.goalSetDelta('hybrid', 2).delta, 0); assert.equal(L.goalSetDelta('hybrid', -1).delta, -1); assert.equal(L.goalSetDelta('athletic', 2).delta, 2);
  assert.equal(L.effortRir(2, 5, 'hybrid', 'compound', 'standard', 'Hamstrings').rir, 3); }
// v1.22.4: distances for pound users — yards in the sprint tips (stored metres unchanged)
assert.equal(H.localizeDistances('4–6 × 15 m at 60–70% effort', true), '4–6 × 16 yd at 60–70% effort');
assert.equal(H.localizeDistances('4–6 × 20–30 m at 80–90%', true), '4–6 × 22–33 yd at 80–90%');
assert.equal(H.localizeDistances('4–6 × 20–30 m at 80–90%', false), '4–6 × 20–30 m at 80–90%');
assert.ok(H.conditioningFor(7, 'lower1', { cleared: true, imperial: true }).find(x => x.kind === 'accel').detail.includes('yd'));
console.log('HYBRID RULES PASSED (allocation, min sets, RIR floors, light week, guide mode, conditioning phases, clearance and recovery gates, hybrid goal in the engine)');
