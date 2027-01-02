// Woodhouse Lifts training logic. Every rule here is documented, with its
// evidence, in docs/training-logic.md (shown in the app under Learn → How it works).
// Pure functions only, so they can be tested without a browser.

export const MUSCLES = ['Chest', 'Back', 'Quads', 'Hamstrings', 'Glutes', 'Shoulders', 'Biceps', 'Triceps', 'Calves', 'Traps', 'Abs', 'Forearms'];
export const UPPER = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps'];
export const LOWER = ['Quads', 'Hamstrings', 'Glutes', 'Calves'];
export const MINOR = ['Traps', 'Abs', 'Forearms'];
const LARGE = ['Chest', 'Back', 'Quads', 'Hamstrings', 'Glutes'];
const sizeOf = m => LARGE.includes(m) ? 'large' : MINOR.includes(m) ? 'minor' : 'small';

// Doc §2.1 step 1 — starting weekly sets per priority (start conservatively; feedback grows them, doc §5).
//   Emphasize: grow this muscle hard, adding sets when recovery allows.   Grow: build it, nearer the minimum
//   effective volume — sets only go up when progress needs it.   Maintain: keep it with little recovery cost.
const TARGETS = {
  emphasize: { large: 10, small: 8, minor: 6 },
  grow:      { large: 8,  small: 6, minor: 4 },
  maintain:  { large: 4,  small: 4, minor: 3 },
  skip:      { large: 0,  small: 0, minor: 0 },
};
export const PRIORITIES = ['emphasize', 'grow', 'maintain', 'skip'];
export const PRIORITY_INFO = {
  emphasize: 'Grow this muscle aggressively — sets rise when recovery is good.',
  grow: 'Build muscle with conservative volume — sets rise only when progress needs it.',
  maintain: 'Keep what you have with low volume, saving recovery for the rest.',
  skip: 'Leave this muscle out of this meso.',
};
export const MAX_EMPHASIZE = 3;   // RP-style: emphasize a few muscles at a time; recovery is shared
// Mesos made before v1.9 stored 'focus' (and the Balanced template used a lower table for it).
export function normPriority(p, focus) {
  if (p === 'focus') return focus === 'whole' || focus === 'custom' ? 'grow' : 'emphasize';
  return PRIORITIES.includes(p) ? p : 'skip';
}

// Doc §2.0 — weekly split: which muscles each training day is allowed to hold. Separate from the emphasis
// templates below (which muscles get extra volume). null = any muscle may go on that day.
const PUSH = ['Chest', 'Shoulders', 'Triceps'], PULL = ['Back', 'Biceps', 'Traps', 'Forearms'], LEGS = ['Quads', 'Hamstrings', 'Glutes', 'Calves', 'Abs'];
const UPPER_DAY = [...UPPER, 'Traps', 'Forearms'], LOWER_DAY = [...LOWER, 'Abs'];
const D = { full: { label: 'Full body', m: null }, push: { label: 'Push', m: PUSH }, pull: { label: 'Pull', m: PULL }, legs: { label: 'Legs', m: LEGS },
  upper: { label: 'Upper', m: UPPER_DAY }, lower: { label: 'Lower', m: LOWER_DAY } };
export const SPLITS = {
  full_body_split: { name: 'Full-body split', blurb: 'Every day trains part of the body; each muscle 2× a week on different days (like an RP whole-body split).',
    days: [2, 3, 4, 5, 6], recommend: [3, 4, 5, 6], layout: n => Array.from({ length: n }, (_, i) => ({ ...D.full, label: `Full body ${'ABCDEF'[i]}` })), every: false },
  full_body: { name: 'Full body', blurb: 'Every muscle, every session — fewer sets per muscle each day.',
    days: [2, 3, 4], recommend: [2], layout: n => Array.from({ length: n }, () => ({ ...D.full })), every: true },
  upper_lower: { name: 'Upper / Lower', blurb: 'Alternate upper-body and lower-body days.',
    days: [2, 4, 6], recommend: [4], layout: n => Array.from({ length: n }, (_, i) => ({ ...(i % 2 ? D.lower : D.upper) })), every: false },
  ppl: { name: 'Push / Pull / Legs', blurb: 'Push (chest, shoulders, triceps), Pull (back, biceps), Legs. 6 days hits everything twice.',
    days: [3, 6], recommend: [6], layout: n => Array.from({ length: n }, (_, i) => ({ ...[D.push, D.pull, D.legs][i % 3] })), every: false },
  ppl_ul: { name: 'PPL + Upper/Lower', blurb: 'Push, Pull, Legs, then Upper and Lower — everything twice in 5 days.',
    days: [5], recommend: [5], layout: () => [D.push, D.pull, D.legs, D.upper, D.lower].map(x => ({ ...x })), every: false },
};
export const splitsFor = days => Object.entries(SPLITS).filter(([, x]) => x.days.includes(days)).map(([k, x]) => ({ id: k, ...x, recommended: x.recommend.includes(days) }));
export const defaultSplit = days => splitsFor(days).find(x => x.recommended)?.id || 'full_body_split';
export const splitLayout = (split, days) => (SPLITS[split] && SPLITS[split].days.includes(days) ? SPLITS[split] : SPLITS.full_body_split).layout(days);

// Labels for the value saved in mesocycles.focus / templates.focus (the DB only allows these four).
export const TEMPLATES = {
  upper:  { name: 'Upper focus', blurb: 'Emphasize chest, back and shoulders, grow arms; hold legs.' },
  lower:  { name: 'Lower focus', blurb: 'Emphasize quads, hamstrings and glutes, grow calves; hold upper body.' },
  whole:  { name: 'Balanced', blurb: 'Grow everything evenly, every muscle 2×+ a week.' },
  custom: { name: 'Custom', blurb: 'Start from whole body and set each muscle yourself.' },
};

// v1.12.0 — focus presets: which muscles get extra volume (Emphasize), which are held (Maintain); every other
// muscle Grows, and the minor muscles (traps, abs, forearms) are held unless a preset says otherwise.
// Never more than MAX_EMPHASIZE emphasized (v1.11.1, audit B). `db` is the value saved as the meso's focus.
// These are the app's own set-ups (not copied from any other program).
export const FOCI = {
  balanced:   { name: 'Balanced', blurb: 'Grow every muscle evenly. The safe default.', emphasize: [], maintain: [], db: 'whole' },
  upper:      { name: 'Upper body', blurb: 'Bigger chest, back and shoulders; arms grow; legs held.', emphasize: ['Chest', 'Back', 'Shoulders'], maintain: LOWER, db: 'upper' },
  lower:      { name: 'Lower body', blurb: 'Bigger quads, hamstrings and glutes; calves grow; upper body held.', emphasize: ['Quads', 'Hamstrings', 'Glutes'], maintain: UPPER, db: 'lower' },
  glutes:     { name: 'Glutes & hamstrings', blurb: 'Glutes and hamstrings first; the rest keeps growing, arms and calves held.', emphasize: ['Glutes', 'Hamstrings'], maintain: ['Biceps', 'Triceps', 'Calves'], db: 'custom' },
  chest_back: { name: 'Chest & back', blurb: 'Chest and back first; legs and shoulders keep growing, arms and calves held.', emphasize: ['Chest', 'Back'], maintain: ['Biceps', 'Triceps', 'Calves'], db: 'custom' },
  shoulders:  { name: 'Shoulders', blurb: 'Shoulders first (side and rear delts); the rest keeps growing, biceps and calves held.', emphasize: ['Shoulders'], maintain: ['Biceps', 'Calves'], db: 'custom' },
  arms:       { name: 'Arms', blurb: 'Biceps and triceps first; chest, back and shoulders grow; legs held.', emphasize: ['Biceps', 'Triceps'], maintain: LOWER, db: 'custom' },
};
const DB_TO_PRESET = { whole: 'balanced', upper: 'upper', lower: 'lower' };
export const presetOfFocus = focus => DB_TO_PRESET[focus] || null;
export function presetPriorities(id) {
  const f = FOCI[id] || FOCI.balanced, p = {};
  for (const m of MUSCLES) p[m] = f.emphasize.includes(m) ? 'emphasize' : f.maintain.includes(m) || MINOR.includes(m) ? 'maintain' : 'grow';
  return p;
}
// Old template ids ('whole', 'upper', 'lower', 'custom') still work; they map onto the presets above.
export const TEMPLATE_EMPHASIS = { upper: FOCI.upper.emphasize, lower: FOCI.lower.emphasize };
export function templatePriorities(focus) { return presetPriorities(DB_TO_PRESET[focus] || focus); }
/** Which preset a set of priorities is exactly, or null if it was adjusted. */
export function matchPreset(priorities) {
  return Object.keys(FOCI).find(id => { const p = presetPriorities(id); return MUSCLES.every(m => (priorities?.[m] || 'skip') === p[m]); }) || null;
}

// How many training days a week a split lets a muscle be trained on.
export function daysForMuscle(split, days, muscle) {
  return splitLayout(split, days).filter(d => !d.m || d.m.includes(muscle)).length;
}

// v1.12.0 — template library: every focus preset × every split that fits the chosen number of days, as long as
// each muscle the preset grows or emphasizes can be trained on 2+ days a week (twice a week grows more than once:
// Schoenfeld 2016, doc §2.1). So the list only shows set-ups that make sense for your week.
export function templateCatalog(days) {
  const out = [];
  for (const [fid, f] of Object.entries(FOCI)) {
    const pr = presetPriorities(fid);
    for (const s of splitsFor(days)) {
      const growing = MUSCLES.filter(m => pr[m] === 'emphasize' || pr[m] === 'grow');
      // v1.16.0 (audit T1): twice a week is the practical default, not a rule. At the same weekly sets the evidence
      // for 2× beating 1× is weak and mixed, so 1× templates stay — ranked after, and they say which muscles get one day.
      const once = days >= 2 ? growing.filter(m => daysForMuscle(s.id, days, m) < 2) : [];
      out.push({ id: `${fid}.${s.id}.${days}`, preset: fid, focus: f.db, split: s.id, days, name: f.name, splitName: s.name,
        blurb: f.blurb, emphasize: f.emphasize, held: MUSCLES.filter(m => pr[m] === 'maintain' && !MINOR.includes(m)),
        week: splitLayout(s.id, days).map(d => d.label), recommended: s.id === defaultSplit(days) && !once.length, once });
    }
  }
  // Recommended split first inside each focus.
  const order = Object.keys(FOCI);
  return out.sort((a, b) => order.indexOf(a.preset) - order.indexOf(b.preset) || (a.once.length > 0) - (b.once.length > 0) || (b.recommended - a.recommended));
}
export const templateById = id => { const days = +String(id).split('.').pop(); return templateCatalog(days).find(t => t.id === id) || null; };

/**
 * v1.12.0 — the one-tap "Suggested" plan. Uses the recommended split for your days, and either your last meso's
 * muscle choices (so a running plan carries on; an older or imported meso with only a focus carries that focus),
 * or, with no usable last meso or fresh = true, Balanced.
 * Time per workout is applied afterwards by fitPlan, which says on the next screen if anything had to change.
 * Returns { split, preset, focus, priorities, weeks, from, reasons[] }.
 */
export function suggestPlan({ days, last = null, fresh = false }) {
  const split = defaultSplit(days), sp = SPLITS[split], reasons = [];
  const lastPr = last?.priorities && Object.keys(last.priorities).length ? last.priorities : null;
  let priorities, preset, focus, from, weeks = 5;
  if (lastPr && !fresh) {
    priorities = {};
    for (const m of MUSCLES) priorities[m] = lastPr[m] != null ? normPriority(lastPr[m], last.focus) : presetPriorities('balanced')[m];
    // Never more than MAX_EMPHASIZE emphasized; extra ones (smallest first) become Grow.
    const emph = MUSCLES.filter(m => priorities[m] === 'emphasize');
    const keep = [...emph].sort((a, b) => SIZE_ORDER.indexOf(sizeOf(a)) - SIZE_ORDER.indexOf(sizeOf(b))).slice(0, MAX_EMPHASIZE);
    const extra = emph.filter(m => !keep.includes(m)); extra.forEach(m => { priorities[m] = 'grow'; });
    preset = matchPreset(priorities); focus = ['upper', 'lower', 'whole', 'custom'].includes(last.focus) ? last.focus : 'custom';
    if (preset) focus = FOCI[preset].db;
    from = 'last';
    if (last.weeks >= 3 && last.weeks <= 8) weeks = last.weeks;
    const e = MUSCLES.filter(m => priorities[m] === 'emphasize');
    reasons.push(`Carries on from your last meso${last.name ? ` (${last.name})` : ''}: ${e.length ? e.join(', ') + ' emphasized' : 'every muscle growing evenly'}.`);
    if (extra.length) reasons.push(`${extra.join(', ')} moved to Grow: emphasizing ${MAX_EMPHASIZE} or fewer at a time grows them faster.`);
  } else if (last && !fresh && DB_TO_PRESET[last.focus]) {
    // Older and imported mesos store only a focus (upper / lower / whole): carry that on.
    preset = DB_TO_PRESET[last.focus]; priorities = presetPriorities(preset); focus = last.focus; from = 'last';
    if (last.weeks >= 3 && last.weeks <= 8) weeks = last.weeks;
    reasons.push(`Carries on from your last meso${last.name ? ` (${last.name})` : ''}: ${FOCI[preset].name}. ${FOCI[preset].blurb}`);
  } else {
    preset = 'balanced'; priorities = presetPriorities('balanced'); focus = 'whole'; from = 'new';
    reasons.push('Balanced: every muscle grows evenly. A good default when you are not chasing one area.');
  }
  reasons.push(`${sp.name} for ${days} days: ${sp.blurb}`);
  reasons.push(`${weeks} weeks, the last one light so you recover.`);
  return { split, preset, focus, priorities, weeks, from, reasons };
}
const SIZE_ORDER = ['large', 'small', 'minor'];
/** The meso a suggestion carries on from: the active or planned one, else the most recent one not abandoned. */
export function lastMesoFor(mesos = []) {
  const ok = mesos.filter(m => m && m.status !== 'abandoned');
  return ok.find(m => m.status === 'active' || m.status === 'planned') || ok[0] || null;
}

export function weeklyTarget(muscle, priority, focus, goal) {
  const table = TARGETS[normPriority(priority, focus)] || TARGETS.skip;
  const G = GOALS[goalOf(goal)], base = table[sizeOf(muscle)];
  const v = G.lowerVolume != null && LEG_CORE.includes(muscle) ? G.lowerVolume : G.volume;   // hybrid: legs/core get less
  return v === 1 || !base ? base : Math.max(2, Math.round(base * v)); // hypertrophy: unchanged
}

export function weeklyTargets(priorities, focus, goal) {
  const t = {};
  for (const m of MUSCLES) t[m] = weeklyTarget(m, priorities[m] || 'skip', focus, goal);
  return t;
}

// Doc §2.1 step 2 — how many days a week a muscle is trained.
export function frequency(sets, priority, days) {
  if (!sets || !days) return 0;
  if (priority === 'maintain') return Math.min(days, sets > 4 ? 2 : 1);
  return Math.max(1, Math.min(days, Math.max(2, Math.ceil(sets / 5))));
}

// Doc §2.1 step 5.
export function exercisesForSets(sets) { return sets <= 4 ? 1 : sets <= 8 ? 2 : 3; }

export function splitEven(total, parts) {
  const base = Math.floor(total / parts), extra = total % parts;
  return Array.from({ length: parts }, (_, i) => base + (i < extra ? 1 : 0));
}

// Autofill picks from this order first (compounds and stable machines lead), then the rest of the library.
const PREFERRED = {
  Chest: ['Incline Dumbbell Press', 'Machine Chest Press', 'Barbell Bench Press', 'Incline Machine Press', 'Cable Fly', 'Pec Deck'],
  Back: ['Lat Pulldown', 'Chest-Supported Row', 'Pull-Up', 'Seated Cable Row', 'Single-Arm Dumbbell Row', 'Straight-Arm Pulldown'],
  Quads: ['Hack Squat', 'Leg Press', 'Back Squat', 'Leg Extension', 'Bulgarian Split Squat', 'Pendulum Squat'],
  Hamstrings: ['Romanian Deadlift', 'Lying Leg Curl', 'Seated Leg Curl', 'Stiff-Leg Deadlift'],
  Glutes: ['Hip Thrust', 'Machine Hip Thrust', 'Hip Abduction', 'Glute Kickback'],
  Shoulders: ['Dumbbell Lateral Raise', 'Cable Lateral Raise', 'Machine Shoulder Press', 'Rear Delt Fly', 'Seated Dumbbell Press'],
  Biceps: ['Incline Dumbbell Curl', 'Cable Curl', 'Barbell Curl', 'Hammer Curl', 'Preacher Curl'],
  Triceps: ['Overhead Cable Extension', 'Triceps Pushdown', 'Skull Crusher', 'Close-Grip Bench Press'],
  Calves: ['Standing Calf Raise', 'Seated Calf Raise', 'Leg Press Calf Raise'],
  Traps: ['Dumbbell Shrug', 'Barbell Shrug', 'Cable Shrug'],
  Abs: ['Cable Crunch', 'Hanging Leg Raise', 'Ab Wheel Rollout'],
  Forearms: ['Wrist Curl', 'Reverse Curl', 'Reverse Wrist Curl'],
};

export function candidatesFor(muscle, library, favorites = null) {
  const pool = library.filter(e => e.muscle_group === muscle);
  const fav = favorites ? pool.filter(e => favorites.has(e.id)) : [];   // the user's favorites first
  const pref = (PREFERRED[muscle] || []).map(n => pool.find(e => e.name === n)).filter(e => e && !fav.includes(e));
  const rest = pool.filter(e => !pref.includes(e) && !fav.includes(e))
    .sort((a, b) => (a.kind === 'compound' ? 0 : 1) - (b.kind === 'compound' ? 0 : 1) || (a.owner_id ? 0 : 1) - (b.owner_id ? 0 : 1) || a.name.localeCompare(b.name));
  return [...fav, ...pref, ...rest];
}

/**
 * Doc §2.2 — personal exercise preferences, applied before autofill picks anything.
 * prefs: [{ exercise_id, pref: 'favorite'|'exclude', substitute_id }], equipment: available list (null = all),
 * avoidTags: e.g. ['axial']. Excluded, tag-matched and unavailable-equipment exercises drop out; favorites and
 * chosen substitutes are always kept and ranked first. Cardio is never filtered by equipment.
 * Returns { library, favorites:Set, removed:[exercise] } — removed lets the UI say what was skipped and why.
 */
