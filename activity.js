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
// v1.34.0: one builder for timed / counted drills, so every drill declares the same contract (fields, what completes a
// row, units, impact, row label) and the logger, history and Hybrid checks all read it from here.
const STOP = 'Stop the set if landings get loud or heavy, your knees cave in, or anything hurts.';
function drill(key, name, group, pick, track, count, opt, desc, x = {}) {
  if (group === 'Jumps & landings') desc = `${desc} ${STOP}`;
  const t = track !== 'count' ? ['duration_s'] : [], c = count ? ['reps'] : [];
  const fields = [...(track === 'count' ? c : [...t, ...c]), ...opt, ...(x.sided ? ['side'] : [])];
  const need = (track === 'count' ? [['reps']] : track === 'time' ? [['duration_s']] : [['duration_s'], ['reps']]).map(n => x.sided ? [...n, 'side'] : n);
  return { key, name, group, pick, fields, measures: [...(count ? ['reps'] : []), ...(track !== 'count' ? ['duration_s'] : []), ...opt.filter(f => f !== 'landing_quality')],
    category: 'athletic', modes: ['drill'], track, count, need, desc, impactDrill: true, feedback: group === 'Jumps & landings', ...x };
}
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
  A('jump_rope', 'Jump rope', 'Conditioning', F.rounds, ['reps', 'duration_s'], { modes: ['intervals', 'custom'], impact: 'moderate', impactDrill: true }),
  A('heavy_bag', 'Heavy bag rounds', 'Conditioning', ['duration_s'], ['duration_s'], { modes: ['intervals', 'custom'], pick: 'hiit', row: 'interval', track: 'time', need: [['duration_s']] }),
  A('sled', 'Sled push / pull', 'Conditioning', ['reps', 'distance_m', 'level'], ['level', 'distance_m'], { modes: ['intervals', 'custom'], note: 'level = sled load' }),
  A('battle_ropes', 'Battle ropes', 'Conditioning', ['duration_s'], ['duration_s'], { modes: ['intervals', 'custom'], pick: 'hiit', row: 'interval', track: 'time', need: [['duration_s']] }),
  A('sport_practice', 'Sport practice / soccer', 'Conditioning', ['duration_s'], ['duration_s'], { modes: ['custom'], impact: 'high', gate: 'accel', impactDrill: true }),
  // athletic / impact (prescribed by the Hybrid plan; never counted as steady cardio)
  // v1.34.0 (owner brief 2026-12-22 "Conditioning, HIIT & Plyometrics"): a row is a SET of jumps or a timed INTERVAL —
  // never a made-up rep. `track` says what one row needs: 'count' (jumps / landings, no time needed), 'time' (seconds,
  // no count needed) or 'either' (seconds, a count, or both). `count.label` names what is counted; `count.contacts` is
  // the ground contacts one of them makes (1 for a jump or a landing; null = not a jump contact, e.g. a snap-down rep or
  // a toe tap). Nothing is ever inferred from time. Extra measures (height, distance, landing 0–2) stay optional.
  ...[
    // v1.34.0 (owner review 2026-12-23): plain names; how-to, a stop rule and a no-equipment swap live behind "What is …?".
    // Landing control and pain are two optional questions per drill (below the sets), not a 0–2 box per set.
    ['pogo_jumps', 'Pogo jumps (both feet)', 'either', { label: 'jumps', contacts: 1 }, [], 'Small, quick bounces from the ankles with both feet together — knees soft, as little time on the ground as you can.'],
    ['line_hops', 'Line hops, forward and back', 'either', { label: 'jumps', contacts: 1 }, [], 'Two-foot hops forward and back over a line, quick and light.'],
    ['lateral_line_hops', 'Line hops, side to side', 'either', { label: 'jumps', contacts: 1 }, [], 'Two-foot hops side to side over a line, quick and light.'],
    ['lateral_bound', 'Skater jumps (side to side)', 'either', { label: 'jumps', contacts: 1 }, [], 'Jump sideways from one leg and land on the other, then back. Each landing counts as one.'],
    ['two_foot_hops', 'Two-foot hops (moving forward)', 'either', { label: 'hops', contacts: 1 }, [], 'Small, continuous two-foot hops moving forward, landing softly each time.'],
    ['single_leg_hops', 'Single-leg hops', 'either', { label: 'hops', contacts: 1 }, [], 'Small hops on one leg. Log each leg as its own set.', { sided: true }],
    ['snap_down', 'Snap-down landings (no jump)', 'count', { label: 'reps', contacts: null }, [], 'Stand tall with arms up, then drop quickly into a balanced athletic stance and hold it. Practises absorbing force — no jump needed.'],
    ['vertical_jump', 'Vertical jumps', 'count', { label: 'jumps', contacts: 1 }, ['height_cm'], 'Jump straight up and land softly in the same spot.'],
    ['box_jump', 'Box jumps (step down)', 'count', { label: 'jumps', contacts: 1 }, ['height_cm'], 'Jump onto a box, stand up, then step down — never jump down. No box: vertical jumps instead.'],
    ['tuck_jump', 'Tuck jumps', 'count', { label: 'jumps', contacts: 1 }, [], 'Jump up and bring the knees toward the chest, then land softly. More demanding than vertical jumps.'],
    ['broad_jump', 'Broad jumps', 'count', { label: 'jumps', contacts: 1 }, ['distance_m'], 'Two-foot jump forward as far as you can control, and hold the landing.'],
    ['drop_landing', 'Box drop landings (step off, stick it)', 'count', { label: 'landings', contacts: 1 }, ['height_cm'], 'Step — don’t jump — off a low box and land on both feet, quiet and balanced, then hold. Not a depth jump: no bounce. No box: snap-down landings instead.'],
  ].map(([k, n, track, count, opt, desc, x = {}]) => drill(k, n, 'Jumps & landings', 'jumps', track, count, opt, desc, { impact: 'high', gate: 'plyo', row: 'set', ...x })),
  // v1.34.0: footwork & agility — timed by default; a count only where the movement has a meaningful one
  ...[
    ['bench_toe_taps', 'Alternating bench toe taps', 'time', { label: 'taps', contacts: null, optional: true }, 'Tap the top of a low step or bench with one foot, then the other — quick and light.'],
    ['high_knees', 'High knees', 'time', null, 'Run in place, driving each knee up toward hip height.'],
    ['fast_feet', 'Fast feet', 'time', null, 'Tiny, very quick steps in place on the balls of your feet.'],
    ['lateral_shuffle', 'Lateral shuffles', 'time', null, 'Side-to-side shuffle in a low athletic stance, without crossing your feet.'],
    ['quick_steps', 'Forward / backward quick steps', 'time', null, 'Short, quick steps forward then back, staying on the balls of your feet.'],
    ['agility_ladder', 'Agility ladder drills', 'time', null, 'Quick-foot patterns through a ladder (or lines on the ground).'],
    ['jumping_jacks', 'Jumping jacks', 'time', { label: 'reps', contacts: 1, optional: true }, 'Jump the feet out while the arms go up, then back in.'],
  ].map(([k, n, track, count, desc]) => drill(k, n, 'Footwork & agility', 'footwork', track, count, [], desc, { impact: 'moderate', gate: 'accel', row: 'interval' })),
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
      category: 'athletic', modes: x.modes || ['drill'], impact: 'high', gate: 'accel', pick: 'sprints', row: 'sprint', ...x })),
  ...[
    ['assault_bike_sprint', 'Assault bike sprints', ['reps', 'duration_s', 'watts', 'rpm', 'calories'], ['watts', 'calories', 'rpm'], 'power', { equipment: 'Assault bike' }],
    ['bike_sprint', 'Bike sprints (spin / upright)', ['reps', 'duration_s', 'watts', 'rpm', 'level'], ['watts', 'rpm'], 'power'],
    ['rower_sprint', 'Rower sprints', ['reps', 'duration_s', 'distance_m', 'split_s', 'watts'], ['split_s', 'watts', 'distance_m'], 'split', { equipment: 'Rower' }],
    ['ski_erg_sprint', 'SkiErg sprints', ['reps', 'duration_s', 'distance_m', 'split_s', 'watts'], ['split_s', 'watts', 'distance_m'], 'split', { equipment: 'SkiErg' }],
    ['jump_rope_hiit', 'Jump rope intervals', ['duration_s', 'reps'], ['reps'], 'count', { impact: 'moderate', impactDrill: true, track: 'either', count: { label: 'skips', contacts: 1 }, need: [['duration_s'], ['reps']] }],
    ['burpee_hiit', 'Burpee intervals', ['duration_s', 'reps'], ['reps'], 'count', { impact: 'moderate', impactDrill: true, track: 'either', count: { label: 'reps', contacts: null }, need: [['duration_s'], ['reps']] }],
  ].map(([k, n, f, m, out, x = {}]) => ({ key: k, name: n, group: 'Sprints & HIIT', fields: f, measures: m, output: out, objective: true,
      category: 'cardio', modes: ['intervals'], impact: 'low', pick: 'hiit', row: 'interval', ...x })),
];
export const BY_KEY = Object.fromEntries(CATALOG.map(a => [a.key, a]));
export const GROUPS = [...new Set(CATALOG.map(a => a.group))];
// v1.34.0: the quick logger's one dropdown, in four groups (jump rope / burpees / ropes / bag under Machine & HIIT)
export const PICKER = [['sprints', 'Running sprints'], ['hiit', 'Machine & HIIT'], ['footwork', 'Footwork & agility'], ['jumps', 'Jumps & landings']];
export const pickable = (groups = PICKER.map(g => g[0])) => CATALOG.filter(a => a.pick && groups.includes(a.pick));
/** v1.34.0 (owner review 2026-12-23, C-01): "Other / not listed" — your own name, measured in reps, seconds or both.
 *  Stored as modality 'custom' with the name you typed (shown in History, "Last time" and Edit). Its reps are never
 *  counted as ground contacts. jumping = did it involve jumping or landing ('yes or not sure' counts for Hybrid's
 *  next-day check, so an unknown movement is treated carefully; 'no' doesn't). */
