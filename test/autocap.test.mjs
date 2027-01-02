// WL-002–005 (owner decisions 2027-01-02, D1–D5): the automatic +5 lb ceiling and the evidence gate for the faster step.
//  - No AUTOMATIC suggestion raises a weight by more than 5 lb, or the strict kg equivalent 2.26796 kg rounded down to
//    whole equipment increments (never +2.5 kg). The +5 %/week and +20 %/meso limits still apply when stricter.
//  - Weights typed by hand are never capped (#115).
//  - The faster step needs logged improvement on comparable sets (fastEvidence), never a rating alone, and never on
//    Athleticism compound lifts or Hybrid leg/core lifts.
//  - Reps stay inside the rep range, notes match the numbers, and a capped lift still progresses (reps) — no new stalls.
// Fails before this change: absMaxRaise / fastEvidence don't exist and automatic raises reach +25 lb.
import assert from 'node:assert/strict';
import * as L from '../logic.js';

let checks = 0; const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const KG = 5 * 0.45359237, r2 = x => Math.round(x * 100) / 100;
const EQUIP = ['Machine', 'Barbell', 'Dumbbell', 'Cable', 'Smith Machine', 'other'];
const RANGES = [[3, 5], [3, 6], [6, 10], [6, 12], [8, 12], [8, 15], [12, 20]];
const TRANS = [[3, 3], [3, 2], [2, 2], [2, 1], [3, 1], [1, 0], [2, 0], [0, 0]];
const SPEEDS = [
  { speed: 'slow', addRep: true }, { speed: 'slow', addRep: false }, { speed: 'normal', addRep: true }, { speed: 'normal', addRep: false },
  { speed: 'fast', addRep: true }, { speed: 'hold', addRep: false }, null,
];
const absMax = (ex, unit) => L.absMaxRaise(ex, unit);

// ---- 1. the ceiling itself: 5 lb, and 2.268 kg rounded DOWN to whole increments (D2)
eq(L.AUTO_MAX_ABS.lb, 5, '5 lb'); ok(Math.abs(L.AUTO_MAX_ABS.kg - 2.26796185) < 1e-6, 'strict kg equivalent of 5 lb');
eq(absMax({ equipment: 'Barbell' }, 'lb'), 5, 'lb barbell: +5 (two 2.5 lb steps)');
eq(absMax({ equipment: 'Dumbbell' }, 'lb'), 5, 'lb dumbbell: +5 per dumbbell (D1)');
eq(absMax({ equipment: 'Barbell' }, 'kg'), 1.25, 'kg barbell: 1.25 (2 × 1.25 = 2.5 kg is over 2.268)');
eq(absMax({ equipment: 'Dumbbell' }, 'kg'), 2, 'kg dumbbell: +2 kg');
L.setIncrements({ kg: { other: 2.5, Machine: 2.5 }, lb: { Machine: 10 } });
eq(absMax({ equipment: 'Machine' }, 'kg'), 0, 'a 2.5 kg step is over the ceiling: no automatic raise');
eq(absMax({ equipment: 'Machine' }, 'lb'), 0, 'a 10 lb stack step is over the ceiling: no automatic raise');
eq(L.safeMax(100, { equipment: 'Machine' }, 'kg'), 100, 'kg 2.5 step: safeMax holds');
eq(L.safeMax(300, { equipment: 'Machine' }, 'lb'), 300, 'lb 10 step: safeMax holds');
{
  const ex = { load_type: 'weighted', equipment: 'Machine', rep_min: 8, rep_max: 15 };
  const s = L.suggestSet({ prev: { weight: 100, reps: 15, rir: 2 }, ex, targetRir: 2, prevTargetRir: 2, unit: 'kg', speed: { speed: 'normal', addRep: true } });
  eq([s.weight, s.reps], [100, 15], 'kg 2.5 step at the top of the range: holds');
  ok(/more than the 2\.27 kg \(5 lb\) the app adds automatically/.test(s.note || ''), 'and says why (the ceiling, not 5 %): ' + s.note);
  const m = L.suggestSet({ prev: { weight: 100, reps: 10, rir: 2 }, ex, targetRir: 2, prevTargetRir: 2, unit: 'kg', speed: { speed: 'normal', addRep: true } });
  eq([m.weight, m.reps], [100, 11], 'kg 2.5 step inside the range: one more rep (reps progress, no stall)');
}
L.setIncrements(null);

