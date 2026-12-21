// RIR reconciliation planner (owner policy 2026-12-21, PR D). PURE: reads rows, returns a proposal; writes nothing.
// For one mesocycle it works out which FUTURE, UNSTARTED workout_exercises should move from the target stored when the
// plan was built (pre-1.31.0 schedule, or a pre-1.31.0 recovery "RIR hold") to the 1.31.0 schedule — keeping the meso's
// goal floors (Strength / Athleticism / Hybrid) and its effort style. Anything it can't prove is left alone and flagged.
//
// Input (one meso):
//   meso: { id, weeks, goal, status, source, variant, hybrid, light_week_undo }
//   days: [{ id, week, day_index, completed_at, started_at, skipped_at, superseded_at, has_sets, has_skips }]
//   wes:  [{ id, workout_day_id, target_rir, skipped_at, kind, muscle_group, load_type }]
// Output: { meso_id, decision, mode, changes:[{ we_id, day_id, week, from, to }], kept:{ reason: count }, flags:[…] }
//   decision: 'change' | 'no_change' | 'excluded' | 'manual_review'
import * as L from '../../logic.js';

export const POLICY = 'rir-2026-12-21';
const MODES = Object.keys(L.EFFORT_MODES);   // standard, main1, conservative
const LIVE = new Set(['active', 'planned', 'paused']);

const isCardio = w => w.load_type === 'cardio' || w.muscle_group === 'Cardio';
const kindOf = w => (w.kind === 'compound' ? 'compound' : 'isolation');
const old = (w, week, meso, mode, kind = kindOf(w)) => L.effortRir(week, meso.weeks, meso.goal, kind, mode, w.muscle_group, L.rirForWeekV1).rir;
const now = (w, week, meso, mode) => L.effortRir(week, meso.weeks, meso.goal, kindOf(w), mode, w.muscle_group).rir;

/** A day is "touched" (never changed) when any evidence says it was started; no evidence is needed to protect it. */
export const touched = d => !!(d.completed_at || d.started_at || d.skipped_at || d.superseded_at || d.has_sets);
/** A skipped exercise does NOT mean the workout was started (the app never treats it so, and this never writes any day):
 *  it is only a reason to leave that day's week, and every earlier week, as they are. */
export const guarded = d => touched(d) || !!d.has_skips;