export const MEASURES = [['count', 'Reps'], ['time', 'Seconds'], ['either', 'Both']];
export function customDrill({ name = '', track = 'count', jumping = true } = {}) {
  track = MEASURES.some(m => m[0] === track) ? track : 'count';
  const fields = track === 'count' ? ['reps'] : track === 'time' ? ['duration_s'] : ['duration_s', 'reps'];
  return { key: 'custom', name: String(name).trim().slice(0, 80), group: 'Other', pick: 'other', fields, measures: fields, track, custom: true,
    count: { label: 'reps', contacts: null }, need: track === 'count' ? [['reps']] : track === 'time' ? [['duration_s']] : [['duration_s'], ['reps']],
    category: jumping ? 'athletic' : 'cardio', modes: ['drill'], impact: jumping ? 'unknown' : 'low', row: 'set', feedback: !!jumping,
    desc: 'Something not in the list. Give it a name you’ll recognise later and log it the way you counted it.' };
}
/** The custom drill a saved session describes: its name, what was measured (from the rows), and its category. */
export function customFrom(sess) {
  const w = (sess?.activity_segments || []).filter(g => g.phase === 'work');
  const t = w.some(g => g.duration_s != null), c = w.some(g => g.reps != null);
  return customDrill({ name: sess?.name || '', track: t && c ? 'either' : t ? 'time' : 'count', jumping: sess?.category !== 'cardio' });
}
export const actOf = sess => sess?.modality === 'custom' ? customFrom(sess) : BY_KEY[sess?.modality] || null;
/** v1.34.0 (C-03): two optional questions per jumping / landing drill, kept apart. Pain is stored on the session
 *  (symptoms = none | mild | significant); landing control on its sets (landing_quality 2 controlled · 1 a little
 *  unstable · 0 poor). Neither ever raises a prescription; significant pain counts like "worse" for Hybrid's impact pause. */