// ---- 2. the sweep: every goal's rep ranges × equipment × unit × load × RIR transition × rating × faster evidence ×
//         first week / meso start. Raises never pass the ceiling, +5 % or the meso +20 %; reps stay in range.
let n = 0, raises = 0, maxRaise = { lb: 0, kg: 0 };
for (const unit of ['lb', 'kg']) for (const equipment of EQUIP) for (const [rep_min, rep_max] of RANGES) {
  const ex = { load_type: 'weighted', equipment, rep_min, rep_max, kind: rep_min <= 6 ? 'compound' : 'isolation' };
  const top = unit === 'kg' ? 280 : 600, stepW = unit === 'kg' ? 2.5 : 5;
  for (let w = stepW * 2; w <= top; w += stepW * (w < 100 ? 2 : 5)) for (let reps = rep_min - 1; reps <= rep_max + 2; reps++)
    for (const [pt, tt] of TRANS) for (const speed of SPEEDS) for (const fastOk of [false, true]) for (const k of [0, 1, 2]) {
      const args = { prev: { weight: w, reps, rir: pt }, ex, targetRir: tt, prevTargetRir: pt, unit, speed, fastOk,
        mode: k === 2 ? { mode: 'load', step: stepW * 2 } : null, firstWeek: k === 1, mesoStart: k === 2 ? w * 0.9 : null };
      const before = JSON.stringify(args);
      const s = L.suggestSet(args); n++;
      eq(JSON.stringify(args), before, 'the logged set is never changed');
      const add = r2(s.weight - w), lim = unit === 'kg' ? KG : 5;
      const ctx = () => JSON.stringify({ unit, equipment, rep_min, rep_max, w, reps, pt, tt, speed, fastOk, k, s });
      if (add > 0) {
        raises++; maxRaise[unit] = Math.max(maxRaise[unit], add);
        ok(add <= lim + 1e-9, `never more than +5 lb / 2.268 kg ${ctx()}`);
        ok(s.weight <= w * 1.05 + 1e-9, `never more than +5 % ${ctx()}`);
        if (args.mesoStart) ok(s.weight <= Math.max(w, args.mesoStart * 1.2) + 1e-9, `never past the meso +20 % ${ctx()}`);
        const inc = L.increment(ex, unit);
        ok(Math.abs(add / inc - Math.round(add / inc)) < 1e-6 || Math.abs(s.weight / inc - Math.round(s.weight / inc)) < 1e-6 || (unit === 'lb' && Math.abs(s.weight / 2.5 - Math.round(s.weight / 2.5)) < 1e-6), `a whole equipment step, a weight on the equipment's steps, or the 2.5 lb grid ${ctx()}`);
        ok(s.reps >= rep_min, `a raise never leaves the reps under the range ${ctx()}`);
        const m = /^\+([\d.]+) (lb|kg)/.exec(s.note || '');
        if (m) ok(Math.abs(Number(m[1]) - add) < 1e-6 && m[2] === unit, `the note's +x matches the raise ${ctx()}`);
      }
      if (speed?.speed !== 'hold') ok(s.reps >= rep_min && s.reps <= rep_max, `reps inside the range ${ctx()}`);
      ok(!/up to 5% on an easy week|about 2\.5% \(up to/.test(s.note || ''), `no old "up to 5 %" note ${ctx()}`);
      const hv = /(\d+) reps at the heavier weight/.exec(s.note || '');
      if (hv) ok(Number(hv[1]) === s.reps, `a note's rep count matches the suggestion ${ctx()}`);
    }
}
ok(maxRaise.lb === 5 && maxRaise.kg === 2, `the ceiling is reached, never passed: ${JSON.stringify(maxRaise)}`);

// ---- 3. added load on bodyweight lifts and assisted lifts: same ceiling
for (const unit of ['lb', 'kg']) for (const w of [5, 10, 25, 45, 90]) for (const reps of [5, 8, 12, 14]) for (const [pt, tt] of TRANS) {
  for (const load_type of ['bodyweight', 'assisted']) {
    const ex = { load_type, equipment: 'other', rep_min: 6, rep_max: 12 };
    const s = L.suggestSet({ prev: { weight: w, reps, rir: pt }, ex, targetRir: tt, prevTargetRir: pt, unit, bodyweight: unit === 'kg' ? 80 : 180,
      speed: { speed: 'fast', addRep: true }, fastOk: true }); n++;
    const harder = load_type === 'assisted' ? w - s.weight : s.weight - w;
    ok(harder <= (unit === 'kg' ? KG : 5) + 1e-9, `${load_type} ${unit} ${w}×${reps} @${pt}→@${tt}: at most +5 lb harder (got ${s.weight})`);
  }
}
L.setIncrements({ lb: { other: 10 } });
{
  const s = L.suggestSet({ prev: { weight: 25, reps: 13, rir: 2 }, ex: { load_type: 'bodyweight', equipment: 'other', rep_min: 6, rep_max: 12 }, targetRir: 2, prevTargetRir: 2, unit: 'lb' });
  eq(s.weight, 25, 'added load with a 10 lb step: no automatic +10'); ok(/more than the 5 lb/.test(s.note || ''), s.note);
}
L.setIncrements(null);

// ---- 4. worked examples (the design document's table), current → proposed
const X = (o) => L.suggestSet({ unit: 'lb', speed: { speed: 'normal', addRep: false }, ...o });
const lp = { load_type: 'weighted', equipment: 'Machine', rep_min: 8, rep_max: 15, kind: 'compound' };
const bench = { load_type: 'weighted', equipment: 'Barbell', rep_min: 3, rep_max: 6, kind: 'compound' };
const squat = { ...bench, tags: ['axial'] };
const mach = { load_type: 'weighted', equipment: 'Machine', rep_min: 6, rep_max: 10, kind: 'compound' };
const fast = { speed: 'fast', addRep: true };
const W = [
  ['hypertrophy leg press 400×15 @2 → @2, faster + evidence', X({ prev: { weight: 400, reps: 15, rir: 2 }, ex: lp, targetRir: 2, prevTargetRir: 2, speed: fast, fastOk: true }), 405, 15],
  ['strength bench 315×6 @2 → @1', X({ prev: { weight: 315, reps: 6, rir: 2 }, ex: bench, targetRir: 1, prevTargetRir: 2 }), 320, 6],
  ['strength squat (axial) 405×6 @2 → @1, faster rating', X({ prev: { weight: 405, reps: 6, rir: 2 }, ex: squat, targetRir: 1, prevTargetRir: 2, speed: fast, fastOk: true }), 410, 6],
  ['300×10 machine 6–10 @2 → @2, faster + evidence', X({ prev: { weight: 300, reps: 10, rir: 2 }, ex: mach, targetRir: 2, prevTargetRir: 2, speed: fast, fastOk: true }), 305, 10],
  ['400×10 barbell 6–10 @2 → @2, faster + evidence', X({ prev: { weight: 400, reps: 10, rir: 2 }, ex: { ...mach, equipment: 'Barbell' }, targetRir: 2, prevTargetRir: 2, speed: fast, fastOk: true }), 405, 10],
  ['kg leg press 180×15 @2 → @2, faster + evidence', X({ prev: { weight: 180, reps: 15, rir: 2 }, ex: lp, unit: 'kg', targetRir: 2, prevTargetRir: 2, speed: fast, fastOk: true }), 181.25, 15],
];
for (const [name, s, w, reps] of W) eq([s.weight, s.reps], [w, reps], name + ' → ' + JSON.stringify([s.weight, s.reps, s.note]));
// at or under 200 lb nothing changes: the ceiling only binds where a 2.5 % step is over 5 lb, or on a cleared faster week
const six = { load_type: 'weighted', equipment: 'Machine', rep_min: 6, rep_max: 10 };
eq([X({ prev: { weight: 100, reps: 10, rir: 2 }, ex: six, targetRir: 1, prevTargetRir: 2 }).weight], [102.5], '100×10 @2 → @1: +2.5 (unchanged)');
eq([X({ prev: { weight: 200, reps: 10, rir: 2 }, ex: six, targetRir: 1, prevTargetRir: 2 }).weight], [205], '200×10 @2 → @1: +5 (unchanged)');
eq([X({ prev: { weight: 50, reps: 10, rir: 2 }, ex: { ...six, equipment: 'Dumbbell' }, targetRir: 1, prevTargetRir: 2 }).weight], [50], '50 lb each → 55 is +10 %: reps, not load (unchanged)');
// manual entries are never capped: the six owner cases typed by hand produce no "ceiling" note (#115)
for (const [w0, w1] of [[20, 25], [50, 55], [100, 105], [100, 110], [40, 42.5], [200, 210]]) {
  const note = L.manualWeightNote(w0, w1, six, 'lb');
  ok(!note || !/ceiling|automatic|at most/.test(note.text), `manual ${w0} → ${w1}: no ceiling warning (${JSON.stringify(note)})`);
}

// ---- 5. evidence gate for the faster step (D3/D4)
const T = (...rows) => rows.map(([weight, reps, targetRir], i) => ({ week: i + 1, weight, reps, targetRir, rir: targetRir, completed: true, same: true }));
const ev = (trail, ctx = {}, ex = six) => L.fastEvidence(trail, ex, { inc: 2.5, ...ctx });
eq(ev(T([100, 10, 2])), false, 'one session: no evidence (a rating alone never clears the faster step)');
eq(ev(T([100, 10, 2], [100, 10, 2])), false, 'same weight, same reps: no improvement');
eq(ev(T([100, 10, 2], [100, 11, 2])), true, 'more reps at the same weight and the same prescribed RIR: improvement');
eq(ev(T([100, 10, 3], [100, 11, 2])), false, '+1 rep when the RIR came down by 1: that was the plan, not extra improvement');
eq(ev(T([100, 10, 3], [100, 12, 2])), true, '+2 reps when the plan asked for +1: improvement beyond the plan');
eq(ev(T([100, 10, 2], [102.5, 10, 2])), true, 'heavier with the same reps: improvement');
eq(ev(T([100, 10, 2], [102.5, 9, 2])), false, 'heavier with fewer reps: not evidence');
eq(ev(T([100, 10, 3], [100, 13, 1])), false, 'prescribed RIR 2 apart: not comparable');
eq(ev(T([100, 4, 2], [100, 5, 2])), false, 'still under the 6-rep minimum: not evidence');
eq(ev(T([100, 12, 2], [100, 10, 2], [100, 11, 2])), false, 'one good day after a drop: not consistent improvement');
eq(ev(T([100, 10, 2], [100, 11, 2], [100, 12, 2])), true, 'improving over three sessions: evidence');
eq(ev([{ week: 1, weight: 100, reps: 10, targetRir: 2, completed: true }, { week: 2, weight: 100, reps: 12, targetRir: 2, deload: true, completed: true }]), false, 'a light week is not compared');
eq(ev(T([100, 10, 2], [100, 11, 2]), { goal: 'athletic' }, { ...six, kind: 'compound' }), false, 'D4: never on Athleticism compound lifts');
eq(ev(T([100, 10, 2], [100, 11, 2]), { goal: 'athletic' }, { ...six, kind: 'isolation' }), true, 'Athleticism accessories can earn it');
eq(ev(T([100, 10, 2], [100, 11, 2]), { goal: 'hybrid' }, { ...six, muscle_group: 'Quads' }), false, 'D4: never on Hybrid legs');
eq(ev(T([100, 10, 2], [100, 11, 2]), { goal: 'hybrid' }, { ...six, muscle_group: 'Abs' }), false, 'D4: never on Hybrid core');
eq(ev(T([100, 10, 2], [100, 11, 2]), { goal: 'hybrid' }, { ...six, muscle_group: 'Chest' }), true, 'Hybrid upper body can earn it');
// an "Easy" rating without evidence is exactly the normal step — never less (the extra rep stays available)
{
  const easy = L.liftSpeed({ workload: 0, joint_pain: 0 }, { workload: 0, soreness: 0, joint_pain: 0, performance: 0 });
  eq(easy.speed, 'fast', 'the rating still reads "faster"'); eq(easy.addRep, true, 'and carries the extra-rep permission');
  const good = L.liftSpeed({ workload: 1, joint_pain: 0 }, { workload: 1, soreness: 0, joint_pain: 0, performance: 0 });
  for (const [w, reps] of [[100, 8], [150, 9], [60, 12], [300, 7]]) {
    const a = { prev: { weight: w, reps, rir: 2 }, ex: six, targetRir: 2, prevTargetRir: 2, unit: 'lb' };
    const e = L.suggestSet({ ...a, speed: easy }), g = L.suggestSet({ ...a, speed: good });
    ok(e.weight > g.weight || (e.weight === g.weight && e.reps >= g.reps), `"Easy" without evidence is never less than "Pretty good" at ${w}×${reps}: ${JSON.stringify([e.weight, e.reps, g.weight, g.reps])}`);
    ok(e.weight - w <= 2.5 + 1e-9 || w >= 200, `"Easy" without evidence takes at most the normal step at ${w}: ${e.weight}`);
  }
}

// ---- 6. no accidental stalls: a closed-loop meso per goal. The lifter does exactly what is suggested and rates every
//         lift "Pretty good" (the extra rep allowed). Every non-light week moves the weight or the reps (or holds at
//         the top of the range with a reason), and every lift ends the meso stronger than it started.
const sim = (goal, ex, w0, reps0, weeks = 5, unit = 'lb', muscle = null) => {
  const trail = [], log = [];
  let prev = null;
  for (let wk = 1; wk <= weeks; wk++) {
    const t = L.targetRir(wk, weeks, goal, ex.kind, muscle);
    if (wk === 1) { prev = { weight: w0, reps: reps0, rir: t.rir }; trail.push({ week: 1, weight: w0, reps: reps0, targetRir: t.rir, rir: t.rir, completed: true, same: true, deload: false }); log.push({ wk, w: w0, r: reps0, t: t.rir }); continue; }
    const s = L.suggestSet({ prev, ex: { ...ex, muscle_group: muscle }, targetRir: t.rir, prevTargetRir: prev.rir, unit, deload: t.deload,
      speed: { speed: 'normal', addRep: true }, declining: L.declining(trail, ex, { unit }), mesoStart: w0,
      fastOk: L.fastEvidence(trail, { ...ex, muscle_group: muscle }, { unit, goal }) });
    log.push({ wk, w: s.weight, r: s.reps, t: t.rir, deload: t.deload, note: s.note });
    if (!t.deload) { prev = { weight: s.weight, reps: s.reps, rir: t.rir }; trail.push({ week: wk, weight: s.weight, reps: s.reps, targetRir: t.rir, rir: t.rir, completed: true, same: true, deload: false }); }
  }
  return log;
};
const e1 = (x) => x.w * (1 + x.r / 30);   // load × reps only (no RIR credit): a real, logged improvement
for (const goal of ['hypertrophy', 'strength', 'athletic', 'hybrid']) for (const unit of ['lb', 'kg']) {
  const G = L.GOALS[goal];
  for (const [kind, muscle, equipment] of [['compound', 'Quads', 'Barbell'], ['compound', 'Chest', 'Machine'], ['isolation', 'Biceps', 'Dumbbell'], ['isolation', 'Chest', 'Cable']]) {
    const [rep_min, rep_max] = G.reps?.[kind] ?? (kind === 'compound' ? [6, 10] : [10, 15]);
    const ex = { load_type: 'weighted', equipment, rep_min, rep_max, kind };
    const starts = unit === 'kg' ? [20, 60, 140] : [40, 135, 315];
    for (const w0 of starts) {
      const log = sim(goal, ex, w0, rep_min + 1, 5, unit, muscle), hard = log.filter(x => !x.deload);
      const ctx = () => JSON.stringify({ goal, unit, kind, muscle, equipment, w0, log: log.map(x => [x.wk, x.w, x.r, x.t]) });
      for (let i = 1; i < hard.length; i++) {
        const a = hard[i - 1], b = hard[i], lim = unit === 'kg' ? KG : 5;
        ok(b.w - a.w <= lim + 1e-9, `never more than the ceiling week to week ${ctx()}`);
        ok(b.w > a.w || b.r > a.r || b.r >= rep_max || b.t > a.t || (b.note && /holds|Same weight/.test(b.note)), `each week moves the weight or the reps, or says why it holds ${ctx()}`);
      }
      ok(e1(hard[hard.length - 1]) > e1(hard[0]), `ends the meso stronger than it started ${ctx()}`);
      n++;
    }
  }
}

console.log(`AUTO-CAP TESTS PASSED (${checks} checks; ${n} suggestions, ${raises} automatic raises, largest +${maxRaise.lb} lb / +${maxRaise.kg} kg)`);