// v1.14.0 — injuries & sore spots: 7 general body areas (not a long list of conditions). Picking an area leaves out
// the exercises that load it the MOST when the app builds or suggests (a preference, never a medical rule). Gentler
// options stay, e.g. Knees drops squats/lunges/jumps but keeps leg press and leg extension, whose range you control.
// Matching is by exercise name, so it also covers your own and imported exercises with no tags. Lower back is the
// old "avoid heavy spinal loading" switch (stored as the 'axial' tag, so earlier versions read it the same way).
export const BODY_AREAS = {   // listed top to bottom on the body
  neck:          { name: 'Neck', tag: 'area:neck', blurb: 'Shrugs, upright rows, behind-the-neck work, heavy carries.' },
  shoulders:     { name: 'Shoulders', tag: 'area:shoulders', blurb: 'Overhead pressing, dips, upright rows, pullovers, barbell bench.' },
  chest:         { name: 'Chest', tag: 'area:chest', blurb: 'Barbell bench presses, dips, deep-stretch flyes and deficit push-ups; machine and cable work stays.' },
  upper_back:    { name: 'Upper back', tag: 'area:upper_back', blurb: 'Heavy barbell rows, barbell shrugs, deadlifts and rack pulls.' },
  arms:          { name: 'Arms', tag: 'area:arms', blurb: 'Heavy barbell and preacher curls, chin-ups, skull crushers, close-grip bench and dips; cable and machine arm work stays.' },
  elbows_wrists: { name: 'Elbows & wrists', tag: 'area:elbows_wrists', blurb: 'Skull crushers and overhead extensions, dips, close-grip bench, straight-bar and preacher curls, wrist work.' },
  abs:           { name: 'Abs', tag: 'area:abs', blurb: 'Sit-ups, hanging leg raises, ab wheel and other loaded trunk flexion; planks, dead bugs and Pallof presses stay.' },
  lower_back:    { name: 'Lower back', tag: 'axial', blurb: 'Heavy spinal loading: bar-on-back squats, deadlifts, good mornings, barbell rows, standing overhead press, back extensions, sit-ups.' },
  hips:          { name: 'Hips', tag: 'area:hips', blurb: 'Lunges and split squats, step-ups, sumo stance, adductor work, deep single-leg squats.' },
  legs:          { name: 'Legs', tag: 'area:legs', blurb: 'Heavy free-weight leg work: barbell squats, deadlifts, lunges, split squats, step-ups, jumping and sprinting; machines stay.' },
  knees:         { name: 'Knees', tag: 'area:knees', blurb: 'Squats, lunges and split squats, step-ups, sissy squats, jumping and running.' },
};
const AREA_RULES = {
  neck: [/shrug/, /\bneck\b/, /upright row/, /behind.?the.?neck/, /farmer/],
  shoulders: [/overhead press/, /shoulder press/, /military/, /push press/, /arnold/, /\bdips?\b/, /upright row/, /behind.?the.?neck/, /pike push/, /handstand/, /pullover/,
    /snatch/, /\bjerk\b/, n => /bench press/.test(n) && !/dumbbell|machine|smith|close/.test(n)],
  elbows_wrists: [/skull ?crusher/, n => /bench press/.test(n) && /narrow|close/.test(n), /lying .*extension/, /french press/, /overhead .*extension/, /close.?grip bench/, /\bdips?\b/, /diamond push/, /preacher/,
    /barbell curl/, /straight.?bar/, /wrist curl/, /reverse curl/, /front squat/],
  upper_back: [/barbell row/, /pendlay/, /t.?bar/, /bent.?over/, /barbell shrug/, /rack pull/, n => /deadlift/.test(n) && !/dumbbell/.test(n),
    n => /barbell/.test(n) && /row\b|shrug/.test(n)],
  lower_back: [/deadlift/, /good ?morning/, /back extension/, /back raise/, /hyperextension/, /romanian/, /\brdl\b/, /stiff.?leg/, /bent.?over/, /barbell row/, /pendlay/, /t.?bar/,
    /rack pull/, /\bclean\b/, /snatch/, /back squat/, /front squat/, /barbell squat/, /smith machine squat/, /hack squat/, /pendulum/, /reverse hyper/,
    /superman/, /sit.?up/, /ab wheel/, /overhead press/, /military/, /push press/,
    // imported names like "Squat (Barbell)", "Bent Over Row (Barbell)", "Shoulder Press (Barbell)"
    n => /barbell/.test(n) && /squat|row\b|shoulder press|overhead|standing press/.test(n)],
  hips: [/lunge/, /split squat/, /bulgarian/, /step.?up/, /sumo/, /adduct/, /cossack/, /pistol/, /curtsy/],
  chest: [n => /bench press/.test(n) && !/dumbbell|machine|smith/.test(n), /\bdips?\b/, /deficit push/, n => /(dumbbell )?fl(y|ye)\b/.test(n) && /dumbbell/.test(n)],
  arms: [/barbell curl/, /straight.?bar/, /ez.?bar curl/, /preacher/, /chin.?up/, /underhand/, /skull ?crusher/, /lying .*extension/, /close.?grip bench/, /\bdips?\b/,
    n => /bench press/.test(n) && /narrow|close/.test(n), /reverse curl/],
  legs: [n => /squat/.test(n) && !/belt|sissy|bodyweight/.test(n), /deadlift/, /good ?morning/, /lunge/, /split squat/, /bulgarian/, /step.?up/, /jump/, /sprint/, /pistol/],
  abs: [/sit.?up/, /hanging/, /leg raise/, /knee raise/, /ab wheel/, /rollout/, /v.?up/, /toes to bar/, /decline/, /candlestick/, /crunch/],
  knees: [/squat/, /lunge/, /split squat/, /bulgarian/, /step.?up/, /sissy/, /pistol/, /jump/, /sprint/, /treadmill run/, /\brun\b/, /plyo/, /box jump/, /burpee/],
};
/** The body areas an exercise loads the most (by its tags and name). */
export function exerciseAreas(e) {
  const n = String(e?.name || '').toLowerCase(), out = new Set();
  if ((e?.tags || []).includes('axial')) out.add('lower_back');
  for (const [area, rules] of Object.entries(AREA_RULES)) if (rules.some(r => typeof r === 'function' ? r(n) : r.test(n))) out.add(area);
  return out;
}
/** Areas picked in Settings, from the profile's avoid_tags. */
export const avoidedAreas = (avoidTags = []) => Object.keys(BODY_AREAS).filter(a => avoidTags.includes(BODY_AREAS[a].tag));
export function areaTags(areas) { return areas.map(a => BODY_AREAS[a]?.tag).filter(Boolean); }

/** Exercises you've OK'd despite an area you're going easy on ("allow:<exercise id>" in profiles.avoid_tags). */
export const allowedIds = avoidTags => new Set((avoidTags || []).filter(t => String(t).startsWith('allow:')).map(t => String(t).slice(6)));

/**
 * v1.15.1 (audit S1/T8): an area you're going easy on now wins over a favorite, and nothing you've ruled out is
 * ever put back on its own. If a muscle is left with no exercise, it's listed in `blocked` with the options (gentler
 * first) so you can choose: OK one of them (saved as "allow:<id>"), or leave the muscle out.
 */
export function applyPreferences(library, { prefs = [], equipment = null, avoidTags = [] } = {}) {
  const favorites = new Set(prefs.filter(p => p.pref === 'favorite').map(p => p.exercise_id));
  for (const p of prefs) if (p.pref === 'exclude' && p.substitute_id) favorites.add(p.substitute_id);
  const excluded = new Set(prefs.filter(p => p.pref === 'exclude').map(p => p.exercise_id));
  const eq = equipment?.length ? new Set([...equipment, 'Bodyweight']) : null;
  const areas = avoidedAreas(avoidTags), allow = allowedIds(avoidTags);
  const noEquip = e => !!(eq && e.load_type !== 'cardio' && e.equipment && !eq.has(e.equipment));
  const keep = [], removed = [];
  for (const e of library) {
    const hit = areas.length ? [...exerciseAreas(e)].filter(a => areas.includes(a)) : [];
    const areaHit = (e.tags || []).some(t => avoidTags.includes(t)) || hit.length > 0;
    const ok = allow.has(e.id);
    const why = areaHit && !ok ? 'avoided'
      : favorites.has(e.id) ? null
      : excluded.has(e.id) ? 'excluded'
      : noEquip(e) ? 'equipment' : null;
    if (why) removed.push({ ...e, why, areas: hit, favorite: favorites.has(e.id) });
    else keep.push(areaHit ? { ...e, kept: 'you allowed it', areas: hit } : e);
  }
  // Muscles with nothing left because of the areas: never refilled automatically — the builder asks you.
  const blocked = [];
  for (const m of new Set(library.map(e => e.muscle_group))) {
    if (keep.some(e => e.muscle_group === m)) continue;
    const opts = removed.filter(e => e.muscle_group === m && e.why === 'avoided' && !excluded.has(e.id) && !noEquip(e));
    if (!opts.length) continue;
    const gentle = e => /Machine|Cable/.test(e.equipment || '') ? 0 : 1;
    blocked.push({ muscle: m, options: [...opts].sort((x, y) => gentle(x) - gentle(y) || x.name.localeCompare(y.name)) });
  }
  return { library: keep, favorites, removed, blocked };
}

const slotOrder = (lib) => (a, b) => {
  const ma = MUSCLES.indexOf(a.muscle), mb = MUSCLES.indexOf(b.muscle);
  if (ma !== mb) return ma - mb;
  const ka = lib.get(a.exerciseId)?.kind === 'compound' ? 0 : 1, kb = lib.get(b.exerciseId)?.kind === 'compound' ? 0 : 1;
  return ka - kb;
};

/**
 * Doc §2.1 — build or complete a week of training days.
 * plan: [{ label, slots: [{ muscle, exerciseId|null, sets }] }]
 * mode: 'all' (rebuild from scratch) | 'fill' (keep what's there, place only what's missing)
 */
export function autofill({ plan, priorities, focus, library, mode, goal, favorites = null, split = null }) {
  const nDays = plan.length;
  const lib = new Map(library.map(e => [e.id, e]));
  const days = mode === 'all'
    ? plan.map(d => ({ label: d.label, slots: [] }))
    : plan.map(d => ({ label: d.label, slots: d.slots.map(s => ({ ...s })) }));
  const targets = weeklyTargets(priorities, focus, goal);
  // Split (doc §2.0): which days each muscle may go on. A muscle the split never schedules falls back to any day.
  const layout = split ? splitLayout(split, nDays) : null;
  if (layout && mode === 'all') days.forEach((d, i) => { if (!d.label || /^Day \d+$/.test(d.label)) d.label = layout[i].label; });
  const allowedDays = m => { if (!layout) return null; const ok = layout.map((d, i) => (!d.m || d.m.includes(m) ? i : -1)).filter(i => i >= 0); return ok.length ? new Set(ok) : null; };
  const everyDay = split && SPLITS[split]?.every;
  const used = {}; // muscle -> Set of exercise ids already in the week
  const take = (m, avoid) => {
    const cands = candidatesFor(m, library, favorites);
    if (!cands.length) return null;
    used[m] = used[m] || new Set();
    const pick = cands.find(e => !used[m].has(e.id) && !avoid.has(e.id)) || cands.find(e => !avoid.has(e.id)) || cands[0];
    used[m].add(pick.id); return pick.id;
  };
  for (const d of days) for (const s of d.slots) if (s.exerciseId) (used[s.muscle] = used[s.muscle] || new Set()).add(s.exerciseId);

  // Fill empty exercise slots the user left blank.
  for (const d of days) for (const s of d.slots) if (!s.exerciseId && s.muscle) {
    s.exerciseId = take(s.muscle, new Set(d.slots.map(x => x.exerciseId).filter(Boolean)));
    if (!s.sets) s.sets = 3;
  }

  const placed = {}; const onDay = {};
  for (const m of MUSCLES) { placed[m] = 0; onDay[m] = new Set(); }
  days.forEach((d, i) => d.slots.forEach(s => { placed[s.muscle] = (placed[s.muscle] || 0) + (s.sets || 0); (onDay[s.muscle] = onDay[s.muscle] || new Set()).add(i); }));
  const load = days.map(d => d.slots.reduce((a, s) => a + (s.sets || 0), 0));

  const order = MUSCLES.filter(m => targets[m] - placed[m] > 0).sort((a, b) => (targets[b] - placed[b]) - (targets[a] - placed[a]));
  for (const m of order) {
    const remaining = targets[m] - placed[m];
    const allowed = allowedDays(m);
    const avail = [...Array(nDays).keys()].filter(i => !onDay[m].has(i) && (!allowed || allowed.has(i)));
    if (!avail.length) { // every day already has this muscle: top up the lightest one
      const i = [...onDay[m]].sort((a, b) => load[a] - load[b])[0];
      const slot = days[i].slots.filter(s => s.muscle === m).pop(); slot.sets += remaining; load[i] += remaining; continue;
    }
    const want = everyDay && normPriority(priorities[m], focus) !== 'maintain' ? avail.length
      : Math.max(1, frequency(targets[m], normPriority(priorities[m], focus), allowed ? allowed.size : nDays) - onDay[m].size);
    const f = Math.min(want, avail.length);
    // Spread evenly from the lightest available day (doc §2.1 step 3).
    const start = avail.slice().sort((a, b) => load[a] - load[b] || a - b)[0];
    const chosen = [];
    for (let k = 0; k < f; k++) {
      const ideal = (start + Math.round(k * nDays / f)) % nDays;
      const pick = avail.filter(i => !chosen.includes(i))
        .sort((a, b) => Math.min(Math.abs(a - ideal), nDays - Math.abs(a - ideal)) - Math.min(Math.abs(b - ideal), nDays - Math.abs(b - ideal)) || load[a] - load[b])[0];
      chosen.push(pick);
    }
    chosen.sort((a, b) => a - b);
    splitEven(remaining, f).forEach((sets, k) => {
      if (!sets) return;
      const i = chosen[k];
      const avoid = new Set(days[i].slots.map(s => s.exerciseId).filter(Boolean));
      splitEven(sets, exercisesForSets(sets)).forEach(n => {
        const id = take(m, avoid); avoid.add(id);
        days[i].slots.push({ muscle: m, exerciseId: id, sets: n });
      });
      load[i] += sets; onDay[m].add(i);
    });
  }
  for (const d of days) d.slots.sort(slotOrder(lib));
  return days;
}

/**
 * Doc §2.3 — fit each workout into the time you have. Estimate per working set INCLUDING rest:
 * compound 3 min, isolation 2 min; plus 6 min to warm up and 1 min per exercise for setup.
 * A muscle never gets more than 10 sets in one session. If a day runs long, sets come off the LOWEST
 * priority muscle first (Skip → Maintain → Grow → Emphasize), then from the muscle with the most sets that day.
 * Floors per session: Emphasize keeps at least 2 sets, Grow 1; Maintain can be dropped from that day.
 * Returns { days, trimmed: { muscle: setsRemoved }, minutes: [per-day estimate] }.
 */
export const SESSION_MUSCLE_CAP = 10;
export const SET_MIN = { compound: 3, isolation: 2 }, SESSION_OVERHEAD = 6, EXERCISE_SETUP = 1;
export function sessionMinutes(day, lib) {
  const get = id => (lib instanceof Map ? lib.get(id) : lib?.find?.(e => e.id === id));
  let m = SESSION_OVERHEAD;
  for (const s of day.slots || []) { if (!s.sets) continue; const k = get(s.exerciseId)?.kind === 'compound' ? 'compound' : 'isolation'; m += EXERCISE_SETUP + s.sets * SET_MIN[k]; }
  return Math.round(m);
}
const PRI_RANK = { skip: 0, maintain: 1, grow: 2, emphasize: 3 };
export function fitToTime(plan, { minutes, priorities = {}, focus = null, library = [] } = {}) {
  const lib = new Map(library.map(e => [e.id, e]));
  const days = plan.map(d => ({ ...d, slots: d.slots.map(x => ({ ...x })) }));
  const trimmed = {};
  let week = null;
  const cut = (d, s) => { s.sets--; if (week) week[s.muscle]--; trimmed[s.muscle] = (trimmed[s.muscle] || 0) + 1; if (s.sets <= 0) d.slots.splice(d.slots.indexOf(s), 1); };
  // v1.11.5: a Maintain muscle keeps at least MAINTAIN_WEEK_MIN direct sets across the WEEK (it may still leave some days).
  week = placedSets(days);
  const prio = m => normPriority(priorities[m], focus);
  for (const d of days) {
    // per-muscle session cap
    for (const m of new Set(d.slots.map(x => x.muscle))) {
      let tot = d.slots.filter(x => x.muscle === m).reduce((a, x) => a + (x.sets || 0), 0);
      while (tot > SESSION_MUSCLE_CAP) { const s = d.slots.filter(x => x.muscle === m).sort((a, b) => b.sets - a.sets)[0]; cut(d, s); tot--; }
    }
    if (!minutes) continue;
    let guard = 200;
    while (sessionMinutes(d, lib) > minutes && guard--) {
      const perMuscle = {}; for (const x of d.slots) perMuscle[x.muscle] = (perMuscle[x.muscle] || 0) + (x.sets || 0);
      // floors per session: Emphasize keeps ≥ 2 sets, Grow ≥ 1; Maintain/Skip can be dropped from a day entirely
      const floor = m => ({ emphasize: 2, grow: 1 })[normPriority(priorities[m], focus)] ?? 0;
      const cands = d.slots.filter(x => x.sets > 0 && perMuscle[x.muscle] > floor(x.muscle)
        && !(prio(x.muscle) === 'maintain' && week[x.muscle] <= MAINTAIN_WEEK_MIN));
      if (!cands.length) break;
      // v1.11.5: within a priority, cut from the muscle furthest above its weekly growth level (GROW_FLOOR); on a tie,
      // smaller muscles first (they also get indirect work from the big lifts), then the muscle with most sets today.
      const room = m => week[m] - GROW_FLOOR[sizeOf(m)], SIZE_RANK = { minor: 0, small: 1, large: 2 };
      cands.sort((a, b) => PRI_RANK[normPriority(priorities[a.muscle], focus)] - PRI_RANK[normPriority(priorities[b.muscle], focus)]
        || room(b.muscle) - room(a.muscle) || SIZE_RANK[sizeOf(a.muscle)] - SIZE_RANK[sizeOf(b.muscle)]
        || perMuscle[b.muscle] - perMuscle[a.muscle] || b.sets - a.sets);
      cut(d, cands[0]);
    }
  }
  return { days, trimmed, minutes: days.map(d => sessionMinutes(d, lib)) };
}

// Maintenance needs far less than growth (Bickel 2011: a third to a ninth of the dose kept size), so a Maintain muscle
// keeps at least 1 direct set a week when time is short — never zero.
export const MAINTAIN_WEEK_MIN = 1;
/**
 * v1.11.5 — build a week that fits the time AND still grows what it says it grows.
 * When time is short, trimming every muscle a little leaves big muscles at maintenance volume (3 days × 60 min,
 * Balanced: chest and back 4/8). Volume is the main growth lever (§1.1), so it's better to grow fewer muscles
 * properly: smaller Grow muscles (calves, arms, shoulders — they also get indirect work from the big lifts, counted
 * at ½, §1.1) move to Maintain, one at a time, until every remaining Grow/Emphasize muscle reaches GROW_FLOOR.
 * Emphasize is never moved, and large muscles are never moved automatically — if they still fall short, `under`
 * lists them so the builder can say so plainly. Only for full rebuilds ('all').
 * Returns { days, trimmed, minutes, priorities, demoted: [muscle], under: [{ muscle, sets, floor }] }.
 */
export const GROW_FLOOR = { large: 6, small: 4, minor: 3 };
const DEMOTE_ORDER = ['Calves', 'Biceps', 'Triceps', 'Shoulders'];
export function fitPlan({ plan, priorities, focus, goal, split, library, favorites = null, mode = 'all', minutes = null, demote = true }) {
  let pr = { ...priorities }; const demoted = [];
  const once = () => {
    const raw = autofill({ plan, priorities: pr, focus, goal, split, library, favorites, mode });
    return fitToTime(raw, { minutes, priorities: pr, focus, library });
  };
  const short = f => { const got = placedSets(f.days), out = [];
    for (const m of MUSCLES) { const p = normPriority(pr[m], focus);
      if (p !== 'grow' && p !== 'emphasize') continue;
      const floor = Math.min(GROW_FLOOR[sizeOf(m)], weeklyTarget(m, pr[m], focus, goal));
      if (got[m] < floor) out.push({ muscle: m, sets: got[m], floor }); }
    return out; };
  let f = once(), under = short(f);
  while (demote && mode === 'all' && minutes && under.length) {
    const next = DEMOTE_ORDER.find(m => normPriority(pr[m], focus) === 'grow');
    if (!next) break;
    pr = { ...pr, [next]: 'maintain' }; demoted.push(next);
    f = once(); under = short(f);
  }
  return { ...f, priorities: pr, demoted, under };
}

export function placedSets(plan) {
  const t = {}; for (const m of MUSCLES) t[m] = 0;
  for (const d of plan) for (const s of d.slots) if (s.muscle in t) t[s.muscle] += Number(s.sets) || 0;
  return t;
}

// Doc §1.2 — target RIR 3 → 0 across accumulation weeks; final week deload at 4 RIR.
// v1.31.0 (owner policy 2026-12-21, "Approved RIR & Recovery Progression Policy" §2): exactly ONE hard week at 0 RIR,
// the last one before the light week. The weeks before it count down 3 → 1, repeating values EARLY, never repeating 0:
//   3 wk: 3, 0, 4 · 4 wk: 3, 2, 0, 4 · 5 wk: 3, 2, 1, 0, 4 · 6 wk: 3, 3, 2, 1, 0, 4 · 7 wk: 3, 3, 2, 2, 1, 0, 4 ·
//   8 wk: 3, 3, 2, 2, 1, 1, 0, 4. (A short meso has to skip values.) A coaching choice, not a scientific requirement.
// Goal and effort-mode floors (targetRir / effortRir) are applied on top and are unchanged.
/** PRG-08 (owner decision 2026-12-30): a NEW standard meso has at least 3 weeks (2 hard weeks + the light week), so the
 *  RIR can ramp and a light week follows. Existing mesos, imports and their schedules are not changed (rirSchedule still
 *  handles 1–2 weeks); this only sets the length of a meso created from now on ("Run it again", templates, the builder). */
export const MIN_MESO_WEEKS = 3;
export const newMesoWeeks = n => Math.max(MIN_MESO_WEEKS, Math.round(Number(n)) || 5);
export function rirSchedule(weeks) {
  const W = Math.max(1, Math.floor(Number(weeks) || 1)), n = W >= 3 ? W - 1 : W, out = [];
  if (n <= 1) out.push(2);
  else {
    const m = n - 1, base = Math.floor(m / 3), extra = m % 3;   // m weeks share 3, 2, 1; leftovers go to the earliest
    for (const v of [3, 2, 1]) { const c = base + (3 - v < extra ? 1 : 0); for (let i = 0; i < c; i++) out.push(v); }
    out.push(0);
  }
  if (W >= 3) out.push(4);
  return out;
}
export function rirForWeek(week, weeks) {
  const deload = weeks >= 3 && week === weeks;
  if (deload) return { rir: 4, deload: true };
  const s = rirSchedule(weeks), i = Math.min(Math.max(1, Math.floor(Number(week) || 1)), s.length) - 1;
  return { rir: s[i], deload: false };
}