export const PAIN = [['none', 'None'], ['mild', 'Mild'], ['significant', 'Significant']];
export const LANDING = [[2, 'Controlled'], [1, 'A little unstable'], [0, 'Poor']];
export const painLabel = v => PAIN.find(p => p[0] === v)?.[1] || null;
export const landingLabel = v => LANDING.find(p => p[0] === v)?.[1] || null;
/** The landing answer of a session: the value its sets share (null if none or mixed). */
export function landingOf(segments = []) {
  const v = [...new Set(segments.filter(g => g.phase === 'work' && g.landing_quality != null).map(g => +g.landing_quality))];
  return v.length === 1 ? v[0] : null;
}
/** Plain safety guidance from the last session's answers — holds or eases, never adds. '' when nothing to say. */
export function feedbackAdvice({ pain, landing } = {}) {
  if (pain === 'significant') return 'Last time: significant pain. Skip impact work until it settles, and get it checked if it doesn’t.';
  if (landing === 0) return 'Last time: landings were poor. Stay with the same or an easier drill, fewer reps, until they’re controlled.';
  if (pain === 'mild' || landing === 1) return 'Last time: ' + [pain === 'mild' ? 'mild discomfort' : '', landing === 1 ? 'landings a little unstable' : ''].filter(Boolean).join(', ') + '. Keep the same amount — don’t add yet.';
  return '';
}
/** v1.34.0: does a logged session of this activity count as impact work for Hybrid's next-day check and "impact paused"?
 *  Sprints, jumps, footwork and agility (athletic), plus jump rope, burpees and sport practice. Machine HIIT (bikes,
 *  rowers, SkiErg, ropes, bag) and steady cardio don't. Time-only sessions count the same as counted ones. */
