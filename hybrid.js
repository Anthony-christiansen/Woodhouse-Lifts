// Woodhouse Lifts — Hybrid Athlete rules (v1.22.0, owner brief 2026-12-09). Pure functions, no I/O.
// Used ONLY for a meso whose goal is 'hybrid' (Hybrid Athlete mode — picked when building a meso, or set by a fork).
// The engine's other goals are unchanged and every other meso and profile behaves exactly as before. docs/training-logic.md §1.11 explains each rule and its sources.
import { LOWER, deloadSets } from './logic.js?v=120';

export const VARIANT = 'hybrid_soccer';
// Behaviour follows the meso's goal (a mode, like Strength or Athletic); variant only records that it was forked.
export const isHybrid = meso => meso?.goal === 'hybrid' || meso?.variant === VARIANT;

// Lower body (and core) start at ~55 % of the source week's planned sets, upper body at ~80 %.
export const LOWER_SET = new Set([...LOWER, 'Abs']);
export const PCT = { lower: 0.55, upper: 0.8 };
// Starting weekly effective-set guidance (a guide, not a quota). Shoulders = side delts 6–8 + rear delts 4–6.
export const GUIDE = { Chest: [8, 10], Back: [8, 10], Shoulders: [10, 14], Biceps: [4, 6], Triceps: [4, 6],
  Quads: [4, 6], Hamstrings: [4, 6], Glutes: [4, 6], Calves: [4, 6], Abs: [4, 6] };
export const kindOf = m => LOWER_SET.has(m) ? 'lower' : 'upper';

// RIR in hybrid weeks: lower body 3 (never below 2); upper body 3 in the first hybrid week, then 2. Light week: unchanged.
export function hybridRir(muscle, hybridWeek, { deload = false, sourceRir = null } = {}) {
  if (deload) return Math.max(2, sourceRir ?? 4);
  if (kindOf(muscle) === 'lower') return 3;
  return hybridWeek <= 1 ? 3 : 2;
}

