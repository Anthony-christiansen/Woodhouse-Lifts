// Woodhouse Lifts — cardio & athletic activities (v1.23.0, audit 2026-12-15 PR C; spec "Hybrid Soccer Conditioning &
// Athletic Workout System" 2026-12-09). Pure: no I/O, no DOM. The screens (later PRs) build forms and reports from this.
//
// Storage is canonical (seconds, metres, metres per second — table activity_sessions / activity_segments); people see
// and type mph or km/h, miles or km, yards or metres, min:sec. Every activity says which fields MEASURE performance for
// it (speed + incline on a treadmill, RPM / watts on an assault bike, split on a rower, contacts on jumps …), so a form
// shows only those, and progress is compared only like with like (same activity, mode, equipment and structure).
// Session RPE × minutes is internal load, kept apart from external performance: more fatigue is never "progress".

export const MPS_PER_MPH = 0.44704, MPS_PER_KMH = 1 / 3.6, M_PER_MI = 1609.344, M_PER_KM = 1000, M_PER_YD = 0.9144;

// ---------- units ----------
export const speedIn = (mps, units) => mps == null ? null : round(units === 'metric' ? mps / MPS_PER_KMH : mps / MPS_PER_MPH, 1);
export const speedFrom = (v, units) => v == null || v === '' || !(+v > 0) ? null : round(units === 'metric' ? +v * MPS_PER_KMH : +v * MPS_PER_MPH, 3);
export const speedUnit = units => units === 'metric' ? 'km/h' : 'mph';
export const distIn = (m, units, short = false) => m == null ? null : short ? Math.round(units === 'metric' ? m : m / M_PER_YD) : round(units === 'metric' ? m / M_PER_KM : m / M_PER_MI, 2);
export const distFrom = (v, units, short = false) => v == null || v === '' || !(+v > 0) ? null : round(short ? (units === 'metric' ? +v : +v * M_PER_YD) : (units === 'metric' ? +v * M_PER_KM : +v * M_PER_MI), 1);
export const distUnit = (units, short = false) => short ? (units === 'metric' ? 'm' : 'yd') : (units === 'metric' ? 'km' : 'mi');
/** "1:30" / "90" / "1:02:03" → seconds; null when empty or invalid. */
export function parseDuration(s) {
  if (s == null || s === '') return null;
  if (typeof s === 'number') return s > 0 ? Math.round(s) : null;
  const p = String(s).trim().split(':').map(x => x.trim());
  if (!p.every(x => /^\d+(\.\d+)?$/.test(x)) || p.length > 3) return null;
  const v = p.reduce((a, x) => a * 60 + +x, 0);
  return v > 0 ? Math.round(v) : null;
}
export const fmtDuration = sec => { if (sec == null) return ''; sec = Math.round(sec); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`; };
/** Pace per mile / km for a speed in m/s: "10:00 /mi". */
export const pace = (mps, units) => !(mps > 0) ? null : `${fmtDuration((units === 'metric' ? M_PER_KM : M_PER_MI) / mps)} /${units === 'metric' ? 'km' : 'mi'}`;
const round = (x, d) => Math.round(x * 10 ** d) / 10 ** d;

// ---------- catalog ----------
// fields: what the form asks for per segment (in display order); measures: what a like-for-like comparison looks at.
// impact: high-impact work stays behind the Hybrid clearance gate; athletic work is never counted as steady cardio minutes.
const F = {
  run: ['duration_s', 'speed_mps', 'incline_pct', 'distance_m'], bike: ['duration_s', 'rpm', 'watts', 'level', 'calories', 'distance_m'],
  erg: ['duration_s', 'distance_m', 'split_s', 'stroke_rate', 'watts', 'calories'], basic: ['duration_s', 'distance_m'],
  stair: ['duration_s', 'level', 'calories'], rounds: ['duration_s', 'reps'], jump: ['reps', 'contacts', 'height_cm', 'landing_quality'],
  timed: ['reps', 'distance_m', 'time_s', 'side'],
};
const A = (key, name, group, fields, measures, extra = {}) => ({ key, name, group, fields, measures, category: 'cardio', modes: ['steady', 'intervals', 'tempo', 'easy', 'custom'], impact: 'low', ...extra });
export const CATALOG = [
  // treadmill (featured)
  A('treadmill', 'Treadmill', 'Treadmill', F.run, ['speed_mps', 'incline_pct', 'duration_s'], { featured: true, equipment: 'Treadmill', impact: 'moderate' }),
  A('treadmill_incline_walk', 'Treadmill incline walk', 'Treadmill', F.run, ['incline_pct', 'speed_mps', 'duration_s'], { equipment: 'Treadmill' }),
  A('treadmill_walk_jog', 'Treadmill walk-jog intervals', 'Treadmill', F.run, ['speed_mps', 'duration_s'], { modes: ['intervals'], equipment: 'Treadmill', impact: 'moderate', gate: 'walk_jog' }),
  // cycling (assault bike featured)
  A('assault_bike', 'Assault / air bike', 'Cycling', F.bike, ['watts', 'rpm', 'duration_s'], { featured: true, equipment: 'Assault bike' }),
  A('upright_bike', 'Upright bike', 'Cycling', F.bike, ['watts', 'rpm', 'level'], { equipment: 'Upright bike' }),
  A('recumbent_bike', 'Recumbent bike', 'Cycling', F.bike, ['watts', 'rpm', 'level'], { equipment: 'Recumbent bike' }),
  A('spin_bike', 'Spin bike', 'Cycling', F.bike, ['rpm', 'level', 'watts'], { equipment: 'Spin bike' }),
  A('outdoor_cycling', 'Outdoor cycling', 'Cycling', ['duration_s', 'distance_m', 'speed_mps', 'rpm', 'watts'], ['speed_mps', 'watts', 'distance_m'], { indoor: false }),
  // outdoor locomotion
  A('outdoor_walk', 'Outdoor walk', 'Outdoor', F.basic, ['distance_m', 'duration_s'], { indoor: false }),
  A('hike', 'Hike', 'Outdoor', ['duration_s', 'distance_m', 'level'], ['distance_m', 'duration_s'], { indoor: false }),
  A('outdoor_run', 'Outdoor run', 'Outdoor', F.basic, ['distance_m', 'duration_s'], { indoor: false, impact: 'moderate' }),
  A('rucking', 'Rucking', 'Outdoor', ['duration_s', 'distance_m', 'level'], ['distance_m', 'duration_s'], { indoor: false, note: 'level = pack weight' }),
  A('stairs', 'Stairs', 'Outdoor', ['duration_s', 'reps'], ['reps', 'duration_s'], { impact: 'moderate' }),
  // ergometers & machines
  A('rower', 'Rowing machine', 'Machines', F.erg, ['split_s', 'watts', 'distance_m'], { equipment: 'Rower' }),
  A('ski_erg', 'SkiErg', 'Machines', F.erg, ['split_s', 'watts', 'distance_m'], { equipment: 'SkiErg' }),
  A('elliptical', 'Elliptical', 'Machines', ['duration_s', 'level', 'rpm', 'distance_m', 'calories'], ['level', 'rpm', 'distance_m'], { equipment: 'Elliptical' }),
  A('stair_climber', 'Stair climber', 'Machines', F.stair, ['level', 'duration_s'], { equipment: 'Stair climber' }),
  A('stepmill', 'Stepmill', 'Machines', F.stair, ['level', 'duration_s'], { equipment: 'Stepmill' }),
  // low impact & aquatic
  A('swim', 'Swimming laps', 'Low impact', ['duration_s', 'distance_m', 'reps'], ['distance_m', 'duration_s'], { note: 'reps = laps' }),
  A('aqua_jog', 'Aqua jogging', 'Low impact', ['duration_s'], ['duration_s']),
  A('easy_recovery', 'Easy recovery cardio', 'Low impact', ['duration_s'], ['duration_s'], { modes: ['easy'] }),
  // general conditioning (rounds / circuits — not interchangeable with steady minutes)
  A('jump_rope', 'Jump rope', 'Conditioning', F.rounds, ['reps', 'duration_s'], { modes: ['intervals', 'custom'], impact: 'moderate' }),
  A('heavy_bag', 'Heavy bag rounds', 'Conditioning', F.rounds, ['duration_s'], { modes: ['intervals', 'custom'] }),
  A('sled', 'Sled push / pull', 'Conditioning', ['reps', 'distance_m', 'level'], ['level', 'distance_m'], { modes: ['intervals', 'custom'], note: 'level = sled load' }),
  A('battle_ropes', 'Battle ropes', 'Conditioning', F.rounds, ['duration_s'], { modes: ['intervals', 'custom'] }),
  A('sport_practice', 'Sport practice / soccer', 'Conditioning', ['duration_s'], ['duration_s'], { modes: ['custom'], impact: 'high', gate: 'accel' }),
  // athletic / impact (prescribed by the Hybrid plan; never counted as steady cardio)
  ...[['pogo_jumps', 'Pogo jumps', F.jump, ['contacts', 'landing_quality']], ['snap_down', 'Snap-down landings', F.jump, ['reps', 'landing_quality']],
    ['vertical_jump', 'Vertical jumps', F.jump, ['height_cm', 'landing_quality']], ['broad_jump', 'Broad jumps', ['reps', 'distance_m', 'landing_quality'], ['distance_m', 'landing_quality']],
    ['box_jump', 'Box jumps (step down)', F.jump, ['height_cm', 'landing_quality']], ['drop_landing', 'Drop landings', F.jump, ['height_cm', 'landing_quality']],
    ['lateral_bound', 'Lateral bounds', ['reps', 'distance_m', 'side', 'landing_quality'], ['distance_m', 'landing_quality']],
  ].map(([k, n, f, m]) => ({ key: k, name: n, group: 'Jumps & landings', fields: f, measures: m, category: 'athletic', modes: ['drill'], impact: 'high', gate: 'plyo' })),
  // Sprints & HIIT (v1.23.0, owner request): every option is judged by OUTPUT, never by RPE or "% effort" — a day that feels
  // harder but isn't faster is not progress. `output` says how one rep's performance is read (higher = better):
  //   belt  treadmill speed held for the rep          pace  distance ÷ time (open, hill, flying, track, sled)
  //   time  a fixed course: lower time is better      power watts (bikes, erg)        split 500 m split (erg; lower is better)
  //   count reps in the work interval (rope, burpees)
  ...[
    ['treadmill_sprint', 'Treadmill sprints', ['reps', 'speed_mps', 'duration_s', 'incline_pct'], ['speed_mps', 'duration_s', 'incline_pct'], 'belt', { equipment: 'Treadmill', note: 'speed and seconds held per rep' }],
    ['acceleration', 'Accelerations (10–20 yd starts)', ['reps', 'distance_m', 'time_s'], ['time_s'], 'pace'],
    ['open_sprint', 'Open sprints (turf / field / track)', ['reps', 'distance_m', 'time_s'], ['time_s'], 'pace'],
    ['flying_sprint', 'Flying sprints', ['reps', 'distance_m', 'time_s'], ['time_s'], 'pace', { note: 'time the fast zone only, after a build-up' }],
    ['hill_sprint', 'Hill sprints', ['reps', 'distance_m', 'time_s'], ['time_s'], 'pace', { indoor: false }],
    ['track_intervals', 'Track repeats (200–400 m)', ['reps', 'distance_m', 'time_s'], ['time_s'], 'pace', { modes: ['intervals'], indoor: false }],
    ['shuttle', 'Shuttle runs (5-10-5, 300 yd …)', ['reps', 'distance_m', 'time_s'], ['time_s'], 'time'],
    ['cod_drill', 'Change of direction', ['reps', 'time_s', 'side'], ['time_s'], 'time'],
    ['stair_sprint', 'Stair / stadium sprints', ['reps', 'reps_steps', 'time_s'], ['time_s'], 'time', { note: 'same flight each time' }],
    ['sled_sprint', 'Sled sprints', ['reps', 'level', 'distance_m', 'time_s'], ['time_s', 'level'], 'pace', { note: 'level = sled load' }],
    ['deceleration', 'Deceleration (stop on a line)', ['reps', 'distance_m', 'landing_quality'], ['distance_m', 'landing_quality'], 'none', { lowerBetterDist: true }],
  ].map(([k, n, f, m, out, x = {}]) => ({ key: k, name: n, group: 'Sprints & HIIT', fields: f.filter(z => z !== 'reps_steps'), measures: m, output: out, objective: true,
      category: 'athletic', modes: x.modes || ['drill'], impact: 'high', gate: 'accel', ...x })),
  ...[
    ['assault_bike_sprint', 'Assault bike sprints', ['reps', 'duration_s', 'watts', 'rpm', 'calories'], ['watts', 'calories', 'rpm'], 'power', { equipment: 'Assault bike' }],
    ['bike_sprint', 'Bike sprints (spin / upright)', ['reps', 'duration_s', 'watts', 'rpm', 'level'], ['watts', 'rpm'], 'power'],
    ['rower_sprint', 'Rower sprints', ['reps', 'duration_s', 'distance_m', 'split_s', 'watts'], ['split_s', 'watts', 'distance_m'], 'split', { equipment: 'Rower' }],
    ['ski_erg_sprint', 'SkiErg sprints', ['reps', 'duration_s', 'distance_m', 'split_s', 'watts'], ['split_s', 'watts', 'distance_m'], 'split', { equipment: 'SkiErg' }],
    ['jump_rope_hiit', 'Jump rope intervals', ['reps', 'duration_s'], ['reps'], 'count', { impact: 'moderate', note: 'reps = skips per interval' }],
    ['burpee_hiit', 'Burpee intervals', ['reps', 'duration_s'], ['reps'], 'count', { impact: 'moderate', note: 'reps per interval' }],
  ].map(([k, n, f, m, out, x = {}]) => ({ key: k, name: n, group: 'Sprints & HIIT', fields: f, measures: m, output: out, objective: true,
      category: 'cardio', modes: ['intervals'], impact: 'low', ...x })),
];
export const BY_KEY = Object.fromEntries(CATALOG.map(a => [a.key, a]));
export const GROUPS = [...new Set(CATALOG.map(a => a.group))];
/** A custom activity the person made: their own name, the fields they chose (from the known fields only). */
export function customActivity({ key, name, category = 'cardio', fields = ['duration_s'] }) {
  const ok = new Set(Object.values(F).flat().concat(['level']));
  const f = fields.filter(x => ok.has(x));
  return { key: key || 'custom', name: String(name || 'Custom').slice(0, 80), group: 'Custom', fields: f.length ? f : ['duration_s'], measures: f.length ? f : ['duration_s'],
    category: category === 'athletic' ? 'athletic' : 'cardio', modes: category === 'athletic' ? ['drill'] : ['steady', 'intervals', 'custom'], impact: 'low', custom: true };
}
/** Search the catalog by name / group / key; featured first, then by name. */
export function search(q, list = CATALOG) {
  const t = String(q || '').trim().toLowerCase();
  const hit = list.filter(a => !t || `${a.name} ${a.group} ${a.key.replace(/_/g, ' ')} ${a.equipment || ''}`.toLowerCase().includes(t));
  return hit.sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || a.name.localeCompare(b.name));
}

// ---------- intervals ----------
/** Expand an interval prescription into ordered segments: warm-up, rounds × (work, rest — no rest after the last), cool-down.
 *  overrides: { [round index]: { …targets } } — one interval with its own targets (kept as that segment's planned values). */
export function expandIntervals({ warmup_s = 0, work = {}, rest = {}, rounds = 1, cooldown_s = 0, overrides = {} }) {
  const out = []; let i = 0;
  if (warmup_s > 0) out.push({ idx: i++, phase: 'warmup', planned: { duration_s: warmup_s } });
  for (let r = 0; r < Math.max(1, Math.min(rounds, 100)); r++) {
    out.push({ idx: i++, phase: 'work', round: r + 1, planned: { ...work, ...(overrides[r] || {}) } });
    if (r < rounds - 1 && (rest.duration_s || rest.distance_m)) out.push({ idx: i++, phase: 'rest', round: r + 1, planned: { ...rest } });
  }
  if (cooldown_s > 0) out.push({ idx: i++, phase: 'cooldown', planned: { duration_s: cooldown_s } });
  return out;
}
/** Totals for a session from its DONE segments. Distance comes from the segment when entered, else speed × time
 *  (treadmill belt distance — not the same as on-field running). Averages are time-weighted over work segments. */
export function summarize(segments = []) {
  const done = segments.filter(s => s.done);
  const work = done.filter(s => s.phase === 'work');
  const sum = (xs, f) => xs.reduce((a, s) => a + (+s[f] || 0), 0);
  const dist = s => s.distance_m != null ? +s.distance_m : s.speed_mps && s.duration_s ? +s.speed_mps * +s.duration_s : 0;
  const tw = (xs, f) => { const w = xs.filter(s => s[f] != null && s.duration_s); const t = sum(w, 'duration_s'); return t ? round(w.reduce((a, s) => a + s[f] * s.duration_s, 0) / t, 1) : null; };
  const best = (xs, f, low = false) => { const v = xs.map(s => s[f]).filter(x => x != null).map(Number); return v.length ? (low ? Math.min(...v) : Math.max(...v)) : null; };
  return {
    duration_s: sum(done, 'duration_s') || null, work_s: sum(work, 'duration_s') || null,
    distance_m: round(done.reduce((a, s) => a + dist(s), 0), 1) || null,
    rounds: work.length, reps: sum(done, 'reps') || null, calories_sum: sum(done, 'calories') || null, contacts: sum(done, 'contacts') || null,
    avg_speed_mps: tw(work, 'speed_mps'), avg_incline: tw(work, 'incline_pct'), avg_rpm: tw(work, 'rpm'), avg_watts: tw(work, 'watts'),
    best_time_s: best(work, 'time_s', true), avg_time_s: (v => v.length ? round(v.reduce((a, x) => a + x, 0) / v.length, 2) : null)(work.map(s => s.time_s).filter(x => x != null).map(Number)),
    best_rep_speed_mps: (v => v.length ? round(Math.max(...v), 2) : null)(work.filter(s => s.distance_m && s.time_s).map(s => s.distance_m / s.time_s)),
    best_watts: best(work, 'watts'), best_split_s: best(work, 'split_s', true), best_height_cm: best(work, 'height_cm'), best_distance_m: best(work.filter(s => s.reps != null || s.time_s != null || s.height_cm != null || s.landing_quality != null), 'distance_m'),
    landing_avg: (v => v.length ? round(v.reduce((a, x) => a + x, 0) / v.length, 2) : null)(work.map(s => s.landing_quality).filter(x => x != null)),
  };
}
/** Internal load (how hard it was): session RPE × minutes. Kept apart from performance. */
export const internalLoad = (session) => session?.session_rpe != null && session?.duration_s ? round(session.session_rpe * session.duration_s / 60, 0) : null;

// ---------- like-for-like comparison ----------
/** Sessions are comparable only with the same activity, mode, equipment and structure (rounds and work length). */
export function compareKey(session, segments = []) {
  const s = summarize(segments), work = segments.filter(x => x.phase === 'work');
  const workLen = work.length ? Math.round((work[0].planned?.duration_s ?? work[0].duration_s ?? 0) / 15) * 15 : 0;
  const repDist = work.length ? Math.round(+(work[0].planned?.distance_m ?? work[0].distance_m ?? 0)) : 0;   // 20 yd sprints never compared with 40 yd
  return [session.modality, session.mode, (session.equipment || '').toLowerCase(), session.mode === 'intervals' || session.mode === 'drill' ? `${s.rounds}x${workLen}x${repDist}` : ''].join('|');
}
/** Compare a session with the latest earlier comparable one. Returns null when nothing comparable exists.
 *  Each measure says better / same / worse by its own direction (time lower is better; everything else higher).
 *  Effort rising for the same output is NOT called progress. */
export function compare(cur, prev) {
  if (!cur || !prev || compareKey(cur.session, cur.segments) !== compareKey(prev.session, prev.segments)) return null;
  const a = summarize(cur.segments), b = summarize(prev.segments), act = BY_KEY[cur.session.modality];
  const map = { split_s: 'best_split_s', calories: 'calories_sum', speed_mps: 'avg_speed_mps', incline_pct: 'avg_incline', rpm: 'avg_rpm', watts: 'avg_watts', distance_m: 'distance_m', duration_s: 'work_s', time_s: 'best_time_s', height_cm: 'best_height_cm', contacts: 'contacts', reps: 'reps', landing_quality: 'landing_avg' };
  const lowerBetter = new Set(['time_s', 'split_s', ...(act?.lowerBetterDist ? ['distance_m'] : [])]);
  const rows = (act?.measures || ['duration_s']).map(m => { const k = map[m] || m, x = a[k], y = b[k];
    if (x == null || y == null) return null;
    const d = round(x - y, 2), dir = d === 0 ? 'same' : (lowerBetter.has(m) ? d < 0 : d > 0) ? 'better' : 'worse';
    return { measure: m, now: x, before: y, change: d, dir }; }).filter(Boolean);
  const rpeUp = cur.session.session_rpe != null && prev.session.session_rpe != null && cur.session.session_rpe > prev.session.session_rpe;
  const improved = rows.some(r => r.dir === 'better') && !rows.some(r => r.dir === 'worse');
  return { rows, improved, effortUp: rpeUp, note: !improved && rpeUp ? 'Harder for the same or less output — not progress; recover before pushing.' : null };
}

// ---------- when to stop a sprint set: output, not feel ----------
/** The metrics a rep can be judged by, in order of preference, per output rule. Each is "higher = better" after
 *  conversion; a session's drop-off uses ONE of them for every rep (audit 2026-12-19 SPR-01: never mix watts with
 *  calories per second or with an inverted split). */
const METRICS = {
  belt: [['speed_mps', s => +s.speed_mps]],
  pace: [['pace', s => +s.distance_m / +s.time_s]],
  time: [['time', s => 1 / +s.time_s]],
  power: [['watts', s => +s.watts], ['cal_per_s', s => +s.calories / +s.duration_s]],
  split: [['split', s => 500 / +s.split_s], ['watts', s => +s.watts]],
  count: [['reps_per_s', s => +s.reps / +s.duration_s], ['reps', s => +s.reps]],
};
const ok = v => Number.isFinite(v) && v > 0;
/** One rep's output by a given metric (higher = better); null when the rep lacks valid numbers (never NaN / 0). */
export function repOutput(seg, act, metric = null) {
  const list = METRICS[act?.output]; if (!list) return null;
  for (const [k, f] of list) { if (metric && k !== metric) continue; const v = f(seg); if (ok(v)) return v; if (metric) return null; }
  return null;
}
/** Which metric a session is judged by: the first one that the FIRST valid rep has (so every rep uses the same one). */
export function sessionMetric(segments, act) {
  const list = METRICS[act?.output]; if (!list) return null;
  for (const s of segments.filter(x => x.phase === 'work' && x.done)) for (const [k, f] of list) if (ok(f(s))) return k;
  return null;
}
/** Drop-off from today's best rep, per done work rep, on one metric. Stop the set once a rep is `limit` (default 10 %)
 *  below the best: more reps would train fatigue, not speed or power. Reps without that metric are left out, not
 *  guessed. Effort ratings play no part. The 10 % is a configurable coaching heuristic, not a proven fatigue cutoff. */
export function dropOff(segments, act, limit = 0.10) {
  const metric = sessionMetric(segments, act);
  let best = null; const reps = [];
  if (metric) for (const s of segments.filter(x => x.phase === 'work' && x.done)) {
    const o = repOutput(s, act, metric); if (o == null) continue;
    best = best == null ? o : Math.max(best, o);
    reps.push({ idx: s.idx, output: o, drop: round(1 - o / best, 3) });
  }
  const last = reps.at(-1);
  return { metric, reps, best, stop: !!last && last.drop >= limit, note: last && last.drop >= limit ? `That rep was ${Math.round(last.drop * 100)}% off your best today — stop here; more reps would train fatigue, not speed.` : null };
}
/** The numbers a rep needs before it counts as done (audit APP-02 / UX-10): one valid output, nothing half-entered. */
export const REQUIRED = { belt: [['speed_mps', 'duration_s']], pace: [['distance_m', 'time_s']], time: [['time_s']],
  power: [['duration_s', 'watts'], ['duration_s', 'calories']], split: [['duration_s', 'split_s'], ['distance_m', 'split_s'], ['duration_s', 'watts']],
  count: [['reps', 'duration_s']], none: [['distance_m']] };
export function repComplete(seg, act) {
  const sets = REQUIRED[act?.output || 'none'] || [['duration_s']];
  return sets.some(fs => fs.every(f => ok(+seg[f])));
}
/** What's missing on a started rep, for an inline message; '' when complete or untouched. */
export function repMissing(seg, act) {
  if (repComplete(seg, act)) return '';
  const touched = (act?.fields || []).some(f => seg[f] != null && seg[f] !== '' && f !== 'side');
  if (!touched) return '';
  const need = (REQUIRED[act?.output || 'none'] || [['duration_s']])[0].filter(f => !ok(+seg[f]));
  return need.join(', ');
}

// ---------- swapping treadmill ↔ assault bike ----------
/** Keep the INTENT of a prescription (duration, effort, intervals) when swapping equipment — never copy mph into RPM.
 *  Speed / incline targets are dropped; an effort target (RPE / % effort) and the timing stay. */
export function translateTarget(planned = {}, toKey) {
  const keep = ['duration_s', 'rounds', 'work_s', 'rest_s', 'warmup_s', 'cooldown_s', 'session_rpe', 'effort_pct', 'talk_test'];
  const out = Object.fromEntries(Object.entries(planned).filter(([k]) => keep.includes(k)));
  const to = BY_KEY[toKey];
  if (to && planned.speed_mps && !to.fields.includes('speed_mps')) out.from_speed = 'easy pace on the treadmill → same effort (RPE) here';
  return out;
}