export const countsForImpact = act => !!act && (act.category === 'athletic' || act.impactDrill === true);
/** What one row is called: interval, set or sprint. */
export const rowWord = act => act?.row || (act?.category === 'athletic' ? 'sprint' : 'interval');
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
// v1.34.0: an activity may say exactly what completes a row (`need`: alternatives, any one is enough); otherwise its
// output rule decides. 'side' must be left or right (never "both": a single-leg set is one leg).
export const needOf = act => act?.need || REQUIRED[act?.output || 'none'] || [['duration_s']];
const has = (seg, f) => f === 'side' ? seg.side === 'left' || seg.side === 'right' : ok(+seg[f]);
// what the logger accepts per row; the database's own limits are wider (segment reps 0–500, duration up to a day)
export const LIMITS = { reps: [1, 500, true], contacts: [1, 1000, true], duration_s: [1, 3600, true], height_cm: [1, 200, false], landing_quality: [0, 2, true],
  // v1.34.0 (owner review: visible validation, never a silent change): machine and sprint numbers too
  time_s: [0.5, 3600, false], watts: [1, 3000, true], rpm: [10, 250, true], calories: [1, 500, true], split_s: [30, 600, false], incline_pct: [-5, 40, false], level: [0, 100, false] };
/** Whole-session limits of the database (activity_sessions), checked before saving so a refusal never reaches Sync problems. */
export const SESSION_MAX = { duration_s: 86400, distance_m: 200000, calories: 5000, contacts: 2000 };
export function sessionProblem(summary = {}) {
  if (summary.duration_s > SESSION_MAX.duration_s) return 'adds up to more than 24 hours — check the seconds';
  if (summary.distance_m > SESSION_MAX.distance_m) return 'adds up to more than 200 km — check speed, time and distance';
  if (summary.calories_sum > SESSION_MAX.calories) return 'adds up to more than 5,000 calories — check the calories';
  return '';
}
/** A value on the row that can't be saved (fractional jumps, 0 seconds, negative …), as plain words; '' when all fine. */
export function repInvalid(seg, act) {
  for (const [f, [lo, hi, whole]] of Object.entries(LIMITS)) {
    const v = seg?.[f]; if (v == null || v === '') continue;
    const n = +v;
    if (!Number.isFinite(n) || n < lo || n > hi || (whole && !Number.isInteger(n)))
      return `${fieldName(f, act)} must be ${whole ? 'a whole number ' : ''}${lo}–${hi}`;
  }
  return '';
}
export function repComplete(seg, act) {
  return needOf(act).some(fs => fs.every(f => has(seg, f))) && !repInvalid(seg, act);
}
/** What's missing on a started rep, for an inline message; '' when complete or untouched. */
export function repMissing(seg, act) {
  if (repComplete(seg, act)) return '';
  const touched = (act?.fields || []).some(f => seg[f] != null && seg[f] !== '' && f !== 'side');
  if (!touched) return '';
  const need = needOf(act)[0].filter(f => !has(seg, f));
  return need.join(', ');
}
/** v1.34.0: the field's name as people say it ("jumps", "seconds", "left or right"). */
export function fieldName(f, act) {
  if (f === 'reps') return act?.count?.label || 'reps';
  return { duration_s: 'seconds', time_s: 'time', distance_m: 'distance', speed_mps: 'speed', watts: 'watts', calories: 'calories', split_s: 'split',
    side: 'left or right', height_cm: 'height cm', landing_quality: 'landing', contacts: 'contacts', rpm: 'RPM', incline_pct: 'incline %', level: 'level' }[f] || f;
}
/** v1.34.0: one plain sentence for what a started row still needs, or '' (complete or untouched). Alternatives are
 *  offered as alternatives ("seconds or jumps"), and bad values are named. */
