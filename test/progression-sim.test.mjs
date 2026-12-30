// Closed-loop simulation of whole blocks through the real engine (owner request 2026-12-30): beginner, intermediate,
// advanced, plateauing, high-fatigue and Hybrid lifters. Each week the engine suggests today's set from last week's
// actual set and the newest ratings; a synthetic lifter then does what their (hidden) strength allows at the
// prescribed RIR; Finish judges the session (sessionOutcome); the recovery answer decides next week's sets
// (stallWeeks → setAdjustment → goalSetDelta → distributeDelta). Synthetic data only.
// What must hold for every profile: the prescribed RIR schedule is followed, no automatic raise is more than +5 % a
// week or +20 % over week 1, reps never jump more than +2, and sets are added only for a genuine plateau with good
// recovery (never for a lifter who keeps up with the plan, never under high fatigue, never on Hybrid).
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const L = await import(process.env.LOGIC ? pathToFileURL(process.env.LOGIC).href : '../logic.js');

const lifts = {
  row: { name: 'DB Row', load_type: 'weighted', equipment: 'Dumbbell', kind: 'compound', muscle_group: 'Back', rep_min: 8, rep_max: 15, tags: [] },
  pec: { name: 'Pec Deck', load_type: 'weighted', equipment: 'Machine', kind: 'isolation', muscle_group: 'Chest', rep_min: 8, rep_max: 15, tags: [] },
  bench: { name: 'Bench', load_type: 'weighted', equipment: 'Barbell', kind: 'compound', muscle_group: 'Chest', rep_min: 6, rep_max: 10, tags: [] },
  legext: { name: 'Leg Extension', load_type: 'weighted', equipment: 'Machine', kind: 'isolation', muscle_group: 'Quads', rep_min: 10, rep_max: 20, tags: [] },
};
// gain: hidden strength change per week (fraction); fatigue: soreness answer per week; rating: workload answer
const PROFILES = {
  beginner: { gain: 0.03, soreness: () => 1, workload: 1, pain: 0 },
  intermediate: { gain: 0.012, soreness: () => 1, workload: 1, pain: 0 },
  advanced: { gain: 0.003, soreness: () => 1, workload: 2, pain: 0 },
  plateauing: { gain: 0, soreness: () => 1, workload: 1, pain: 0 },
  highFatigue: { gain: -0.01, soreness: w => (w % 2 ? 3 : 2), workload: 3, pain: 1 },
  hybrid: { gain: 0.005, soreness: () => 1, workload: 1, pain: 0, goal: 'hybrid' },
  declining: { gain: -0.025, soreness: () => 1, workload: 1, pain: 0 },   // PRG-04: losing strength, ratings say "fine"
};
const repsAt = (cap, w, rir) => Math.max(1, Math.floor(30 * (cap / w - 1) - rir + 1e-9));   // what the lifter can do

