// PR D — the RIR reconciliation planner (supabase/ops/rir-reconcile-plan.mjs). Pure; synthetic plans, no database.
// Matrix RIR-10 (statuses) at planner level; the database check (rirreconcile.check.mjs) re-tests them at commit time.
import assert from 'node:assert/strict';
import * as L from '../logic.js';
import { planMeso, planAll, touched } from '../supabase/ops/rir-reconcile-plan.mjs';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; }; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const EX = { press: { kind: 'compound', muscle_group: 'Chest', load_type: 'weighted' }, fly: { kind: 'isolation', muscle_group: 'Chest', load_type: 'weighted' },
  squat: { kind: 'compound', muscle_group: 'Quads', load_type: 'weighted' }, bike: { kind: 'isolation', muscle_group: 'Cardio', load_type: 'cardio' } };
// Build a meso the way the pre-1.31.0 builder did: every day of every week, targets from the OLD schedule.
function build({ weeks = 8, days = 2, goal = 'hypertrophy', mode = 'standard', status = 'active', lifts = ['press', 'fly'], ...m } = {}) {
  const meso = { id: 'm', weeks, goal, status, source: 'app', variant: null, hybrid: null, light_week_undo: null, ...m };
  const D = [], W = [];
  for (let w = 1; w <= weeks; w++) for (let d = 1; d <= days; d++) {
    const day = { id: `d${w}.${d}`, week: w, day_index: d, completed_at: null, started_at: null, skipped_at: null, superseded_at: null, has_sets: false };
    D.push(day);
    for (const k of lifts) { const e = EX[k];
      W.push({ id: `w${w}.${d}.${k}`, workout_day_id: day.id, kind: e.kind, muscle_group: e.muscle_group, load_type: e.load_type,
        target_rir: e.load_type === 'cardio' ? null : L.effortRir(w, weeks, goal, e.kind, mode, e.muscle_group, L.rirForWeekV1).rir }); }
  }
  return { meso, days: D, wes: W };
}
const done = (p, upTo) => { for (const d of p.days) if (d.week < upTo[0] || (d.week === upTo[0] && d.day_index <= upTo[1])) { d.completed_at = 't'; d.has_sets = true; } return p; };
const byWeek = r => r.changes.reduce((a, c) => ((a[c.week] = a[c.week] || new Set()).add(`${c.from}→${c.to}`), a), {});

// ---- the old schedule really was the rounded one (what existing plans store) ----
eq([1, 2, 3, 4].map(w => L.rirForWeekV1(w, 4).rir), [3, 1, 0, 4], 'V1 4 weeks');
eq([1, 2, 3, 4, 5, 6, 7, 8].map(w => L.rirForWeekV1(w, 8).rir), [3, 2, 2, 1, 1, 0, 0, 4], 'V1 8 weeks');