export function repProblem(seg, act) {
  const bad = repInvalid(seg, act); if (bad) return bad;
  if (!repMissing(seg, act)) return '';
  // the closest ways to finish the row: "needs left or right" (not "seconds and left or right or …")
  const miss = needOf(act).map(fs => fs.filter(f => !has(seg, f))), fewest = Math.min(...miss.map(m => m.length));
  const alts = miss.filter(m => m.length === fewest).map(m => m.map(f => fieldName(f, act)).join(' and ')).filter(Boolean);
  return `needs ${[...new Set(alts)].join(' or ')}`;
}
/** v1.34.0: what was done, from DONE work rows: rows, work time (only rows that have one), the counted total (jumps,
 *  taps, skips …) and ground contacts — explicit contacts, or counted jumps/landings at the activity's declared 1 per
 *  jump. null = not measured (never 0, never estimated from time). */
export function drillTotals(segments = [], act) {
  const w = segments.filter(s => s.phase === 'work' && s.done !== false);
  const sumOf = (xs, f) => xs.length ? xs.reduce((a, s) => a + +s[f], 0) : null;
  const timed = w.filter(s => ok(+s.duration_s)), counted = w.filter(s => ok(+s.reps));
  const per = act?.count?.contacts ?? null;
  const cRows = w.filter(s => ok(+s.contacts) || (per && ok(+s.reps)));
  const sides = [...new Set(w.map(s => s.side).filter(x => x === 'left' || x === 'right'))];
  return { rows: w.length, work_s: sumOf(timed, 'duration_s'), timed: timed.length, count: sumOf(counted, 'reps'), counted: counted.length,
    contacts: cRows.length ? cRows.reduce((a, s) => a + (ok(+s.contacts) ? +s.contacts : +s.reps * per), 0) : null,
    sides, by_side: sides.length ? Object.fromEntries(sides.map(x => [x, sumOf(counted.filter(s => s.side === x), 'reps')])) : null };
}
/** v1.34.0: a short factual line for history and "last time": "3 intervals · 1:30 work · 24 jumps". No verdicts. */
export function drillLine(segments, act) {
  const t = drillTotals(segments, act), word = rowWord(act), label = act?.count?.label || 'reps';
  const w = segments.filter(s => s.phase === 'work' && s.done !== false);
  const pl = (n, x) => `${n} ${x}${n === 1 ? '' : 's'}`;
  // C-11: sets of different formats are listed apart ("1 set × 10 jumps, 1 set × 20 s"), never blended into one line
  const kinds = { both: w.filter(g => ok(+g.reps) && ok(+g.duration_s)), count: w.filter(g => ok(+g.reps) && !ok(+g.duration_s)), time: w.filter(g => !ok(+g.reps) && ok(+g.duration_s)) };
  const used = Object.entries(kinds).filter(([, v]) => v.length);
  const sideTxt = t.by_side && t.sides.length > 1 ? t.sides.map(x => `${t.by_side[x] ?? 0} ${label} ${x}`).join(', ') : null;
  const one = t.sides.length === 1 ? ` (${t.sides[0]})` : '';
  if (used.length <= 1) {
    const bits = [pl(t.rows, word)];
    const same = (f) => w.length > 1 && w.every(s => s[f] != null && +s[f] === +w[0][f]);
    if (t.work_s != null) bits.push(t.timed === t.rows && same('duration_s') ? `${fmtDuration(+w[0].duration_s)} each (${fmtDuration(t.work_s)} work)` : `${fmtDuration(t.work_s)} work`);
    if (t.count != null) bits.push(sideTxt || `${t.count} ${label}${one}`);
    return bits.join(' · ');
  }
  const part = ([k, v]) => k === 'count' ? `${pl(v.length, word)} × ${v.reduce((a, g) => a + +g.reps, 0) / v.length === +v[0].reps ? v[0].reps : '…'} ${label}`
    : k === 'time' ? `${pl(v.length, word)} × ${fmtDuration(+v[0].duration_s)}${v.some(g => +g.duration_s !== +v[0].duration_s) ? ' …' : ''}`
    : `${pl(v.length, word)} of time + ${label}`;
  return [...used.map(part), t.count != null ? `${sideTxt || `${t.count} ${label}`} in all${one}` : ''].filter(Boolean).join(' · ');
}
/** v1.34.0 (C-03): the drill's answers as plain words, for History and "Last time" ('' when none). */
export function feedbackLine(sess) {
  const p = painLabel(sess?.symptoms), l = landingLabel(landingOf(sess?.activity_segments || []));
  return [p ? `pain: ${p.toLowerCase()}` : '', l ? `landings: ${l.toLowerCase()}` : ''].filter(Boolean).join(' · ');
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
// v1.34.0: the quick logger's slots (Cardio page "Sprints, HIIT & drills", Hybrid's accelerations, jumps and extra sessions)
export const DRILL_SLOTS = ['sprint', 'accel', 'plyo'];
/** One factual line for a sprint / HIIT / drill session: what was logged, nothing estimated. */
export function drillSummary(a) {
  const act = actOf(a), segs = (a.activity_segments || []).filter(s => s.phase === 'work' && s.done !== false);
  if (act?.track && !act.objective) return [drillLine(segs, act), feedbackLine(a)].filter(Boolean).join(' · ');
  const sm = summarize(segs), bits = [`${segs.length} ${act ? rowWord(act) : 'rep'}${segs.length === 1 ? '' : 's'}`];
  if (sm.best_time_s != null) bits.push(`best ${sm.best_time_s}s`);
  if (sm.best_watts) bits.push(`best ${sm.best_watts} W`);
  if (segs.every(s => s.duration_s) && segs.length) bits.push(`${fmtDuration(segs.reduce((n, s) => n + +s.duration_s, 0))} work`);
  return bits.join(' · ');
}
