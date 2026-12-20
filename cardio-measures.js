// Woodhouse Lifts — machine measurements for steady cardio (v1.28.0, CAR-03, owner decision 2026-12-20).
// Pure: no I/O. Treadmill = minutes, mph (or km/h) and incline %; Assault bike = minutes and average RPM, with watts,
// calories and resistance level optional; other machines their own numbers. RPE stays available but optional.
// A bike's "mph" is never a measure here: stationary-bike speed isn't comparable, so bikes use RPM / watts / level.
//
// Minutes stay where they always were (the workout's cardio rows, the Hybrid aerobic row), so totals, history and the
// training calculations don't change. These numbers are stored in the canonical activity tables (activity_sessions /
// activity_segments, canonical units: metres per second, metres) beside them.
import { speedFrom, speedIn, speedUnit, distFrom, distIn, distUnit } from './activity.js?v=103';

const num = (v, dp = 1) => { const p = 10 ** dp; return Math.round(+v * p) / p; };
// one entry per measure: column in activity_segments, label, conversions (shown <-> stored), allowed stored range
export const FIELDS = {
  speed: { col: 'speed_mps', label: u => speedUnit(u), name: 'speed', step: '0.1', to: (v, u) => speedFrom(v, u), from: (v, u) => speedIn(v, u), ok: x => x > 0 && x <= 15 },
  incline: { col: 'incline_pct', label: () => 'incline', name: 'incline', step: '0.5', to: v => num(v), from: v => num(v), ok: x => x >= -10 && x <= 40, neg: true },
  rpm: { col: 'rpm', label: () => 'avg RPM', name: 'average RPM', step: '1', to: v => Math.round(+v), from: v => v, ok: x => x >= 10 && x <= 250 },
  level: { col: 'level', label: () => 'level', name: 'resistance level', step: '0.5', to: v => num(v), from: v => num(v), ok: x => x >= 0 && x <= 50 },
  watts: { col: 'watts', label: () => 'avg watts', name: 'average watts', step: '1', to: v => Math.round(+v), from: v => v, ok: x => x >= 0 && x <= 3000 },
  calories: { col: 'calories', label: () => 'cal', name: 'calories', step: '1', to: v => Math.round(+v), from: v => v, ok: x => x >= 0 && x <= 2000 },
  distance: { col: 'distance_m', label: u => distUnit(u), name: 'distance', step: '0.01', to: (v, u) => distFrom(v, u), from: (v, u) => distIn(v, u), ok: x => x > 0 && x <= 200000 },
  metres: { col: 'distance_m', label: () => 'metres', name: 'distance in metres', step: '1', to: v => Math.round(+v), from: v => Math.round(+v), ok: x => x > 0 && x <= 200000 },
};
// main = shown on every bout; more = optional, under "More"
const M = (key, name, main, more = []) => ({ key, name, main, more });
export const MACHINES = [
  M('treadmill', 'Treadmill', ['speed', 'incline']),
  M('treadmill_incline_walk', 'Treadmill incline walk', ['incline', 'speed']),
  M('assault_bike', 'Assault / air bike', ['rpm'], ['watts', 'calories', 'level']),
  M('upright_bike', 'Stationary bike', ['rpm', 'level'], ['watts', 'calories']),
  M('recumbent_bike', 'Recumbent bike', ['rpm', 'level'], ['watts', 'calories']),
  M('spin_bike', 'Spin bike', ['rpm', 'level'], ['watts', 'calories']),
  M('rower', 'Rowing machine', ['metres', 'watts'], ['calories']),
  M('elliptical', 'Elliptical', ['level', 'rpm'], ['calories']),
  M('stair_climber', 'Stair climber', ['level'], ['calories']),
  M('outdoor_walk', 'Walk outdoors', ['distance']),
  M('outdoor_run', 'Run outdoors', ['distance']),
  M('jump_rope', 'Jump rope', []),
  M('other', 'Other', []),
];
export const BY_KEY = Object.fromEntries(MACHINES.map(m => [m.key, m]));
export const machine = key => BY_KEY[key] || BY_KEY.other;

