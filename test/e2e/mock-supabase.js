// 1.23.4: the explicit local test configuration (env.js): this suite talks to a fake project, never to the real database.
globalThis.__WL_TEST_ENV = { supabaseUrl: 'https://localtest000.supabase.co', supabaseKey: 'sb_publishable_LOCALTEST' };
// v1.21.19: other suites never see the What's new card (it would cover Home); whatsnew233 opts in with window.__WHATSNEW.
try { if (!window.__WHATSNEW && !localStorage.getItem('wl_whatsnew_seen:u1')) localStorage.setItem('wl_whatsnew_seen:u1', '999.0.0'); } catch {}
const meso = { id: 'm1', name: 'Whole Body Meso A', weeks: 5, days_per_week: 4, status: 'active', focus: 'whole', priorities: {} };
const ex = (id, name, mg, lt = 'weighted', kind = 'compound') => ({ id, name, muscle_group: mg, equipment: 'Machine', kind, load_type: lt, rep_min: 8, rep_max: 15, secondary: ['Triceps'], owner_id: null });
const libRaw = [ex('e1','Incline Dumbbell Press','Chest'), ex('e2','Machine Chest Press','Chest'), ex('e3','Lat Pulldown','Back'), ex('e4','Pull-Up','Back','bodyweight'),
  ex('e5','Hack Squat','Quads'), ex('e6','Leg Extension','Quads','weighted','isolation'), ex('e7','Romanian Deadlift','Hamstrings'), ex('e8','Lying Leg Curl','Hamstrings','weighted','isolation'),
  ex('e9','Hip Thrust','Glutes'), ex('e10','Dumbbell Lateral Raise','Shoulders','weighted','isolation'), ex('e11','Incline Dumbbell Curl','Biceps','weighted','isolation'),
  ex('e12','Overhead Cable Extension','Triceps','weighted','isolation'), ex('e13','Standing Calf Raise','Calves','weighted','isolation'), ex('e14','Dumbbell Shrug','Traps','weighted','isolation'),
  ex('e15','Cable Crunch','Abs','weighted','isolation'), ex('e16','Wrist Curl','Forearms','weighted','isolation'), ex('e17','Assisted Pull-Up','Back','assisted'), ex('e18','Back Squat','Quads')];
const lib = libRaw.map(e => ({ ...e, tags: e.name === 'Back Squat' || e.name === 'Hack Squat' ? ['axial'] : [] }));
const days = []; for (let w = 1; w <= 5; w++) for (let d = 1; d <= 4; d++) days.push({ id: `d${w}${d}`, week: w, day_index: d, label: 'Full Body ' + 'ABCD'[d-1], mesocycle_id: 'm1',
  started_at: w === 1 ? '2026-11-10' : null, completed_at: w === 1 ? '2026-11-10T18:00:00Z' : null, skipped_at: null });
const now = new Date().toISOString();
const wes = [
  { id: 'w1', exercise_id: 'e1', target_sets: 3, target_rir: 2, position: 1, flag: null, exercises: lib[0], sets: [{ id: 's1', set_index: 1, weight: 70, reps: 11, rir: 2, completed_at: now }, { id: 's2', set_index: 2, weight: 70, reps: 10, rir: 2, completed_at: now }] },
  { id: 'w2', exercise_id: 'e4', target_sets: 3, target_rir: 2, position: 2, flag: 'Joint pain — consider swapping this exercise', exercises: lib[3], sets: [] },
  { id: 'w3', exercise_id: 'e5', target_sets: 4, target_rir: 2, position: 3, flag: null, exercises: lib[4], sets: [] },
  { id: 'w4', exercise_id: 'e17', target_sets: 2, target_rir: 2, position: 4, flag: null, exercises: lib[16], sets: [] },
  { id: 'w5', exercise_id: 'c1', target_sets: 1, target_rir: 2, position: 5, flag: null, exercises: { id: 'c1', name: 'Assault Bike', muscle_group: 'Cardio', load_type: 'cardio', rep_min: 1, rep_max: 60 }, sets: [] },
];
const cardio = [{ id: 'c1', activity: 'Incline walk', performed_on: (() => { const x = new Date(); return new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 10); })()   /* today on the phone's own clock (the UTC date put it in next week on Sunday evenings in the Americas) */, minutes: 35, rpe: 4, distance: 1.8, distance_unit: 'mi' },
  // always one week before today (last week's bar) (was a fixed 2026-11-12, which drifted into another weekly bar as time passed)
  { id: 'c2', activity: 'Bike', performed_on: (() => { const x = new Date(); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7) - 5); return new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 10); })()   /* Wednesday of last week: the same chart bar on any weekday */, minutes: 25, rpe: 6 }];