// Doc §1.10 — training goal per mesocycle. Hypertrophy IS the original engine and is returned unchanged;
// strength and athleticism only change rep ranges, the RIR schedule and starting volume. Progression
// (double progression, set adjustment from feedback, deloads) is the same machinery for all three.
//   Strength: heavy main lifts (≥80% 1RM ≈ 3–6 reps), never to failure (RIR floor 1), ~25% fewer sets.
//   Athleticism: explosive main lifts 3–5 reps held far from failure (3 RIR, stop when speed drops),
//                accessories 8–12 at ≥2 RIR, ~40% fewer sets (low-volume power work, ACSM 2026).
export const GOALS = {
  hypertrophy: { name: 'Hypertrophy', blurb: 'Build muscle size. Moderate reps, effort rises to near failure, most sets.', volume: 1 },
  strength: { name: 'General strength', short: 'Strength', blurb: 'Lift heavier. Main lifts 3–6 reps, accessories 6–12, never to failure, fewer sets. Builds strength through heavier loads; it isn’t a powerlifting peaking program.', volume: 0.75,
    reps: { compound: [3, 6], isolation: [6, 12] }, rirFloor: { compound: 1, isolation: 1 } },
  athletic: { name: 'Athleticism (experimental)', short: 'Athletic*', experimental: true, blurb: 'Power & speed. Explosive main lifts 3–5 reps far from failure, accessories 8–12, least volume. Experimental: the app can’t measure speed or jump height, so it can’t tell whether power is improving — lift each rep as fast as you can with good form, and pair it with your sport’s own training.', volume: 0.6,
    reps: { compound: [3, 5], isolation: [8, 12] }, rirFixed: { compound: 3 }, rirFloor: { isolation: 2 } },
  // v1.22.0 — Hybrid Athlete: lifting kept for muscle while sport conditioning (aerobic → walk-jog → accelerations → jumps,
  // after clearance) is added. Legs/core ~55 % of the hypertrophy sets, upper body ~80 %; each exercise keeps its own
  // rep range (loads stay heavy, which is what keeps muscle); legs/core stay 3 reps short every hard week, upper body ≥2;
  // feedback can hold or trim sets but never adds them. Doc §1.11.
  hybrid: { name: 'Hybrid Athlete', short: 'Hybrid', blurb: 'Build and keep muscle while you train for a sport — lifting for size plus conditioning for speed, jumping and fitness. Fewer leg sets (≈55%), most upper-body sets (≈80%), legs 3 reps short and upper body 2, sets never rise automatically, and a conditioning block on every workout (impact work only after you confirm clearance).', volume: 0.8, lowerVolume: 0.55,
    rirLeg: 3, rirFloor: { compound: 2, isolation: 2 }, noSetIncrease: true, conditioning: true },
};
export const goalOf = g => (GOALS[g] ? g : 'hypertrophy');
// Legs and core: what Hybrid Athlete treats as "lower body" (they share the load with running and jumping).
export const LEG_CORE = ['Quads', 'Hamstrings', 'Glutes', 'Calves', 'Abs'];
/** The set change feedback asked for, as the meso's goal allows it. Hybrid Athlete: hold or trim, never add. */
export function goalSetDelta(goal, delta) {
  const G = GOALS[goalOf(goal)];
  return G.noSetIncrease && delta > 0 ? { delta: 0, capped: true, why: `${G.name}: sets don’t go up automatically — held` } : { delta, capped: false, why: null };
}