// The library's built-in cardio exercises → their machine. Anything else (Zone 2 Cardio, Sprints, your own) asks.
const BY_NAME = { 'treadmill run': 'treadmill', 'incline treadmill walk': 'treadmill_incline_walk', 'stationary bike': 'upright_bike',
  'assault bike': 'assault_bike', 'rower': 'rower', 'stairmaster': 'stair_climber', 'elliptical': 'elliptical', 'jump rope': 'jump_rope' };
export const fixedMachineFor = name => BY_NAME[String(name || '').trim().toLowerCase()] || null;

/** Stored segment values → what the person sees in each field (strings; '' = empty). */
export function shown(machineKey, seg = {}, units = 'imperial') {
  const m = machine(machineKey), out = {};
  for (const f of [...m.main, ...m.more]) { const d = FIELDS[f], v = seg?.[d.col]; out[f] = v == null || v === '' ? '' : String(d.from(+v, units)); }
  return out;
}
/** What the person typed ({ field: string }) → stored segment values, or { error } naming the field that's off.
 *  Empty fields are left out (null): every measure is optional to type. */
export function parse(machineKey, typed = {}, units = 'imperial') {
  const m = machine(machineKey), seg = {};
  for (const f of [...m.main, ...m.more]) {
    const d = FIELDS[f], raw = typed[f]; seg[d.col] = null;
    if (raw == null || String(raw).trim() === '') continue;
    const n = Number(raw);
    if (!Number.isFinite(n) || (!d.neg && n < 0)) return { error: f, message: `Check the ${d.name}` };
    const v = d.to(n, units);
    if (v == null || !d.ok(+v)) return { error: f, message: `The ${d.name} looks off — check it` };
    seg[d.col] = v;
  }
  return { seg };
}
export const hasMeasure = seg => Object.values(FIELDS).some(d => seg?.[d.col] != null);

/** "3.5 mph · 6% incline" — the numbers of one bout (or a session), in the person's units. */
export function summary(machineKey, seg = {}, units = 'imperial') {
  const m = machine(machineKey), s = shown(machineKey, seg, units);
  return [...m.main, ...m.more].filter(f => s[f] !== '').map(f => f === 'incline' ? `${s[f]}% incline` : `${s[f]} ${FIELDS[f].label(units)}`).join(' · ');
}

/** The input fields of one bout. `vals` = shown(); `pre` names them for screen readers ("Bout 2"). */
export function inputsHtml(machineKey, list, vals = {}, units = 'imperial', pre = '', esc = s => s) {
  return list.map(f => { const d = FIELDS[f], lab = d.label(units);
    return `<input type="number" inputmode="decimal" step="${d.step}"${d.neg ? '' : ' min="0"'} data-m="${f}" value="${esc(vals[f] ?? '')}" placeholder="${esc(lab)}" aria-label="${esc(`${pre ? pre + ' ' : ''}${d.name}${f === 'incline' ? ' (%)' : f === 'speed' || f === 'distance' ? ` (${lab})` : ''}`)}">`; }).join('');
}

/** One activity session for a workout's cardio exercise (or the Hybrid aerobic slot) — the save_activity_session payload.
 *  bouts: [{ minutes, done, seg }]. Returns null when there's nothing to keep (no measure typed and none saved before). */
export function sessionPayload({ clientKey, machineKey, meso, day, slot, name, bouts, units, today, now, existed = false }) {
  const segs = bouts.map((b, i) => ({ idx: i, phase: 'work', done: !!b.done, duration_s: b.minutes > 0 ? Math.round(b.minutes * 60) : null, ...b.seg }));
  if (!existed && !segs.some(hasMeasure)) return null;
  const done = segs.filter(s => s.done), dur = done.reduce((a, s) => a + (s.duration_s || 0), 0);
  return { client_key: clientKey, session: { mesocycle_id: meso?.id || null, workout_day_id: day?.id || null, slot, category: 'cardio', modality: machine(machineKey).key,
    mode: 'steady', name: name || machine(machineKey).name, status: done.length ? 'done' : 'planned', performed_on: done.length ? today : null,
    completed_at: done.length ? now : null, units, duration_s: dur || null }, segments: segs };
}