const setsRows = [1,2,3].map(i => ({ weight: 180 + i*5, reps: 10, rir: 2, completed_at: `2026-11-0${i}T10:00:00Z`, workout_exercises: { id: 'x'+i, exercise_id: 'e5', exercises: lib[4] } }));
const wkKey = (() => { const x = new Date(); x.setHours(0,0,0,0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return new Date(x.getTime() - x.getTimezoneOffset()*60000).toISOString().slice(0,10); })();
const mk = (id, name, vals) => vals.map((e, i) => ({ exercise_id: id, name, session_id: id + 's' + i, done_at: new Date(Date.UTC(2026, 8, 28 + i * 7, 18)).toISOString(), best_e1rm: e, top_weight: Math.round(e / 1.4), top_reps: 10, n_sets: 3, rn: vals.length - i, prior_best: null }));
const fixtures = {
  'rpc:lift_recent': [...mk('e5', 'Hack Squat', [300, 310, 311, 309, 310.5]), ...mk('e1', 'Incline Dumbbell Press', [100, 110, 105, 106])],
  exercise_prefs: [], app_feedback: [],
  'rpc:create_mesocycle': 'm1',
  'rpc:switch_mesocycle': { id: 'm1' }, conditioning_logs: [], activity_sessions: [], 'rpc:save_activity_session': { id: 'as1', created: true, segments: 1 },
  'rpc:start_light_week': { week: 3, revision: 1, superseded: 8, old_weeks: 5 },
  'rpc:light_week_preview': { revision: 0, weeks: 5, light_week: 3, status: 'active', can_undo: false, ok: true, reason: null, done: 7, skipped: 1, started_unfinished: 0, not_done: 0, light_sessions: 4, removed_sessions: 8 },
  'rpc:undo_light_week': { weeks: 5, revision: 2 },
  'rpc:dashboard_stats': { tz: 'UTC', weeks: { [wkKey]: 42 }, workouts: 3, sets: 9, prs: [{ name: 'Hack Squat', pct: 2.4, date: now }], movers: [{ name: 'Hack Squat', pct: 5.4 }, { name: 'Leg Extension', pct: -1.2 }] },
  'rpc:strength_summary': [{ exercise_id: 'e5', name: 'Hack Squat', muscle_group: 'Quads', sessions: 3, first_e1rm: 245, last_e1rm: 258, last_at: now }],
  'rpc:lift_sessions': [1,2,3,4,5].map(i => ({ exercise_id: 'e5', name: 'Hack Squat', muscle_group: 'Quads', session_id: 'x'+i, done_at: `2026-11-0${i}T10:00:00Z`, best_e1rm: 240+i*5, top_weight: 180+i*5, top_reps: 10, n_sets: 3 })),
  muscle_feedback: [{ muscle_group: 'Chest', soreness: 3, workload: 3, joint_pain: 2, workout_days: { week: 1, day_index: 1 } }],
  profiles: [{ id: 'u1', display_name: 'Alex', unit: 'lb', bodyweight: 200, equipment: null, avoid_tags: [] }],
  mesocycles: [meso], exercises: lib, cardio_sessions: cardio, sets: setsRows,
  workout_days: days.map(d => ({ ...d, mesocycles: meso, workout_exercises: wes })),
  workout_exercises: wes.map(w => ({ ...w, workout_days: { id: 'd11', week: 1, day_index: 1, completed_at: '2026-11-10T18:00:00Z', mesocycle_id: 'm1' } })),
  templates: [{ id: 't1', name: 'Whole Body Split B (from A)', focus: 'whole', priorities: {}, weeks: 6, days_per_week: 2, notes: 'Same structure as A with the skull crusher swap.',
    plan: [{ label: 'Workout 1', slots: [{ muscle: 'Quads', exerciseId: 'e5', sets: 2 }, { muscle: 'Cardio', exerciseId: 'c1', sets: 1 }] }, { label: 'Workout 2', slots: [{ muscle: 'Chest', exerciseId: 'e1', sets: 2 }] }] }],
};
function builder(table) {
  let rng = null, notIn = null, inDays = null, sel = '', single = false, maybe = false, payload = null, inIds = null, statusIn = null, lim = null, del = false, eqs = [], notSup = false;
  const b = new Proxy({}, { get(_, k) {
    if (k === 'then') return (res, rej) => {
      let data = fixtures[table] || [];
      if (window.__FIX && window.__FIX[table]) data = window.__FIX[table];   // test hook: __FIX[table] replaces a fixture
      if (table === 'mesocycles' && window.__MESOS) data = window.__MESOS;   // test hook
      if (table === 'profiles' && window.__PROFILE) data = data.map(x => ({ ...x, ...window.__PROFILE }));   // test hook
      if (table === 'muscle_feedback' && window.__FB) data = window.__FB;   // test hook
      // test hook (decline vs plateau, 2026-12-30): the muscle's earlier sessions this meso, as the recovery gate reads them
      if (table === 'workout_exercises' && window.__BOTH_WEEKS && /^id, workout_day_id, exercise_id, target_sets, target_rir, position, exercises!inner\(muscle_group\)/.test(sel)) data = window.__BOTH_WEEKS;
      if (table === 'muscle_feedback' && window.__FB_HIST && /^id, performance, workout_days!inner\(week, completed_at/.test(sel)) data = window.__FB_HIST;
      // PRG-02 test hooks: the meso-wide reads for the most recent ratings (any day). __FRESH_WE = finished lift rows of
      // this meso with their day ({ id, exercise_id, workout_days: { id, week, completed_at } }); __FRESH_MF = muscle ratings
      // with their day. Without them these reads return the usual fixtures (whose days carry no finish time → ignored).
      if (table === 'workout_exercises' && window.__FRESH_WE && /^id, exercise_id, workout_days!inner\(id, week, completed_at/.test(sel)) data = window.__FRESH_WE;
      if (table === 'muscle_feedback' && window.__FRESH_MF && /^\*, workout_days!inner\(id, week, completed_at/.test(sel)) data = window.__FRESH_MF;
      if (window.__FRESH_ERR && ((table === 'workout_exercises' && /^id, exercise_id, workout_days!inner\(id, week, completed_at/.test(sel)) || (table === 'muscle_feedback' && /^\*, workout_days!inner\(id, week, completed_at/.test(sel))))
        return Promise.resolve({ data: null, error: { message: 'boom' } }).then(res, rej);   // PRG-02 test hook: those reads fail
      if (table === 'workout_days' && window.__DONE_THROUGH) data = data.map(d => d.week <= window.__DONE_THROUGH ? { ...d, started_at: '2026-11-10', completed_at: '2026-11-10T18:00:00Z' } : d);   // test hook
      if (table === 'workout_days' && window.__DAYS_PATCH) data = data.map(window.__DAYS_PATCH);   // test hook: change day states
      if (table === 'workout_exercises' && /mesocycles\(weeks, name\)/.test(sel)) data = window.__CARRY || data.map(w => w.workout_days ? { ...w, workout_days: { ...w.workout_days, mesocycle_id: 'mPrev', mesocycles: { weeks: 5, name: 'Previous Meso' } } } : w);   // test hook: week 1's carry-over from the last meso
      if (table === 'exercises' && window.__LIB_EXTRA) data = data.concat(window.__LIB_EXTRA);   // test hook: a bigger library (long Replace/Add lists)
      // test hook (PRG-04): a lift's earlier weeks of this meso — the trend trail and "the same day last week" both read them
      if (table === 'workout_exercises' && window.__HIST && (/^exercise_id, target_rir, sets\(/.test(sel) || /^id, exercise_id, target_rir, workout_day_id, sets\(/.test(sel))) data = window.__HIST;
      if (table === 'workout_exercises' && window.__WE_PATCH) data = data.map(window.__WE_PATCH);   // test hook: change workout_exercises rows (e.g. skipped_at)
      if (table === 'workout_days' && window.__SUP_AFTER) data = data.map(d => d.week > window.__SUP_AFTER ? { ...d, superseded_at: '2026-11-24T00:00:00Z' } : d);   // test hook
      if (table === 'workout_days' && notSup) data = window.__LATE_ROWS || [];   // test hook: sets on hidden days
      if (table === 'mesocycles' && window.__MESO_PATCH) data = data.map(m => ({ ...m, ...window.__MESO_PATCH }));   // test hook
      if (table === 'workout_days' && window.__MESO_PATCH) data = data.map(d => d.mesocycles ? { ...d, mesocycles: { ...d.mesocycles, ...window.__MESO_PATCH } } : d);
      if (table === 'workout_exercises' && inDays && window.__WE_BY_DAY) data = inDays.flatMap(id => wes.map(w => ({ ...w, id: w.id + '_' + id, workout_day_id: id, sets: [] })));   // test hook: each day's own rows (the hybrid preview reads every unstarted day)
      // test hook: a saved target per week (week => rir) on every lift row, wherever it is read (rows of a day, day embeds)
      if (window.__WE_RIR && table === 'workout_exercises') { const dayW = id => (days.find(d => d.id === id) || {}).week ?? (location.hash.match(/workout\/d(\d)/) || [])[1];
        data = data.map(w => w.exercises?.load_type === 'cardio' ? w : { ...w, target_rir: window.__WE_RIR(Number(dayW(w.workout_day_id)), w) }); }
      if (window.__WE_RIR && table === 'workout_days') data = data.map(d => Array.isArray(d.workout_exercises) ? { ...d, workout_exercises: d.workout_exercises.map(w => w.exercises?.load_type === 'cardio' ? w : { ...w, target_rir: window.__WE_RIR(d.week, w) }) } : d);
      if (table === 'workout_days' && notIn && !window.__LAST_DAYS) data = [{ mesocycle_id: 'mPrev', completed_at: '2026-11-24T21:00:00Z' }];   // default: the last meso before this one is 'mPrev'
      if (table === 'workout_days' && notIn && window.__LAST_DAYS) data = window.__LAST_DAYS.filter(d => !notIn.includes(d.mesocycle_id));   // test hook: the most recent finished days of other mesos (week-1 carry)
      if (table === 'workout_days' && window.__RANGE_DAYS && sel === 'id, mesocycle_id, completed_at') data = window.__RANGE_DAYS;   // test hook: finished days per meso (date lines)
      if (table === 'conditioning_logs' && window.__COND_LOGS) data = window.__COND_LOGS;   // test hook: earlier conditioning logs
      if (table === 'activity_sessions') data = data.filter(r => eqs.every(([c, v]) => !(c in r) || r[c] === v));   // v1.23.0: activity sessions honour .eq()
      if (table === 'mesocycles') { const f = eqs.find(([c]) => c === 'forked_from'); if (f) data = data.filter(m => m.forked_from === f[1]); }   // the hybrid version of a meso (none unless a test adds one)
      if (table === 'mesocycles' && window.__MESO_EXTRA) data = data.concat(window.__MESO_EXTRA).filter(m => !eqs.some(([c, v]) => (c === 'forked_from' || c === 'id') && m[c] !== v));   // test hook: more mesos (e.g. the original of a hybrid)
      if (table === 'mesocycles' && statusIn) data = data.filter(m => statusIn.includes(m.status));
      if (table === 'workout_days' && maybe && window.__FILTER_DAYS) data = data.filter(d => eqs.every(([c, v]) => !(c in d) || d[c] === v));   // test hook: maybeSingle day lookups honour .eq()
      if (table === 'mesocycles' && lim) data = data.slice(0, lim);
      if (table === 'workout_exercises' && inIds && inIds.some(id => /s\d+$/.test(id))) data = inIds.map(id => ({ id, exercises: { load_type: 'weighted' }, workout_days: { week: +id.match(/s(\d+)$/)[1] + 1, mesocycle_id: 'm0', mesocycles: { name: 'Test Meso', weeks: 8 } } }));
      if (table === 'workout_exercises' && window.__INSIGHT_MESO && inIds && inIds.some(id => /s\d+$/.test(id))) data = data.map(w => ({ ...w, workout_days: { ...w.workout_days, mesocycle_id: window.__INSIGHT_MESO } }));   // test hook: whose meso those sessions were in
      if (rng && !payload && !del) { (window.__ranges = window.__ranges || []).push([table, eqs.slice(), rng]);   // v1.25.0: paged reads ("Download my data") honour .eq() and .range()
        if (!window.__LEAK) data = data.filter(r => eqs.every(([c, v]) => r[c] === v));   // test hook: __LEAK = a server that ignores the owner filter
        data = data.slice(rng[0], rng[1] + 1); }
      if (table === 'workout_exercises' && /sets\(id\)/.test(sel) && /workout_days!inner/.test(sel)) data = window.__LATER || [];   // v1.33.0 test hook: later weeks' rows of this exercise (Remove)
      if (table === 'workout_days' && sel === 'id, completed_at, skipped_at, started_at' && window.__DAYS_OF) data = window.__DAYS_OF(data);   // v1.33.0 test hook: day states seen by the re-check just before a removal
      if (table === 'sets' && sel === 'workout_exercise_id, completed_at') data = (window.__SETS_OF || []);   // v1.33.0 test hook: sets found by the re-check just before a removal
      if (table === 'workout_exercises' && maybe) data = data.filter(r => eqs.every(([c, v]) => !(c in r) || r[c] === v));   // a single row read honours .eq()
      if (!payload && !del && window.__READ_ERR) { const e = window.__READ_ERR(table); if (e) return Promise.resolve({ data: null, error: e }).then(res, rej); }   // test hook: a read of this table fails (return an error object, or null to let it through)
      if (window.__OFFLINE) return Promise.resolve({ data: null, error: { message: 'TypeError: Failed to fetch' } }).then(res, rej);   // test hook: no signal at all
      if (payload && window.__FAIL_NET) return Promise.resolve({ data: null, error: { message: 'TypeError: Failed to fetch' } }).then(res, rej);
      if (payload && window.__REFUSE && window.__REFUSE(table, payload)) { const rms = window.__REFUSE_MS || 0;   // test hook: __REFUSE_MS = how long the refusal takes (default: at once)
        return new Promise(r => setTimeout(r, rms)).then(() => ({ data: null, error: { code: '23514', message: 'new row violates check constraint "sets_reps_check"' } })).then(res, rej); }   // test hook: server refuses (permanent)
      if (del) { if (window.__OFFLINE || window.__DEL_OFFLINE) return Promise.resolve({ data: null, error: { message: 'TypeError: Failed to fetch' } }).then(res, rej);
        (window.__deletes = window.__deletes || []).push([table, eqs, inIds]); (window.__ops = window.__ops || []).push(['delete', table, eqs]); return Promise.resolve({ data: window.__DEL_ROWS ? window.__DEL_ROWS(table, eqs) : null, error: null }).then(res, rej); }   // test hook: __DEL_ROWS = the rows a delete … select() returns   // __ops: what reached the 'server', in order
      if (table === 'app_feedback' && window.__NO_FEEDBACK) return Promise.resolve({ data: null, error: { message: 'relation "public.app_feedback" does not exist' } }).then(res, rej);
      if (payload && table === 'sets' && window.__NOVER && payload.app_version !== undefined)   // test hook: database without sets.app_version yet
        return Promise.resolve({ data: null, error: { code: '42703', message: 'column "app_version" of relation "sets" does not exist' } }).then(res, rej);
      if (payload && table === 'muscle_feedback' && window.__NOPERF2 && payload.performance === 2)   // test hook: database without the "on plan" value (PRG-01) yet
        return Promise.resolve({ data: null, error: { code: '23514', message: 'new row for relation "muscle_feedback" violates check constraint "muscle_feedback_performance_check"' } }).then(res, rej);
      if (payload && table === 'sets' && window.__NOCOL && payload.based_on !== undefined)   // test hook: database without sets.based_on yet
        return Promise.resolve({ data: null, error: { code: '42703', message: 'column "based_on" of relation "sets" does not exist' } }).then(res, rej);
      if (payload) { (window.__writes = window.__writes || []).push([table, payload, eqs]);   // eqs: an update's row filter (empty for inserts/upserts)
        const ms = window.__DELAY ? window.__DELAY(table, payload) : 0;   // test hook: slow / out-of-order responses
        // test hook: __MISSING(table, eqs) → an UPDATE that matches no row (deleted, or hidden by RLS) returns [] — like PostgREST
        const missing = window.__MISSING && window.__MISSING(table, eqs, payload);
        // test hook: __GUARD(payload) → the server's set delete guard skipped this save (upsert returns no row)
        const guarded = table === 'sets' && window.__GUARD && window.__GUARD(payload);
        const land = () => { (window.__landed = window.__landed || []).push([table, payload]); (window.__ops = window.__ops || []).push([missing || guarded ? 'noop' : 'write', table, payload]); return { data: missing || guarded ? [] : table === 'sets' ? [{ id: payload.based_on || 'new-' + payload.set_index }] : payload, error: null }; };
        return (ms ? new Promise(r => setTimeout(r, ms)).then(land) : Promise.resolve().then(land)).then(res, rej); }
      if (table === 'workout_days' && single) data = data.find(d => d.id === (location.hash.split('/')[2] || 'd21')) || data[4];
      else if (single || maybe) data = data[0] ?? null;
      return Promise.resolve({ data, error: null, count: table === 'sets' && window.__LIVE_SETS != null ? window.__LIVE_SETS : undefined })   /* test hook: head count */.then(res, rej);
    };
    if (k === 'single') return () => { single = true; return b; };
    if (k === 'upsert' || k === 'insert' || k === 'update') return (p) => { payload = Array.isArray(p) ? p[0] : p; (window.__rows = window.__rows || []).push([table, k, p]); return b; };
    if (k === 'delete') return () => { del = true; return b; };
    if (k === 'select') return (cols) => { sel = cols || ''; return b; };
    if (k === 'eq') return (col, v) => { eqs.push([col, v]); return b; };
    if (k === 'limit') return n => { lim = n; return b; };
    if (k === 'range') return (from, to) => { rng = [from, to]; return b; };
    if (k === 'not') return (col, op, val) => { if (col === 'superseded_at') notSup = true; if (col === 'mesocycle_id' && op === 'in') notIn = String(val).replace(/[()]/g, '').split(','); return b; };
    if (k === 'maybeSingle') return () => { maybe = true; return b; };
    if (k === 'in') return (col, vals) => { if (col === 'id') inIds = vals; if (col === 'status') statusIn = vals; if (col === 'workout_day_id') inDays = vals; return b; };
    return () => b;
  } });
  return b;
}
// v1.33.0 test hooks for the removal functions: __RM_REFUSE = { id: reason } (what the server refuses); __UNDO_RES = Undo's answer
function mockRemoval(fn, args) {
  if (window.__OFFLINE) return Promise.resolve({ data: null, error: { message: 'TypeError: Failed to fetch' } });
  if (window.__RPC_ERR?.[fn]) return Promise.resolve({ data: null, error: window.__RPC_ERR[fn] });
  if (fn === 'remove_planned_exercises') { const ref = window.__RM_REFUSE || {}, seen = (window.__rmSeen = window.__rmSeen || {});
    if (seen[args.p_request]) return Promise.resolve({ data: { ...seen[args.p_request], repeat: true }, error: null });
    const removed = args.p_ids.filter(i => !ref[i]); window.__rmLast = removed;
    return Promise.resolve({ data: (seen[args.p_request] = { removal_id: 'rm-' + args.p_request.slice(0, 8), removed, refused: args.p_ids.filter(i => ref[i]).map(i => ({ id: i, reason: ref[i] })) }), error: null }); }
  return Promise.resolve({ data: window.__UNDO_RES || { restored: window.__rmLast || [], not_restored: [] }, error: null });
}
export function createClient() {
  return { from: builder, rpc: (fn, args) => { window.__lastRpc = { fn, args }; (window.__rpcs = window.__rpcs || []).push({ fn, args }); if (fn === 'create_mesocycle') (window.__creates = window.__creates || []).push(args); if (fn === 'fork_mesocycle') return Promise.resolve(window.__RPC_ERR?.fork_mesocycle ? { data: null, error: window.__RPC_ERR.fork_mesocycle } : { data: args.p.dry_run ? (window.__FORK_DRY || { dry_run: true, cutoff: '2026-12-09T18:00:00Z', days: 20, exercises: 80, logged_sets: 31, partial_sets: 0, exercise_ratings: 12, muscle_ratings: 9, plan_rows: 0 }) : { id: 'm9', existing: false }, error: null });   /* test hook: __FORK_DRY = the dry-run answer (give it an id = a fork already exists) */ if (fn === 'light_week_preview' && window.__PREVIEW_SEQ?.length) return Promise.resolve({ data: window.__PREVIEW_SEQ.shift(), error: null }); if (fn === 'remove_planned_exercises' || fn === 'undo_exercise_removal') return mockRemoval(fn, args); const err = window.__RPC_ERR?.[fn]; if (err) return Promise.resolve({ data: null, error: err }); return builder('rpc:' + fn); }, auth: { getSession: async () => ({ data: { session: { user: { id: window.__UID || 'u1', email: 'alex@example.com', user_metadata: window.__META || {} } } } }),   /* test hook: __META = the account's user metadata */
    updateUser: async (u) => { (window.__metaWrites = window.__metaWrites || []).push(u); if (window.__FAIL_NET) return { data: { user: null }, error: new TypeError('Failed to fetch') }; if (window.__UPDATE_ERR) return { data: { user: null }, error: window.__UPDATE_ERR }; if (u && u.data) window.__META = { ...(window.__META || {}), ...u.data }; return { data: { user: { id: window.__UID || 'u1', email: 'alex@example.com', user_metadata: window.__META || {} } }, error: null }; },   /* updateUser merges data into the metadata, like supabase-js; __UPDATE_ERR forces a refusal */
      // test hook: __UID = who is signed in
    onAuthStateChange(cb) { window.__authEmit = (evt, uid = 'u1') => cb(evt, uid ? { user: { id: uid, email: 'alex@example.com' } } : null); }, signOut: async () => {} } };
}