/** Target RIR for one exercise in one week. kind = 'compound' | 'isolation'. Hypertrophy → rirForWeek(). */
// v1.31.0 (owner: #95/#96 must never show conflicting RIR): what a week's overview shows comes from the targets
// SAVED on that week's lifts — the same numbers the workout screen uses — not from today's schedule formula.
// rows: [{ week, target_rir, kind, load_type }] for the meso's live days. The most common main-lift target wins
// (ties: the higher, i.e. more conservative, value); isolation lifts count only when a week has no main lift;
// cardio never counts. A week with no saved target falls back to the schedule.
// v1.31.0: the SAVED target an added lift should take — the most common target of the same kind of lift (main =
// compound, else accessory) in rows (ties: the higher), so a day never shows two targets for one kind. null = none saved.
export function savedRirFor(rows, kind) {
  const k = kind === 'compound' ? 'compound' : 'isolation', n = new Map();
  for (const r of rows || []) if (r.target_rir != null && r.load_type !== 'cardio' && r.kind !== 'cardio' && r.muscle_group !== 'Cardio'
    && (r.kind === 'compound' ? 'compound' : 'isolation') === k) n.set(r.target_rir, (n.get(r.target_rir) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? null;
}
export function weekRirFromTargets(rows, week, weeks, goal) {
  const pick = list => { const n = new Map(); for (const r of list) n.set(r.target_rir, (n.get(r.target_rir) || 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0]; };
  const lift = (rows || []).filter(r => r.week === week && r.target_rir != null && r.load_type !== 'cardio' && r.kind !== 'cardio');
  const main = lift.filter(r => r.kind === 'compound');
  const use = main.length ? main : lift, rir = pick(use);
  const sched = targetRir(week, weeks, goal, 'compound');
  // lo/hi: the saved range of those main lifts. A week whose main lifts differ (Hybrid: legs 3, upper body 2) is shown
  // as that range, so no screen names one number while a workout in that week shows another.
  const vals = use.map(r => Number(r.target_rir)), lo = Math.min(...vals), hi = Math.max(...vals);
  return rir == null ? { ...sched, lo: sched.rir, hi: sched.rir, stored: false } : { rir, lo, hi, deload: sched.deload, stored: true };
}

export function targetRir(week, weeks, goal, kind, muscle = null) {
  const base = rirForWeek(week, weeks), G = GOALS[goalOf(goal)];
  if (base.deload) return G.rirFloor && G.noSetIncrease ? { rir: Math.max(base.rir, 2), deload: true } : base;
  const k = kind === 'compound' ? 'compound' : 'isolation';
  if (G.rirLeg != null && muscle && LEG_CORE.includes(muscle)) return { rir: G.rirLeg, deload: false };
  if (G.rirFixed?.[k] != null) return { rir: G.rirFixed[k], deload: false };
  return { rir: Math.max(base.rir, G.rirFloor?.[k] ?? 0), deload: false };
}

/**
 * v1.16.0 (audit T4): how close to failure the meso goes. "Standard" is the RP-style ramp to 0 reps left in the last
 * hard week — a programming choice, not a research requirement (ACSM 2026: always training to failure adds nothing
 * consistent). The other two keep a floor. Light (deload) weeks are unchanged.
 */
export const EFFORT_MODES = {
  standard: { name: 'Standard', blurb: 'Ramps to 0–1 reps left by the last hard week (RP-style).', floor: { compound: 0, isolation: 0 } },
  main1: { name: 'Main lifts ≥1', blurb: 'Same ramp, but main (compound) lifts stop at least 1 rep short.', floor: { compound: 1, isolation: 0 } },
  conservative: { name: 'Conservative', blurb: 'Main lifts stop ≥2 reps short, everything else ≥1. Good for beginners or lower-fatigue training.', floor: { compound: 2, isolation: 1 } },
};
export const effortOf = m => (EFFORT_MODES[m] ? m : 'standard');
/** v1.19.0 (audit U3): training experience only picks the starting effort style; you can change it any time. */
export const EXPERIENCE = {
  new: { name: 'New to lifting', short: 'New', effort: 'conservative', blurb: 'Under a year of regular lifting. Starts Conservative: every set stops a rep or two short of failure.' },
  some: { name: 'Some experience', short: 'Some', effort: 'main1', blurb: 'A year or more. Main lifts stop at least 1 rep short; other lifts can go closer.' },
  experienced: { name: 'Experienced', short: 'Experienced', effort: 'standard', blurb: 'Years of hard training and good at judging reps left. The full RP-style ramp.' },
};
export const experienceOf = x => (EXPERIENCE[x] ? x : null);
export function effortRir(week, weeks, goal, kind, mode = 'standard', muscle = null) {
  const r = targetRir(week, weeks, goal, kind, muscle);
  if (r.deload) return r;
  const f = EFFORT_MODES[effortOf(mode)].floor[kind === 'compound' ? 'compound' : 'isolation'];
  return { rir: Math.max(f, r.rir), deload: false };
}

/** Rep range for an exercise under a goal. Hypertrophy (and cardio) keep the exercise's own range. */
export function repRange(ex, goal) {
  const G = GOALS[goalOf(goal)];
  if (!G.reps || ex?.load_type === 'cardio') return { rep_min: ex?.rep_min ?? 5, rep_max: ex?.rep_max ?? 30 };
  const [rep_min, rep_max] = G.reps[ex?.kind === 'compound' ? 'compound' : 'isolation'];
  return { rep_min, rep_max };
}

// Doc §4.2 — warm-up guidance (never logged, never counted as hard sets).
// General warm-up first (5 min easy cardio + dynamic moves), then ramp-up sets on the FIRST exercise for a
// muscle that day. Ramp sets are light and short so they prime the pattern without adding fatigue.
// workWeight is in the display unit; returns [{ weight, reps, note }] rounded to real plate/dumbbell jumps.
export function warmupPlan({ ex, workWeight, firstForMuscle = true, unit = 'lb' }) {
  const lt = ex?.load_type;
  if (lt === 'cardio') return [{ weight: null, reps: null, note: 'Start easy for 3–5 min, then build to working pace.' }];
  if (!firstForMuscle) return [{ weight: null, reps: null, note: 'Muscle already warm — optional: 1 light set of 5–6 at about half your working weight.' }];
  if (lt === 'bodyweight' || lt === 'assisted' || !workWeight) {
    return [{ weight: null, reps: 8, note: lt === 'assisted' ? 'Extra assistance, easy' : 'Easy, smooth reps' },
            { weight: null, reps: 4, note: lt === 'assisted' ? 'Close to working assistance' : 'A little harder' }];
  }
  const inc = Math.max(increment(ex, unit), unit === 'kg' ? 2.5 : 5);   // warm-ups: round to easy plate jumps
  const bar = barFloor(ex, unit, workWeight);   // v1.22.4: no Olympic-bar floor when the working weight is under it
  const round = w => Math.max(bar, Math.round(w / inc) * inc);
  const steps = ex?.kind === 'compound' ? [[0.5, 8], [0.7, 4], [0.85, 2]] : [[0.5, 10], [0.75, 4]];
  const out = []; let last = -1;
  for (const [pct, reps] of steps) {
    const w = round(workWeight * pct);
    if (w >= workWeight || w === last) continue;   // never warm up at or above the working weight; no repeats
    out.push({ weight: w, reps, note: `${Math.round(pct * 100)}%` }); last = w;
  }
  return out.length ? out : [{ weight: null, reps: 8, note: 'One easy set of 8 with a light weight' }];
}

// Doc §6.1 — per-lift status. Callers pass WEEKLY bests (weeklyBest) from the last ~6 months; deloads,
// myo-reps and warm-ups are already excluded. sessions: [{ e (e1RM), date }] oldest → newest.
// priorBest: best e1RM from older (but still recent) weeks not in the list.
// Statuses, checked in this order (±1% is treated as "the same", matching §1.7):
//   new         fewer than 2 sessions
//   pr          latest beats every earlier session by >1%
//   regressing  the last 2 weeks are both >3% below the best of the 4 weeks before them
//   stalled     4+ weeks and the best of the last 3 is within ±1% of the best of the 6 weeks before them
//   progressing latest is >1% above the oldest session in the window
//   steady      anything else
export function liftStatus(sessions, priorBest = null, { name = 'this lift', rir = null } = {}) {
  const s = (sessions || []).filter(x => x.e > 0);
  const pct = (a, b) => (a - b) / b * 100;
  if (s.length < 2) return { status: 'new', label: 'New', pct: null, rec: 'Log a couple of sessions and trends show up here.' };
  const last = s[s.length - 1].e;
  const before = Math.max(priorBest || 0, ...s.slice(0, -1).map(x => x.e));
  if (last > before * 1.01) {
    return { status: 'pr', label: 'PR', pct: pct(last, before),
      rec: `New best on ${name} (+${pct(last, before).toFixed(1)}%). Keep the same plan — add a rep or a small jump in weight when you beat the top of the rep range.` };
  }
  if (s.length >= 3) {
    // "Down" = a RECENT drop: last 2 weeks vs the best of the 4 weeks before them (one odd week months ago can't trigger it)
    const a = s[s.length - 1].e, b = s[s.length - 2].e;
    const earlierBest = Math.max(...s.slice(-6, -2).map(x => x.e));
    if (a < earlierBest * 0.97 && b < earlierBest * 0.97) {
      return { status: 'regressing', label: 'Down', pct: pct(a, earlierBest),
        rec: `Down ${Math.abs(pct(a, earlierBest)).toFixed(1)}% for 2 weeks — usually fatigue, not lost strength. Today: keep the weight, aim to match last time's reps${rir != null ? ` at ${rir} RIR` : ''}, and rate recovery honestly so the app can trim sets. If it drops again next week, take an early deload or lighter week.` };
    }
  }
  if (s.length >= 4) {
    // "Stalled" = no new best for 3 weeks vs your recent peak (the 6 weeks before them)
    const recent = Math.max(...s.slice(-3).map(x => x.e));
    const earlier = Math.max(...s.slice(-9, -3).map(x => x.e));
    if (recent <= earlier * 1.01 && recent >= earlier * 0.99) {
      return { status: 'stalled', label: 'Stalled', pct: pct(recent, earlier),
        rec: `No progress for 3 weeks. Today: keep the weight and add 1 rep to your first set only (double progression — reps before load). Still stuck next week? Drop the weight 5–10% and build back up over 2–3 weeks, or swap to a close variation next mesocycle.` };
    }
  }
  const first = s[0].e;
  if (last > first * 1.01) return { status: 'progressing', label: 'Up', pct: pct(last, first), rec: `Up ${pct(last, first).toFixed(1)}% over ${s.length} weeks — keep going.` };
  return { status: 'steady', label: 'Steady', pct: pct(last, first), rec: 'Holding steady — keep chasing an extra rep at the same weight.' };
}

/**
 * Doc §6.1 (v1.4) — lift status judged the way the program is run.
 * In an RP-style meso the target RIR drops each week (3 → 2 → 1 → 0), so adding a rep or a little weight every week
 * IS the plan. A strength estimate that includes RIR stays flat when you do exactly that, so it must not be used to
 * call a lift "stalled". Instead:
 *   - Within the current meso: compare PERFORMANCE (load × reps, no RIR credit) week over week, by meso week.
 *   - Across mesos: compare the same meso week (same target RIR), e.g. Meso B week 4 vs Meso A week 4.
 *   - PR: the RIR-adjusted estimate beats every earlier one by > 1% (a true strength record).
 * entries: [{ meso, mesoName, week, e (RIR-adjusted), raw (no RIR), top: { weight, reps } }] in time order, one per
 * meso week (best by raw), deload weeks already removed.
 */
export function mesoStatus(entries, priorBest = null, { name = 'this lift', rir = null } = {}) {
  const pct = (a, b) => (a - b) / b * 100;
  const es = (entries || []).filter(x => x.raw > 0);
  if (!es.length) return { status: 'new', label: 'New', pct: null, rec: 'Log a couple of weeks and trends show up here.', vs: null };
  const last = es[es.length - 1];
  const cur = es.filter(x => x.meso === last.meso);
  const vs = vsLastMeso(es);
  const before = Math.max(priorBest || 0, ...es.slice(0, -1).map(x => x.e));
  if (before > 0 && last.e > before * 1.01) {
    return { status: 'pr', label: 'PR', pct: pct(last.e, before), vs,
      rec: `New best on ${name} (+${pct(last.e, before).toFixed(1)}% estimated strength). Keep the same plan — add a rep or a small jump in weight as RIR drops.` };
  }
  if (cur.length < 2) return { status: 'new', label: 'New', pct: null, vs, rec: vs ? `First week of this meso. ${vs.text}` : 'First week of this meso — trends show from week 2.' };
  const a = cur[cur.length - 1].raw, b = cur[cur.length - 2].raw;
  if (cur.length >= 3) {
    const best = Math.max(...cur.slice(0, -2).map(x => x.raw));
    if (a < best * 0.97 && b < best * 0.97) {
      return { status: 'regressing', label: 'Down', pct: pct(a, best), vs,
        rec: `Down ${Math.abs(pct(a, best)).toFixed(1)}% from your best week this meso, two weeks running — usually fatigue, not lost strength. Today: keep the weight, aim to match last week's reps${rir != null ? ` at ${rir} RIR` : ''}, and rate recovery honestly so the app can trim sets. If it drops again, take the deload early.` };
    }
    const c = cur[cur.length - 3].raw;
    if (a <= b * 1.01 && b <= c * 1.01) {
      return { status: 'stalled', label: 'Stalled', pct: pct(a, c), vs,
        rec: `No gain for 2 weeks in a row, even as the target got harder. Today: keep the weight and go for +1 rep on your first set. Still flat next week? The deload is the fix — then start the next meso a week or two back ("Run it again").` };
    }
  }
  if (a > b * 1.005) return { status: 'progressing', label: 'On track', pct: pct(a, b), vs, rec: `Beat last week (+${pct(a, b).toFixed(1)}%). Keep going — next week add a rep or a small weight jump.` };
  if (a < b * 0.99) return { status: 'dip', label: 'Dipped', pct: pct(a, b), vs, rec: `Below last week (${pct(a, b).toFixed(1)}%). One week isn't a trend — sleep, food and stress all show up here. Today: last week's weight, aim to match its reps.` };
  return { status: 'steady', label: 'Held', pct: pct(a, b), vs, rec: 'Same as last week — fine for one week. Aim for +1 rep on your first set.' };
}
/**
 * v1.11.2 — Progress list, "This meso" view: change in what you actually lifted (performance, no RIR credit — the same
 * measure as the workout screen and the status badges) from this meso's first week to its latest week.
 * entries: [{ meso, week, raw }] (one per meso week, deloads excluded). Returns null until there are two weeks.
 */
export function mesoChange(entries, mesoId) {
  const cur = (entries || []).filter(x => x.meso === mesoId && x.raw > 0).sort((a, b) => a.week - b.week);
  if (cur.length < 2) return cur.length ? { weeks: 1, fromWeek: cur[0].week, toWeek: cur[0].week, pct: null } : null;
  const a = cur[0], b = cur[cur.length - 1];
  return { weeks: cur.length, fromWeek: a.week, toWeek: b.week, pct: (b.raw - a.raw) / a.raw * 100 };
}
/** v1.11.2 — a lift not trained for 8+ weeks is "not current": no percentages, shown greyed with its last date. */
export const STALE_DAYS = 56;
export const isStale = (lastAt, now = new Date()) => !lastAt || (now - new Date(lastAt)) / 864e5 > STALE_DAYS;
/** Same meso week in the previous meso that has this lift (falls back to its closest week). */
export function vsLastMeso(entries) {
  const es = entries || []; if (!es.length) return null;
  const last = es[es.length - 1];
  const prev = es.filter(x => x.meso !== last.meso); if (!prev.length) return null;
  const pm = prev[prev.length - 1].meso, pw = prev.filter(x => x.meso === pm);
  const m = pw.find(x => x.week === last.week) || pw.reduce((p, q) => Math.abs(q.week - last.week) < Math.abs(p.week - last.week) ? q : p);
  const d = (last.raw - m.raw) / m.raw * 100;
  const t = last.top, u = m.top;
  const how = t && u && Number(t.weight) === Number(u.weight) && t.reps !== u.reps ? `${t.reps > u.reps ? '+' : ''}${t.reps - u.reps} rep${Math.abs(t.reps - u.reps) === 1 ? '' : 's'} at the same weight`
    : `${d >= 0 ? '+' : ''}${d.toFixed(1)}%`;
  return { mesoName: m.mesoName, week: m.week, pct: d, text: `vs ${m.mesoName} week ${m.week}: ${how}.` };
}
/** PRs within one meso: entries of that meso whose RIR-adjusted estimate beats everything before it by > 1%. */
export function prsInMeso(entries, priorBest, meso) {
  let best = priorBest || 0, n = 0, top = null;
  for (const x of entries || []) {
    if (!(x.e > 0)) continue;
    if (x.meso === meso && best > 0 && x.e > best * 1.01) { n++; top = { pct: (x.e - best) / best * 100, week: x.week }; }
    best = Math.max(best, x.e);
  }
  return { count: n, last: top };
}

/**
 * Doc §6.1 — collapse sessions to the best session per calendar week (Mon–Sun). Many programs train a lift on a
 * heavier and a lighter day; comparing those to each other would look like constant ups and downs.
 * If the latest (current) week is still below the week before, it's dropped — an unfinished week can only ever
 * show improvement, never a false "down".
 */
export function weeklyBest(sessions, today = new Date()) {
  const wk = d => { const x = new Date(String(d).slice(0, 10) + 'T12:00:00'); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.toISOString().slice(0, 10); };
  const by = new Map();
  for (const x of sessions || []) { const k = wk(x.date); const cur = by.get(k); if (!cur || x.e > cur.e) by.set(k, { ...x, date: k }); }
  const out = [...by.values()].sort((a, b) => a.date.localeCompare(b.date));
  const thisWeek = wk(today.toISOString?.() ? today.toISOString().slice(0, 10) : today);
  if (out.length >= 2 && out[out.length - 1].date === thisWeek && out[out.length - 1].e < out[out.length - 2].e) out.pop();
  return out;
}

/** PRs set on or after `since` (ISO date): sessions that beat every earlier session (and priorBest) by >1%. */
export function prsSince(sessions, priorBest, since) {
  let best = priorBest || 0, n = 0, top = null;
  for (const x of sessions || []) {
    if (!(x.e > 0)) continue;
    if (best > 0 && x.e > best * 1.01 && (!since || String(x.date) >= since)) { n++; top = { pct: (x.e - best) / best * 100, date: x.date }; }
    best = Math.max(best, x.e);
  }
  return { count: n, last: top };
}

// Units: every weight is STORED in pounds (canonical). These convert at the screen boundary only,
// so switching lb ↔ kg never changes the physical weight on record. 2-decimal rounding matches the
// database (numeric(6,2)) and round-trips exactly: fromUnit(toUnit(x)) === x for any 0.01 kg value.
export const LB_PER_KG = 2.2046226218;
export const toUnit = (lb, unit) => (lb == null || lb === '') ? null
  : unit === 'kg' ? Math.round(Number(lb) / LB_PER_KG * 100) / 100 : Number(lb);
export const fromUnit = (v, unit) => (v == null || v === '') ? null
  : unit === 'kg' ? Math.round(Number(v) * LB_PER_KG * 100) / 100 : Number(v);

// Doc §1.7 — estimated strength from a set.
export function effectiveLoad(weight, loadType, bodyweight) {
  const w = Number(weight) || 0, bw = Number(bodyweight) || 0;
  if (loadType === 'bodyweight') return bw + w;
  if (loadType === 'assisted') return Math.max(0, bw - w);
  return w;
}
export function e1rm(set, ex, bodyweight) {
  if (set?.reps == null) return null;
  const load = effectiveLoad(set.weight, ex?.load_type, bodyweight);
  const reps = Number(set.reps) + (Number(set.rir) || 0);
  if (load <= 0) return reps; // bodyweight without a known bodyweight: compare reps-to-failure
  return load * (1 + reps / 30);
}
export function bestE1rm(sets, ex, bodyweight) {
  const v = (sets || []).map(s => e1rm(s, ex, bodyweight)).filter(x => x != null);
  return v.length ? Math.max(...v) : null;
}
// Doc §1.7 — Up (+1) / Same (0) / Down (−1) at a ±1% band.
export function performanceTrend(cur, prev) {
  if (cur == null || prev == null || prev === 0) return null;
  const r = (cur - prev) / prev;
  return r > 0.01 ? 1 : r < -0.01 ? -1 : 0;
}
// v1.20.4: what changed in plain numbers between two sessions of one lift, set by set in order — for the pill
// that says "On plan" when the strength estimate is flat because you added exactly the planned rep(s) at one less
// rep in the tank. Returns { reps: per-set change if every set changed the same, else null; repsTotal; weight:
// change on set 1 } or null when there's nothing to match.
export function rawChange(curSets, prevSets) {
  const n = Math.min(curSets?.length || 0, prevSets?.length || 0); if (!n) return null;
  const d = Array.from({ length: n }, (_, i) => (Number(curSets[i].reps) || 0) - (Number(prevSets[i].reps) || 0));
  const weight = Math.round(((Number(curSets[0].weight) || 0) - (Number(prevSets[0].weight) || 0)) * 100) / 100;
  return { reps: d.every(x => x === d[0]) ? d[0] : null, repsTotal: d.reduce((a, b) => a + b, 0), weight };
}
// "+1 rep/set", "+2.5 lb", "+2.5 lb, −1 rep/set", "+3 reps"; '' when nothing changed.
export function changeLabel(ch, unit = 'lb') {
  if (!ch) return '';
  const sg = x => (x > 0 ? '+' : '−') + Math.abs(x);
  const parts = [];
  if (ch.weight) parts.push(`${sg(ch.weight)} ${unit}`);
  if (ch.reps != null ? ch.reps : ch.repsTotal) {
    parts.push(ch.reps != null ? `${sg(ch.reps)} rep${Math.abs(ch.reps) === 1 ? '' : 's'}/set` : `${sg(ch.repsTotal)} rep${Math.abs(ch.repsTotal) === 1 ? '' : 's'}`);
  }
  return parts.join(', ');
}
export function combineTrends(trends) {
  const t = trends.filter(x => x != null);
  if (!t.length) return null;
  // v1.18.0 (audit T1/T3): one lift up and another down is contradictory evidence, not a plateau — no rating.
  if (t.includes(1) && t.includes(-1)) return null;
  // PRG-01: an on-plan lift (2) adds no evidence either way — it counts as 0 in the sum; only when every lift was on
  // plan is the muscle on plan. (One lift on plan and another flat is flat: that lift made no progress.)
  const s = t.reduce((a, b) => a + (b === 2 ? 0 : b), 0);
  return s > 0 ? 1 : s < 0 ? -1 : t.every(x => x === 2) ? 2 : 0;
}

/**
 * v1.18.0 (audit T3): estimated strength only compares like with like. Returns null ("insufficient comparison")
 * unless both sessions have a completed set and their best sets are within 5 reps of each other (estimates drift
 * apart across very different rep ranges — e.g. a 4-rep top set vs a 15-rep one).
 * sets: [{ weight, reps, rir }] already with RIR filled in.
 */
export const COMPARE_MAX_REP_GAP = 5;
export function comparableTrend(curSets, prevSets, ex, bodyweight) {
  const best = ss => { let b = null, v = -Infinity; for (const x of ss || []) { const e = e1rm(x, ex, bodyweight); if (e != null && e > v) { v = e; b = x; } } return b ? { set: b, e: v } : null; };
  const c = best(curSets), p = best(prevSets);
  if (!c || !p) return null;
  if (Math.abs(Number(c.set.reps) - Number(p.set.reps)) > COMPARE_MAX_REP_GAP) return null;
  if (ex?.load_type === 'bodyweight' && !(bodyweight > 0) && Number(c.set.weight || 0) !== Number(p.set.weight || 0)) return null;
  return performanceTrend(c.e, p.e);
}

/**
 * PRG-01 (owner decision 2026-12-30): what one lift's session showed, judged against what was PRESCRIBED today — not
 * only against last week with RIR credit (that scored doing exactly the plan on an RIR-drop week as "flat", a false
 * stall that added sets). Outcomes:
 *   'improving' — beat the prescription by about a rep or more (mean ≥ +2 % estimated strength over the planned sets);
 *   'on_plan'   — did what was prescribed (within 1 %), and the prescription asked for progress (more reps or weight,
 *                 or the effort step of a lower target RIR) or was a protective hold. Not evidence of extra capacity,
 *                 not a plateau either;
 *   'flat'      — matched last time when no progress was asked (e.g. the extra rep wasn't offered): no progress;
 *   'short'     — fell short of a prescribed progression without dropping below last time: a missed opportunity;
 *   'down'      — fell short AND the comparable strength estimate dropped (> 1 %) against last time.
 * Saved per muscle as performance: improving → 1 (a stall run ends), on_plan → 2 (neutral: it neither counts toward
 * nor ends a stall run — the plan only asked for effort, so it says nothing about a plateau), flat and short → 0
 * (count toward a stall), down → −1. No comparison (new lift, rep gap > 5, mixed signals) → null. (A database without
 * the 2 yet stores it as 1 — net.js — which ends the run instead: more conservative, never more sets.)
 * cur / prev: completed sets [{ weight, reps, rir }] with RIR filled in; plan: today's suggestion per set index
 * [{ weight, reps } | null]; hold: today's suggestion was a protective hold.
 */
export const OUTCOME_PERFORMANCE = { improving: 1, on_plan: 2, flat: 0, short: 0, down: -1 };
export function sessionOutcome({ cur, prev, plan, ex, bodyweight, targetRir, prevTargetRir, hold = false }) {
  const trend = comparableTrend(cur, prev, ex, bodyweight);
  if (trend == null) return { outcome: null, performance: null };
  const rir = targetRir != null ? Number(targetRir) : null;
  const pairs = (cur || []).map((c, i) => [c, plan?.[i]]).filter(([c, p]) => c && c.reps != null && p && p.reps != null && p.weight !== undefined);
  if (!pairs.length || rir == null) {   // nothing prescribed to compare with: last week's comparison, as before
    const o = trend > 0 ? 'improving' : trend < 0 ? 'down' : 'flat';
    return { outcome: o, performance: OUTCOME_PERFORMANCE[o] };
  }
  const e = s => e1rm({ weight: s.weight, reps: s.reps, rir }, ex, bodyweight);
  const ratios = pairs.map(([c, p]) => { const a = e(c), b = e(p); return a != null && b ? a / b : null; }).filter(x => x != null);
  if (!ratios.length) return { outcome: null, performance: null };
  const ratio = ratios.reduce((a, b) => a + b, 0) / ratios.length;
  const raw = s => e1rm({ weight: s.weight, reps: s.reps, rir: 0 }, ex, bodyweight);
  const bestRaw = ss => Math.max(...ss.filter(x => x && x.reps != null).map(raw).filter(x => x != null));
  const asked = (prevTargetRir != null && rir < Number(prevTargetRir)) || bestRaw(pairs.map(x => x[1])) > bestRaw(prev || []) * 1.001;
  let o;
  if (ratio >= 1.02) o = 'improving';
  else if (ratio >= 0.99) o = asked || hold ? 'on_plan' : 'flat';
  else o = trend === -1 ? 'down' : 'short';
  return { outcome: o, performance: OUTCOME_PERFORMANCE[o], ratio: Math.round(ratio * 1000) / 1000 };
}

/**
 * v1.18.0 (audit T1): the unit of progression is the MUSCLE, across all its sessions in the order you did them —
 * not "the same day of the week". Counts the run of most recent comparable sessions where performance was flat or
 * down. A session with no comparison (new or swapped exercise, mixed signals, incomparable reps) ends the run, and
 * so does any improvement on any day. Light (deload) weeks are skipped.
 * sessions: [{ at (ISO completed time), performance (1/0/−1/null), deload }]; the current session must be included.
 */
export function stallRun(sessions) {
  const s = [...sessions].filter(x => x.at && !x.deload).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  let n = 0;
  for (let i = s.length - 1; i >= 0; i--) { const f = s[i].performance; if (f == null || f > 0) break; n++; }
  return n;
}
/**
 * PRG-06 (owner decision 2026-12-30): a plateau needs evidence from SEPARATE training weeks. The same run as stallRun
 * (most recent sessions of the muscle, any day, flat/short; an improvement, a drop or a missing comparison ends it, an
 * on-plan session (2) is passed over; light weeks skipped), but it returns how many different meso weeks that run covers. Two flat
 * sessions in one week (Monday and Thursday) are one week of evidence, not two.
 * sessions: [{ at, performance, deload, week }]. A session without a week counts as its own week (older callers).
 */
export function stallWeeks(sessions) { return stallEvidence(sessions).weeks; }
/**
 * Owner decision 2026-12-30 (follow-up to PRG-04/06): a DECLINE is not a plateau. A week whose performance fell (−1)
 * is evidence of fatigue, technique change or an unrealistic target as much as of too little volume, so it never
 * counts toward the plateau run that adds sets: it ends the run, like an improvement does. A plateau is weeks of
 * flat / short (0) performance. After a drop, sets can be added again only once performance has held level for two
 * separate weeks. Returns { weeks, endedBy: 'decline' | 'improved' | 'no_comparison' | null }.
 */
export function stallEvidence(sessions) {
  const s = [...sessions].filter(x => x.at && !x.deload).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const weeks = new Set(); let endedBy = null;
  for (let i = s.length - 1; i >= 0; i--) {
    const f = s[i].performance;
    if (f === 2) continue;   // on plan: no evidence either way — the run passes through it (PRG-01)
    if (f == null) { endedBy = 'no_comparison'; break; }
    if (f > 0) { endedBy = 'improved'; break; }
    if (f < 0) { endedBy = 'decline'; break; }   // a drop is not a plateau
    weeks.add(s[i].week != null ? `w${s[i].week}` : `s${i}`);
  }
  return { weeks: weeks.size, endedBy };
}

// Doc §4 — load increments.
/**
 * Doc §4.6 — smallest weight jump per equipment. Defaults are the small end (2.5 lb / 1.25 kg; dumbbells come in
 * 5 lb / 2 kg pairs). Users can change these in Settings to match their gym (setIncrements).
 */
const INC_DEFAULT = { lb: { Dumbbell: 5, other: 2.5 }, kg: { Dumbbell: 2, other: 1.25 } };
let INC = JSON.parse(JSON.stringify(INC_DEFAULT));
export function setIncrements(custom) {
  INC = JSON.parse(JSON.stringify(INC_DEFAULT));
  for (const u of ['lb', 'kg']) for (const [k, v] of Object.entries(custom?.[u] || {})) if (Number(v) > 0) INC[u][k] = Number(v);
  // v1.30.0 (owner decision 2026-12-21): the smallest jump in pounds is 2.5 lb (the 1 lb option is gone). A saved
  // 1 lb (or any jump under 2.5 lb) is read as 2.5 lb; the saved setting itself and training history are untouched.
  for (const [k, v] of Object.entries(INC.lb)) if (v < LB_GRID) INC.lb[k] = LB_GRID;
}
export const incrementDefaults = () => JSON.parse(JSON.stringify(INC_DEFAULT));
export function increment(ex, unit) {
  const t = INC[unit === 'kg' ? 'kg' : 'lb'];
  return t[ex?.equipment] ?? t.other;
}
/**
 * Doc §4.6 — how much weight to add in one progression step. From one lifter's logged history (2,376 week-to-week
 * changes, 2023–2026): when the weight went up by ≤ 4% he kept his reps 94–97% of the time; above 4% he kept
 * them only 27–39% of the time. So a step is about 2.5% of the load, rounded DOWN to the gym's increment, at least
 * one increment, and never more than the lifter's own usual jump for that lift.
 * v1.23.1 (audit 2026-12-19 LOG-01, owner choice): no flat 5 lb limit any more — the step scales with the load (300 lb
 * leg press → +7.5 lb, 185 lb bench → +2.5 lb). Automatic raises stay ≤ 5% a week (safeMax); a lift whose next
 * available weight is more than 5% heavier (40 → 45 lb curl, 15 → 20 lb raise) progresses by reps instead.
 */
export const STEP_PCT = 0.025, AUTO_MAX_PCT = 0.05;
export function loadStep(weight, ex, unit, observed = null) {
  const inc = increment(ex, unit), w = Number(weight) || 0;
  let step = Math.max(inc, Math.floor(w * STEP_PCT / inc + 1e-9) * inc);
  if (observed > 0) step = Math.max(inc, Math.min(step, Math.floor(observed / inc) * inc || inc));
  return step;
}

/**
 * Doc §4 — suggestion for this week's set from last week's matching set.
 * prev: { weight, reps, rir }, prevTargetRir used when RIR wasn't logged.
 * Returns { weight, reps } or null when there's no history.
 */
/**
 * Doc §4.0 — how a lift progresses week to week. RP-style programs move some lifts by adding WEIGHT at the same reps
 * (machines, cables, sleds: pec dec 175×8 → 180×8 → 185×8) and others by adding REPS at the same weight (dumbbells,
 * barbells: row 70×9 → 70×10 → 70×11). Learned from this lift's own last week-to-week change in the meso; with no
 * history yet, machines and cables default to weight, everything else to reps.
 * trail: [{ weight, reps }] top sets by meso week, oldest first. Returns { mode: 'load'|'reps', step }.
 */
export function progressionMode(trail, ex, unit) {
  // Doc §4.0 (v1.9) — decided from several signals, not one past change:
  //  1. how this lift has moved across the meso so far (majority of week-to-week changes; latest breaks a tie),
  //  2. room in the rep range: at the top → add weight; well below the top → reps are fine,
  //  3. light loads: if one weight step is more than ~5% of the load (e.g. 5 lb on a 40 lb dumbbell), add reps.
  const inc = increment(ex, unit);
  const t = (trail || []).filter(x => x && x.weight != null && x.reps != null);
  let load = 0, reps = 0, latest = null, steps = [];
  for (let i = 1; i < t.length; i++) {
    const dw = Number(t[i].weight) - Number(t[i - 1].weight), dr = Number(t[i].reps) - Number(t[i - 1].reps);
    if (dw > 0) { load++; latest = 'load'; steps.push(dw); } else if (dw === 0 && dr > 0) { reps++; latest = 'reps'; }
  }
  const last = t[t.length - 1], w = last ? Number(last.weight) : 0, r = last ? Number(last.reps) : null;
  const max = ex?.rep_max ?? 30;
  const observed = steps.length ? steps.sort((a, b) => a - b)[Math.floor((steps.length - 1) / 2)] : null;   // median jump
  const step = loadStep(w, ex, unit, observed);
  let mode = load > reps ? 'load' : reps > load ? 'reps' : latest;
  if (!mode) mode = ex?.load_type === 'weighted' && (['Machine', 'Cable'].includes(ex?.equipment) || /sled/i.test(ex?.name || '')) ? 'load' : 'reps';
  if (r != null && r >= max) mode = 'load';                                        // no more room for reps
  if (mode === 'load' && w > 0 && inc / w > 0.05 && r != null && r < max - 1) mode = 'reps';   // jump too big for the load
  return { mode, step };
}
/**
 * Doc §4.3 — how fast to progress this week, from last session's feedback for that muscle (autoregulation: the
 * effort you reported adjusts the next load, as in RPE/RIR and APRE methods). Workload drives it; pump does not
 * change the load (pump isn't a reliable hypertrophy signal) — pump and soreness adjust SETS instead (§5).
 *   joint pain ≥ 2 or workload "Too much"   → hold   (same weight & reps)
 *   workload "Pushed my limit"              → slow   (smaller jump)
 *   workload "Easy" + never got sore + no joint pain → fast (one extra step)
 *   otherwise / no feedback                 → normal
 */
export function progressionSpeed(fb) {
  if (!fb) return { speed: 'normal', why: null };
  if ((fb.joint_pain ?? 0) >= 2) return { speed: 'hold', why: 'joint pain last time' };
  if (fb.workload === 3) return { speed: 'hold', why: 'you rated last time "Too much"' };
  // v1.31.0 (owner policy 2026-12-21): the recovery signals that used to hold next week's RIR now hold the weight and
  // reps instead, while the prescribed RIR follows the schedule.
  if (fb.soreness === 3) return { speed: 'hold', why: 'you were still beat up from last time' };
  if (fb.performance === -1 && fb.soreness != null && fb.soreness >= 2) return { speed: 'hold', why: 'performance dropped and recovery was poor' };
  // PRG-05 (owner decision 2026-12-30): a measured drop with the recovery question unanswered is not cleared for a
  // normal step either — the smaller one ("reps before weight"); the prescribed RIR is unchanged.
  if (fb.performance === -1 && fb.soreness == null) return { speed: 'slow', why: 'performance dropped and recovery wasn’t recorded' };
  if (fb.workload === 2) return { speed: 'slow', why: 'you pushed your limit last time' };
  // Faster (a bigger-than-normal weight jump) only when the workload was too easy AND the muscle never got sore
  // and no joint pain at all — otherwise one normal step (v1.9.1, the owner's rule).
  // v1.23.1 (audit LOG-03 spirit): "no joint pain" must be an answer, not a missing one.
  if (fb.workload === 0 && fb.joint_pain === 0 && fb.soreness === 0) return { speed: 'fast', why: 'last time felt easy and you never got sore' };
  return { speed: 'normal', why: null };
}
/**
 * Doc §4.5 — injury guardrails, applied to every suggestion after the progression rules:
 *  - Weekly load cap: at most +5% over last week's weight for that set (ACSM allows 2–10%; one lifter's own history
 *    shows reps hold at ≤4% jumps and fall apart above it), or one load step when a single step is bigger (light lifts).
 *  - Meso ceiling: at most +20% over the lift's week-1 weight in this meso; past that, reps go up instead.
 *  - "Faster" is switched off at 0 RIR (failure weeks), on spinal-loading (axial) lifts, and with any joint pain.
 *  - Reps never jump more than +2 in a week.
 */
const SPEED_ORDER = { hold: 0, slow: 1, normal: 2, fast: 3 };
/**
 * Progression speed for ONE lift from its own rating (exercise_feedback: workload, joint_pain) and the muscle's
 * rating (muscle_feedback) — v1.10. Without an exercise rating (older data) it is the muscle rating alone.
 *  - The exercise rating decides that lift: joint pain 2+ or "Too much" → hold; "Pushed my limit" → slower.
 *  - The muscle rating caps it: muscle "Too much" holds every lift for that muscle; muscle "Pushed" → slower.
 *    Muscle joint pain 2+ while THIS exercise was pain-free → slower (not hold): the pain belonged to another lift.
 *  - Faster only when BOTH felt easy, the muscle never got sore, and no joint pain anywhere.
 */
/**
 * v1.32.0 (owner decision 2026-12-21, "Pushed my limit" correction): `addRep` says whether this lift may try ONE more rep
 * at the same weight when this week's target RIR is the same as last time's (see suggestSetCore). Only on an answered
 * rating that supports it — "Easy", "Pretty good" or "Pushed my limit" on the lift (or the muscle when the lift has no
 * rating), an answered "no joint pain", no muscle joint pain, performance not down, the muscle not still beat up — and
 * only when the speed is normal or slower (a hold never adds; "faster" already has its own extra rep).
 */
export function liftSpeed(exFb, muscleFb) {
  const s = liftSpeedCore(exFb, muscleFb);
  // WL-003: 'fast' also carries addRep, because a faster step without logged evidence becomes a normal one — and an
  // "Easy" lift must never get less than a "Pretty good" one (the extra rep at the same RIR).
  if (s.speed !== 'normal' && s.speed !== 'slow' && s.speed !== 'fast') return s;
  const src = exFb && exFb.workload != null ? exFb : muscleFb;
  // PRG-05 (owner decision 2026-12-30): missing feedback is never evidence FOR the optional extra rep. It needs the
  // muscle's rating to exist with the recovery question answered and an answered "no joint pain" (before, a missing
  // muscle row or an unanswered recovery counted as fine). Protective answers still hold or slow the lift as before.
  const recorded = !!muscleFb && muscleFb.soreness != null && muscleFb.joint_pain != null;
  const addRep = !!src && [0, 1, 2].includes(src.workload) && src.joint_pain === 0 && recorded && muscleFb.joint_pain === 0
    && muscleFb.performance !== -1 && muscleFb.soreness !== 3;
  const noAddWhy = addRep ? null : muscleFb?.performance === -1 ? 'performance dropped last time'
    : (src?.joint_pain ?? 0) >= 1 || (muscleFb?.joint_pain ?? 0) >= 1 ? 'some joint discomfort last time'
    : src && !recorded ? 'recovery wasn’t recorded last time' : null;
  return { ...s, addRep, noAddWhy };
}
function liftSpeedCore(exFb, muscleFb) {
  const m = progressionSpeed(muscleFb);
  // v1.23.1 (audit 2026-12-19 LOG-02): pain comes first — an exercise's joint pain holds it even when its workload
  // answer is missing (before, a missing workload returned the muscle's speed and the pain was never read).
  if ((exFb?.joint_pain ?? 0) >= 2) return { speed: 'hold', why: 'joint pain on this exercise last time — ⇄ swaps it if it keeps hurting' };
  if (!exFb || exFb.workload == null) return m;
  const ej = exFb.joint_pain;
  let e;
  if (ej >= 2) e = { speed: 'hold', why: 'joint pain on this exercise last time — ⇄ swaps it if it keeps hurting' };
  else if (exFb.workload === 3) e = { speed: 'hold', why: 'you rated this exercise "Too much" last time' };
  else if (exFb.workload === 2) e = { speed: 'slow', why: 'you pushed your limit on this exercise last time' };
  else if (exFb.workload === 0 && ej === 0) e = { speed: 'fast', why: null };   // ej must be an answered 0
  else e = { speed: 'normal', why: null };
  let cap = m;
  if (m.speed === 'hold' && (muscleFb?.joint_pain ?? 0) >= 2 && muscleFb?.workload !== 3 && ej === 0)
    cap = { speed: 'slow', why: 'joint pain in this muscle last time (not on this exercise)' };
  if (e.speed === 'fast') return cap.speed === 'fast' ? { speed: 'fast', why: 'this exercise and the muscle felt easy and you never got sore' } : cap;
  if (cap.speed === 'fast') return e;   // muscle easy but this exercise wasn't → this exercise's own speed
  return SPEED_ORDER[cap.speed] < SPEED_ORDER[e.speed] ? cap : e;
}
export const GUARD = { weeklyPct: AUTO_MAX_PCT, mesoPct: 0.20, maxRepJump: 2 };
/** WL-002 (owner decisions 2027-01-02, D2): no automatic recommendation raises a weight by more than 5 lb, in pounds
 *  or kilograms. In kg that is the strict equivalent, 5 × 0.45359237 = 2.26796 kg — so +2.5 kg (5.51 lb) is never
 *  automatic. The raise is rounded DOWN to whole equipment increments: 1.25 kg plates → +1.25 kg, 2 kg dumbbells →
 *  +2 kg; an increment bigger than the ceiling (a 2.5 kg or 10 lb custom step) gives no automatic raise — reps
 *  progress instead. Weights you type yourself are never capped. For a dumbbell lift the number is per dumbbell (D1). */
export const AUTO_MAX_ABS = { lb: 5, kg: 5 * 0.45359237 };
export const absMaxRaise = (ex, unit) => {
  const inc = increment(ex, unit);
  return Math.floor(AUTO_MAX_ABS[unit === 'kg' ? 'kg' : 'lb'] / inc + 1e-9) * inc;
};
/** Biggest automatic weekly raise from w0: one ~2.5 % step (two on a cleared "faster" week, see fastEvidence), never
 *  more than +5 % (v1.23.1) and never more than +5 lb / 2.268 kg (WL-002). When even one available increment is over
 *  those limits, there is no automatic raise (w0): add reps. */
export function safeMax(w0, ex, unit, fast = false) {
  const inc = increment(ex, unit), w = Number(w0) || 0;
  const pctCap = Math.floor(w * (1 + GUARD.weeklyPct) / inc + 1e-9) * inc;
  const out = Math.min(pctCap, w + absMaxRaise(ex, unit), w + (fast ? 2 : 1) * loadStep(w, ex, unit));
  return out > w ? Math.round(out * 100) / 100 : w;
}
/** Which limit stops an automatic raise from w0 ('abs' = the 5 lb ceiling, 'pct' = the 5 % weekly limit), for notes. */
export function raiseLimit(w0, ex, unit) {
  const inc = increment(ex, unit), w = Number(w0) || 0;
  return absMaxRaise(ex, unit) < inc - 1e-9 || w + absMaxRaise(ex, unit) <= Math.floor(w * (1 + GUARD.weeklyPct) / inc + 1e-9) * inc ? 'abs' : 'pct';
}
/**
 * WL-003 (owner decisions 2027-01-02, D3 and D4): the accelerated ("faster") step — the bigger of the two automatic
 * raises — needs evidence from logged sets, not a rating alone. Returns true only when BOTH hold:
 *  - the goal allows it: never on Athleticism compound lifts or Hybrid leg and core lifts (D4);
 *  - the two latest comparable entries of this lift's trail (first completed working set per week, same slot, not a
 *    light week, prescribed RIR within 1 of each other — the same rules as declining) show real improvement: more
 *    reps at the same weight (within half an increment), or a heavier weight with at least as many reps — beyond what
 *    the planned change in prescribed RIR alone would give (the reps must rise by MORE than the RIR came down);
 *    the latest reps are at least the rep minimum; and, when a third comparable entry exists, the step before it was
 *    not a drop (improvement over several sessions, not one good day).
 * Prescribed RIR is the plan, not proof of effort: it only decides which sets are comparable. The ratings that allow
 * "faster" (Easy, not sore, no joint pain) are still required; this is an extra condition, never a replacement.
 * trail: oldest → newest. ctx: { inc, goal, kind, muscle }.
 */
export function fastEvidence(trail, ex, ctx = {}) {
  const goal = ctx.goal, kind = ctx.kind ?? ex?.kind, muscle = ctx.muscle ?? ex?.muscle_group;
  if (goal === 'athletic' && kind === 'compound') return false;
  if (goal === 'hybrid' && LEG_CORE.includes(muscle)) return false;
  const okE = x => x && x.reps != null && x.weight != null && x.completed !== false && !x.deload && x.same !== false && (x.targetRir ?? x.rir) != null;
  const t = (trail || []).filter(okE), inc = ctx.inc ?? increment(ex, ctx.unit);
  if (t.length < 2) return false;
  const up = (a, b) => {
    const ta = Number(a.targetRir ?? a.rir), tb = Number(b.targetRir ?? b.rir);
    if (Math.abs(ta - tb) > 1) return null;                          // not comparable
    const planned = Math.max(0, ta - tb), wa = Number(a.weight), wb = Number(b.weight), ra = Number(a.reps), rb = Number(b.reps);
    if (Math.abs(wb - wa) <= inc / 2) return rb - ra > planned ? 'up' : rb < ra ? 'down' : 'flat';
    if (wb > wa) return rb >= ra + planned ? 'up' : rb < ra - 2 ? 'down' : 'flat';
    return rb > ra + planned ? 'flat' : 'down';                       // lighter: never evidence for a bigger step
  };
  const a = t[t.length - 2], b = t[t.length - 1];
  if (up(a, b) !== 'up' || Number(b.reps) < (ex?.rep_min ?? 0)) return false;
  if (t.length >= 3 && up(t[t.length - 3], a) === 'down') return false;
  return true;
}
/** True when one available weight step is more than the automatic limit (e.g. 40 → 45 lb dumbbells = +12.5 %). */
export const loadJumpTooBig = (w0, ex, unit) => Number(w0) > 0 && increment(ex, unit) / Number(w0) > GUARD.weeklyPct;
/**
 * v1.30.0 (owner decision 2026-12-21): every recommended weight in pounds is a multiple of 2.5 lb. This is a
 * weight-selection rule, not a progression rule: the engine decides as before (more, the same or less, from RIR,
 * reps, recovery and the caps), and only its final number is placed on the 2.5 lb grid, keeping that decision:
 *   - more:     the nearest 2.5 lb (halfway rounds up); never past +5 % over last time, nor this meso's +20 % ceiling.
 *               If no 2.5 lb step fits under those limits, the weight is held instead (no forced increase): the
 *               same weight as last time, exactly.
 *   - the same: exactly the weight you did last time, on the grid or not (121 → 121, 12 → 12, 120 → 120). A hold
 *               stays a true hold: rounding never makes it heavier or lighter (owner decision 2026-12-21, #92 review).
 *   - less:     the nearest 2.5 lb that is still lighter than last time.
 * Loads under 2.5 lb are left as they are (no grid weight to go to).
 * Always computed from what you actually logged, so nothing accumulates week to week. Logged weights are never
 * changed, and you can still type any weight. Kilograms keep their own increments (no 2.5 kg steps).
 */
export const LB_GRID = 2.5;
export const lbNearest = w => Math.round(Number(w) / LB_GRID + 1e-9) * LB_GRID;   // 121.25 → 122.5
export const lbDown = w => Math.floor(Number(w) / LB_GRID + 1e-9) * LB_GRID;
export const lbUp = w => Math.ceil(Number(w) / LB_GRID - 1e-9) * LB_GRID;
const onLbGrid = unit => unit !== 'kg';
/** The engine's weight `raw` for a set last done at `w0`, on the 2.5 lb grid. Returns { weight, held }: held = the
 *  engine raised the weight but no 2.5 lb step fits under the limits, so it stays (see above). capPct: the engine's
 *  weekly limit (weighted lifts); null where the engine has none (added load on bodyweight lifts). */
export function lbRecommended(raw, w0, { mesoStart = null, capPct = GUARD.weeklyPct, absMax = AUTO_MAX_ABS.lb } = {}) {
  const r = Number(raw), w = Number(w0), some = x => (x > 0 ? x : LB_GRID);
  // loads under one 2.5 lb step (a 1 lb plate on a belt) have no grid weight to go to: left as they are
  if (!(r >= LB_GRID) || (w > 0 && w < LB_GRID)) return { weight: raw, held: false };
  if (!(w > 0)) return { weight: some(lbNearest(r)), held: false };
  const hold = () => w;   // a hold is exactly last time's weight, on the grid or not (owner decision, #92 review)
  if (r > w + 1e-9) {
    let out = lbNearest(r);
    if (out <= w + 1e-9) out = lbDown(w) + LB_GRID;                      // still an increase: the next 2.5 lb up
    if (capPct != null && out > w * (1 + capPct) + 1e-9) out = lbDown(w * (1 + capPct));
    if (absMax != null && out > w + absMax + 1e-9) out = lbDown(w + absMax);   // WL-002: rounding never passes +5 lb
    if (Number(mesoStart) > 0 && out > Number(mesoStart) * (1 + GUARD.mesoPct) + 1e-9) out = lbDown(Number(mesoStart) * (1 + GUARD.mesoPct));
    return out > w + 1e-9 ? { weight: out, held: false } : { weight: hold(), held: true };
  }
  if (r < w - 1e-9) {
    let out = lbNearest(r);
    if (out >= w - 1e-9) out = lbUp(w) - LB_GRID;                        // still a decrease: the next 2.5 lb down
    return { weight: some(out), held: false };
  }
  return { weight: hold(), held: false };
}
/**
 * v1.23.1 (review R75-05, LOG-01): the suggested reps are always inside the prescribed range, on every path (deload
 * keeps its own plan). Only the SUGGESTION is clamped — logged reps are stored as typed, whatever the number.
 * Exception: a hold (joint pain, "Too much" → speed 'hold' / jointHold) or poor recovery (poorRecovery: the muscle's
 * recovery answer was 3) never raises reps that were under the range just to reach the minimum.
 * When the weekly cap stops the weight short of where last time's effort would land in range (300 × 20 → 307.5), the
 * reps go to the top of the range and the note says what weight would match by hand.
 */
export function suggestSet(args) {
  // WL-003 (D3/D4): a "faster" rating without logged evidence (fastOk), or on a 0-RIR week or a spinal-loading lift, is
  // a normal week everywhere below — including the "never easier than Pushed my limit" match — so "Easy" never gets a
  // smaller step than "Pretty good".
  const sp = args.speed;
  if (sp?.speed === 'fast' && (args.fastOk !== true || !(Number(args.targetRir) > 0) || (args.ex?.tags || []).includes('axial')))
    args = { ...args, speed: { ...sp, speed: 'normal', why: null } };
  const r = notEasierThanPushed(args, suggestSetGrid(args));
  // WL-029: a note's "N reps at the heavier weight" always names the reps suggested (the range clamp can lower them
  // after the note was written: "6 reps at the heavier weight" above 62.5 × 5 in a 3–5 range)
  if (r?.note && r.reps != null) return { ...r, note: r.note.replace(/\d+ reps at the heavier weight/, `${r.reps} reps at the heavier weight`) };
  return r;
}
/**
 * PRG-03 + #99 (owner decision 2026-12-30, Option B): "Pretty good" is never a less demanding set than "Pushed my
 * limit" would be with the same inputs — compared by estimated effort at today's target RIR (load × (1 + (reps + RIR) /
 * 30)), not by raw weight or reps. Pretty good takes the effort step as weight (load-progressed lifts) and Pushed as
 * reps at the same weight; when the weight step is capped or rounded down (2.5 %/step, 5 %/week, the 2.5 lb grid), the
 * weight alone can fall short of the step (185 × 10 @ 2 → 187.5 × 10 @ 1 is easier than 185 × 11 @ 1). Then the reps
 * at Pretty good's weight rise until the effort matches (187.5 × 11), within the rep range and the +2-rep cap; if they
 * can't, Pushed's set is used. A shortfall under a quarter of a rep is rounding noise and changes nothing. Every cap still applies; holds, the light week, week 1, the decline guard and other
 * ratings are untouched; the prescribed RIR is unchanged.
 */
function notEasierThanPushed(args, r) {
  const sp = args.speed?.speed || 'normal';
  if (!r || sp !== 'normal' || r.guard || args.deload || args.firstWeek || args.jointHold || !args.prev || args.prev.reps == null
    || r.weight == null || r.reps == null || args.targetRir == null || !(Number(args.targetRir) >= 0)) return r;
  const p = suggestSetGrid({ ...args, speed: { ...(args.speed || {}), speed: 'slow', why: '' } });
  if (!p || p.weight == null || p.reps == null) return r;
  const ex = args.ex, rir = Number(args.targetRir), e = s => e1rm({ weight: Number(s.weight), reps: Number(s.reps), rir }, ex, args.bodyweight);
  const eg = e(r), ep = e(p);
  if (!(eg > 0) || !(ep > 0) || eg >= ep - 1e-9) return r;
  const max = ex?.rep_max ?? 30, w0 = args.prev.weight != null ? Number(args.prev.weight) : null, pr = Number(args.prev.reps);
  const load = effectiveLoad(Number(r.weight), ex?.load_type, args.bodyweight);
  // the reps at Pretty good's weight that match Pushed's effort; a shortfall under a quarter of a rep is rounding noise
  // (whole reps and weight steps), not an easier set — e.g. a 27-rep sled at 320 vs 315 × 28 is 0.1 rep apart
  const raw = load > 0 ? 30 * (ep / load - 1) - rir : null;
  if (raw != null && raw <= Number(r.reps) + 0.25) return r;
  const need = raw != null ? Math.ceil(raw - 1e-9) : null;
  const cap = Math.min(max, w0 != null && Number(r.weight) >= w0 ? pr + GUARD.maxRepJump : max);
  const u = args.unit || 'lb';
  if (need != null && need > Number(r.reps) && need <= cap) {
    const add = w0 != null ? Math.round((Number(r.weight) - w0) * 100) / 100 : 0;
    return { ...r, reps: need, note: add > 0 && ex?.load_type !== 'assisted' ? `+${add} ${u}, ${need} reps — the weight step was capped, so reps cover the rest of this week's effort step`
      : `Same weight, ${need} reps — this week's effort step` };
  }
  return { ...p, note: `Same weight, ${p.reps} reps — this week's effort step as reps (the weight step available here is too small)` };
}
/** The suggestion on the 2.5 lb grid, before the PRG-03 effort match (tests compare the layers). */
export function suggestSetGrid(args) {
  const r = suggestSetEngine(args);
  // v1.30.0: the engine's final weight on the 2.5 lb grid (pounds only; weighted and bodyweight-plus-load lifts;
  // assisted lifts keep their machine's assistance steps). See lbRecommended.
  const lt = args.ex?.load_type;
  if (!r || r.weight == null || !onLbGrid(args.unit) || (lt !== 'weighted' && lt !== 'bodyweight') || !(Number(r.weight) > 0)) return r;
  const raw = Number(r.weight), w0 = args.prev?.weight != null ? Number(args.prev.weight) : null;
  if (args.deload) {   // the light week: never heavier than its plan
    const d = x => (x > 0 ? Math.max(LB_GRID, lbDown(x)) : x), out = { ...r, weight: d(raw) };
    if (r.high != null) out.high = d(r.high);
    if (r.low != null) { out.low = d(r.low); if (out.high != null && out.low >= out.high && out.high - LB_GRID > 0) out.low = out.high - LB_GRID; }
    return out;
  }
  const { weight, held } = lbRecommended(raw, w0, lt === 'weighted' ? { mesoStart: args.mesoStart } : { capPct: null });
  if (weight === raw) return r;
  const out = { ...r, weight }, u = 'lb', r2 = x => Math.round(x * 100) / 100;
  if (held) {
    const max = args.ex?.rep_max ?? 30, pr = Number(args.prev?.reps ?? r.reps);
    out.reps = Math.min(max, Math.max(pr, r.reps ?? pr));
    out.note = `Same weight — the next 2.5 lb step (${r2(lbDown(w0) + LB_GRID)} ${u}) is more than the automatic 5%`;
  } else if (r.note && w0 > 0) {
    const a0 = r2(raw - w0), a1 = r2(weight - w0);
    if (a0 > 0 && a1 > 0) out.note = r.note.split(`+${a0} ${u}`).join(`+${a1} ${u}`);   // the note's "+x lb" matches the weight
  }
  return out;
}
/** The engine's own suggestion, before the 2.5 lb grid (tests compare the two). */
export function suggestSetEngine(args) {
  const r = suggestSetCapped(args);
  if (!r || args.deload || r.reps == null) return r;
  const { prev, ex, unit } = args, min = ex?.rep_min ?? 5, max = ex?.rep_max ?? 30, u = unit || 'lb';
  const w0 = prev?.weight != null ? Number(prev.weight) : null, weighted = ex?.load_type === 'weighted';
  if (r.reps > max) {
    r.reps = max;
    if (weighted && w0 > 0 && r.weight > w0 && prev.reps != null) {
      // the lightest weight where matching last time's effort is ≤ rep_max reps (same model as repsAtLoad / weightRange)
      const bench = e1rm({ ...prev, rir: prev.rir ?? args.prevTargetRir ?? args.targetRir }, ex), inc = increment(ex, unit);
      let x = bench ? Math.ceil(bench / (1 + (max + (args.targetRir ?? 0)) / 30) / inc - 1e-9) * inc : null;
      if (x && onLbGrid(unit)) x = lbUp(x);   // v1.30.0: 2.5 lb grid
      const keep = (r.note || '').split(' · ').filter(t => t && !/^above the /.test(t) && !/^Re-set into the rep range$/.test(t) && !/^automatic increases are about/.test(t));
      if (x && x > r.weight) keep.push(`matching last time's effort needs a bigger jump than the app makes automatically (at most ${u === 'kg' ? '2.27 kg' : '5 lb'} and 5% a week) — about ${Math.round(x * 100) / 100} ${u} would fit ${min}–${max}; go heavier by hand if you want`);
      r.note = keep.length ? keep.join(' · ') : null;
    }
  } else if (r.reps < min) {
    // v1.23.1 (owner review of R75-05): pain, a "Too much" workload or poor recovery outrank the rep range. A hold
    // (speed 'hold' or jointHold) keeps the weight and the reps you did — it never adds reps just to reach the minimum.
    if (args.speed?.speed === 'hold' || args.jointHold) {
      r.reps = Math.max(1, Math.min(r.reps, Number(prev?.reps ?? r.reps)));
      r.note = `${r.note ? r.note + ' · ' : ''}reps stay under the ${min}–${max} range until this feels manageable`;
      return r;
    }
  }
  // Poor recovery (the muscle was still beat up, recovery 3) isn't a weight hold, but it outranks the minimum too: reps
  // under the range are not raised just to reach it (only the reps; the weight rules are unchanged).
  if (args.poorRecovery && prev?.reps != null && Number(prev.reps) < min && r.reps > Number(prev.reps) && (w0 == null || r.weight === w0)) {
    r.reps = Number(prev.reps);
    r.note = `Same reps — you were still beat up last time; reps stay under the ${min}–${max} range until you've recovered`;
    return r;
  }
  if (r.reps < min) {
    // An automatic raise that leaves the reps under the range is too big a step: keep last time's weight instead.
    if (weighted && w0 > 0 && r.weight > w0) { r.weight = w0; r.note = `Same weight — the next step up would put you under ${min}–${max} reps`; }
    r.reps = min;
  }
  return r;
}
function suggestSetCapped(args) {
  const { prev, ex, unit, targetRir, deload } = args;
  let speed = args.speed;
  const axial = (ex?.tags || []).includes('axial');
  if (speed?.speed === 'fast' && (targetRir <= 0 || axial)) speed = { speed: 'normal', why: null, addRep: speed.addRep, noAddWhy: speed.noAddWhy };
  // WL-003 (D3/D4): the faster step also needs logged evidence (fastEvidence) — a rating alone is never enough.
  // Callers that don't pass fastOk get no faster step.
  if (speed?.speed === 'fast' && args.fastOk !== true) speed = { speed: 'normal', why: null, addRep: speed.addRep, noAddWhy: speed.noAddWhy };
  const r = suggestSetCore({ ...args, speed });
  // WL-002: added load on a bodyweight lift (a belt or vest) gets the same +5 lb / 2.268 kg ceiling, in whole increments.
  if (r && !deload && prev?.weight != null && r.weight != null && ex?.load_type === 'bodyweight' && Number(r.weight) > Number(prev.weight)) {
    const w0 = Number(prev.weight), top = Math.round((w0 + absMaxRaise(ex, unit)) * 100) / 100;
    if (Number(r.weight) > top + 1e-9) {
      const u = unit || 'lb', max = ex?.rep_max ?? 30, min = ex?.rep_min ?? 5;
      const fit = top > w0 ? repsAtLoad({ prev, ex, weight: top, targetRir, prevTargetRir: args.prevTargetRir, bodyweight: args.bodyweight }) : null;
      const reps = Math.min(max, Math.max(min, top > w0 ? (fit ? fit.lo : Number(prev.reps)) : Math.max(Number(prev.reps), r.reps ?? 0)));
      return { ...r, weight: top, reps, note: top > w0
        ? `+${Math.round((top - w0) * 100) / 100} ${u} added — automatic increases are at most ${u === 'kg' ? '2.27 kg (5 lb)' : '5 lb'}; go heavier by hand if you want`
        : `Same added weight — the next step (+${increment(ex, unit)} ${u}) is more than the ${u === 'kg' ? '2.27 kg (5 lb)' : '5 lb'} the app adds automatically` };
    }
  }
  if (!r || deload || !prev || prev.weight == null || r.weight == null || ex?.load_type !== 'weighted') return r;
  const inc = increment(ex, unit), w0 = Number(prev.weight), notes = [];
  // v1.23.1 (owner choice): automatic increases scale with the load — about 2.5 % a step (two on a cleared "faster"
  // week), never more than +5 % a week and (WL-002) never more than +5 lb / 2.268 kg. Bigger jumps are yours by hand.
  const weekCap = safeMax(w0, ex, unit, speed?.speed === 'fast');
  let capped = false;
  if (r.weight > weekCap) {
    capped = true;
    const u = unit || 'lb', add = Math.round((weekCap - w0) * 100) / 100;
    r.weight = weekCap;
    if (r.note) r.note = add > 0 ? r.note.replace(/^\+[\d.]+ (lb|kg)/, `+${add} ${u}`) : null;   // no raise: the planned-jump note no longer applies
    // WL-029: the note names the limit that applied (the 5 lb ceiling or the 5 % weekly limit)
    if (add > 0) notes.push(`automatic increases are at most ${u === 'kg' ? '2.27 kg (5 lb)' : '5 lb'} and 5% a week — +${add} ${u} here; go heavier by hand if you want`);
    else {
      // The next available weight is more than 5% heavier (40 → 45 lb dumbbells): no automatic jump, and reps never go
      // past the range (audit 2026-12-19 §2-C). Add reps inside the range; at the top, hold and say what the jump takes.
      const max = ex?.rep_max ?? 30, min = ex?.rep_min ?? 5, next = onLbGrid(unit) ? lbUp(w0 + inc) : Math.round((w0 + inc) * 100) / 100;   // v1.30.0: 2.5 lb grid
      const pct = Math.round((next - w0) / w0 * 100), byAbs = raiseLimit(w0, ex, unit) === 'abs';
      const lim = byAbs ? `more than the ${u === 'kg' ? '2.27 kg (5 lb)' : '5 lb'} the app adds automatically` : 'more than the 5% the app adds in a week';
      // v1.32.0: when the target RIR came closer to failure, the step it planned as weight becomes that many reps here
      // (it said "adding reps instead" but kept last time's reps: no progress at all on a light machine weight).
      const drop = Math.max(0, Number(prev.rir ?? args.prevTargetRir ?? args.targetRir) - Number(args.targetRir));
      r.reps = Math.min(max, Math.max(Number(prev.reps ?? r.reps) + (targetRirOk(args.targetRir) ? drop : 0), r.reps));
      const fit = repsAtLoad({ prev, ex, weight: next, targetRir: args.targetRir, prevTargetRir: args.prevTargetRir });
      notes.push(r.reps >= max
        // PRG-07 (owner decision 2026-12-30): the safe hold stays; the note explains it without suggesting a manual increase
        ? `top of the ${min}–${max} range — the next weight (${next} ${u}) is +${byAbs ? `${Math.round((next - w0) * 100) / 100} ${u}` : `${pct}%`}, ${lim}, so the weight holds here for safety`
        : `the next weight (${next} ${u}) is +${byAbs ? `${Math.round((next - w0) * 100) / 100} ${u}` : `${pct}%`} — adding reps instead`);
      capped = false;
    }
  }
  if (args.mesoStart > 0) {
    const ceil = Math.floor(args.mesoStart * (1 + GUARD.mesoPct) / inc) * inc;
    if (r.weight > Math.max(ceil, w0)) { capped = false; r.weight = Math.max(ceil, w0); r.reps = Math.min((ex?.rep_max ?? 30), Number(prev.reps) + 1); notes.push('at this meso\'s +20% ceiling — adding reps instead'); }
  }
  // v1.11.1: when a cap lowered the weight, the reps must match the CAPPED weight. Before, a "re-set into the rep
  // range" (95×12 → 107.5×8) that got capped to 97.5 kept the 8 reps — far easier than last week. Re-solve with the
  // same effort model as the weight window, never below last week's reps at a weight that's not lighter.
  if (capped && prev.reps != null && r.weight >= w0 && r.reps < Number(prev.reps)) {
    const m = repsAtLoad({ prev, ex, weight: r.weight, targetRir: args.targetRir, prevTargetRir: args.prevTargetRir });
    r.reps = Math.max(Number(prev.reps), m ? m.lo : Number(prev.reps));
    if (r.note) r.note = r.note.replace(/^Re-set into the rep range( · )?/, '');
    if (args.firstWeek && r.reps > (ex?.rep_max ?? 30) && Number(prev.reps) > (ex?.rep_max ?? 30) + 2 && targetRirOk(args.targetRir)) {
      // v1.17.0 (audit T10, goal transitions): week 1 of a new meso, and last time was clearly a different rep range
      // (e.g. a hypertrophy meso before this strength one). Within a meso the v1.11.1 rule below still holds. Stay inside the new range — fewer reps at the capped weight — and say what weight
      // would match last time's effort, so a bigger jump is your call (automatic increases stay ≤ +5 lb / 2.268 kg).
      const est = e1rm(prev, ex), rm = ex.rep_max;
      let match = est ? Math.floor(est / (1 + (rm + args.targetRir) / 30) / inc) * inc : null;
      if (match && onLbGrid(unit)) match = lbDown(match);   // v1.30.0: 2.5 lb grid
      r.reps = rm; notes.length = 0;
      notes.push(`+${Math.round((r.weight - w0) * 100) / 100} ${unit || 'lb'} · new ${ex.rep_min}–${rm} rep range: ${rm} reps here is easier than last time${match && match > r.weight ? ` — about ${match} ${unit || 'lb'} would match your last effort, if you want to go heavier by hand` : ''}; the weight climbs a step a week`);
    } else if (r.reps > (ex?.rep_max ?? 30)) notes.push(`above the ${ex.rep_min}–${ex.rep_max} range — the weight climbs a step a week until it's back in`);
  }
  if (prev.reps != null && r.weight >= w0 && r.reps > Number(prev.reps) + GUARD.maxRepJump) {
    r.reps = Number(prev.reps) + GUARD.maxRepJump;
    // v1.31.0 (RIR-12, found by test/rirpolicy): a 3 → 0 step asks for +3 reps; the +2 cap must also fix the note's number
    if (r.note) r.note = r.note.replace(/^Same weight, \d+ reps/, `Same weight, ${r.reps} reps`);
  }
  // WL-029: after a cap the note's rep count must be the suggested one (it said "+2.5 lb, 5 reps at the heavier weight"
  // above 102.5 × 11 — the reps planned for the uncapped +20 lb)
  if (r.note && r.reps != null) r.note = r.note.replace(/^(\+[\d.]+ (?:lb|kg)), \d+ reps at the heavier weight/, `$1, ${r.reps} reps`);
  return finish(r, notes);
}
const targetRirOk = t => t != null && t >= 0;
function finish(r, notes) {
  if (notes.length) r.note = `${r.note ? r.note + ' · ' : ''}${notes.join(' · ')}`;
  return r;
}
function suggestSetCore({ prev, ex, targetRir, prevTargetRir, deload, deloadExposure = 'first', jointHold, unit, mode = null, speed = null, shortStreak = null, firstWeek = false, declining = false, slide = 0, bodyweight = null }) {
  const sp = speed?.speed || 'normal';
  if (sp === 'hold' && prev && prev.reps != null && !deload) jointHold = true;
  // PRG-04 (owner decision 2026-12-30): estimated strength (effort credited) fell 2 weeks running → the weight holds;
  // 3 weeks running → one load step lighter (more assistance). Reps come from the same effort model at that weight,
  // inside the rep range; today's prescribed RIR is unchanged and nothing logged is touched. Ratings can't override it
  // ("Easy" doesn't add load to a lift that keeps sliding); a protective hold, joint pain and the light week keep their rules.
  if (slide >= 2 && !deload && !firstWeek && !jointHold && prev && prev.reps != null && prev.weight != null && ['weighted', 'assisted'].includes(ex?.load_type)) {
    const w0 = Number(prev.weight), min = ex?.rep_min ?? 5, max = ex?.rep_max ?? 30, u = unit || 'lb', assisted = ex.load_type === 'assisted';
    const p = prev.rir == null && prevTargetRir != null ? { ...prev, rir: prevTargetRir } : prev;
    let w = w0;
    if (slide >= 3) w = assisted ? w0 + increment(ex, unit) : Math.max(barFloor(ex, unit, w0), w0 - loadStep(w0, ex, unit));
    if (!assisted && w < w0 && onLbGrid(unit)) w = Math.max(barFloor(ex, unit, w0), lbDown(w));
    if (!(w > 0) && !assisted) w = w0;
    const fit = repsAtLoad({ prev: p, ex, weight: w, targetRir, prevTargetRir, bodyweight });
    const reps = Math.min(max, Math.max(min, fit ? fit.lo : Number(prev.reps)));
    const why = `your estimated strength has dropped ${slide} weeks running`;
    return { weight: w, reps, guard: 'slide', note: w === w0 ? `Same weight — ${why}, so the weight waits; the planned effort is unchanged`
      : `${assisted ? 'More assistance' : 'A little lighter'} — ${why}; aim for ${reps} reps, the planned effort is unchanged` };
  }
  // v1.30.1 (owner rule 2026-12-21, replaces review R75-04): RIR is the prescribed effort, never a number the lifter
  // sets. A set saved before 1.23.1 has no RIR stored, but it was done at that week's prescription — so it is read as
  // that target, exactly like a newer set (which stores the target when logged). History itself is never changed.
  if (prev && prev.rir == null && prevTargetRir != null) prev = { ...prev, rir: prevTargetRir };
  // v1.32.0 (owner decision 2026-12-21): the same target RIR as last time is a chance for ONE more rep at the same
  // weight — on "Pretty good" and on "Pushed my limit" alike — when the ratings support it (speed.addRep), the reps
  // haven't dropped (declining), and it isn't a light week, the first week of a block or a set with no prescription.
  // It is a recommendation, not a requirement: log what you actually did. The rep range and every cap still apply.
  const plusOne = !!speed?.addRep && (sp === 'normal' || sp === 'slow') && !deload && !firstWeek && !declining && !jointHold
    && !!prev && prev.reps != null && prev.rir != null && !prev.deload && Number(prev.rir) === Number(targetRir);
  // Load progression: the week's RIR drop is taken as more weight at the same reps (RP style), not +1 rep.
  // With no prescription at all (no RIR stored and no target), nothing is evidence for adding load.
  if (mode?.mode === 'load' && prev && prev.reps != null && prev.weight != null && prev.rir != null && !deload && !jointHold && ex?.load_type === 'weighted') {
    const loggedRir = prev.rir != null ? Number(prev.rir) : (prevTargetRir ?? targetRir);
    const drop = loggedRir - targetRir, min = ex?.rep_min ?? 5, max = ex?.rep_max ?? 30;
    if (drop > 0 && Number(prev.reps) >= min && Number(prev.reps) <= max) {
      const step = mode.step > 0 ? mode.step : increment(ex, unit), w0 = Number(prev.weight), u = unit || 'lb';
      // v1.32.0: "Pushed my limit" takes the effort step as reps at the same weight (never cancels it). When those reps
      // would pass the top of the range, it takes the smallest weight step instead, under the same caps as any raise.
      if (sp === 'slow' && Number(prev.reps) + drop <= max) return { weight: w0, reps: Number(prev.reps) + drop, note: `Same weight, +${drop} rep${drop > 1 ? 's' : ''} — ${speed.why}, so reps before weight` };
      let add = sp === 'slow' ? increment(ex, unit) : step * drop;
      if (sp === 'fast') add = step * (drop + 1);   // suggestSet's cap keeps every auto raise ≤ 5 lb (10 lb on a faster week)
      const nw = Math.max(barFloor(ex, unit, w0), w0 + add);
      // v1.11.1: on light loads one step can be far more than the effort the RIR drop allows (45 → 50 lb is +11%).
      // Keep the reps only when the effort model says they still fit; otherwise target the reps that do.
      // A "faster" week's extra step is backed by the easy rating (more in reserve than logged), so it's judged at the normal step.
      const fit = repsAtLoad({ prev, ex, weight: Math.max(barFloor(ex, unit, w0), w0 + (sp === 'slow' ? add : step * drop)), targetRir, prevTargetRir });
      // Rounding noise (6.4 vs 7) keeps the reps; only a clearly-too-big step (more than ¾ of a rep) lowers them.
      const reps = fit && fit.raw < Number(prev.reps) - 0.75 ? Math.max(1, fit.lo) : Number(prev.reps);
      const fast = sp === 'fast' && add > step * drop ? ` — faster: ${speed.why}` : sp === 'slow' && speed?.why ? ` — smallest step: ${speed.why}` : '';
      return { weight: nw, reps, note: reps < Number(prev.reps) ? `+${add} ${u}, ${reps} reps at the heavier weight${fast}` : `+${add} ${u}, same reps${fast}` };
    }
  }
  if (deload) { const d = deloadPlan({ prev, ex, unit, exposure: deloadExposure }); return d && d.weight != null ? { ...d, weight: Math.max(barFloor(ex, unit, prev?.weight), d.weight) } : d; }
  // v1.32.0: "Pushed my limit" (slow) no longer subtracts a rep from the effort step (that could leave weight AND reps
  // unchanged while the target moved closer to failure). It never gets "Easy"'s extra rep or weight step.
  const r = suggestSetRaw({ prev, ex, targetRir, prevTargetRir, deload, jointHold, unit, shortStreak, newBlock: !!firstWeek, extraReps: sp === 'fast' ? 1 : 0, plusOne });
  if (r && sp === 'fast' && !deload && r.note == null && speed?.why) r.note = `+1 extra rep — ${speed.why}`;
  if (r && sp === 'slow' && !deload && r.note == null && speed?.why && prev?.reps != null) {
    const w0 = prev.weight == null ? null : Number(prev.weight), pr = Number(prev.reps);
    if (w0 != null && r.weight > w0) r.note = `Smallest weight step — ${speed.why}`;
    else if (r.weight === w0 && r.reps > pr) r.note = `Same weight, +${r.reps - pr} rep${r.reps - pr > 1 ? 's' : ''} — ${speed.why}, so reps before weight`;
  }
  // Why the same-target extra rep wasn't offered, when the suggestion is exactly last time's set.
  const noAdd = declining && speed?.addRep ? (declining === 'flat' ? 'your reps didn’t go up last time' : 'your reps dropped last time') : speed?.noAddWhy;
  if (r && !deload && !firstWeek && noAdd && r.note == null && prev?.rir != null && Number(prev.rir) === Number(targetRir) && r.reps === Number(prev.reps) && r.weight === (prev.weight == null ? r.weight : Number(prev.weight)))
    r.note = `Same weight and reps — ${noAdd}; match last time before adding more`;
  if (r && sp === 'hold' && !deload && speed?.why) r.note = `Holding — ${speed.why}`;
  return r && r.weight != null ? { ...r, weight: Math.max(barFloor(ex, unit, prev?.weight), r.weight) } : r;
}
// Guardrail: barbell suggestions never go below the empty bar (45 lb / 20 kg Olympic bar).
// v1.22.4 (owner report 2026-12-09: a light-week EZ-bar preacher curl suggested 45 lb after 20 × 6): only when you
// actually lift at or above that bar. A last weight under it means a lighter bar (EZ / fixed bars) or plates-only
// logging — then your own numbers are the floor's business, not an Olympic bar's, and nothing is forced up to 45.
export const barFloor = (ex, unit, lastWeight = null) => {
  const bar = ex?.equipment === 'Barbell' && ex?.load_type === 'weighted' ? (unit === 'kg' ? 20 : 45) : 0;
  return lastWeight != null && Number(lastWeight) > 0 && Number(lastWeight) < bar ? 0 : bar;
};
/**
 * Weight/reps audit (owner, 2026-12-31): what to say when YOU change the weight on a set. The automatic-increase cap
 * (safeMax, ~5 % a week) limits what the app suggests; it is not a rule against choosing more yourself, so going past it
 * is never a warning on its own (a 40 → 42.5 lb or 200 → 210 lb step is ordinary). Only two cases get a note:
 *   - a likely typo: half or less, or 1.5× or more, of last time (weightSanity);
 *   - a big jump: at least +25 % AND at least two of the exercise's weight steps (20 → 25 lb dumbbells is one step, so
 *     no note; 40 → 50 lb dumbbells or 100 → 130 lb is). Neutral wording; the weight always saves as typed.
 * Returns null or { kind: 'high' | 'low' | 'big', text }.
 */
export function manualWeightNote(prevWeight, newWeight, ex, unit) {
  const a = Number(prevWeight), b = Number(newWeight);
  if (!(a > 0) || !(b > 0)) return null;
  const u = unit || 'lb', odd = weightSanity(a, b), n = x => Math.round(x * 100) / 100;
  if (odd) return { kind: odd.kind, text: `${n(b)} ${u} is ${odd.kind === 'high' ? 'way more' : 'way less'} than last time (${n(a)} ${u}) — typo? It still saves if it's right.` };
  if (ex?.load_type === 'weighted' && b >= a * 1.25 - 1e-9 && b - a >= 2 * increment(ex, u) - 1e-9)
    return { kind: 'big', text: `+${n(b - a)} ${u} over last time (${n(a)} → ${n(b)} ${u}) is a big jump. Do the reps you can with good form and type them.` };
  return null;
}
/**
 * Weight/reps audit (owner, 2026-12-31): the reps to show after you change a set's weight. The estimate (repsAtLoad:
 * the reps that match last time's effort at the new weight, load × (1 + (reps + RIR) / 30)) is only trusted inside the
 * exercise's rep range: it is a model, and it swings hard on light loads (20 × 10 → 25 lb says ~2 reps). So:
 *   - inside the range: show it ("lo–hi") and let ✓ log lo when the box is left empty, as before;
 *   - outside the range: show the prescribed range instead, suggest no number, and ✓ asks for the reps you did — an
 *     estimate like 1–2 reps on an 8–15 lift is never shown as the target and never logged by itself.
 * The prescribed RIR is unchanged and typed reps are never touched (this only sets the placeholder and suggestion).
 * Returns null (no history / no weight) or { sug: number | null, placeholder, note, outside }.
 */
export function manualRepsTarget(args) {
  const r = repsAtLoad(args); if (!r) return null;
  const min = args.ex?.rep_min ?? 5, max = args.ex?.rep_max ?? 30;
  if (!r.outside) return { sug: r.lo, placeholder: `${r.lo}–${r.hi}`, note: null, outside: null };
  // WL-001 (#115 refinement, owner 2027-01-01): say plainly that the chosen weight is outside what the programmed rep
  // range usually allows, what last time was, and which weight would keep the set in range — without a rep number.
  const u = args.unit || 'lb', n = x => Math.round(Number(x) * 100) / 100, w = n(args.weight);
  const last = args.prev?.weight != null && Number(args.prev.weight) > 0 ? ` (last time ${n(args.prev.weight)} ${u} × ${args.prev.reps})` : '';
  const win = weightRange({ ...args, unit: u });
  const heavy = `${w} ${u} is heavier than the programmed ${min}–${max} reps usually allow${last}, so you may get fewer than ${min}. `
    + `Do the reps you can with good form and type them${win ? ` — or use up to about ${n(win.heavy)} ${u} to stay in the range` : ''}.`;
  const light = `${w} ${u} is lighter than the programmed ${min}–${max} reps usually allow${last}: matching last time's effort would take more than ${max}. `
    + `Type the reps you do${win ? ` — or use at least about ${n(win.light)} ${u} to stay in the range` : ''}.`;
  return { sug: null, placeholder: `${min}–${max}`, outside: r.outside, note: r.outside === 'heavy' ? heavy : light };
}
/**
 * Guardrail: likely typo when a typed weight is 1.5× or more, or half or less, of the same set last time
 * (e.g. 2250 for 225). Returns null when it looks fine.
 */
export function weightSanity(prevWeight, newWeight) {
  const a = Number(prevWeight), b = Number(newWeight);
  if (!(a > 0) || !(b > 0)) return null;
  if (b >= a * 1.5) return { kind: 'high', ratio: b / a };
  if (b <= a * 0.5) return { kind: 'low', ratio: b / a };
  return null;
}
/** v1.23.1 (audit LOG-06): how many sessions in a row, ending with the latest, the top set fell below the rep range.
 *  trail: [{ weight, reps, rir, targetRir, week, deload, completed, same }] oldest → newest.
 *  Review R75-02a: only COMPARABLE, confirmed exposures count, and the first one that isn't stops the count:
 *   - within one increment of today's base weight (ctx.weight; default the latest entry's weight),
 *   - a completed working set, in the same slot (same: false = another day's copy), not a deload week,
 *   - a target RIR within 1 of the latest entry's,
 *   - an RIR on record or that week's target RIR (v1.30.1: a set saved before 1.23.1 counts at its week's target).
 *  The trail only ever holds this meso's weeks, so the block matches by construction. */
export function shortStreak(trail, ex, ctx = {}) {
  const min = ex?.rep_min ?? 5, t = (trail || []).filter(Boolean), last = t[t.length - 1];
  if (!last) return 0;
  const base = ctx.weight != null ? Number(ctx.weight) : Number(last.weight), inc = ctx.inc ?? increment(ex, ctx.unit);
  let n = 0;
  for (const x of [...t].reverse()) {
    if (x.reps == null || !(Number(x.reps) < min)) break;
    if (x.weight == null || !(Math.abs(Number(x.weight) - base) <= inc + 1e-6)) break;
    if (x.completed === false || x.deload || x.same === false || (x.rir ?? x.targetRir) == null) break;   // v1.30.1: an older set counts at its week's target
    if (x.targetRir != null && last.targetRir != null && Math.abs(Number(x.targetRir) - Number(last.targetRir)) > 1) break;
    n++;
  }
  return n;
}
/** v1.32.0 (owner decision 2026-12-21): did this lift's reps fail to go UP last time? Compares the two latest comparable
 *  entries of the trail (first completed working set per week, oldest → newest; same rules as shortStreak: completed,
 *  same slot, not a light week, each with an RIR or that week's target). At the same or a lighter weight (within half an
 *  increment) and a target RIR that stayed the same or came closer to failure:
 *    'down' — the reps fell (performance declining);
 *    'flat' — the reps stayed the same (the extra rep, or the effort step, didn't happen: a stall).
 *  A planned move to more reps in reserve, or a heavier weight, explains fewer reps and is neither. Returns null otherwise.
 *  Either way the "one more rep at the same target" is not offered: match last time first, so a stalled lifter is not
 *  asked for a rep they keep missing (the closed-loop simulation in test/logic.test.mjs checks this). */
export function declining(trail, ex, ctx = {}) {
  const ok = x => x && x.reps != null && x.weight != null && x.completed !== false && !x.deload && x.same !== false && (x.rir ?? x.targetRir) != null;
  const t = (trail || []).filter(ok);
  if (t.length < 2) return null;
  const a = t[t.length - 2], b = t[t.length - 1], inc = ctx.inc ?? increment(ex, ctx.unit);
  const ta = Number(a.targetRir ?? a.rir), tb = Number(b.targetRir ?? b.rir);
  if (!(Number(b.weight) <= Number(a.weight) + inc / 2 && tb <= ta)) return null;
  return Number(b.reps) < Number(a.reps) ? 'down' : Number(b.reps) === Number(a.reps) ? 'flat' : null;
}
/**
 * PRG-04 (owner decision 2026-12-30): a conservative guard for a repeated decline. Counts how many times in a row,
 * ending with the latest week, this lift's estimated strength — WITH the prescribed reps in reserve credited
 * (load × (1 + (reps + RIR) / 30)) — fell by more than 1 % from one comparable week to the next. A comparable entry is a
 * completed first working set in the same slot, not a light week, with an RIR (or that week's target); two entries
 * whose reps are more than 5 apart are not compared (the estimate drifts across rep ranges), which ends the count.
 * Because the effort is credited, a planned change does not count: fewer reps at a heavier weight or at a lower target
 * RIR that match the effort model are flat, not a decline. Weighted and assisted lifts (assisted needs ctx.bodyweight).
 * trail: as for declining (oldest → newest). Returns 0, 1, 2, …
 */
export function slide(trail, ex, ctx = {}) {
  if (!['weighted', 'assisted'].includes(ex?.load_type)) return 0;
  const ok = x => x && x.reps != null && x.weight != null && x.completed !== false && !x.deload && x.same !== false && (x.rir ?? x.targetRir) != null;
  const t = (trail || []).filter(ok);
  const est = x => e1rm({ weight: Number(x.weight), reps: Number(x.reps), rir: Number(x.rir ?? x.targetRir) }, ex, ctx.bodyweight);
  let n = 0;
  for (let i = t.length - 1; i > 0; i--) {
    const a = t[i - 1], b = t[i];
    if (Math.abs(Number(a.reps) - Number(b.reps)) > 5) break;
    const ea = est(a), eb = est(b);
    if (!(ea > 0) || !(eb > 0) || !(eb < ea * 0.99)) break;
    n++;
  }
  return n;
}

/**
 * PRG-02 (owner decision 2026-12-30): the ratings that decide today's hold / slow / extra rep are the most recent
 * ANSWERED ones for that exercise and that muscle, from any finished session of this meso (any day of the week,
 * including the recovery answer just given at today's check-in), by the time the session was finished — not only the
 * same day last week. A newer answered rating replaces an older one, so an old pain report does not persist once a
 * newer rating shows recovery; an unanswered (missing) rating never replaces an answered one. The weight and rep
 * BASELINE still comes from the same day last week (previousSessions); only the recovery signals are freshened.
 * rows: [{ key, at (ISO finished time), ...rating }]; answered(row) says whether the row holds an answer.
 * Returns { key: row } with the newest answered row per key.
 */
export function latestRatings(rows, answered = r => r && (r.workload != null || r.joint_pain != null || r.soreness != null)) {
  const out = {};
  for (const r of rows || []) {
    if (!r?.key || !r.at || !answered(r)) continue;
    if (!out[r.key] || String(r.at) > String(out[r.key].at)) out[r.key] = r;
  }
  return out;
}
/** Review R75-02b: last week's set for today's set n (1-based) — the same set_index; if that slot wasn't logged, the
 *  nearest logged set below it; with none below, the top (first) logged set. Never an unlogged slot. */
export function prevSetFor(sets, n) {
  const done = (sets || []).filter(z => z && z.reps != null && z.completed_at !== null).sort((a, b) => a.set_index - b.set_index);
  if (!done.length) return null;
  return done.find(z => z.set_index === n) || [...done].reverse().find(z => z.set_index < n) || done[0];
}
function suggestSetRaw({ prev, ex, targetRir, prevTargetRir, deload, jointHold, unit, extraReps = 0, shortStreak: streak = null, newBlock = false, plusOne = false }) {
  if (!prev || prev.reps == null) return null;
  const weight = prev.weight == null ? (ex?.load_type === 'weighted' ? null : 0) : Number(prev.weight);
  const loggedRir = prev.rir != null ? Number(prev.rir) : (prevTargetRir ?? targetRir);
  const min = ex?.rep_min ?? 5, max = ex?.rep_max ?? 30;
  if (jointHold) return { weight, reps: Number(prev.reps), note: 'Holding — joint pain last time' };
  // A null here means no RIR stored AND no target for that week (suggestSetCore reads an older set as its week's
  // target). Then this week's target is only an estimate: no load added, no extra rep.
  const unknownRir = prev.rir == null;
  if (unknownRir) extraReps = 0;
  // reps mode: +1 rep per RIR dropped; fast adds one more, slow adds one fewer (never below last week's reps)
  let reps = Number(prev.reps) + Math.max(0, (loggedRir - targetRir) + (deload ? 0 : extraReps));
  if (loggedRir - targetRir < 0) reps = Number(prev.reps) + (loggedRir - targetRir);
  // v1.32.0: one more rep at the same target (suggestSetCore decides when). "Faster" already has its own extra rep.
  const oneMore = plusOne && !unknownRir && loggedRir === targetRir && extraReps === 0;
  if (oneMore) reps += 1;
  if (deload) return deloadPlan({ prev, ex, unit });   // v1.21.3: never "reps − RIR change" (that gave 1–2 reps)
  const inc = increment(ex, unit);
  let w = weight;
  // Far outside the rep range (e.g. a light rehab block at 70 × 30 on an 8–15 lift): one small weight step can't fix it.
  // Re-solve the load so the reps land in range. High-rep sets overstate strength with this formula, so the reps+RIR
  // used for the estimate are capped at 20 — this errs light, and the next session's feedback corrects it.
  // v1.23.1 (audit LOG-06, a lifter's report: hip thrust 90 → 85 lb after one session): falling short of the range
  // ONCE is not a reason to drop the weight. Keep it, aim for the bottom of the range, and reassess; the weight comes
  // down only when the top set has been below the range two sessions running. (Deload weeks lower it on purpose, above.)
  const repeatedShort = (streak ?? 1) >= 2;
  // Week 1 of a new block that asks for 2+ more reps in reserve than the last one ended at (0 → 3 RIR) is a new
  // prescription, not a bad session — that one still re-solves the weight so the reps fit the new effort. Within a
  // block the weight holds (the audit's case: 90 × 8 @ 1 RIR, next week's target higher → stay at 90).
  const plannedShift = newBlock && Number(prev.reps) >= min && (targetRir - loggedRir) >= 2;
  // (Far below the range — 3 reps on an 8–15 lift, e.g. a heavier block's weight carried over — still re-solves at once:
  // that's a mismatched weight, not one off day.)
  if (reps < min && reps >= min - 3 && w != null && w > 0 && ex?.load_type !== 'bodyweight' && !repeatedShort && !plannedShift)
    return { weight: w, reps: Math.min(max, Math.max(min, Number(prev.reps))), note: Number(prev.reps) < min
      ? `Same weight — last time was under the ${min}–${max} range once; aim for ${min}. It only comes down if it happens again`
      : `Same weight — aim for ${Math.min(max, Math.max(min, Number(prev.reps)))} reps` };
  // v1.23.1 (review R75-02c): you did the reps (in range) — the shortfall is only this week's higher target RIR. Within a
  // block that never lowers the weight (week 1 of a new block, plannedShift, still re-solves below).
  const pr = Number(prev.reps);
  if (reps < min && pr >= min && !plannedShift && w != null && w > 0 && ex?.load_type !== 'bodyweight')
    return { weight: w, reps: Math.min(max, Math.max(min, reps)), note: `Same weight — this week leaves ${targetRir - loggedRir} more in reserve; aim for ${min}` };
  // Severe underperformance is judged on the reps you PERFORMED, not the predicted ones, and only on a comparable
  // exposure (a deload week's set isn't one).
  if (w != null && w > 0 && ex?.load_type === 'weighted' && ((reps > max + 3 && !unknownRir) || (pr < min - 3 && !prev.deload))) {
    const bench = w * (1 + Math.min(20, Number(prev.reps) + loggedRir) / 30);
    const goal = reps > max ? max : min;
    const nw = Math.max(inc, Math.round(bench / (1 + (goal + targetRir) / 30) / inc) * inc);
    return { weight: nw, reps: goal, note: 'Re-set into the rep range' };
  }
  // No prescription known for last time → same weight; reps progress inside the range when the estimate supports it.
  if (unknownRir && reps >= min && w != null) {
    const nr = Math.min(max, reps);
    return { weight: w, reps: nr, note: nr > pr ? `Same weight, ${nr} reps` : `Same weight — aim for ${nr} reps` };
  }
  if (reps > max && w != null) {
    w = ex?.load_type === 'assisted' ? Math.max(0, w - inc) : ex?.load_type === 'weighted' ? w + loadStep(w, ex, unit) : w + inc;
    reps = Math.max(min, reps - 2);
    // v1.11.1: on light loads one increment is a big jump (15 → 20 lb is +33%) — target the reps that fit the new weight.
    if (ex?.load_type === 'weighted') { const fit = repsAtLoad({ prev, ex, weight: w, targetRir, prevTargetRir }); if (fit) reps = Math.max(1, Math.min(reps, fit.lo)); }
    // v1.32.0: the same-target extra rep would pass the top of the range — the smallest weight step instead (the caps in
    // suggestSet still apply, and a step that is too big for them becomes a hold that says so).
    if (oneMore && ex?.load_type === 'weighted' && w > weight) return { weight: w, reps: Math.max(1, reps), note: `Top of the ${min}–${max} range — a small weight step instead of another rep; ${Math.max(1, reps)} reps at the heavier weight` };
  } else if (reps < min && w != null && w > 0 && ex?.load_type !== 'bodyweight') {
    w = ex?.load_type === 'assisted' ? w + inc : Math.max(0, w - inc);
    reps = Math.min(max, reps + 2);
    return { weight: w, reps: Math.max(1, reps), note: plannedShift && !repeatedShort ? `${ex?.load_type === 'assisted' ? 'More assistance' : 'A little lighter'} — this week leaves ${targetRir - loggedRir} more reps in reserve`
      : `${ex?.load_type === 'assisted' ? 'More assistance' : 'A little lighter'} — under the ${min}–${max} range two sessions running` };
  }
  if (oneMore && w === weight && reps === pr + 1)
    return { weight: w, reps, note: `Same weight, ${reps} reps — one more than last time at the same effort (${rirShort(targetRir)}); log what you actually do` };
  // v1.30.1 (owner request): when the reps go up only because this week's prescription is closer to failure, say so.
  if (w === weight && extraReps === 0 && reps > pr && loggedRir > targetRir && reps - pr === loggedRir - targetRir)
    return { weight: w, reps, note: `Same weight, ${reps} reps — today is ${rirShort(targetRir)} instead of ${loggedRir}` };
  return { weight: w, reps: Math.max(1, reps) };
}
const rirShort = n => `${n} rep${Number(n) === 1 ? '' : 's'} short`;

/**
 * Doc §4.1 — equivalent-effort reps when you pick a different weight than suggested.
 * Uses last time's set as the strength benchmark (same e1RM model as §1.7: load × (1 + (reps + RIR)/30))
 * and solves for the reps at the new load and this week's target RIR.
 * Returns { lo, hi, outside } — lo = match last time, hi = beat it by one rep;
 * outside = 'heavy' | 'light' when the matching reps fall outside the exercise's effective rep range.
 */
export function repsAtLoad({ prev, ex, weight, targetRir, prevTargetRir, bodyweight }) {
  if (!prev || prev.reps == null || weight == null || weight === '') return null;
  const bench = e1rm({ ...prev, rir: prev.rir ?? prevTargetRir ?? targetRir }, ex, bodyweight);
  const load = effectiveLoad(weight, ex?.load_type, bodyweight);
  if (!bench || load <= 0) return null;
  const reps = 30 * (bench / load - 1) - (targetRir ?? 0);
  const lo = Math.max(1, Math.round(reps)), hi = lo + 1;
  const min = ex?.rep_min ?? 5, max = ex?.rep_max ?? 30;
  return { lo, hi, raw: reps, outside: lo < min ? 'heavy' : lo > max ? 'light' : null };
}

/**
 * Doc §4.1 — the weight window that keeps the matching reps inside the exercise's rep range
 * (heaviest = rep_min, lightest = rep_max), rounded to the load increment. Weighted lifts only.
 */
export function weightRange({ prev, ex, targetRir, prevTargetRir, bodyweight, unit }) {
  if (!prev || prev.reps == null || ex?.load_type !== 'weighted') return null;
  const bench = e1rm({ ...prev, rir: prev.rir ?? prevTargetRir ?? targetRir }, ex, bodyweight);
  if (!bench) return null;
  // v1.11.1: if you deliberately work outside the listed range (e.g. deadlifts for 12 when the range says 3–8), the
  // window includes your reps instead of pushing you to a weight you don't use.
  const pr = Number(prev.reps), inc = increment(ex, unit), t = targetRir ?? 0;
  const min = Math.min(ex?.rep_min ?? 5, pr), max = Math.max(ex?.rep_max ?? 30, Math.min(30, pr + 1));
  let heavy = Math.floor(bench / (1 + (min + t) / 30) / inc) * inc;
  let light = Math.ceil(bench / (1 + (max + t) / 30) / inc) * inc;
  if (onLbGrid(unit)) { heavy = lbDown(heavy); light = lbUp(light); }   // v1.30.0: 2.5 lb grid, never wider than before
  return light <= heavy ? { light, heavy } : null;
}

/**
 * v1.21.0 (owner request) — a small recommended weight range for today, shown on the exercise card.
 * Bottom: one normal step below last week (a lighter day is fine — the suggested reps go up to match).
 * Top: the automatic-increase guardrail (safeMax: ≤ +5 lb / 2.5 kg and about +5% a week).
 * Both ends stay inside the weights where the rep range still works (weightRange), and today's suggestion is always
 * inside. Display only: suggestions, reps re-targeting and set counts are unchanged.
 * prevWeight / suggested / window are in the shown unit. Returns { low, high } or null.
 */
export function recommendedRange({ prevWeight, suggested, window = null, ex, unit = 'lb' }) {
  const w0 = Number(prevWeight);
  if (!(w0 > 0) || ex?.load_type !== 'weighted') return null;
  const inc = increment(ex, unit), sug = Number(suggested) > 0 ? Number(suggested) : w0;
  // v1.23.1: the top is the automatic limit (≤ +5%, no flat 5 lb); light loads whose next step is > 5% top out at w0
  let low = Math.max(inc, w0 - loadStep(w0, ex, unit)), high = safeMax(w0, ex, unit, true);
  if (window) { low = Math.max(low, window.light); high = Math.min(high, window.heavy); }
  if (onLbGrid(unit)) { low = lbUp(low); high = lbDown(high); }   // v1.30.0: 2.5 lb grid, inside the same limits
  low = Math.min(low, sug); high = Math.max(high, sug);
  const r = x => Math.round(x * 100) / 100;
  return low < high ? { low: r(low), high: r(high) } : null;
}

/**
 * Doc §5 — next week's set change for one muscle in one session.
 * R recovery, L workload, J joint pain, P pump (0–3), F performance (−1/0/1). Missing → neutral, and never counted as
 * evidence for adding volume (v1.11.1): Grow holds without a performance comparison; +2 needs a rated pump.
 */
export function setAdjustment({ R, L, J, P, F, priority = 'emphasize', stalls = 1, justAdded = false, afterDecline = false }) {
  const n = v => (v == null ? null : Number(v));
  R = n(R); L = n(L); J = n(J); P = n(P); F = n(F);
  // v1.31.0 (owner policy 2026-12-21): feedback never changes next week's prescribed RIR (the old holdRir is gone).
  // Recovery works through the weight and reps instead (progressionSpeed → a hold) and through the sets here.
  if (J === 3) return { delta: -1, flag: 'Joint pain — consider swapping this exercise', rule: 1, why: 'joint pain was high — one set fewer, and the exercise is flagged to swap' };
  if (R === 3) return { delta: -1, rule: 2, why: 'you were still beat up from last time — one set fewer' };
  if (F === -1 && R != null && R >= 2) return { delta: -1, rule: 3, why: 'performance dropped and recovery was poor — one set fewer' };
  if (J === 2) return { delta: 0, rule: 4, why: 'joint discomfort — sets held' };
  if (L === 3) return { delta: 0, rule: 5, why: 'the workload was too much — sets held' };
  if (R != null && R <= 1 && L != null && L <= 1 && (F == null || F >= 0)) {
    // Doc §5.5 — what a "ready for more" signal means depends on the muscle's priority.
    if (priority === 'maintain' || priority === 'skip') return { delta: 0, rule: 8, why: 'maintain muscle — volume stays low on purpose' };
    // v1.23.1 (audit 2026-12-19 LOG-03): sets are only added on an ANSWERED "no joint pain". Missing ≠ pain-free.
    if (J == null) return { delta: 0, rule: 14, why: 'joint pain wasn’t recorded — sets held until it is' };
    // v1.23.1 (review R75-01): any joint pain at all holds sets — a set is added only on an answered 0.
    if (J !== 0) return { delta: 0, rule: 15, why: 'some joint discomfort — sets held' };
    // v1.16.0 (audit T3): one session is weak evidence. Sets are added only after a repeated, comparable stall with
    // good recovery — never because soreness was zero or the pump was low on their own, never while performance is
    // still improving, and not the week right after sets were added (let that change show first).
    // PRG-01: doing what was prescribed (on plan, 2) is not a plateau — this session adds nothing by itself.
    if (F === 2) return { delta: 0, rule: 16, why: 'you did what was planned and recovery was good — sets held' };
    if (F === 1) return { delta: 0, rule: 9, why: 'performance improved and recovery was good, so no extra volume is needed yet' };
    if (F == null) return { delta: 0, rule: 11, why: 'no earlier session to compare performance with yet — sets held until there is' };
    if (justAdded) return { delta: 0, rule: 12, why: 'sets were just added — holding a week to see what that does first' };
    // PRG-06: stalls = separate WEEKS with no progress (stallWeeks), not sessions.
    // A drop ended the run (stallEvidence): a decline is not a plateau, so it never earns sets.
    if ((stalls == null || stalls < 2) && afterDecline) return { delta: 0, rule: 17, why: 'performance dropped in a recent week — a drop isn’t a plateau, so sets are held until it stays level for two separate weeks' };
    if (stalls == null || stalls < 2) return { delta: 0, rule: 13, why: 'no progress in one week only — that isn’t a plateau yet; one set is added if it happens again next week' };
    if (priority === 'grow') return { delta: 1, rule: 10, why: 'recovery was good but there was no progress in two separate weeks — one set added' };
    // Emphasize: +2 only after a longer stall (3+), full recovery, an easy workload, a pump actually rated low, and no joint discomfort.
    const two = stalls != null && stalls >= 3 && R === 0 && L === 0 && P != null && P <= 1 && J === 0;
    return { delta: two ? 2 : 1, rule: 6, why: two ? 'no progress in 3 separate weeks with full recovery, an easy workload and low pump — two sets added' : 'recovery was good but there was no progress in two separate weeks — one set added' };
  }
  // A drop with good recovery: never more sets (a decline is not a plateau) — say so rather than "normal range".
  if (F === -1 && R != null && R <= 1) return { delta: 0, rule: 18, why: 'performance dropped — a drop isn’t a plateau, so sets are held' };
  return { delta: 0, rule: 7, why: 'recovery and workload were in the normal range — sets held' };
}

/**
 * Doc §1.8 (v1.21.4, owner's rule) — the light (deload) week's load and reps for one set, by day of the week:
 *   first  = the first day this light week that trains the muscle (Workout order): 80% of last week's weight,
 *            half of last week's reps;
 *   later  = any later day that week with the same muscle: half the weight, the same reps as last week.
 * Sets are halved separately (deloadSets). Weights round DOWN to the gym increment; barbell lifts never go under the
 * empty bar; assisted lifts keep the same assistance (less would be harder); bodyweight lifts change reps only.
 * The shown band is the target (the most to lift) down to about 5% under it.
 * Returns { weight, reps, low, high, exposure, note: 'Deload' }.
 */
export const DELOAD = { first: { pct: 0.80, reps: 0.5 }, later: { pct: 0.50, reps: 1 } };
export function deloadPlan({ prev, ex, unit = 'lb', exposure = 'first' }) {
  if (!prev || prev.reps == null) return null;
  const e = exposure === 'later' ? 'later' : 'first', k = DELOAD[e], r0 = Number(prev.reps);
  const out = { reps: Math.max(1, Math.round(r0 * k.reps)), exposure: e, note: 'Deload' };
  const w0 = prev.weight == null ? null : Number(prev.weight);
  if (w0 == null) return { ...out, weight: ex?.load_type === 'weighted' ? null : 0 };
  if (ex?.load_type === 'assisted' || ex?.load_type === 'cardio' || !(w0 > 0)) return { ...out, weight: w0 };
  const inc = increment(ex, unit), r2 = x => Math.round(x * 100) / 100;
  const bottom = ex?.load_type === 'weighted' ? Math.min(w0, Math.max(inc, barFloor(ex, unit, w0))) : 0;
  const down = x => r2(Math.min(w0, Math.max(bottom, Math.floor(x / inc + 1e-9) * inc)));
  const high = down(w0 * k.pct);
  let low = down(high * 0.95); if (low >= high && high - inc >= bottom) low = r2(high - inc);
  return { ...out, weight: high, low, high };
}

/** Deload sets = 70% of the final accumulation week's (already adjusted) sets, rounded (doc §1.8; v1.21.4, was half). */
/**
 * v1.17.0 (audit T4) / v1.18.0 (audit T2): should the light week come early? A heuristic, not a diagnosis — it only
 * ever suggests, and you decide. Signals are sorted by what they point to:
 *   - local joint: joint pain rated 2+ on one muscle's work → that exercise (swap or reduce it), never "fatigue";
 *   - local muscle: one muscle still very sore (recovery 3) → that muscle's sets come down on their own (§5);
 *   - widespread: performance down with slow recovery, or very sore, across 2+ muscles (or half of 3+ rated).
 * A light week is suggested only for widespread signs that also showed the week before. Never in weeks 1–2, never
 * when the light week is already next.
 * rows: [{ week, muscle, recovery (0–3 | null), joint_pain, performance (−1/0/1 | null) }]
 */
const andList = a => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`;
export function fatigueCheck(rows, { week, weeks }) {
  const sys = r => r.recovery === 3 || (r.performance === -1 && (r.recovery ?? 0) >= 2);
  // v1.21.7 (QA audit v1.21.4 F05): only ratings up to the current week count (never a later week's), and the latest
  // rated week must be recent — the week just finished or this one. Older ratings aren't today's readiness.
  rows = (rows || []).filter(r => r.week < weeks && r.week <= week);
  const latestW = Math.max(0, ...rows.map(r => r.week));
  const inW = w => rows.filter(r => r.week === w);
  const joint = [...new Set(inW(latestW).filter(r => (r.joint_pain ?? 0) >= 2).map(r => r.muscle))];
  const severeJoint = [...new Set(inW(latestW).filter(r => (r.joint_pain ?? 0) >= 3).map(r => r.muscle))];
  const by = w => { const m = new Map(); for (const r of inW(w)) m.set(r.muscle, (m.get(r.muscle) || false) || sys(r)); return m; };
  const cur = by(latestW), prev = by(latestW - 1);
  const hit = [...cur].filter(([, f]) => f).map(([m]) => m), prevHit = [...prev].filter(([, f]) => f).map(([m]) => m);
  const local = { joint, severeJoint, muscle: hit.length === 1 ? hit : [] };
  if (!(weeks >= 4) || week < 3 || week >= weeks - 1) return { suggest: false, reason: 'not in the window', local };
  if (latestW < 2) return { suggest: false, reason: 'not enough weeks rated', local };
  if (latestW < week - 1) return { suggest: false, reason: 'not enough recent ratings', local };
  const broad = hit.length >= 2 || (cur.size >= 3 && hit.length * 2 >= cur.size);
  const repeat = prevHit.length > 0;
  return broad && repeat
    ? { suggest: true, muscles: hit, prevMuscles: prevHit, week: latestW, local,
        why: `${andList(hit)} ${hit.length > 1 ? 'were' : 'was'} still very sore or lifting less with slow recovery in week ${latestW}, and ${andList(prevHit)} in week ${latestW - 1} too — a pattern across muscles and weeks.` }
    : { suggest: false, reason: broad ? 'only one rough week' : 'signs limited to one muscle', muscles: hit, local };
}

/**
 * v1.17.0 (audit T9): estimated indirect sets — a sensitivity model, not a physiological dose. Your direct sets stay
 * the numbers the plan is built on. Each compound lift is credited to the muscles it clearly also works, at
 * `fraction` of a set (default ½; set 0 to see direct only, 1 for full credit). Pattern → { muscle: share }.
 */
export const INDIRECT_RULES = [
  { test: (n, m) => m === 'Chest' && /press|push.?up|\bdips?\b/.test(n), to: { Triceps: 1, Shoulders: 1 } },
  { test: (n, m) => m === 'Shoulders' && /press/.test(n) && !/lateral|raise|fly/.test(n), to: { Triceps: 1 } },
  { test: (n, m) => m === 'Triceps' && /\bdips?\b|close.?grip/.test(n), to: { Chest: 1 } },
  { test: (n, m) => m === 'Back' && /row|pull.?down|pull.?up|chin.?up|pulldown/.test(n), to: { Biceps: 1 } },
  { test: (n, m) => m === 'Quads' && /squat|leg press|lunge|split|step.?up|hack/.test(n) && !/sissy/.test(n), to: { Glutes: 1 } },
  { test: (n, m) => m === 'Hamstrings' && /deadlift|rdl|good ?morning/.test(n), to: { Glutes: 1 } },
  { test: (n, m) => m === 'Glutes' && /hip thrust|glute bridge/.test(n), to: { Hamstrings: 0.5 } },
];
export function indirectShares(e) {
  if (!e || e.kind !== 'compound' || e.load_type === 'cardio') return {};
  const n = (e.name || '').toLowerCase(), out = {};
  for (const r of INDIRECT_RULES) if (r.test(n, e.muscle_group)) for (const [m, v] of Object.entries(r.to)) if (m !== e.muscle_group) out[m] = Math.max(out[m] || 0, v);
  return out;
}
/** Direct and estimated indirect weekly sets per muscle for a plan (days → slots with exerciseId + sets). Each set is counted once. */
export function setBreakdown(plan, libById, fraction = 0.5) {
  const out = {}; for (const m of MUSCLES) out[m] = { direct: 0, indirect: 0 };
  for (const d of plan) for (const s of d.slots) {
    const sets = Number(s.sets) || 0, e = libById.get ? libById.get(s.exerciseId) : libById[s.exerciseId];
    if (s.muscle in out) out[s.muscle].direct += sets;
    for (const [m, v] of Object.entries(indirectShares(e))) if (m in out) out[m].indirect += sets * v * fraction;
  }
  for (const m of MUSCLES) out[m].indirect = Math.round(out[m].indirect * 10) / 10;
  return out;
}

export const DELOAD_SETS = 0.7;   // v1.21.4 (owner's rule): 70% of the last working week's sets, rounded (was half)
// n × 7 / 10 (whole-number maths) so the app and the early-light-week SQL round identically (v1.21.5).
export const deloadSets = lastWeekSets => Math.max(1, Math.round((lastWeekSets || 0) * 7 / 10));
/**
 * v1.21.4 (owner's rule) — which light-week rule a whole DAY follows. A day is a "repeat" day (half weight, same reps)
 * when most of its working sets are for muscles already trained on an earlier, not-skipped day of this light week;
 * otherwise it's a "first" day (80% weight, half the reps). Whole-day, so a muscle that shows up on many days (abs)
 * doesn't flip one exercise on an otherwise new day. Cardio doesn't count.
 * today: [{ muscle, sets }], earlier: Set of muscles trained on earlier days. Returns 'first' | 'later'.
 */
/**
 * v1.21.5 — the muscles trained on EARLIER days of this light week: days with a lower Workout number, not skipped and
 * not hidden by an early light week. days: [{ id, day_index, skipped_at, superseded_at, muscles: [name] }].
 */
/**
 * v1.21.10 (owner request): where this week's suggestions come from. Normally the same day last week; if that day was
 * skipped (or has no finished sets for an exercise), the most recent earlier week where that day WAS done.
 * Per exercise, so an exercise added later still finds its own last session. Skipped days never count.
 * rows: [{ exercise_id, target_rir, week, skipped (bool), sets: [{ set_index, weight, reps, completed_at, ... }] }]
 * Returns { exercise_id: { rir, week, sets (finished only, in order) } }.
 */
export function previousSessions(rows, thisWeek) {
  const out = {};
  for (const r of [...(rows || [])].filter(r => r.week < thisWeek && !r.skipped).sort((a, b) => b.week - a.week)) {
    if (out[r.exercise_id]) continue;
    const done = (r.sets || []).filter(z => z.completed_at).sort((a, b) => a.set_index - b.set_index);
    if (done.length) out[r.exercise_id] = { rir: r.target_rir, week: r.week, sets: done };
  }
  return out;
}
export function earlierMuscles(days, today) {
  const out = new Set();
  for (const d of days || []) {
    if (d.id === today.id || !(d.day_index < today.day_index) || d.skipped_at || d.superseded_at) continue;
    for (const m of d.muscles || []) if (m) out.add(m);
  }
  return out;
}
export function deloadDayExposure(today, earlier) {
  const rows = (today || []).filter(x => x.muscle && x.muscle !== 'Cardio');
  const total = rows.reduce((a, x) => a + Math.max(1, Number(x.sets) || 0), 0);
  const rep = rows.filter(x => earlier.has(x.muscle)).reduce((a, x) => a + Math.max(1, Number(x.sets) || 0), 0);
  return total > 0 && rep * 2 > total ? 'later' : 'first';
}
export const SESSION_CAP = 12, WEEKLY_CAP = 22;

/** Apply a delta to one muscle's exercises in a session; returns [{id, target_sets}] changes. */
// Doc §5.5 — at most +2 sets per muscle per week in total, however many sessions train it (so two sessions can't
// each add +2 and jump the week by 4). prevWeeklyTotal = that muscle's sets this week.
export const WEEKLY_STEP_CAP = 2;
export function distributeDelta(exs, delta, { sessionTotal, weeklyTotal, prevWeeklyTotal = null }) {
  if (delta > 0) delta = Math.max(0, Math.min(delta, SESSION_CAP - sessionTotal, WEEKLY_CAP - weeklyTotal,
    prevWeeklyTotal == null ? Infinity : prevWeeklyTotal + WEEKLY_STEP_CAP - weeklyTotal));
  if (!delta || !exs.length) return [];
  const list = exs.map(e => ({ id: e.id, target_sets: e.target_sets || 0 }));
  if (delta > 0) { list[list.length - 1].target_sets += delta; return [list[list.length - 1]]; }
  const changed = new Set();
  for (let left = -delta; left > 0; left--) {
    const t = [...list].reverse().find(e => e.target_sets > 1);
    if (!t) break; t.target_sets--; changed.add(t);
  }
  return [...changed];
}

// Doc §1.9 — cardio session load.
export const cardioLoad = c => (Number(c.rpe) || 0) * (Number(c.minutes) || 0);

// Volume bands (doc §6).
export function volumeBand(sets) {
  if (sets < 4) return 'low';
  if (sets < 10) return 'maintain';
  if (sets <= 20) return 'productive';
  if (sets <= 22) return 'high';
  return 'over';
}

/**
 * Week-over-week slip warnings (doc §5.4). Inputs are completed, non-deload sessions.
 * exercises: [{ key, name, muscle, weeks: [{ week, targetSets, sets: [{weight,reps,rir}], ex }] }] sorted by week
 * feedback:  [{ muscle, week, day, soreness, workload, joint_pain }] sorted oldest → newest
 */
export function slipWarnings({ exercises = [], feedback = [], bodyweight } = {}) {
  const out = [];
  const downNow = new Set();
  for (const e of exercises) {
    const w = e.weeks.filter(x => x.sets.length || x.targetSets);
    if (!w.length) continue;
    const last = w[w.length - 1];
    const done = last.sets.length;
    if (last.targetSets && done < last.targetSets) {
      out.push({ level: done <= last.targetSets / 2 ? 'bad' : 'warn', muscle: e.muscle, kind: 'missed-sets',
        msg: `${e.name}: ${done} of ${last.targetSets} sets done in week ${last.week}` });
    }
    const trends = [];
    for (let i = 1; i < w.length; i++) {
      trends.push(performanceTrend(bestE1rm(w[i].sets, w[i].ex, bodyweight), bestE1rm(w[i - 1].sets, w[i - 1].ex, bodyweight)));
    }
    const t1 = trends[trends.length - 1], t2 = trends[trends.length - 2];
    if (t1 === -1) downNow.add(e.muscle);
    if (t1 === -1 && t2 === -1) out.push({ level: 'bad', muscle: e.muscle, kind: 'strength-2wk', msg: `${e.name}: strength down two weeks in a row` });
    else if (t1 === -1) out.push({ level: 'warn', muscle: e.muscle, kind: 'strength-1wk', msg: `${e.name}: reps/load slipped vs last week` });
  }
  const byMuscle = {};
  for (const f of feedback) (byMuscle[f.muscle] = byMuscle[f.muscle] || []).push(f);
  for (const [m, list] of Object.entries(byMuscle)) {
    const recent = list.slice(-2), last = list[list.length - 1];
    if (recent.length === 2 && recent.every(f => f.soreness === 3)) out.push({ level: 'bad', muscle: m, kind: 'recovery', msg: `${m}: still sore two sessions running — recovery is lagging` });
    else if (last.soreness === 3) out.push({ level: 'warn', muscle: m, kind: 'recovery', msg: `${m}: still sore at the last session` });
    if (last.joint_pain >= 2) out.push({ level: last.joint_pain === 3 ? 'bad' : 'warn', muscle: m, kind: 'joints', msg: `${m}: joint pain reported (${last.joint_pain === 3 ? 'a lot' : 'moderate'})` });
    if (recent.length === 2 && recent.every(f => f.workload === 3)) out.push({ level: 'warn', muscle: m, kind: 'workload', msg: `${m}: workload rated "too much" twice in a row` });
  }
  if (downNow.size >= 3) out.unshift({ level: 'bad', muscle: null, kind: 'systemic',
    msg: `${downNow.size} muscles slipped this week (${[...downNow].join(', ')}) — signs of accumulated fatigue; consider deloading early` });
  const rank = { bad: 0, warn: 1 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}