// Split `total` sets over rows (each ≥ 1, never above its source sets), proportional to the source sets.
export function allocate(rows, total) {
  const n = rows.length; if (!n) return [];
  const caps = rows.map(r => Math.max(1, r.target_sets || 1));
  const capSum = caps.reduce((a, b) => a + b, 0);
  total = Math.min(Math.max(total, n), capSum);
  const out = caps.map(() => 1); let left = total - n;
  if (left > 0) {
    const room = caps.map(c => c - 1), roomSum = room.reduce((a, b) => a + b, 0);
    const share = room.map(r => roomSum ? left * r / roomSum : 0);
    share.forEach((s, i) => { const add = Math.min(room[i], Math.floor(s)); out[i] += add; left -= add; });
    const order = share.map((s, i) => [s - Math.floor(s), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    for (const [, i] of order) { if (left <= 0) break; if (out[i] < caps[i]) { out[i]++; left--; } }
    for (let i = 0; left > 0 && i < n; i++) while (left > 0 && out[i] < caps[i]) { out[i]++; left--; }
  }
  return out;
}

const effective = (rows, sets) => {   // primary sets + 0.5 × secondary (the app's existing convention)
  const eff = {};
  rows.forEach((r, i) => { eff[r.muscle] = (eff[r.muscle] || 0) + sets[i];
    for (const s of r.secondary || []) eff[s] = (eff[s] || 0) + 0.5 * sets[i]; });
  return eff;
};

/**
 * The hybrid plan for a source meso's FUTURE weeks.
 * rows: every lift of every unstarted day from startWeek on: { id, week, day_index, position, muscle, secondary, load_type, target_sets, target_rir }
 * Cardio rows are left alone (conditioning is planned separately). Returns { plan:[{source_we,target_sets,target_rir}], weeks:{…summary} }.
 * mode 'retain' (default, owner 2026-12-09: "maintain as much muscle mass as possible"): per muscle, the larger of the two
 * below — legs/core land in their guide range, upper body keeps ~80 %. 'percent': ~55 % lower / ~80 % upper of that
 * week's planned sets. 'guide': the same, then held inside the guidance range. Every lift keeps ≥ 1 set per session and
 * nothing goes up.
 */
export function hybridPlan(rows, { startWeek, weeks, mode = 'retain' } = {}) {
  const lifts = rows.filter(r => r.load_type !== 'cardio' && r.muscle !== 'Cardio');
  const byWeek = {}; for (const r of lifts) (byWeek[r.week] = byWeek[r.week] || []).push(r);
  const plan = [], summary = {}, planned = {};
  const deloadWeek = weeks >= 3 ? weeks : null;
  for (const w of Object.keys(byWeek).map(Number).sort((a, b) => a - b)) {
    const wk = byWeek[w].slice().sort((a, b) => a.day_index - b.day_index || a.position - b.position);
    const hw = w - startWeek + 1, isDeload = w === deloadWeek;
    const sets = new Array(wk.length).fill(0);
    if (isDeload) {
      wk.forEach((r, i) => { const prev = planned[`${w - 1}|${r.day_index}|${r.position}`];
        sets[i] = Math.min(r.target_sets, prev != null ? deloadSets(prev) : r.target_sets); sets[i] = Math.max(1, sets[i]); });
    } else {
      const muscles = [...new Set(wk.map(r => r.muscle))];
      for (const m of muscles) {
        const idx = wk.map((r, i) => r.muscle === m ? i : -1).filter(i => i >= 0);
        const src = idx.reduce((a, i) => a + (wk[i].target_sets || 0), 0);
        const pct = Math.round(src * PCT[kindOf(m)]), guided = GUIDE[m] ? Math.min(Math.max(pct, GUIDE[m][0]), GUIDE[m][1]) : pct;
        const target = mode === 'guide' ? guided : mode === 'retain' ? Math.max(pct, guided) : pct;
        const got = allocate(idx.map(i => wk[i]), target);
        idx.forEach((i, k) => { sets[i] = got[k]; });
      }
    }
    wk.forEach((r, i) => { planned[`${w}|${r.day_index}|${r.position}`] = sets[i];
      plan.push({ source_we: r.id, target_sets: sets[i], target_rir: hybridRir(r.muscle, hw, { deload: isDeload, sourceRir: r.target_rir }) }); });
    const before = effective(wk, wk.map(r => r.target_sets || 0)), after = effective(wk, sets);
    summary[w] = { deload: isDeload, hybridWeek: hw, muscles: Object.keys({ ...before, ...after }).sort().map(m => ({ muscle: m,
      before: +(before[m] || 0).toFixed(1), after: +(after[m] || 0).toFixed(1), guide: GUIDE[m] || null,
      within: !GUIDE[m] || isDeload ? null : (after[m] >= GUIDE[m][0] && after[m] <= GUIDE[m][1]) })) };
  }
  return { plan, weeks: summary };
}

// ---------- conditioning (separate from lifting; starts at phase 1 whatever the meso week) ----------
export function conditioningPhase(meso, week) {
  const h = meso?.hybrid || {}; const start = h.start_week ?? 1;
  const p = week - start + 1 + (h.phase_offset || 0);
  return p >= 1 ? p : null;
}
// A day is a lower day when most of its lifting sets are lower body / core.
export function dayKind(wes) {
  let lo = 0, up = 0;
  for (const w of wes) { const m = w.exercises?.muscle_group || w.muscle; if (!m || m === 'Cardio' || w.exercises?.load_type === 'cardio') continue;
    (LOWER.includes(m) ? (lo += w.target_sets || 1) : m === 'Abs' ? 0 : (up += w.target_sets || 1)); }
  return lo > up ? 'lower' : 'upper';
}
const AEROBIC = [null, 25, 25, 30, 30, 40, 40, 45, 45, 45, 45, 45, 45];
// v1.22.6 (audit 2026-12-15 WL-01): a conditioning row counts as DONE only when it records activity. "Slept poorly" is a
// readiness answer kept on the day's first row; on its own it must never mark an activity as logged.
export const ACTIVITY_FIELDS = ['minutes', 'distance_m', 'reps', 'contacts', 'session_rpe', 'intensity_pct'];
export const hasActivity = l => !!l && ACTIVITY_FIELDS.some(f => l[f] != null);
const ACCEL = { 3: '4–6 × 15 yd at 60–70% effort', 4: '4–6 × 15 yd at 60–70% effort', 5: '5–6 × 20 yd at 70–80% effort, slow down gradually',
  6: '5–6 × 20 yd at 70–80% effort, slow down gradually', 7: '4–6 × 20–30 yd at 80–90% effort + easy controlled direction changes',
  8: '4–6 × 20–30 yd at 80–90% effort + easy controlled direction changes' };
/**
 * Today's conditioning items. slot: 'upper' | 'lower1' (first lower day of the week) | 'lower2'.
 * flags: cleared (owner confirmed clinician/PT clearance — the app never grants it), deload, poorSleep, worse (next-day symptoms got worse).
 */
export function conditioningFor(phase, slot, { cleared = false, deload = false, poorSleep = false, worse = false } = {}) {
  if (!phase) return [];
  const p = Math.min(phase, 12), items = [];
  const noImpact = !cleared || worse, noIntense = noImpact || poorSleep || deload;
  if (slot === 'upper') {
    const min = Math.round(AEROBIC[p] * (deload ? 0.7 : 1));
    items.push({ kind: 'aerobic', title: `Easy aerobic · ${min} min`, detail: 'Bike, elliptical or incline walk at a pace you could hold a conversation at (RPE 3–4 of 10). After lifting.', minutes: min });
    if (p >= 7 && !noIntense && slot === 'upper') items.at(-1).detail += ' Optional once a week: swap it for easy bike intervals.';
    return items;
  }
  items.push({ kind: 'warmup', title: 'Sport warm-up · 8–10 min', detail: 'Jog-in-place or easy bike, leg swings, hip openers, glute bridges, side planks, slow lunges (FIFA 11+-style). Before lifting.' });
  if (slot === 'lower1') {
    if (noImpact) items.push({ kind: 'aerobic', title: `Easy walk · ${p >= 3 ? 15 : 10} min`, detail: worse ? 'Walking only today — your symptoms were worse after recent impact work, or you noted significant pain.' : 'Pain-free walking. Walk-jog starts once you’ve confirmed clearance (hybrid settings).', minutes: p >= 3 ? 15 : 10 });
    else if (deload || poorSleep) items.push({ kind: 'aerobic', title: 'Easy walk · 10 min', detail: deload ? 'Light week: no running intensity.' : 'Poor sleep: keep it easy today.', minutes: 10 });
    else {
      items.push({ kind: 'walk_jog', title: `Walk-jog · ${p >= 3 ? 15 : 12} min`, detail: '1 min easy jog / 2 min walk. Stop if your back or legs complain. After lifting.', minutes: p >= 3 ? 15 : 12 });
      if (ACCEL[p] || p >= 9) items.push({ kind: 'accel', title: 'Accelerations', detail: (ACCEL[p] || '4–6 × 20–30 yd at 80–90%; 90–95% only if symptom-free and cleared (optional)') + '. Full recovery: 90–180 s walk-back rest. After lifting — stop the set if you’re slowing down.' });
    }
  } else if (slot === 'lower2') {
    if (!noImpact && !poorSleep) items.push({ kind: 'plyo', title: 'Landing & jumps', detail: deload ? 'Light week: pogo jumps 1 × 10, snap-down landings 1 × 5.'
      : p >= 5 ? 'Pogo jumps 2 × 10, snap-down landings 2 × 5, low box jump with step-down 2 × 5 (or lateral bounds 2 × 5 per side). Soft, quiet landings. After lifting — stop if landings get heavy or sloppy.'
      : 'Low pogo jumps 2 × 10, snap-down landings 2 × 5. Soft, quiet landings. After lifting — stop if landings get heavy or sloppy.' });
    else items.push({ kind: 'aerobic', title: 'Easy walk · 10 min', detail: worse ? 'No jumps today — your symptoms were worse after recent impact work, or you noted significant pain.' : poorSleep ? 'Poor sleep: no jumps today.' : 'Jumps start once you’ve confirmed clearance (hybrid settings).', minutes: 10 });
  }
  return items;
}
export function weeklyAerobic(phase, { deload = false } = {}) { return phase ? Math.round(AEROBIC[Math.min(phase, 12)] * (deload ? 0.7 : 1)) * 3 : 0; }

// Slot for each day of a week: upper days, then the first and second lower day.
export function slotsFor(days) {   // days: [{ day_index, kind }]
  let n = 0; const out = {};
  for (const d of days.slice().sort((a, b) => a.day_index - b.day_index)) out[d.day_index] = d.kind === 'lower' ? (n++ === 0 ? 'lower1' : 'lower2') : 'upper';
  return out;
}

export const STOP_RULES = 'Stop impact work and get checked if you have back pain, pain or tingling running down a leg, new weakness, a changed walk, or symptoms that are worse the next day. New numbness in the groin/saddle area or new bladder or bowel problems need emergency care right away.';
export const CLEARANCE = 'Impact work (walk-jog, accelerations, jumps) stays off until you confirm your clinician or sports physical therapist has cleared you. The app can’t clear you — it only follows what you tell it.';