function simulate(exKey, profileKey, weeks = 6, start = { weight: 100, reps: 10 }) {
  const ex = lifts[exKey], P = PROFILES[profileKey], sched = L.rirSchedule(weeks), log = [];
  let cap = L.e1rm({ weight: start.weight, reps: start.reps, rir: sched[0] }, ex);
  let prev = { ...start, rir: sched[0] }, sets = 3, w1 = start.weight;
  const trail = [{ week: 1, weight: start.weight, reps: start.reps, rir: sched[0], targetRir: sched[0], completed: true }];
  const sessions = [{ at: 'w01', week: 1, performance: null }];
  let muscle = { workload: P.workload, joint_pain: P.pain, soreness: P.soreness(1), performance: null };
  for (let w = 2; w < weeks; w++) {   // the last week is the light week (its own rules)
    cap *= 1 + P.gain;
    const t = sched[w - 1], pt = sched[w - 2];
    const speed = L.liftSpeed({ workload: P.workload, joint_pain: P.pain }, muscle);
    const s = L.suggestSet({ prev, ex, targetRir: t, prevTargetRir: pt, unit: 'lb', speed, mode: L.progressionMode(trail, ex, 'lb'),
      declining: L.declining(trail, ex, { inc: L.increment(ex, 'lb') }), slide: L.slide(trail, ex), mesoStart: w1, shortStreak: L.shortStreak(trail, ex, { weight: prev.weight }) });
    const did = { weight: s.weight, reps: Math.min(repsAt(cap, s.weight, t), s.reps + 3), rir: t };
    const o = L.sessionOutcome({ cur: [did], prev: [prev], plan: [s], ex, targetRir: t, prevTargetRir: pt, hold: speed.speed === 'hold' });
    sessions.push({ at: `w${String(w).padStart(2, '0')}`, week: w, performance: o.performance });
    muscle = { workload: P.workload, joint_pain: P.pain, soreness: P.soreness(w), performance: o.performance };
    const adj = L.setAdjustment({ R: muscle.soreness, L: P.workload, J: P.pain, P: 2, F: o.performance, priority: 'grow', stalls: L.stallWeeks(sessions), justAdded: log.at(-1)?.added > 0 });
    const gd = L.goalSetDelta(P.goal || 'hypertrophy', adj.delta);
    const ch = L.distributeDelta([{ id: 'x', target_sets: sets }], gd.delta, { sessionTotal: sets, weeklyTotal: sets, prevWeeklyTotal: sets });
    const added = ch.length ? ch[0].target_sets - sets : 0; sets += added;
    log.push({ week: w, rir: t, sug: [s.weight, s.reps], did: [did.weight, did.reps], outcome: o.outcome, added, sets, why: adj.why, prevW: prev.weight, prevR: prev.reps });
    trail.push({ week: w, weight: did.weight, reps: did.reps, rir: t, targetRir: t, completed: true });
    prev = did;
  }
  return { log, w1, sched };
}

const results = [];
const section = (name, fn) => { try { fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, e.message]); } };
const all = [];
for (const p of Object.keys(PROFILES)) for (const e of Object.keys(lifts)) for (const n of [5, 6, 8])
  all.push({ p, e, n, r: simulate(e, p, n, e === 'bench' ? { weight: 185, reps: 8 } : e === 'legext' ? { weight: 120, reps: 14 } : { weight: 100, reps: 10 }) });

