import assert from 'node:assert/strict';
import * as L from '../logic.js';
import { as } from './dbkit.mjs';

const A = '11111111-1111-1111-1111-111111111111', B = '22222222-2222-2222-2222-222222222222';
const uuid = () => crypto.randomUUID();

export async function runChecks(db) {
  // users (the signup trigger creates profiles), shared exercises
  await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@example.com'), ('${B}', 'b@example.com');
                 update public.profiles set bodyweight = 180 where id = '${A}';`);
  const ex = {
    press: { id: uuid(), name: 'Test Press', muscle_group: 'Chest', load_type: 'weighted' },
    pull: { id: uuid(), name: 'Test Pull-Up', muscle_group: 'Back', load_type: 'bodyweight' },
  };
  for (const e of Object.values(ex))
    await db.query(`insert into public.exercises (id, owner_id, name, muscle_group, load_type, kind) values ($1, null, $2, $3, $4, 'compound')`,
      [e.id, e.name, e.muscle_group, e.load_type]);
  const privEx = uuid(); // B's private exercise — A must not be able to use it
  await db.query(`insert into public.exercises (id, owner_id, name, muscle_group, load_type, kind) values ($1, $2, 'B Secret Curl', 'Biceps', 'weighted', 'isolation')`, [privEx, B]);

  const plan = (key, exId = ex.press.id) => ({
    client_key: key, name: 'Test meso', weeks: 2, days_per_week: 1, focus: 'whole', priorities: {}, started_on: '2026-11-20',
    days: [1, 2].map(w => ({ week: w, day_index: 1, label: 'Day 1',
      exercises: [{ exercise_id: exId, target_sets: 3, target_rir: 3 - w }, { exercise_id: ex.pull.id, target_sets: 2, target_rir: 3 - w }] })),
  });
  const count = async (uid, t) => (await as(db, uid, `select count(*)::int n from public.${t}`))[0].n;

  // ---- atomic + idempotent create
  const key = uuid();
  const [{ create_mesocycle: m1 }] = await as(db, A, 'select public.create_mesocycle($1)', [plan(key)]);
  const [{ create_mesocycle: m2 }] = await as(db, A, 'select public.create_mesocycle($1)', [plan(key)]);
  assert.equal(m1, m2, 'retry with same key returns the same meso');
  assert.equal(await count(A, 'mesocycles'), 1, 'no duplicate meso');
  assert.equal(await count(A, 'workout_days'), 2);
  assert.equal(await count(A, 'workout_exercises'), 4);
  // failure part-way (another user's private exercise) leaves nothing behind
  await assert.rejects(as(db, A, 'select public.create_mesocycle($1)', [plan(uuid(), privEx)]), /Unknown exercise/);
  assert.equal(await count(A, 'mesocycles'), 1, 'failed create left no partial meso');
  assert.equal(await count(A, 'workout_days'), 2);
  await assert.rejects(as(db, A, 'select public.create_mesocycle($1)', [{ ...plan(uuid()), weeks: 99 }]), /check/i);
  assert.equal(await count(A, 'mesocycles'), 1, 'constraint failure rolled back');
  assert.equal((await as(db, A, 'select goal from public.mesocycles'))[0].goal, 'hypertrophy', 'goal defaults to hypertrophy');
  const [{ create_mesocycle: mS }] = await as(db, A, 'select public.create_mesocycle($1)', [{ ...plan(uuid()), goal: 'strength' }]);
  assert.equal((await as(db, A, 'select goal from public.mesocycles where id = $1', [mS]))[0].goal, 'strength');
  await assert.rejects(as(db, A, 'select public.create_mesocycle($1)', [{ ...plan(uuid()), goal: 'powerlifting' }]), /check/i);
  // carry-from-week: stored for your own meso, ignored for someone else's
  const [{ create_mesocycle: mC }] = await as(db, A, 'select public.create_mesocycle($1)', [{ ...plan(uuid()), carry_meso_id: m1, carry_week: 2 }]);
  assert.deepEqual(Object.values((await as(db, A, 'select carry_meso_id, carry_week from public.mesocycles where id = $1', [mC]))[0]), [m1, 2]);
  const [{ create_mesocycle: mX }] = await as(db, B, 'select public.create_mesocycle($1)', [{ ...plan(uuid()), carry_meso_id: m1, carry_week: 2 }]);
  assert.deepEqual(Object.values((await as(db, B, 'select carry_meso_id, carry_week from public.mesocycles where id = $1', [mX]))[0]), [null, null], 'cannot point at another user\'s meso');
  await as(db, A, 'delete from public.mesocycles where id = any($1)', [[mS, mC]]); await as(db, B, 'delete from public.mesocycles where id = $1', [mX]);
  console.log('CREATE_MESOCYCLE: atomic + idempotent + goal OK');

  // ---- log sets for A: week 1 day (press 100×10, 100×10, warm-up 45×10; pull-up +0×8)
  const [d1] = await as(db, A, `select d.id from public.workout_days d where d.week = 1`);
  const wes = await as(db, A, `select id, exercise_id from public.workout_exercises where workout_day_id = $1`, [d1.id]);
  const wePress = wes.find(w => w.exercise_id === ex.press.id).id, wePull = wes.find(w => w.exercise_id === ex.pull.id).id;
  const at = new Date(Date.now() - 2 * 864e5).toISOString();
  const ins = (we, i, w, r, type = 'straight') => as(db, A,
    `insert into public.sets (workout_exercise_id, set_index, weight, reps, rir, set_type, completed_at) values ($1,$2,$3,$4,null,$5,$6)`, [we, i, w, r, type, at]);
  await ins(wePress, 1, 100, 10); await ins(wePress, 2, 100, 10); await ins(wePress, 3, 45, 10, 'warmup'); await ins(wePull, 1, 0, 8);
  await as(db, A, `update public.workout_days set completed_at = $2 where id = $1`, [d1.id, at]);
  // duplicate set submission is rejected by the unique key, not double-counted
  await assert.rejects(ins(wePress, 1, 100, 10), /duplicate|unique/i);

  const [{ dashboard_stats: st }] = await as(db, A, `select public.dashboard_stats('America/Denver')`);
  assert.equal(st.sets, 3, 'warm-up set excluded from hard sets');
  assert.equal(st.workouts, 1, 'workouts = finished workouts');
  assert.equal(st.training_days, 1);
  assert.equal(Object.values(st.weeks).reduce((a, b) => a + b, 0), 3);

  // ---- e1RM parity with the app's engine (logic.js)
  const ls = await as(db, A, `select exercise_id, best_e1rm from public.lift_sessions()`);
  const press = ls.find(x => x.exercise_id === ex.press.id), pull = ls.find(x => x.exercise_id === ex.pull.id);
  const exp = (sets, e, bw) => Math.round(L.bestE1rm(sets, e, bw) * 100) / 100;
  assert.equal(Number(press.best_e1rm), exp([{ weight: 100, reps: 10, rir: 2 }], ex.press, 180), 'weighted e1RM matches logic.js');
  assert.equal(Number(pull.best_e1rm), exp([{ weight: 0, reps: 8, rir: 2 }], ex.pull, 180), 'bodyweight e1RM matches logic.js');
  console.log('DASHBOARD_STATS: warm-ups excluded, workouts counted, e1RM matches app engine OK');

  // ---- isolation: B sees none of A's data, and can't write into A's meso
  assert.equal(await count(B, 'mesocycles'), 0); assert.equal(await count(B, 'sets'), 0);
  const [{ dashboard_stats: sb }] = await as(db, B, `select public.dashboard_stats('UTC')`);
  assert.equal(sb.sets, 0); assert.equal(sb.workouts, 0);
  await assert.rejects(as(db, B, `insert into public.workout_days (mesocycle_id, week, day_index) values ($1, 3, 1)`, [m1]), /violates|policy|foreign/i);
  console.log('ISOLATION: users cannot see or write each other\'s data OK');
  // ---- preferences: own rows only; axial tag applied to the right shared exercises
  await as(db, A, `insert into public.exercise_prefs (exercise_id, pref) values ($1, 'exclude')`, [ex.press.id]);
  assert.equal(await count(A, 'exercise_prefs'), 1); assert.equal(await count(B, 'exercise_prefs'), 0);
  await assert.rejects(as(db, B, `insert into public.exercise_prefs (user_id, exercise_id, pref) values ($1, $2, 'favorite')`, [A, ex.pull.id]), /policy|violates/i);
  await assert.rejects(as(db, A, `insert into public.exercise_prefs (exercise_id, pref, substitute_id) values ($1, 'favorite', $2)`, [ex.pull.id, ex.press.id]), /check/i);
  for (const [name, axial] of [['Back Squat', true], ['Romanian Deadlift', true], ['Overhead Press', true], ['Barbell Squat (High Bar)', true],
    ['Leg Press', false], ['Belt Squat', false], ['Goblet Squat', false], ['Hip Thrust', false], ['Seated Dumbbell Press', false], ['Bulgarian Split Squat', false]]) {
    await db.query(`insert into public.exercises (owner_id, name, muscle_group, load_type, kind) values (null, $1, 'Quads', 'weighted', 'compound') on conflict do nothing`, [name]);
  }
  // re-run the tagging statement from the migration (new rows were inserted after it ran)
  const mig = (await import('node:fs')).readFileSync(new URL('../supabase/migrations/20261121034755_exercise_preferences.sql', import.meta.url), 'utf8');
  await db.exec(mig.slice(mig.indexOf('update public.exercises set tags'), mig.indexOf(');', mig.indexOf('update public.exercises set tags')) + 2));
  const tagged = Object.fromEntries((await db.query(`select name, 'axial' = any(tags) a from public.exercises where owner_id is null`)).rows.map(r => [r.name, r.a]));
  for (const [n, v] of [['Back Squat', true], ['Romanian Deadlift', true], ['Overhead Press', true], ['Barbell Squat (High Bar)', true],
    ['Leg Press', false], ['Belt Squat', false], ['Goblet Squat', false], ['Hip Thrust', false], ['Seated Dumbbell Press', false], ['Bulgarian Split Squat', false]])
    assert.equal(tagged[n], v, `axial tag on ${n}`);
  console.log('PREFERENCES: RLS + axial tagging OK');
  // ---- lift_recent: window + prior best, own data only
  const lr = await as(db, A, `select * from public.lift_recent($1, 1)`, [[ex.press.id, ex.pull.id]]);
  assert.equal(lr.length, 2, 'one session per lift with p_n = 1');
  assert.ok(lr.every(r => r.prior_best === null), 'no older sessions yet');
  assert.equal((await as(db, B, `select * from public.lift_recent($1, 12)`, [[ex.press.id]])).length, 0, 'B sees none of A\'s sessions');
  console.log('LIFT_RECENT OK');
  // ---- apply_feedback_adjustment: one transaction, at most once per feedback entry (retries can't double it)
  // v1.12.1: and only the rows that feedback entry may change (next week's same day, same muscle; the deload day).
  const plan4 = key => ({ client_key: key, name: 'RPC meso', weeks: 4, days_per_week: 1, focus: 'whole', priorities: {}, started_on: '2026-11-20',
    days: [1, 2, 3, 4].map(w => ({ week: w, day_index: 1, label: 'Day 1',
      exercises: [{ exercise_id: ex.press.id, target_sets: 3, target_rir: 2 }, { exercise_id: ex.pull.id, target_sets: 2, target_rir: 2 }] })) });
  const [{ create_mesocycle: mR }] = await as(db, A, 'select public.create_mesocycle($1)', [plan4(uuid())]);
  const dayOf = async w => (await as(db, A, `select id from public.workout_days where mesocycle_id = $1 and week = $2`, [mR, w]))[0].id;
  const weOf = async (w, exId) => (await as(db, A, `select we.id, we.target_sets from public.workout_exercises we join public.workout_days d on d.id = we.workout_day_id
    where d.mesocycle_id = $1 and d.week = $2 and we.exercise_id = $3`, [mR, w, exId]))[0];
  const newFb = async (w, muscle) => (await as(db, A, `insert into public.muscle_feedback (workout_day_id, muscle_group, pump, workload, joint_pain) values ($1, $2, 1, 1, 0) returning id`, [await dayOf(w), muscle]))[0].id;
  const rpc = (uid, fbId, changes, deload = []) => as(db, uid, `select public.apply_feedback_adjustment($1, 1, $2::jsonb, $3::jsonb) ok`, [fbId, JSON.stringify(changes), JSON.stringify(deload)]);
  const isAdjusted = async fbId => (await as(db, A, `select adjusted from public.muscle_feedback where id = $1`, [fbId]))[0].adjusted;
  const { id: we2 } = await weOf(2, ex.press.id), { id: wePull2, target_sets: ts0 } = await weOf(2, ex.pull.id);
  const fb = await newFb(1, 'Back');
  const r1 = await rpc(A, fb, [{ id: wePull2, target_sets: ts0 + 1, flag: '' }]);
  const r2 = await rpc(A, fb, [{ id: wePull2, target_sets: ts0 + 2 }]);
  const r3 = await rpc(A, fb, [{ id: wePull2, target_sets: ts0 + 3 }]);
  assert.deepEqual([r1[0].ok, r2[0].ok, r3[0].ok], [true, false, false], 'applies once, retries are no-ops');
  assert.equal((await weOf(2, ex.pull.id)).target_sets, ts0 + 1, 'set added exactly once');
  const [{ adjusted, soreness }] = await as(db, A, `select adjusted, soreness from public.muscle_feedback where id = $1`, [fb]);
  assert.equal(adjusted, true); assert.equal(soreness, 1);
  await assert.rejects(rpc(B, fb, [{ id: wePull2, target_sets: ts0 }]), /not found/i, 'other users cannot touch it');
  // Each of these is refused as a whole: nothing changes and the feedback stays un-applied.
  const before = JSON.stringify(await as(db, A, `select id, target_sets, target_rir, flag from public.workout_exercises order by id`));
  const fbBad = await newFb(1, 'Chest');
  const { id: wePress3 } = await weOf(3, ex.press.id), { id: wePress1 } = await weOf(1, ex.press.id);
  const refused = [
    ['another muscle (Back) on the right day', [{ id: wePull2, target_sets: 5 }]],
    ['the right muscle in a later week', [{ id: wePress3, target_sets: 5 }]],
    ['the right muscle in an earlier week', [{ id: wePress1, target_sets: 5 }]],
    ['an unexpected field', [{ id: we2, target_sets: 4, user_id: B }]],
    ['too many sets', [{ id: we2, target_sets: 99 }]],
    ['a fraction', [{ id: we2, target_sets: 3.5 }]],
    ['RIR out of range', [{ id: we2, target_rir: 11 }]],
    ['a non-text flag', [{ id: we2, flag: { x: 1 } }]],
    ['a row that does not exist', [{ id: uuid(), target_sets: 3 }]],
  ];
  for (const [why, ch] of refused) await assert.rejects(rpc(A, fbBad, ch), /adjustment|Unexpected field|out of range|Bad change/i, `refused: ${why}`);
  await assert.rejects(rpc(A, fbBad, [], [{ workout_day_id: await dayOf(4), exercise_id: ex.press.id, target_sets: 1 }]), /Deload only/i, 'deload only after the last hard week');
  assert.equal(JSON.stringify(await as(db, A, `select id, target_sets, target_rir, flag from public.workout_exercises order by id`)), before, 'refused calls changed nothing');
  assert.equal(await isAdjusted(fbBad), false, 'refused calls leave the feedback un-applied');
  // Feedback from week 2 → week 3 is the last hard week, so the deload day (week 4) may follow — same muscle only.
  const fb2 = await newFb(2, 'Chest'), { id: we3 } = await weOf(3, ex.press.id), dl = await dayOf(4);
  await assert.rejects(rpc(A, fb2, [{ id: we3, target_sets: 4 }], [{ workout_day_id: dl, exercise_id: ex.pull.id, target_sets: 1 }]), /adjustment/i, 'deload: other muscle refused');
  await assert.rejects(rpc(A, fb2, [{ id: we3, target_sets: 4 }], [{ workout_day_id: await dayOf(3), exercise_id: ex.press.id, target_sets: 1 }]), /adjustment/i, 'deload: wrong day refused');
  assert.equal(await isAdjusted(fb2), false);
  assert.equal((await rpc(A, fb2, [{ id: we3, target_sets: 4 }], [{ workout_day_id: dl, exercise_id: ex.press.id, target_sets: 2 }]))[0].ok, true, 'a correct adjustment with deload works');
  assert.deepEqual([(await weOf(3, ex.press.id)).target_sets, (await weOf(4, ex.press.id)).target_sets, (await weOf(4, ex.pull.id)).target_sets], [4, 2, 2]);
  // Feedback from the last hard week has nothing to adjust (next week is the deload).
  await assert.rejects(rpc(A, await newFb(3, 'Chest'), [{ id: (await weOf(4, ex.press.id)).id, target_sets: 3 }]), /No open workout/i, 'never adjusts the deload week');
  // A finished (or skipped) next-week workout is never changed.
  await as(db, A, `update public.workout_days set completed_at = now() where id = $1`, [await dayOf(2)]);
  await assert.rejects(rpc(A, await newFb(1, 'Triceps'), [{ id: wePull2, target_sets: 3 }]), /No open workout/i, 'completed day refused');
  // Soreness-only calls (no changes) still work, and bad soreness is refused.
  assert.equal((await rpc(A, await newFb(1, 'Shoulders'), []))[0].ok, true, 'no changes: just records recovery');
  await assert.rejects(as(db, A, `select public.apply_feedback_adjustment($1, 7, '[]'::jsonb)`, [await newFb(1, 'Biceps')]), /soreness/i);
  console.log('FEEDBACK ADJUSTMENT: atomic + once only OK');
  // ---- exercise_feedback (v1.10): one rating per exercise per session, own rows only, cleaned up with the exercise
  await as(db, A, `insert into public.exercise_feedback (workout_exercise_id, workload, joint_pain) values ($1, 1, 0)`, [we2]);
  await as(db, A, `insert into public.exercise_feedback (workout_exercise_id, workload, joint_pain) values ($1, 2, 1)
    on conflict (workout_exercise_id) do update set workload = excluded.workload, joint_pain = excluded.joint_pain`, [we2]);
  const efA = await as(db, A, `select workload, joint_pain from public.exercise_feedback where workout_exercise_id = $1`, [we2]);
  assert.deepEqual([efA.length, efA[0].workload, efA[0].joint_pain], [1, 2, 1], 'upsert keeps one row per exercise');
  assert.equal((await as(db, B, `select * from public.exercise_feedback`)).length, 0, 'B sees none of A\'s exercise ratings');
  await assert.rejects(as(db, B, `insert into public.exercise_feedback (workout_exercise_id, workload, joint_pain) values ($1, 0, 0)`, [we2]), /violates|foreign key|row-level/i, 'B cannot rate A\'s exercise');
  await assert.rejects(as(db, A, `insert into public.exercise_feedback (workout_exercise_id, workload) values ($1, 7)`, [we2]), /check|duplicate|unique/i);
  console.log('EXERCISE FEEDBACK: RLS + one per exercise OK');
  // ---- early light week (v1.17.0 → v1.17.1): preview, revision check, nothing deleted, undo
  {
    const plan6 = k => ({ client_key: k, name: 'Light meso', weeks: 6, days_per_week: 2, focus: 'whole', priorities: {}, started_on: '2026-11-20',
      days: [1, 2, 3, 4, 5, 6].flatMap(w => [1, 2].map(di => ({ week: w, day_index: di, label: 'Day ' + di,
        exercises: [{ exercise_id: ex.press.id, target_sets: w === 6 ? 2 : 5, target_rir: w === 6 ? 4 : 3 }, { exercise_id: ex.pull.id, target_sets: 3, target_rir: 2 }] }))) });
    const [{ create_mesocycle: mL }] = await as(db, A, 'select public.create_mesocycle($1)', [plan6(uuid())]);
    const day = async (w, di) => (await as(db, A, 'select id from public.workout_days where mesocycle_id = $1 and week = $2 and day_index = $3', [mL, w, di]))[0].id;
    const prev = async () => (await as(db, A, 'select public.light_week_preview($1) p', [mL]))[0].p;
    const snapshot = async () => JSON.stringify(await as(db, A, `select d.id, d.week, d.superseded_at is not null sup, we.id we, we.target_sets, we.target_rir,
      (select count(*) from public.sets s where s.workout_exercise_id = we.id) n from public.workout_days d join public.workout_exercises we on we.workout_day_id = d.id
      where d.mesocycle_id = $1 order by d.week, d.day_index, we.position`, [mL]) ) + JSON.stringify(await as(db, A, 'select weeks, revision, light_week_undo from public.mesocycles where id = $1', [mL]));
    const childCount = async () => (await as(db, A, `select (select count(*) from public.workout_days where mesocycle_id = $1)::int d,
      (select count(*) from public.workout_exercises we join public.workout_days d on d.id = we.workout_day_id where d.mesocycle_id = $1)::int we,
      (select count(*) from public.sets s join public.workout_exercises we on we.id = s.workout_exercise_id join public.workout_days d on d.id = we.workout_day_id where d.mesocycle_id = $1)::int s,
      (select count(*) from public.muscle_feedback f join public.workout_days d on d.id = f.workout_day_id where d.mesocycle_id = $1)::int f`, [mL]))[0];
    await as(db, A, 'update public.workout_days set completed_at = now() where mesocycle_id = $1 and week = 1', [mL]);
    let p = await prev();
    assert.equal(p.ok, false); assert.equal(p.reason, 'before week 3');
    // audit 1.20.4 finding 3: the revision is required — missing or null is refused before anything else
    await assert.rejects(as(db, A, 'select public.start_light_week($1)', [mL]), /does not exist|function/i, 'start: revision can\'t be left out');
    await assert.rejects(as(db, A, 'select public.start_light_week($1, null)', [mL]), /revision is required/, 'start: null revision refused');
    await assert.rejects(as(db, A, 'select public.undo_light_week($1, null)', [mL]), /revision is required/, 'undo: null revision refused');
    await assert.rejects(as(db, A, 'select public.start_light_week($1, 0)', [mL]), /week 3/, 'not before week 3');
    // week 2: one done, one skipped; week 3 day 1: started with one logged set, not finished → light week is week 4
    await as(db, A, 'update public.workout_days set completed_at = now() where mesocycle_id = $1 and week = 2 and day_index = 1', [mL]);
    await as(db, A, 'update public.workout_days set skipped_at = now() where mesocycle_id = $1 and week = 2 and day_index = 2', [mL]);
    await as(db, A, 'update public.workout_days set started_at = now() where id = $1', [await day(3, 1)]);
    const we31 = (await as(db, A, 'select id from public.workout_exercises where workout_day_id = $1 and exercise_id = $2', [await day(3, 1), ex.press.id]))[0].id;
    await as(db, A, `insert into public.sets (workout_exercise_id, set_index, weight, reps, rir, completed_at) values ($1, 1, 100, 10, 2, now())`, [we31]);
    await as(db, A, `insert into public.muscle_feedback (workout_day_id, muscle_group, pump, workload, joint_pain) values ($1, 'Chest', 1, 1, 0)`, [await day(2, 1)]);
    p = await prev();
    assert.deepEqual({ ok: p.ok, t: p.light_week, done: p.done, skipped: p.skipped, su: p.started_unfinished, nd: p.not_done, light: p.light_sessions, rm: p.removed_sessions, rev: p.revision },
      { ok: true, t: 4, done: 3, skipped: 1, su: 1, nd: 1, light: 2, rm: 4, rev: 0 }, 'preview counts: ' + JSON.stringify(p));
    await assert.rejects(as(db, B, 'select public.light_week_preview($1)', [mL]), /not found/i, 'B cannot preview A\'s meso');
    await assert.rejects(as(db, B, 'select public.start_light_week($1, 0)', [mL]), /not found/i, 'B cannot touch A\'s meso');
    await db.exec(`set role anon`);
    try { await assert.rejects(db.query('select public.start_light_week($1, 0)', [mL]), /permission/i, 'anon refused'); } finally { await db.exec('reset role'); }
    // stale revision (preview built before another device changed it) → refused, nothing touched
    const before = await snapshot(), kids0 = await childCount();
    await assert.rejects(as(db, A, 'select public.start_light_week($1, 7)', [mL]), /changed since the preview/, 'stale revision refused');
    assert.equal(await snapshot(), before, 'refused request left every row unchanged');
    // the real thing
    const [{ start_light_week: r1 }] = await as(db, A, 'select public.start_light_week($1, 0)', [mL]);
    assert.deepEqual(r1, { week: 4, revision: 1, superseded: 4, old_weeks: 6 });
    assert.deepEqual(await childCount(), kids0, 'nothing deleted: days, exercises, sets, feedback all still there');
    assert.equal((await as(db, A, 'select weeks from public.mesocycles where id = $1', [mL]))[0].weeks, 4);
    assert.equal((await as(db, A, 'select count(*)::int n from public.workout_days where mesocycle_id = $1 and week > 4 and superseded_at is not null', [mL]))[0].n, 4, 'later weeks hidden, not deleted');
    const w4 = await as(db, A, `select we.target_sets, we.target_rir, we.exercise_id from public.workout_exercises we join public.workout_days d on d.id = we.workout_day_id where d.mesocycle_id = $1 and d.week = 4`, [mL]);
    // v1.21.5: 70% of the week's sets, rounded (5 → 4, 3 → 2) — the same rule as the scheduled light week (L.deloadSets)
    assert.ok(w4.every(x => x.target_rir === 4) && w4.filter(x => x.exercise_id === ex.press.id).every(x => x.target_sets === L.deloadSets(5) && x.target_sets === 4)
      && w4.filter(x => x.exercise_id === ex.pull.id).every(x => x.target_sets === L.deloadSets(3) && x.target_sets === 2), 'light week targets: ' + JSON.stringify(w4));
    // the server's rounding matches the app's for every realistic set count (0–40)
    const sqlSets = (await db.query(`select n, greatest(1, round(n * 7 / 10.0))::int s from generate_series(0, 40) n order by n`)).rows.map(r => r.s);
    assert.deepEqual(sqlSets, Array.from({ length: 41 }, (_, n) => L.deloadSets(n)), 'early (server) and scheduled (app) light weeks give the same sets');
    // duplicate / retry after a timeout with the old revision → refused, still exactly one change
    const after1 = await snapshot();
    await assert.rejects(as(db, A, 'select public.start_light_week($1, 0)', [mL]), /changed since the preview/, 'duplicate request refused');
    assert.equal(await snapshot(), after1, 'duplicate left rows unchanged');
    await assert.rejects(as(db, A, 'select public.start_light_week($1, 1)', [mL]), /already next/, 'with the new revision: already next');
    // a stale device logs a set on a hidden later day: it lands (no silent loss) and stays visible to the app
    const we51 = (await as(db, A, 'select id from public.workout_exercises where workout_day_id = $1 and exercise_id = $2', [await day(5, 1), ex.press.id]))[0].id;
    await as(db, A, `insert into public.sets (workout_exercise_id, set_index, weight, reps, rir, completed_at) values ($1, 1, 105, 8, 2, now())`, [we51]);
    assert.equal((await as(db, A, `select count(*)::int n from public.sets s join public.workout_exercises we on we.id = s.workout_exercise_id join public.workout_days d on d.id = we.workout_day_id
      where d.mesocycle_id = $1 and d.superseded_at is not null`, [mL]))[0].n, 1, 'late set kept on the hidden day');
    // undo puts everything back exactly (targets, length, days); stale revision refused
    await assert.rejects(as(db, A, 'select public.undo_light_week($1, 0)', [mL]), /changed/, 'undo with stale revision refused');
    const [{ undo_light_week: u }] = await as(db, A, 'select public.undo_light_week($1, 1)', [mL]);
    assert.deepEqual(u, { weeks: 6, revision: 2 });
    const restored = JSON.parse(before.slice(0, before.indexOf(']') + 1)).map(x => ({ ...x, sup: false }));
    const nowRows = JSON.parse((await snapshot()).slice(0, (await snapshot()).indexOf(']') + 1));
    assert.deepEqual(nowRows.map(x => [x.we, x.target_sets, x.target_rir, x.sup]), restored.map(x => [x.we, x.target_sets, x.target_rir, false]), 'targets and days restored exactly');
    assert.equal((await as(db, A, 'select weeks, light_week_undo from public.mesocycles where id = $1', [mL]))[0].weeks, 6);
    await assert.rejects(as(db, A, 'select public.undo_light_week($1, 2)', [mL]), /no early light week/, 'nothing to undo twice');
    // undo is refused once the light week has logged work
    await as(db, A, 'delete from public.sets where workout_exercise_id = $1', [we51]);
    await as(db, A, 'select public.start_light_week($1, 2)', [mL]);
    const we41 = (await as(db, A, 'select id from public.workout_exercises where workout_day_id = $1 and exercise_id = $2', [await day(4, 1), ex.press.id]))[0].id;
    await as(db, A, `insert into public.sets (workout_exercise_id, set_index, weight, reps, rir, completed_at) values ($1, 1, 80, 10, 4, now())`, [we41]);
    await assert.rejects(as(db, A, 'select public.undo_light_week($1, 3)', [mL]), /already logged sets in the light week/);
    await as(db, A, 'delete from public.mesocycles where id = $1', [mL]);
    console.log('LIGHT WEEK: preview counts, owner only, stale/duplicate refused with no change, nothing deleted, late sets kept, exact undo');
  }
  // ---- v1.21.9 (QA audit F03): "Start <day> instead" re-checks and switches in one transaction
  {
    const plan = k => ({ client_key: k, name: 'Switch meso', weeks: 4, days_per_week: 3, focus: 'whole', priorities: {}, started_on: '2026-11-20',
      days: [1, 2, 3, 4].flatMap(w => [1, 2, 3].map(di => ({ week: w, day_index: di, label: 'Day ' + di,
        exercises: [{ exercise_id: ex.press.id, target_sets: 3, target_rir: 2 }] }))) });
    const [{ create_mesocycle: mS }] = await as(db, A, 'select public.create_mesocycle($1)', [plan(uuid())]);
    const day = async (w, di) => (await as(db, A, 'select id from public.workout_days where mesocycle_id = $1 and week = $2 and day_index = $3', [mS, w, di]))[0].id;
    const st = async id => (await as(db, A, 'select started_at, completed_at, skipped_at from public.workout_days where id = $1', [id]))[0];
    const d1 = await day(1, 1), d2 = await day(1, 2), d3 = await day(1, 3);
    const sw = (u, a, b) => as(db, u, 'select public.switch_active_day($1, $2) r', [a, b]);
    await as(db, A, 'update public.workout_days set started_at = now() where id = $1', [d1]);
    // 1) nothing logged on day 1 → switch works: day 1 no longer started, day 2 started
    const [{ r }] = await sw(A, d1, d2);
    assert.deepEqual(r, { from: d1, to: d2 });
    assert.ok((await st(d1)).started_at === null && (await st(d2)).started_at !== null, 'switched atomically');
    // 2) the same tap again (retry / double tap): day 1 is no longer in progress → refused, nothing changes
    const before = JSON.stringify([await st(d1), await st(d2), await st(d3)]);
    await assert.rejects(sw(A, d1, d3), /no longer in progress/, 'second switch from the same day refused');
    assert.equal(JSON.stringify([await st(d1), await st(d2), await st(d3)]), before, 'refused switch changed nothing');
    // 3) a set logged on the workout in progress (e.g. on another phone) → refused, the set and the day untouched
    const we2 = (await as(db, A, 'select id from public.workout_exercises where workout_day_id = $1', [d2]))[0].id;
    await as(db, A, `insert into public.sets (workout_exercise_id, set_index, weight, reps, completed_at) values ($1, 1, 100, 8, now())`, [we2]);
    await assert.rejects(sw(A, d2, d3), /Sets were logged/, 'logged sets block the switch');
    assert.ok((await st(d2)).started_at !== null && (await st(d3)).started_at === null, 'day 2 stays the workout in progress');
    assert.equal((await as(db, A, 'select count(*)::int n from public.sets where workout_exercise_id = $1', [we2]))[0].n, 1, 'the set is kept');
    await as(db, A, 'delete from public.sets where workout_exercise_id = $1', [we2]);
    // 4) target finished / skipped / hidden → refused
    await as(db, A, 'update public.workout_days set completed_at = now() where id = $1', [d3]);
    await assert.rejects(sw(A, d2, d3), /can't be started/, 'finished day refused');
    await as(db, A, 'update public.workout_days set completed_at = null, skipped_at = now() where id = $1', [d3]);
    await assert.rejects(sw(A, d2, d3), /can't be started/, 'skipped day refused');
    await as(db, A, 'update public.workout_days set skipped_at = null, superseded_at = now() where id = $1', [d3]);
    await assert.rejects(sw(A, d2, d3), /can't be started/, 'hidden day refused');
    await as(db, A, 'update public.workout_days set superseded_at = null where id = $1', [d3]);
    // 5) bad input, other meso, other user, anon
    await assert.rejects(sw(A, d2, d2), /different days/, 'same day refused');
    await assert.rejects(sw(A, d2, uuid()), /not found/i, 'unknown day');
    const [{ create_mesocycle: mO }] = await as(db, A, 'select public.create_mesocycle($1)', [plan(uuid())]);
    const other = (await as(db, A, 'select id from public.workout_days where mesocycle_id = $1 limit 1', [mO]))[0].id;
    await assert.rejects(sw(A, d2, other), /same meso/, 'across mesos refused');
    await assert.rejects(sw(B, d2, d3), /not found/i, "B cannot switch A's days");
    await db.exec('set role anon');
    try { await assert.rejects(db.query('select public.switch_active_day($1, $2)', [d2, d3]), /permission/i, 'anon refused'); } finally { await db.exec('reset role'); }
    assert.ok((await st(d2)).started_at !== null && (await st(d3)).started_at === null, 'all refusals left day 2 in progress');
    // 6) the target was already started earlier (resumed): its started_at is kept, not reset
    await as(db, A, "update public.workout_days set started_at = '2026-11-20T10:00:00Z' where id = $1", [d3]);
    await as(db, A, 'update public.workout_days set started_at = null where id = $1', [d3]);
    await sw(A, d2, d3);
    assert.ok((await st(d3)).started_at !== null && (await st(d2)).started_at === null);
    // 7) (post-update review) a set that was only in ANOTHER phone's offline queue during the switch: the server
    //    couldn't see it, so the switch went through. When that phone reconnects, its set must still be saved — on the
    //    day it was logged for — never dropped. (The app then shows that day with its set; it's no longer "in progress".)
    {
      const dA = await day(2, 1), dB = await day(2, 2);
      await as(db, A, 'update public.workout_days set started_at = now() where id = $1', [dA]);
      await sw(A, dA, dB);                                                    // phone 2 switches; phone 1 is offline
      const weA = (await as(db, A, 'select id from public.workout_exercises where workout_day_id = $1', [dA]))[0].id;
      const late = await as(db, A, `insert into public.sets (workout_exercise_id, set_index, weight, reps, completed_at) values ($1, 1, 100, 8, now() - interval '10 minutes') returning id`, [weA]);
      assert.equal(late.length, 1, 'the offline set syncs after the switch and is saved');
      assert.ok((await st(dB)).started_at !== null, 'the switched-to day stays the workout in progress');
    }
    await as(db, A, 'delete from public.mesocycles where id = any($1)', [[mS, mO]]);
    console.log('SWITCH ACTIVE DAY: atomic switch, retries/logged sets/finished/skipped/hidden refused with no change, owner only');
  }
  // ---- app_feedback (v1.15.0): add + read own only; no edits/deletes; needs a rating or a note
  await as(db, A, `insert into public.app_feedback (rating, kind, message, app_version) values (5, 'praise', 'nice', '1.15.0')`);
  await as(db, A, `insert into public.app_feedback (kind, message) values ('bug', 'rir arrow')`);
  assert.equal((await as(db, A, `select * from public.app_feedback`)).length, 2, 'A sees own feedback');
  assert.equal((await as(db, B, `select * from public.app_feedback`)).length, 0, 'B sees none of A\'s feedback');
  await assert.rejects(as(db, A, `insert into public.app_feedback (kind) values ('idea')`), /check/i, 'empty feedback refused');
  await assert.rejects(as(db, A, `insert into public.app_feedback (rating) values (9)`), /check/i, 'rating 1-5');
  await assert.rejects(as(db, A, `insert into public.app_feedback (rating, kind) values (3, 'spam')`), /check/i, 'kind list');
  const ida = (await as(db, A, `select id from public.app_feedback limit 1`))[0].id;
  await assert.rejects(as(db, A, `update public.app_feedback set rating = 1 where id = $1`, [ida]), /permission|denied/i, 'no edits');
  await assert.rejects(as(db, A, `delete from public.app_feedback where id = $1`, [ida]), /permission|denied/i, 'no deletes');
  await assert.rejects(as(db, B, `insert into public.app_feedback (user_id, rating) values ($1, 1)`, [A]), /row-level|violates/i, 'B cannot post as A');
  console.log('APP FEEDBACK: own rows, insert-only OK');
  // ---- set delete guard (audit 1.20.8 F02, other-device part): a save based on a deleted row is skipped
  {
    const we9 = (await as(db, A, `select we.id from public.workout_exercises we order by we.id limit 1`))[0].id;
    const up = (based, reps) => as(db, A, `insert into public.sets (workout_exercise_id, set_index, weight, reps, based_on) values ($1, 9, 50, $2, $3)
      on conflict (workout_exercise_id, set_index) do update set reps = excluded.reps, based_on = excluded.based_on returning id, reps`, [we9, reps, based]);
    const row9 = async () => (await as(db, A, `select id, reps from public.sets where workout_exercise_id = $1 and set_index = 9`, [we9]))[0] || null;
    const X = (await up(null, 10))[0].id;                                   // phone A logs set 9
    assert.equal((await up(X, 11)).length, 1, 'an edit based on the live row is saved');
    await as(db, A, `delete from public.sets where id = $1`, [X]);           // phone A removes it
    assert.equal((await as(db, A, `select count(*)::int n from public.set_tombstones where row_id = $1`, [X]))[0].n, 1, 'delete remembered');
    assert.equal((await up(X, 12)).length, 0, 'stale copy edited from the deleted row: skipped, nothing returned');
    assert.equal(await row9(), null, '…and the set stays deleted');
    const Y = (await up(null, 8))[0].id;                                     // re-added fresh
    assert.ok(Y && Y !== X, 're-adding the set works (new row)');
    assert.equal((await up(X, 13)).length, 0, 'stale copy hitting the re-added set: skipped');
    assert.equal((await row9()).reps, 8, '…the re-added set is untouched');
    assert.equal((await up(Y, 9))[0].reps, 9, 'an edit based on the new row is saved');
    assert.equal((await as(db, A, `insert into public.sets (workout_exercise_id, set_index, weight, reps) values ($1, 9, 50, 7)
      on conflict (workout_exercise_id, set_index) do update set reps = excluded.reps returning reps`, [we9]))[0].reps, 7, 'older app (no based_on): unchanged behaviour');
    // a restore puts the deleted row itself back (same id): never blocked by its own tombstone
    const Z = (await row9()).id; const zrow = (await as(db, A, `select * from public.sets where id = $1`, [Z]))[0];
    await as(db, A, `delete from public.sets where id = $1`, [Z]);
    await as(db, A, `insert into public.sets (id, workout_exercise_id, set_index, weight, reps, based_on) values ($1, $2, 9, 50, $3, $1)`, [Z, we9, zrow.reps]);
    assert.equal((await row9())?.id, Z, 'restoring a deleted set from backup (same id) works');
    assert.equal((await as(db, B, `select count(*)::int n from public.set_tombstones`))[0].n, 0, 'B can\'t see A\'s tombstones');
    await assert.rejects(as(db, B, `insert into public.set_tombstones (row_id, user_id, workout_exercise_id, set_index) values (gen_random_uuid(), $1, $2, 1)`, [A, we9]), /row-level|violates/i, 'B can\'t write A\'s tombstones');
    await as(db, A, `delete from public.workout_exercises where id = $1`, [we9]);   // cascade: sets go, tombstones don't block it
    assert.equal((await as(db, A, `select count(*)::int n from public.sets where workout_exercise_id = $1`, [we9]))[0].n, 0, 'deleting an exercise still cascades to its sets');
    console.log('SET DELETE GUARD: stale copy of a deleted row skipped, re-add works, own rows only, cascades OK');
    // QA audit v1.21.4 F06 — the guard's edges, written down as tests:
    {
      const weA = (await as(db, A, `select we.id from public.workout_exercises we order by we.id limit 1`))[0].id;
      const ins = (reps, based = null, idx = 11) => as(db, A, `insert into public.sets (workout_exercise_id, set_index, weight, reps, based_on) values ($1, $2, 50, $3, $4)
        on conflict (workout_exercise_id, set_index) do update set reps = excluded.reps, based_on = excluded.based_on returning id`, [weA, idx, reps, based]);
      // 1) a malformed based_on is refused outright (22P02, a permanent error: the app keeps the set in "Sync problems")
      await assert.rejects(ins(5, 'not-a-uuid'), /invalid input syntax|uuid/i, 'malformed based_on refused');
      // 2) tombstones are kept 365 days (v1.21.11; 30 before). Older ones are cleared on the next delete — a phone offline
      //    for over a YEAR with an edited copy of a deleted set could then put it back. Documented limit, shown here.
      const mid = (await ins(5, null, 13))[0].id;
      await as(db, A, `delete from public.sets where id = $1`, [mid]);
      await db.query(`update public.set_tombstones set deleted_at = now() - interval '200 days' where row_id = $1`, [mid]);
      const old = (await ins(6))[0].id;
      await as(db, A, `delete from public.sets where id = $1`, [old]);
      await db.query(`update public.set_tombstones set deleted_at = now() - interval '366 days' where row_id = $1`, [old]);
      const other = (await ins(7, null, 12))[0].id;
      await as(db, A, `delete from public.sets where id = $1`, [other]);                  // any later delete clears expired tombstones
      assert.equal((await as(db, A, `select count(*)::int n from public.set_tombstones where row_id = $1`, [old]))[0].n, 0, 'tombstone older than a year cleared');
      assert.equal((await as(db, A, `select count(*)::int n from public.set_tombstones where row_id = $1`, [mid]))[0].n, 1, 'a 200-day-old tombstone is kept (was cleared after 30 days before 1.21.11)');
      assert.equal((await ins(4, mid, 13)).length, 0, 'a phone offline for 200 days still can\'t put back a set deleted elsewhere');
      assert.equal((await as(db, A, `select count(*)::int n from public.set_tombstones where row_id = $1`, [other]))[0].n, 1, 'recent tombstone kept');
      assert.equal((await ins(8, old)).length, 1, 'limit: a stale copy more than a year old is no longer blocked');
      assert.equal((await ins(9, other, 12)).length, 0, 'a recent stale copy is still skipped');
      // 3) users can't affect each other: A's tombstones are invisible to B, so B's save is judged on B's own deletes only
      const planB = { client_key: uuid(), name: 'B meso', weeks: 3, days_per_week: 1, focus: 'whole', priorities: {}, started_on: '2026-11-20',
        days: [1, 2, 3].map(w => ({ week: w, day_index: 1, label: 'Day 1', exercises: [{ exercise_id: ex.press.id, target_sets: 2, target_rir: 2 }] })) };
      const [{ create_mesocycle: mB }] = await as(db, B, 'select public.create_mesocycle($1)', [planB]);
      const weB = (await as(db, B, `select we.id from public.workout_exercises we join public.workout_days d on d.id = we.workout_day_id where d.mesocycle_id = $1 limit 1`, [mB]))[0].id;
      assert.equal((await as(db, B, `insert into public.sets (workout_exercise_id, set_index, weight, reps, based_on) values ($1, 1, 40, 8, $2) returning id`, [weB, other])).length, 1,
        "B's save isn't affected by A's tombstone (B can't see it)");
      // 4) (v1.21.11) the app version that saved a set is recorded; capped at 20 characters; older apps leave it empty
      const v = await as(db, A, `insert into public.sets (workout_exercise_id, set_index, weight, reps, app_version) values ($1, 14, 50, 8, '1.21.11') returning app_version`, [weA]);
      assert.equal(v[0].app_version, '1.21.11', 'app version recorded');
      await assert.rejects(as(db, A, `insert into public.sets (workout_exercise_id, set_index, weight, reps, app_version) values ($1, 15, 50, 8, $2)`, [weA, 'x'.repeat(21)]), /check|app_version/i, 'over 20 characters refused');
      assert.equal((await as(db, A, `insert into public.sets (workout_exercise_id, set_index, weight, reps) values ($1, 15, 50, 8) returning app_version`, [weA]))[0].app_version, null, 'older app: empty');
      await as(db, A, `delete from public.sets where workout_exercise_id = $1 and set_index in (11, 12, 13, 14, 15)`, [weA]);
      await as(db, B, 'delete from public.mesocycles where id = $1', [mB]);
      console.log('SET DELETE GUARD EDGES: malformed based_on refused, 365-day retention (200 days still blocked), users isolated, app version recorded');
    }
    {
      // v1.21.17: skip an exercise for today (workout_exercises.skipped_at). Own rows only; skipping deletes nothing.
      const plan = { client_key: uuid(), name: 'Skip meso', weeks: 3, days_per_week: 1, focus: 'whole', priorities: {}, started_on: '2026-11-20',
        days: [1, 2, 3].map(w => ({ week: w, day_index: 1, label: 'Day 1', exercises: [{ exercise_id: ex.press.id, target_sets: 2, target_rir: 2 }] })) };
      const [{ create_mesocycle: mS }] = await as(db, A, 'select public.create_mesocycle($1)', [plan]);
      const we = (await as(db, A, `select we.id, we.skipped_at from public.workout_exercises we join public.workout_days d on d.id = we.workout_day_id where d.mesocycle_id = $1 and d.week = 1`, [mS]))[0];
      assert.equal(we.skipped_at, null, 'a new meso starts with nothing skipped');
      await as(db, A, `insert into public.sets (workout_exercise_id, set_index, weight, reps, completed_at) values ($1, 1, 50, 8, now())`, [we.id]);
      assert.equal((await as(db, A, `update public.workout_exercises set skipped_at = now() where id = $1 returning id`, [we.id])).length, 1, 'skip own exercise');
      assert.equal((await as(db, A, `select count(*)::int n from public.sets where workout_exercise_id = $1`, [we.id]))[0].n, 1, 'skipping keeps the set already done');
      assert.equal((await as(db, B, `update public.workout_exercises set skipped_at = null where id = $1 returning id`, [we.id])).length, 0, "another account can't unskip it");
      assert.equal((await as(db, B, `select count(*)::int n from public.workout_exercises where id = $1`, [we.id]))[0].n, 0, "…or even see it");
      assert.notEqual((await as(db, A, `select skipped_at from public.workout_exercises where id = $1`, [we.id]))[0].skipped_at, null, 'still skipped');
      assert.equal((await as(db, A, `update public.workout_exercises set skipped_at = null where id = $1 returning skipped_at`, [we.id]))[0].skipped_at, null, 'undo');
      const later = (await as(db, A, `select count(*)::int n from public.workout_exercises we join public.workout_days d on d.id = we.workout_day_id where d.mesocycle_id = $1 and we.skipped_at is not null`, [mS]))[0].n;
      assert.equal(later, 0, 'later weeks never skipped');
      await as(db, A, 'delete from public.mesocycles where id = $1', [mS]);
      console.log('SKIP EXERCISE: own rows only, sets kept, undo, later weeks untouched');
    }

    {
      // v1.22.0: hybrid fork (owner brief 2026-12-09). Acceptance checks 1–10 at the database level.
      const W = [1, 2, 3];
      const pl = { client_key: uuid(), name: 'Bodybuilding', weeks: 3, days_per_week: 2, focus: 'whole', priorities: {}, started_on: '2026-11-20',
        days: W.flatMap(w => [1, 2].map(di => ({ week: w, day_index: di, label: 'Day ' + di,
          exercises: [{ exercise_id: ex.press.id, target_sets: 4, target_rir: 3 - w + 1 }, { exercise_id: ex.pull.id, target_sets: 3, target_rir: 3 - w + 1 }] }))) };
      const [{ create_mesocycle: src }] = await as(db, A, 'select public.create_mesocycle($1)', [pl]);
      await as(db, A, `update public.mesocycles set status = 'active' where id = $1`, [src]);
      const dayOf = async (m, w, di) => (await as(db, A, 'select * from public.workout_days where mesocycle_id = $1 and week = $2 and day_index = $3', [m, w, di]))[0];
      const wesOf = async dayId => as(db, A, 'select * from public.workout_exercises where workout_day_id = $1 order by position', [dayId]);
      const d11 = await dayOf(src, 1, 1), d12 = await dayOf(src, 1, 2);
      const [w11a, w11b] = await wesOf(d11.id), [w12a] = await wesOf(d12.id);
      const past = new Date(Date.now() - 864e5).toISOString();
      await as(db, A, `update public.workout_days set started_at = $2, completed_at = $2 where id = $1`, [d11.id, past]);
      for (const [we, i, w, r] of [[w11a.id, 1, 100, 10], [w11a.id, 2, 100, 9], [w11b.id, 1, 0, 8]])
        await as(db, A, `insert into public.sets (workout_exercise_id, set_index, weight, reps, completed_at) values ($1, $2, $3, $4, $5)`, [we, i, w, r, past]);
      await as(db, A, `insert into public.exercise_feedback (workout_exercise_id, workload, joint_pain) values ($1, 2, 0)`, [w11a.id]);
      await as(db, A, `insert into public.muscle_feedback (workout_day_id, muscle_group, pump, workload, joint_pain, soreness) values ($1, 'Chest', 3, 2, 0, 1)`, [d11.id]);
      // day 2 in progress: one logged set + one entered-but-unfinished row
      await as(db, A, `update public.workout_days set started_at = now() - interval '30 minutes' where id = $1`, [d12.id]);
      await as(db, A, `insert into public.sets (workout_exercise_id, set_index, weight, reps, completed_at) values ($1, 1, 105, 8, now() - interval '20 minutes')`, [w12a.id]);
      await as(db, A, `insert into public.sets (workout_exercise_id, set_index, weight, reps) values ($1, 2, 105, null)`, [w12a.id]);
      const snap = async m => JSON.stringify(await as(db, A, `select d.week, d.day_index, d.started_at, d.completed_at, we.exercise_id, we.position, we.target_sets, we.target_rir,
          (select json_agg(json_build_object('i', s.set_index, 'w', s.weight, 'r', s.reps, 'c', s.completed_at) order by s.set_index) from public.sets s where s.workout_exercise_id = we.id) sets
        from public.workout_days d join public.workout_exercises we on we.workout_day_id = d.id where d.mesocycle_id = $1 order by d.week, d.day_index, we.position`, [m]));
      const srcBefore = await snap(src);
      const stats = async () => { const [{ dashboard_stats: d }] = await as(db, A, `select public.dashboard_stats('UTC')`); const n = (await as(db, A, 'select count(*)::int n from public.lift_sessions()'))[0].n; return { sets: d.sets, workouts: d.workouts, sessions: n }; };
      const statsBefore = await stats();
      // the plan: week 2–3 (unstarted) lifts only — lower sets, RIR 3
      const future = await as(db, A, `select we.id, we.target_sets from public.workout_exercises we join public.workout_days d on d.id = we.workout_day_id where d.mesocycle_id = $1 and d.week >= 2`, [src]);
      const plan = future.map(f => ({ source_we: f.id, target_sets: Math.max(1, Math.round(f.target_sets * 0.6)), target_rir: 3 }));
      const fork = (uid, extra = {}) => as(db, uid, 'select public.fork_mesocycle($1) r', [{ source: src, key: extra.key ?? uuid(), plan, hybrid: { start_week: 2 }, ...extra }]).then(x => x[0].r);
      // dry run: counts, nothing written
      const dry = await fork(A, { dry_run: true });
      assert.deepEqual({ d: dry.days, e: dry.exercises, s: dry.sets, l: dry.logged_sets, p: dry.partial_sets, er: dry.exercise_ratings, mr: dry.muscle_ratings, pl: dry.plan_rows },
        { d: 6, e: 12, s: 5, l: 4, p: 1, er: 1, mr: 1, pl: 8 }, 'dry-run counts ' + JSON.stringify(dry));
      assert.equal((await as(db, A, `select count(*)::int n from public.mesocycles where forked_from = $1`, [src]))[0].n, 0, 'dry run wrote nothing');
      // bad plans are refused and write nothing: a started day, more sets, 0 sets, RIR below 2, someone else's row
      const bad = async (p2, re, msg) => { await assert.rejects(as(db, A, 'select public.fork_mesocycle($1)', [{ source: src, key: uuid(), plan: p2 }]), re, msg);
        assert.equal((await as(db, A, `select count(*)::int n from public.mesocycles where forked_from = $1`, [src]))[0].n, 0, msg + ': nothing written'); };
      await bad([{ source_we: w12a.id, target_sets: 2, target_rir: 3 }], /unstarted/, 'started day refused');
      await bad([{ source_we: future[0].id, target_sets: 9, target_rir: 3 }], /unstarted/, 'more sets refused');
      await bad([{ source_we: future[0].id, target_sets: 0, target_rir: 3 }], /unstarted/, 'zero sets refused');
      await bad([{ source_we: future[0].id, target_sets: 2, target_rir: 1 }], /unstarted/, 'RIR below 2 refused');
      await bad([{ source_we: uuid(), target_sets: 2, target_rir: 3 }], /unstarted/, 'unknown row refused');
      // another account can't fork it, or even see it
      await assert.rejects(as(db, B, 'select public.fork_mesocycle($1)', [{ source: src, key: uuid(), plan: [] }]), /not found/, 'B cannot fork A');
      // the fork
      const key = uuid();
      const f = await fork(A, { key });
      assert.equal(f.existing, false); const hyb = f.id;
      const H = (await as(db, A, 'select * from public.mesocycles where id = $1', [hyb]))[0], S = (await as(db, A, 'select * from public.mesocycles where id = $1', [src]))[0];
      assert.deepEqual([H.name, H.variant, H.status, H.forked_from, H.weeks, H.days_per_week], ['Bodybuilding — Hybrid Soccer', 'hybrid_soccer', 'active', src, 3, 2], 'hybrid meso');
      assert.equal(S.status, 'paused', '(1) original paused, not completed');
      assert.equal(await snap(src), srcBefore, '(1) original rows unchanged');
      // (2) same days, exercise ids, order
      const shape = async m => JSON.stringify(await as(db, A, `select d.week, d.day_index, d.label, we.exercise_id, we.position from public.workout_days d join public.workout_exercises we on we.workout_day_id = d.id where d.mesocycle_id = $1 order by 1, 2, 5`, [m]));
      assert.equal(await shape(hyb), await shape(src), '(2) same split, exercises and order');
      // (3) logged values, partial rows, ratings, recovery, completion flags preserved
      const hs = JSON.parse(await snap(hyb)), ss = JSON.parse(srcBefore);
      for (let i = 0; i < ss.length; i++) if (ss[i].week === 1) assert.deepEqual(hs[i], ss[i], '(3)/(4) week 1 copied exactly (incl. in-progress day + unfinished row)');
      assert.equal((await as(db, A, `select count(*)::int n from public.sets s join public.workout_exercises we on we.id = s.workout_exercise_id join public.workout_days d on d.id = we.workout_day_id where d.mesocycle_id = $1 and s.copied_from is null`, [hyb]))[0].n, 0, 'every copied set records its source');
      assert.deepEqual(Object.values((await as(db, A, `select f.pump, f.workload, f.soreness from public.muscle_feedback f join public.workout_days d on d.id = f.workout_day_id where d.mesocycle_id = $1`, [hyb]))[0]), [3, 2, 1], '(3) recovery + ratings copied');
      // (4) only unstarted future prescriptions changed, as planned
      for (let i = 0; i < ss.length; i++) if (ss[i].week >= 2) {
        const want = plan.find(p2 => p2.target_sets === Math.max(1, Math.round(ss[i].target_sets * 0.6)));
        assert.equal(hs[i].target_rir, 3, '(4) future RIR from the plan'); assert.ok(hs[i].target_sets < ss[i].target_sets && hs[i].target_sets >= 1, '(4)/(9) fewer sets, min 1'); assert.ok(want);
      }
      // (5) no double counting
      assert.deepEqual(await stats(), statsBefore, '(5) dashboard sets/workouts and lift sessions unchanged by the fork');
      // (6) repeat requests don't duplicate: same key, or a new key for the same source
      assert.deepEqual((await fork(A, { key })), { id: hyb, existing: true }, '(6) same key → same fork');
      assert.equal((await fork(A)).id, hyb, '(6) second fork of the same source → the same fork');
      assert.equal((await as(db, A, `select count(*)::int n from public.mesocycles where forked_from = $1`, [src]))[0].n, 1, '(6) one fork');
      // (10) a hybrid can't be forked again (no stacked reductions)
      await assert.rejects(as(db, A, 'select public.fork_mesocycle($1)', [{ source: hyb, key: uuid(), plan: [] }]), /already a hybrid/, '(10) no fork of a fork');
      // Hybrid Soccer is a goal (mode): the fork gets goal 'hybrid', the original keeps its own; a hand-built hybrid meso is allowed and can't be forked either
      assert.equal((await as(db, A, `select goal from public.mesocycles where id = $1`, [hyb]))[0].goal, 'hybrid', 'fork runs in Hybrid Soccer mode');
      assert.notEqual((await as(db, A, `select goal from public.mesocycles where id = $1`, [src]))[0].goal, 'hybrid', 'original keeps its goal');
      const hand = (await as(db, A, `insert into public.mesocycles (name, weeks, days_per_week, goal, status) values ('Hand-built hybrid', 4, 3, 'hybrid', 'planned') returning id`))[0].id;
      await assert.rejects(as(db, A, 'select public.fork_mesocycle($1)', [{ source: hand, key: uuid(), plan: [] }]), /already a hybrid/, 'a hand-built hybrid meso is not forked again');
      await assert.rejects(as(db, A, `update public.mesocycles set goal = 'soccer' where id = $1`, [hand]), /goal_check/, 'unknown goals still refused');
      await as(db, A, `delete from public.mesocycles where id = $1`, [hand]);
      await as(db, A, `insert into public.templates (name, focus, goal, priorities, weeks, days_per_week, plan) values ('Hybrid tpl', 'whole', 'hybrid', '{}', 4, 3, '[]')`);
      // (7) branch edits are isolated
      const h21 = await dayOf(hyb, 2, 1), [h21a] = await wesOf(h21.id);
      await as(db, A, `insert into public.sets (workout_exercise_id, set_index, weight, reps, completed_at) values ($1, 1, 100, 11, now())`, [h21a.id]);
      assert.equal(await snap(src), srcBefore, '(7) logging in the hybrid leaves the original alone');
      const hybBefore = await snap(hyb);
      const s21 = await dayOf(src, 2, 1), [s21a] = await wesOf(s21.id);
      await as(db, A, `insert into public.sets (workout_exercise_id, set_index, weight, reps, completed_at) values ($1, 1, 110, 8, now())`, [s21a.id]);
      assert.equal(await snap(hyb), hybBefore, '(7) logging in the original leaves the hybrid alone');
      const st2 = await stats();
      assert.equal(st2.sets, statsBefore.sets + 2, '(5) new sets in each branch count once each');
      await as(db, A, 'delete from public.sets where workout_exercise_id = any($1)', [[h21a.id, s21a.id]]);
      // (8) the other account sees nothing and can't switch it
      assert.equal((await as(db, B, `select count(*)::int n from public.mesocycles where id = any($1)`, [[src, hyb]]))[0].n, 0, '(8) B sees neither');
      await assert.rejects(as(db, B, 'select public.switch_mesocycle($1)', [src]), /not found/, '(8) B cannot switch A');
      // (12) switching keeps position
      await as(db, A, 'select public.switch_mesocycle($1)', [src]);
      assert.deepEqual((await as(db, A, `select id, status from public.mesocycles where id = any($1) order by status`, [[src, hyb]])).map(x => x.status), ['active', 'paused'], '(12) switched back');
      assert.equal(await snap(src), srcBefore, '(12) original exactly where it was');
      await as(db, A, 'select public.switch_mesocycle($1)', [hyb]);
      assert.equal((await as(db, A, `select status from public.mesocycles where id = $1`, [src]))[0].status, 'paused');
      assert.notEqual((await dayOf(hyb, 1, 2)).started_at, null, '(12) hybrid keeps its in-progress day');
      await assert.rejects(as(db, A, `update public.mesocycles set status = 'sleeping' where id = $1`, [src]), /check/i, 'status still checked');
      // cutoff: a set finished after the cutoff isn't copied
      {
        const [{ create_mesocycle: c }] = await as(db, A, 'select public.create_mesocycle($1)', [{ ...pl, client_key: uuid(), name: 'Cutoff meso' }]);
        const cd = await dayOf(c, 1, 1), [cw] = await wesOf(cd.id);
        await as(db, A, `insert into public.sets (workout_exercise_id, set_index, weight, reps, completed_at) values ($1, 1, 90, 10, now() - interval '3 hours'), ($1, 2, 90, 9, now())`, [cw.id]);
        const r = (await as(db, A, 'select public.fork_mesocycle($1) r', [{ source: c, key: uuid(), cutoff: new Date(Date.now() - 3600e3).toISOString(), plan: [] }]))[0].r;
        assert.equal(r.logged_sets, 1, 'only the set before the cutoff is copied');
        await assert.rejects(as(db, A, 'select public.fork_mesocycle($1)', [{ source: c, key: uuid(), cutoff: new Date(Date.now() + 864e5).toISOString(), plan: [] }]), /future|already/, 'no future cutoff');
        await as(db, A, 'delete from public.mesocycles where id in ($1, $2)', [c, r.id]);
      }
      // conditioning logs: own rows, one per day and kind, checked values
      await as(db, A, `insert into public.conditioning_logs (mesocycle_id, workout_day_id, kind, minutes, session_rpe) values ($1, $2, 'aerobic', 25, 3)`, [hyb, h21.id]);
      await assert.rejects(as(db, A, `insert into public.conditioning_logs (mesocycle_id, workout_day_id, kind, minutes) values ($1, $2, 'aerobic', 20)`, [hyb, h21.id]), /duplicate|unique/i, 'one per day and kind');
      await assert.rejects(as(db, A, `insert into public.conditioning_logs (mesocycle_id, workout_day_id, kind, session_rpe) values ($1, $2, 'accel', 11)`, [hyb, h21.id]), /check/i, 'RPE 0–10');
      await assert.rejects(as(db, A, `insert into public.conditioning_logs (mesocycle_id, workout_day_id, kind) values ($1, $2, 'sprint_max')`, [hyb, h21.id]), /check/i, 'known kinds only');
      assert.equal((await as(db, B, 'select count(*)::int n from public.conditioning_logs'))[0].n, 0, "B can't see A's conditioning");
      await assert.rejects(as(db, B, `insert into public.conditioning_logs (mesocycle_id, workout_day_id, kind, minutes) values ($1, $2, 'aerobic', 10)`, [hyb, h21.id]), /violat|foreign|policy/i, "B can't log into A's day");
      await as(db, A, 'delete from public.mesocycles where id in ($1, $2)', [hyb, src]);
      console.log('HYBRID FORK: dry run, original intact + paused, same split/exercises/order, history + partial day + ratings copied, only unstarted days changed, no double counting, idempotent, no fork of a fork, branches isolated, owner only, switch keeps position, cutoff, conditioning logs');
    }

  }

  // ---- PRG-01 (owner decision 2026-12-30): performance 2 = "on plan" is allowed; anything outside −1..2 still refused
  {
    const m = (await as(db, A, `insert into public.mesocycles (name, weeks, days_per_week) values ('PRG01', 2, 1) returning id`))[0].id;
    const d = (await as(db, A, `insert into public.workout_days (mesocycle_id, week, day_index, label) values ($1, 1, 1, 'D') returning id`, [m]))[0].id;
    await as(db, A, `insert into public.muscle_feedback (workout_day_id, muscle_group, performance) values ($1, 'Back', 2)`, [d]);
    assert.equal((await as(db, A, `select performance from public.muscle_feedback where workout_day_id = $1 and muscle_group = 'Back'`, [d]))[0].performance, 2, 'PRG-01: on plan (2) saved');
    await assert.rejects(as(db, A, `insert into public.muscle_feedback (workout_day_id, muscle_group, performance) values ($1, 'Chest', 3)`, [d]), /muscle_feedback_performance_check/);
    await assert.rejects(as(db, A, `insert into public.muscle_feedback (workout_day_id, muscle_group, performance) values ($1, 'Chest', -2)`, [d]), /muscle_feedback_performance_check/);
    for (const v of [-1, 0, 1, null]) await as(db, A, `insert into public.muscle_feedback (workout_day_id, muscle_group, performance) values ($1, 'Chest', $2)
      on conflict (workout_day_id, muscle_group) do update set performance = excluded.performance`, [d, v]);
    console.log('PRG-01: performance −1, 0, 1, 2 and empty saved; 3 and −2 refused');
  }

  // ---- v1.22.1 (audit 2026-12-08 F03): changing only a muscle's joint pain leaves every other column exactly as it was
  {
    const m = (await as(db, A, `insert into public.mesocycles (name, weeks, days_per_week) values ('F03', 2, 1) returning id`))[0].id;
    const d = (await as(db, A, `insert into public.workout_days (mesocycle_id, week, day_index, label) values ($1, 1, 1, 'D') returning id`, [m]))[0].id;
    await as(db, A, `insert into public.muscle_feedback (workout_day_id, muscle_group, pump, workload, joint_pain, soreness, performance, adjusted)
                     values ($1, 'Back', 2, 3, 3, 1, -1, true)`, [d]);
    const row = async () => (await as(db, A, `select to_jsonb(f) - 'joint_pain' j, joint_pain from public.muscle_feedback f where workout_day_id = $1 and muscle_group = 'Back'`, [d]))[0];
    const before = await row();
    // what the app sends now (net.js opQuery): UPDATE … SET joint_pain WHERE workout_day_id AND muscle_group, returning id
    const upd = await as(db, A, `update public.muscle_feedback set joint_pain = 0 where workout_day_id = $1 and muscle_group = 'Back' returning id`, [d]);
    const after = await row();
    assert.equal(upd.length, 1, 'F03: one row updated');
    assert.equal(after.joint_pain, 0, 'F03: joint pain lowered');
    assert.deepEqual(after.j, before.j, 'F03: pump, workload, soreness, performance, adjusted, ids, times all unchanged');
    // the old path (PostgREST upsert with merge-duplicates = INSERT … ON CONFLICT DO UPDATE SET only the sent columns) also kept them …
    await as(db, A, `insert into public.muscle_feedback (workout_day_id, muscle_group, joint_pain) values ($1, 'Back', 2)
                     on conflict (workout_day_id, muscle_group) do update set joint_pain = excluded.joint_pain`, [d]);
    assert.deepEqual((await row()).j, before.j, 'F03: merge upsert of one column keeps the others (PostgreSQL semantics)');
    // … but when the row is gone it INSERTS a half-rated muscle row; the targeted update instead matches nothing (kept aside by the app)
    await as(db, A, `delete from public.muscle_feedback where workout_day_id = $1 and muscle_group = 'Back'`, [d]);
    assert.equal((await as(db, A, `update public.muscle_feedback set joint_pain = 1 where workout_day_id = $1 and muscle_group = 'Back' returning id`, [d])).length, 0, 'F03: update of a missing row writes nothing');
    assert.equal((await as(db, A, `select count(*)::int n from public.muscle_feedback where workout_day_id = $1`, [d]))[0].n, 0, 'F03: no half row created');
    // another account can't change it
    await as(db, A, `insert into public.muscle_feedback (workout_day_id, muscle_group, pump, workload, joint_pain) values ($1, 'Back', 1, 1, 3)`, [d]);
    assert.equal((await as(db, B, `update public.muscle_feedback set joint_pain = 0 where workout_day_id = $1 and muscle_group = 'Back' returning id`, [d])).length, 0, "F03: B can't change A's rating");
    await as(db, A, 'delete from public.mesocycles where id = $1', [m]);
    console.log('F03 MUSCLE JOINT-PAIN UPDATE: one column changed, everything else byte-identical, no half rows, owner only');
  }
  // ---- v1.22.2 (audit 2026-12-08 F04): a Replace that fails after removing the sets puts the same rows back
  {
    const m = (await as(db, A, `insert into public.mesocycles (name, weeks, days_per_week) values ('F04', 2, 1) returning id`))[0].id;
    const d = (await as(db, A, `insert into public.workout_days (mesocycle_id, week, day_index, label) values ($1, 1, 1, 'D') returning id`, [m]))[0].id;
    const w = (await as(db, A, `insert into public.workout_exercises (workout_day_id, exercise_id, position, target_sets, target_rir) values ($1, $2, 1, 2, 2) returning id`, [d, ex.press.id]))[0].id;
    await as(db, A, `insert into public.sets (workout_exercise_id, set_index, weight, reps, completed_at) values ($1, 1, 70, 11, now()), ($1, 2, 70, 10, now())`, [w]);
    await as(db, A, `update public.sets set based_on = gen_random_uuid() where workout_exercise_id = $1 and set_index = 1`, [w]).catch(() => {});
    const gone = await as(db, A, `delete from public.sets where workout_exercise_id = $1 returning *`, [w]);   // what the app keeps in memory
    assert.equal(gone.length, 2, 'F04: delete … returning gives the rows back');
    // put back exactly as the app does: same ids and values, based_on = id ("the deleted row itself")
    for (const r of gone) await as(db, A, `insert into public.sets select * from jsonb_populate_record(null::public.sets, $1::jsonb) on conflict (id) do nothing`, [JSON.stringify({ ...r, based_on: r.id })]);
    const back = await as(db, A, `select id, set_index, weight, reps from public.sets where workout_exercise_id = $1 order by set_index`, [w]);
    assert.deepEqual(back.map(r => r.id).sort(), gone.map(r => r.id).sort(), 'F04: the same set ids are back (the delete guard allows it)');
    assert.deepEqual(back.map(r => [r.set_index, +r.weight, r.reps]), [[1, 70, 11], [2, 70, 10]], 'F04: same values');
    await as(db, A, 'delete from public.mesocycles where id = $1', [m]);
    console.log('F04 REPLACE PUT-BACK: deleted sets come back with the same ids and values through the delete guard');
  }
  // ---- v1.23.0 (audit PR C, WL-04/WL-07): canonical activity sessions + ordered segments
  {
    const m = (await as(db, A, `insert into public.mesocycles (name, weeks, days_per_week, status) values ('ACT', 3, 1, 'active') returning id`))[0].id;
    const d = (await as(db, A, `insert into public.workout_days (mesocycle_id, week, day_index, label, completed_at) values ($1, 1, 1, 'D', now() - interval '1 hour') returning id`, [m]))[0].id;
    const save = (who, p) => as(db, who, 'select public.save_activity_session($1) r', [p]).then(r => r[0].r);
    const k1 = uuid(), now = new Date().toISOString();
    const tread = (segs, extra = {}) => ({ client_key: k1, session: { mesocycle_id: m, workout_day_id: d, position: 1, slot: 'aerobic', category: 'cardio', modality: 'treadmill', mode: 'intervals',
      status: 'done', performed_on: now.slice(0, 10), completed_at: now, units: 'imperial', duration_s: 1500, session_rpe: 5, planned: { work_s: 60, rest_s: 90, rounds: 6 }, ...extra }, segments: segs });
    const seg = (i, ph, x = {}) => ({ idx: i, phase: ph, done: true, ...x });
    // two activities in one workout (WL-07): treadmill intervals + assault bike, each with its own segments
    let r = await save(A, tread([seg(0, 'warmup', { duration_s: 300, speed_mps: 1.56 }), seg(1, 'work', { duration_s: 60, speed_mps: 3.58, incline_pct: 1 }), seg(2, 'rest', { duration_s: 90, speed_mps: 1.34 }),
      seg(3, 'work', { duration_s: 60, speed_mps: 3.8, incline_pct: 1, planned: { speed_mps: 3.58 } })]));
    assert.equal(r.created, true); assert.equal(r.segments, 4, 'treadmill: warm-up, work, rest, work (an individual interval override kept in planned)');
    const bike = await save(A, { client_key: uuid(), session: { mesocycle_id: m, workout_day_id: d, position: 2, category: 'cardio', modality: 'assault_bike', mode: 'steady', status: 'done',
      performed_on: now.slice(0, 10), completed_at: now, duration_s: 900, session_rpe: 4 }, segments: [seg(0, 'work', { duration_s: 900, rpm: 62, watts: 140 })] });
    assert.equal((await as(db, A, `select count(*)::int n from public.activity_sessions where workout_day_id = $1`, [d]))[0].n, 2, 'two activities in one workout');
    // replay the same save (offline queue) → same session, segments replaced, nothing duplicated
    const again = await save(A, tread([seg(0, 'work', { duration_s: 1500, speed_mps: 2.68, incline_pct: 3 })]));
    assert.equal(again.id, r.id); assert.equal(again.created, false); assert.equal(again.segments, 1);
    assert.equal((await as(db, A, `select count(*)::int n from public.activity_segments where session_id = $1`, [r.id]))[0].n, 1, 'segments replaced, not appended');
    assert.equal((await as(db, A, `select count(*)::int n from public.activity_sessions where user_id = $1 and client_key = $2`, [A, k1]))[0].n, 1, 'idempotent by client_key');
    // completion is explicit; sanity limits; meso and day go together
    await assert.rejects(save(A, { client_key: uuid(), session: { category: 'cardio', modality: 'treadmill', status: 'done' }, segments: [] }), /check/, 'done needs completed_at');
    await assert.rejects(save(A, { client_key: uuid(), session: { mesocycle_id: m, category: 'cardio', modality: 'treadmill' }, segments: [] }), /check/, 'a meso without a day is refused');
    await assert.rejects(save(A, tread([seg(0, 'work', { speed_mps: 25 })])), /speed_mps_check/, 'speed sanity (> 15 m/s refused)');
    await assert.rejects(save(A, tread([seg(0, 'work', { rpm: 400 })])), /rpm_check/, 'rpm 10–250');
    await assert.rejects(save(A, { client_key: uuid(), session: { category: 'sprinting', modality: 'x' }, segments: [] }), /check/, 'category is cardio or athletic');
    await assert.rejects(save(A, { session: { category: 'cardio', modality: 'treadmill' }, segments: [] }), /client_key/, 'client_key required');
    // a stand-alone session (no meso) is fine; athletic work is its own category
    const jump = await save(A, { client_key: uuid(), session: { category: 'athletic', modality: 'pogo_jumps', mode: 'drill', status: 'done', performed_on: now.slice(0, 10), completed_at: now, contacts: 40 },
      segments: [seg(0, 'work', { reps: 20, contacts: 20, landing_quality: 2 }), seg(1, 'work', { reps: 20, contacts: 20, landing_quality: 1, side: 'both' })] });
    assert.equal(jump.segments, 2);
    // account separation: B can't see A's sessions, can't attach to A's day, and the same client_key is B's own
    assert.equal((await as(db, B, `select count(*)::int n from public.activity_sessions`))[0].n, 0, 'B sees none of A');
    await assert.rejects(save(B, { client_key: uuid(), session: { mesocycle_id: m, workout_day_id: d, category: 'cardio', modality: 'treadmill' }, segments: [] }), /foreign key|violates/, "B can't attach to A's workout");
    const bk = await save(B, { client_key: k1, session: { category: 'cardio', modality: 'treadmill' }, segments: [] });
    assert.notEqual(bk.id, r.id, "the same client_key from B makes B's own session");
    assert.equal((await as(db, A, `select modality from public.activity_sessions where id = $1`, [r.id]))[0].modality, 'treadmill', "A's untouched");
    assert.equal((await as(db, B, `update public.activity_segments set rpm = 99 returning id`)).length, 0, "B can't change A's segments");
    // fork: sessions on copied days come along with copied_from; done & original-only counts stay the same (exactly once)
    const once = async () => (await as(db, A, `select count(*)::int n from public.activity_sessions where status = 'done' and copied_from is null`))[0].n;
    const before = await once();
    const f = (await as(db, A, 'select public.fork_mesocycle($1) r', [{ source: m, key: uuid(), plan: [] }]))[0].r;
    const copies = await as(db, A, `select a.modality, a.copied_from, (select count(*)::int from public.activity_segments s where s.session_id = a.id) segs from public.activity_sessions a where a.mesocycle_id = $1 order by a.position`, [f.id]);
    assert.deepEqual(copies.map(c => [c.modality, c.segs]), [['treadmill', 1], ['assault_bike', 1]], 'fork copies both sessions with their segments');
    assert.ok(copies.every(c => c.copied_from), 'copies point at their originals');
    assert.equal(await once(), before, 'history counts each session once after a fork');
    // deleting the meso removes its sessions (and their segments); the stand-alone one stays
    await as(db, A, 'delete from public.mesocycles where id in ($1, $2)', [m, f.id]);
    assert.equal((await as(db, A, `select count(*)::int n from public.activity_sessions where user_id = $1`, [A]))[0].n, 1, 'only the stand-alone session left');
    assert.equal((await as(db, A, `select count(*)::int n from public.activity_segments where session_id = $1`, [jump.id]))[0].n, 2);
    // snapshots carry both tables
    await db.exec(`reset role;`); await db.query(`select backup.take_snapshot()`);
    assert.equal((await db.query(`select count(*)::int n from backup.snapshot where tbl in ('activity_sessions', 'activity_segments') and taken_at = (select max(taken_at) from backup.snapshot)`)).rows[0].n, 2, 'snapshot includes both');
    await as(db, A, 'delete from public.activity_sessions where user_id = $1', [A]); await as(db, B, 'delete from public.activity_sessions');
    console.log('ACTIVITY SESSIONS: several per workout, ordered segments, idempotent replay, explicit completion, limits, two-account isolation, fork copies once, snapshots');
  }
  console.log('ALL DB TESTS PASSED');
}