// ---- 8-week standard, week 1 done: weeks 3–7 are future; 2 is current/next (protected) ----
{
  const p = done(build(), [1, 2]);
  const r = planMeso(p);
  eq([r.decision, r.mode], ['change', 'standard'], 'RIR-10 8 wk standard → change');
  // old 3,2,2,1,1,0,0 → new 3,3,2,2,1,1,0: week 2 day 1 is the next workout (protected); week 2 day 2: 2→3, week 4: 1→2, week 6: 0→1
  eq(Object.fromEntries(Object.entries(byWeek(r)).map(([k, v]) => [k, [...v]])), { 2: ['2→3'], 4: ['1→2'], 6: ['0→1'] }, 'weeks 2 (day 2), 4 and 6 move');
  ok(!r.changes.some(c => c.day_id === 'd2.1' || c.week < 2), 'nothing at or before the next workout');
  ok(r.kept['next workout (may be in progress offline)'] === 2 && r.kept.completed === 4, JSON.stringify(r.kept));
  ok(r.kept['light week'] === 4, 'light week never changed');
}
// ---- the plan was built before anything was logged: only the first day is protected ----
{
  const r = planMeso(build({ weeks: 4 }));
  eq([...byWeek(r)[2]], ['1→2'], '4 wk: week 2 1→2 (3,1,0 → 3,2,0)');
  ok(!byWeek(r)[1] && !byWeek(r)[3], 'weeks 1 and 3 already match');
}
// ---- effort styles are inferred from the stored plan and kept ----
for (const mode of ['main1', 'conservative']) {
  const r = planMeso(done(build({ mode }), [1, 2]));
  eq(r.mode, mode, `RIR-14 inferred ${mode}`);
  for (const c of r.changes) { const w = p0 => p0; ok(c.to >= L.EFFORT_MODES[mode].floor.isolation, `${mode} floor kept`); }
}
{
  const r = planMeso(done(build({ mode: 'main1' }), [1, 2]));
  ok(r.changes.filter(c => c.we_id.endsWith('press')).every(c => c.to >= 1), 'main1: compounds never below 1');
}
// ---- goals keep their floors ----
{
  const s = planMeso(done(build({ goal: 'strength', weeks: 6 }), [1, 2]));
  // strength floor 1: old 3,2,1,1,0→1 = 3,2,1,1,1 ; new 3,3,2,1,0→1 = 3,3,2,1,1 → week 2 (day 2): 2→3, week 3: 1→2
  eq(Object.fromEntries(Object.entries(byWeek(s)).map(([k, v]) => [k, [...v]])), { 2: ['2→3'], 3: ['1→2'] }, 'strength 6 wk');
  ok(s.changes.every(c => c.to >= 1), 'strength never to 0');
  const h = planMeso(done(build({ goal: 'hybrid', lifts: ['squat', 'press'] }), [1, 2]));
  ok(h.changes.every(c => !c.we_id.endsWith('squat')), 'hybrid legs stay 3');
  ok(h.changes.every(c => c.to >= 2), 'hybrid upper floor 2');
  const a = planMeso(done(build({ goal: 'athletic' }), [1, 2]));
  ok(a.changes.every(c => !c.we_id.endsWith('press')), 'athletic main lifts stay 3');
}
// ---- a pre-1.31.0 recovery "RIR hold" on a future row is explained and restored to the schedule ----
{
  const p = done(build(), [1, 2]);
  for (const w of p.wes) if (w.workout_day_id === 'd6.1') w.target_rir = 1;                            // old w6 = 0, held at w5's 1
  const r = planMeso(p);
  eq(r.decision, 'change', 'held rows are explained');
  ok(!r.changes.some(c => c.day_id === 'd6.1'), 'held 1 at week 6 already equals the new schedule (1) → nothing to change');
}
// ---- statuses (RIR-10) ----
{
  const p = build();
  const set = (id, k, v = 't') => { p.days.find(d => d.id === id)[k] = v; };
  set('d1.1', 'completed_at'); set('d1.1', 'has_sets', true);
  set('d4.1', 'skipped_at'); set('d4.2', 'started_at'); set('d6.1', 'superseded_at'); set('d6.2', 'has_sets', true);
  const r = planMeso(p);
  for (const id of ['d4.1', 'd4.2', 'd6.1', 'd6.2', 'd1.1', 'd1.2']) ok(!r.changes.some(c => c.day_id === id), `RIR-10 ${id} untouched`);
  ok(r.kept.skipped === 2 && r.kept.started >= 2 && r.kept.superseded === 2, JSON.stringify(r.kept));
  // an activity in week 6 makes week 6 "current": everything up to it is protected
  ok(r.changes.every(c => c.week > 6), 'everything up to the latest active week is protected');
  ok(touched({ has_sets: true }) && touched({ started_at: 'x' }) && !touched({}), 'touched');
}
// ---- meso-level exclusions and manual review ----
for (const [o, want] of [[{ status: 'completed' }, 'excluded'], [{ status: 'abandoned' }, 'excluded'], [{ source: 'rp_import' }, 'excluded'],
  [{ variant: 'hybrid_soccer', goal: 'hybrid' }, 'excluded'], [{ light_week_undo: { weeks: 8 } }, 'excluded']]) {
  const p = build(); Object.assign(p.meso, o);
  const r = planMeso(p); eq([r.decision, r.changes.length], [want, 0], `excluded: ${JSON.stringify(o)}`);
}
for (const st of ['planned', 'paused']) ok(planMeso(build({ status: st })).decision === 'change', `${st} mesos are reconciled`);
{
  const p = build(); p.wes.find(w => w.workout_day_id === 'd3.1').target_rir = 5;   // a hand-edited target nobody's schedule makes
  const r = planMeso(p); eq([r.decision, r.changes.length], ['manual_review', 0], 'unknown targets → manual review, nothing changed');
}
// ---- cardio rows are ignored; a swapped exercise of the other kind is still explained ----
{
  const p = build({ lifts: ['press', 'fly', 'bike'] });
  const r = planMeso(p); ok(r.decision === 'change' && !r.changes.some(c => c.we_id.endsWith('bike')), 'cardio ignored');
  const q = build({ mode: 'main1' }); const sw = q.wes.find(w => w.workout_day_id === 'd2.1' && w.kind === 'compound'); sw.kind = 'isolation';
  ok(planMeso(q).decision !== 'manual_review', 'a swap of the other kind keeps its old target and is explained');
}
// ---- idempotent: applying the plan and planning again finds nothing ----
{
  const p = done(build(), [1, 2]), r = planMeso(p);
  for (const c of r.changes) p.wes.find(w => w.id === c.we_id).target_rir = c.to;
  const r2 = planMeso(p);
  // after the change the stored targets mix old and new schedules; the planner must not propose anything new
  eq([r2.decision, r2.changes.length], ['no_change', 0], 'RIR-11 re-planning after applying proposes nothing');
  const fresh = build(); for (const w of fresh.wes) if (w.target_rir != null) { const d = fresh.days.find(x => x.id === w.workout_day_id); w.target_rir = L.effortRir(d.week, 8, 'hypertrophy', w.kind, 'standard', w.muscle_group).rir; }
  eq(planMeso(fresh).decision, 'no_change', 'a plan built by 1.31.0 needs nothing');
}
// ---- summary carries counts only ----
{
  const all = planAll([done(build(), [1, 2]), build({ status: 'completed' })]);
  eq(all.summary.mesos, 2); ok(all.summary.changes > 0 && all.summary.by_decision.excluded === 1, JSON.stringify(all.summary));
  ok(!JSON.stringify(all.summary).match(/[0-9a-f]{8}-[0-9a-f]{4}/), 'no ids in the summary');
}
console.log(`RIR RECONCILE PLANNER TESTS PASSED (${n} checks)`);