section('every profile: caps hold (≤ +5 %/week, ≤ +20 % over week 1, reps ≤ +2) and the RIR schedule is followed', () => {
  for (const { p, e, n, r } of all) for (const x of r.log) {
    assert.ok(x.sug[0] <= x.prevW * 1.05 + 1e-9, `${p}/${e}/${n}wk week ${x.week}: ${x.sug[0]} > +5 % of ${x.prevW}`);
    assert.ok(x.sug[0] <= r.w1 * 1.2 + 1e-9, `${p}/${e}/${n}wk week ${x.week}: past +20 % of week 1`);
    if (x.sug[0] === x.prevW) assert.ok(x.sug[1] <= x.prevR + 2, `${p}/${e}/${n}wk week ${x.week}: reps +${x.sug[1] - x.prevR}`);
    assert.equal(x.rir, r.sched[x.week - 1], 'the prescribed RIR is the schedule');
  }
});
section('beginner and intermediate (keeping up with or beating the plan): never extra sets', () => {
  for (const { p, e, n, r } of all.filter(x => ['beginner', 'intermediate'].includes(x.p))) {
    assert.equal(r.log.reduce((a, x) => a + x.added, 0), 0, `${p}/${e}/${n}wk: sets added for a lifter keeping up — ${r.log.map(x => x.outcome)}`);
    // a missed rep now and then is fine (whole reps); what must never happen is two weeks of no progress in a row
    assert.ok(r.log.every((x, i) => i === 0 || !(['flat', 'short', 'down'].includes(x.outcome) && ['flat', 'short', 'down'].includes(r.log[i - 1].outcome))), `${p}/${e}/${n}wk: ${r.log.map(x => x.outcome)}`);
  }
});
section('plateauing lifter with good recovery: volume rises only after two separate weeks without progress, by +1', () => {
  const grew = all.filter(x => x.p === 'plateauing' && x.r.log.some(y => y.added > 0));
  // on 8-week blocks (weeks where the target stays the same test real capacity) a plateau must still earn volume
  for (const e of Object.keys(lifts)) assert.ok(grew.some(x => x.e === e && x.n === 8), `plateauing/${e}/8wk: no set ever added — too conservative`);
  for (const { p, e, n, r } of grew) {
    const first = r.log.findIndex(y => y.added > 0);
    assert.ok(r.log.slice(0, first + 1).filter(y => ['flat', 'short', 'down'].includes(y.outcome)).length >= 2, `${p}/${e}/${n}wk: added before two weeks of evidence`);
    assert.ok(r.log.every(y => y.added <= 1), `${p}/${e}/${n}wk: more than +1 at once`);
    assert.ok(r.log.every((y, i) => !(y.added > 0 && r.log[i - 1]?.added > 0)), `${p}/${e}/${n}wk: added two weeks running (justAdded)`);
  }
});
section('high fatigue (beat up, "Too much", some joint pain): holds, never extra sets', () => {
  for (const { p, e, n, r } of all.filter(x => x.p === 'highFatigue')) {
    assert.equal(r.log.reduce((a, x) => a + Math.max(0, x.added), 0), 0, `${p}/${e}/${n}wk`);
    assert.ok(r.log.every(x => x.sug[0] <= x.prevW), `${p}/${e}/${n}wk: the weight rose under high fatigue`);
  }
});
section('Hybrid: never adds sets, whatever the evidence', () => {
  for (const { p, e, n, r } of all.filter(x => x.p === 'hybrid')) assert.equal(r.log.reduce((a, x) => a + Math.max(0, x.added), 0), 0, `${p}/${e}/${n}wk`);
});
section('advanced (slow gains, "Pushed my limit"): keeps progressing within the caps; extra sets only after two weeks of evidence', () => {
  for (const { p, e, n, r } of all.filter(x => x.p === 'advanced')) {
    const last = r.log.at(-1);
    assert.ok(last.did[0] > r.log[0].prevW || last.did[1] >= r.log[0].prevR, `${p}/${e}/${n}wk: no progress at all`);
    const first = r.log.findIndex(y => y.added > 0);
    if (first >= 0) assert.ok(r.log.slice(0, first + 1).filter(y => ['flat', 'short', 'down'].includes(y.outcome)).length >= 2, `${p}/${e}/${n}wk`);
  }
});

section('declining lifter whose ratings look fine (PRG-04): after two credited declines the weight never rises, and sets never go up', () => {
  let guarded = 0;
  for (const { p, e, n, r } of all.filter(x => x.p === 'declining')) {
    const tr = [{ weight: r.log[0].prevW, reps: r.log[0].prevR, rir: r.sched[0], targetRir: r.sched[0] }];
    r.log.forEach((x, i) => {
      if (L.slide(tr, lifts[e]) >= 2) { guarded++; assert.ok(x.sug[0] <= x.prevW, `${p}/${e}/${n}wk week ${x.week}: ${x.sug[0]} after ${x.prevW}`); }
      tr.push({ weight: x.did[0], reps: x.did[1], rir: x.rir, targetRir: x.rir });
    });
    // owner 2026-12-30: a decline is not a plateau — a lifter whose performance keeps falling never gets extra sets
    assert.equal(r.log.reduce((a, x) => a + x.added, 0), 0, `${p}/${e}/${n}wk: sets added while declining — ${r.log.map(x => x.outcome)}`);
  }
  assert.ok(guarded > 0, 'the guard was exercised');
});

if (process.env.SIM_LOG) for (const { p, e, n, r } of all.filter(x => x.n === 6)) console.log(`${p}/${e}: ` + r.log.map(x => `w${x.week}@${x.rir} ${x.sug.join('×')}→${x.did.join('×')} ${x.outcome}${x.added ? ` +${x.added}set` : ''}`).join(' | '));
for (const [s, n, m] of results) console.log(`${s}  ${n}${m ? `\n      ${m}` : ''}`);
const failed = results.filter(r => r[0] === 'FAIL').length;
console.log(`\nprogression-sim: ${results.length - failed}/${results.length} sections pass (${all.length} simulated blocks)`);
if (failed) process.exit(1);