export function planMeso({ meso, days, wes }) {
  const out = { meso_id: meso.id, decision: 'no_change', mode: null, changes: [], kept: {}, flags: [] };
  const keep = (r, n = 1) => { out.kept[r] = (out.kept[r] || 0) + n; };
  const lifts = wes.filter(w => !isCardio(w) && w.target_rir != null);
  // ---- meso-level exclusions (report, never guess) ----
  const why = !LIVE.has(meso.status) ? `status ${meso.status}`
    : meso.source === 'rp_import' ? 'imported plan (custom targets)'
    : meso.variant ? 'hybrid fork (targets come from the hybrid plan, which this policy does not change)'
    : meso.light_week_undo ? 'early light week already started (only the light week is left)'
    : !(meso.weeks >= 3) ? 'no light week (1–2 week meso)'
    : null;
  if (why) { out.decision = 'excluded'; out.flags.push(why); keep('meso excluded', lifts.length); return out; }
  const dayOf = new Map(days.map(d => [d.id, d]));
  const hard = lifts.filter(w => { const d = dayOf.get(w.workout_day_id); return d && d.week < meso.weeks; });
  // ---- effort style: which styles explain EVERY stored hard-week target under the old schedule? ----
  // A row is explained by its own week's old target, or by the previous week's (the pre-1.31.0 recovery hold kept
  // a muscle's RIR for one week: always the higher of the two).
  // Strict first (each row by its own kind); only if no style fits that way, allow a row to carry the other kind's
  // target (an exercise swapped mid-meso keeps the target of the one it replaced).
  const explains = (mode, lenient) => hard.every(w => { const wk = dayOf.get(w.workout_day_id).week, t = Number(w.target_rir);
    const k = kindOf(w), kinds = lenient ? ['compound', 'isolation'] : [k];
    return kinds.some(kk => { const here = old(w, wk, meso, mode, kk);
      // already on the 1.31.0 schedule (a plan built by 1.31.0+, or a row this reconciliation changed) also fits
      if (t === L.effortRir(wk, meso.weeks, meso.goal, kk, mode, w.muscle_group).rir) return true;
      return t === here || (wk > 1 && t === old(w, wk - 1, meso, mode, kk) && t > here); }); });
  let modes = MODES.filter(m => explains(m, false));
  if (!modes.length) { modes = MODES.filter(m => explains(m, true)); if (modes.length) out.flags.push('some targets fit only as a swapped exercise of the other kind'); }
  if (!modes.length) { out.decision = 'manual_review'; out.flags.push('stored targets match no effort style under the old schedule (custom, edited or unknown plan)'); keep('meso needs review', lifts.length); return out; }
  out.mode = modes.length === 1 ? modes[0] : modes.join('|');
  // ---- which days may change: unstarted, not the light week, and after everything that might be in progress ----
  // Offline work can't be seen from the server, so every day in the latest week with any activity, and the WHOLE week
  // of the next unstarted day, are protected too. Whole weeks, so a week is never half old and half new targets: the
  // overview shows one number per week and must match every workout in it (owner: no conflicting RIR between screens).
  const order = [...days].sort((a, b) => a.week - b.week || a.day_index - b.day_index);
  const active = order.filter(guarded), curWeek = active.length ? Math.max(...active.map(d => d.week)) : 0;
  const next = order.find(d => !guarded(d) && d.week >= curWeek);
  for (const w of lifts) {
    const d = dayOf.get(w.workout_day_id);
    if (!d) { keep('no day'); continue; }
    if (d.week >= meso.weeks) { keep('light week'); continue; }
    if (d.completed_at) { keep('completed'); continue; }
    if (d.skipped_at) { keep('skipped'); continue; }
    if (d.superseded_at) { keep('superseded'); continue; }
    if (d.started_at || d.has_sets) { keep('started'); continue; }
    if (d.has_skips) { keep('exercise skipped on this day (week protected; the day is not started)'); continue; }
    if (w.skipped_at) { keep('exercise skipped'); continue; }
    if (d.week <= curWeek) { keep('current week (may be in progress offline)'); continue; }
    if (next && d.week === next.week) { keep('next workout’s week (may be in progress offline)'); continue; }
    const to = [...new Set(modes.map(m => now(w, d.week, meso, m)))];
    if (to.length > 1) { keep('effort style ambiguous for this row'); out.flags.push(`row in week ${d.week}: effort styles disagree (${to.join(' vs ')})`); continue; }
    if (to[0] === Number(w.target_rir)) { keep('already on the schedule'); continue; }
    out.changes.push({ we_id: w.id, day_id: d.id, week: d.week, from: Number(w.target_rir), to: to[0] });
  }
  if (out.changes.length) out.decision = 'change';
  return out;
}

/** All of one user's (or every user's) mesos → per-meso plans plus a summary with no names, ids or dates in it. */
export function planAll(mesos) {
  const plans = mesos.map(planMeso);
  const sum = { policy: POLICY, mesos: plans.length, by_decision: {}, by_mode: {}, changes: 0, by_shift: {}, kept: {} };
  for (const p of plans) {
    sum.by_decision[p.decision] = (sum.by_decision[p.decision] || 0) + 1;
    if (p.mode) sum.by_mode[p.mode] = (sum.by_mode[p.mode] || 0) + 1;
    sum.changes += p.changes.length;
    for (const c of p.changes) { const k = `${c.from}→${c.to}`; sum.by_shift[k] = (sum.by_shift[k] || 0) + 1; }
    for (const [k, v] of Object.entries(p.kept)) sum.kept[k] = (sum.kept[k] || 0) + v;
  }
  return { plans, summary: sum };
}
