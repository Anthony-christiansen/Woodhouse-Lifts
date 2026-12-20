// 1.28.0 (CAR-03): the machine numbers the app sends fit the real save_activity_session function (no database change).
// Fresh database with every migration. Payloads are built by cardio-measures.js exactly as the screens build them.
// - a workout cardio exercise (slot 'we:<uuid>', 39 characters) and the Hybrid 'aerobic' slot save, with their numbers;
// - the same client key replayed (offline) or edited updates the one session, never a second;
// - a number outside the database's range is refused by the database too (the phone checks first);
// - another account can't see them; the cardio row's minutes and RPE are separate and untouched.
import { freshDb, as } from './dbkit.mjs';
import * as CM from '../cardio-measures.js';
const A = 'aaaaaaaa-0000-0000-0000-00000000000a', B = 'bbbbbbbb-0000-0000-0000-00000000000b';
const MESO = 'dddddddd-0000-0000-0000-00000000000d', DAY = 'eeeeeeee-0000-0000-0000-00000000000e', WE = 'ffffffff-0000-0000-0000-00000000000f';
const db = await freshDb();
const R = []; const ok = (n, c, x = '') => R.push([c ? 'PASS' : 'FAIL', n, x]);
const save = async (uid, p) => { try { return { r: (await as(db, uid, `select public.save_activity_session($1::jsonb) as r`, [JSON.stringify(p)]))[0].r }; } catch (e) { return { e: e.message }; } };
await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@example.test'), ('${B}', 'b@example.test');`);
const ex = (await as(db, A, `select id from public.exercises where lower(name) = 'assault bike' and owner_id is null`))[0]?.id;
await as(db, A, `insert into public.mesocycles (id, name, weeks, days_per_week) values ('${MESO}', 'Test Program', 4, 3)`);
await as(db, A, `insert into public.workout_days (id, mesocycle_id, week, day_index) values ('${DAY}', '${MESO}', 1, 1)`);
await as(db, A, `insert into public.workout_exercises (id, workout_day_id, exercise_id) values ('${WE}', '${DAY}', '${ex}')`);
await as(db, A, `insert into public.sets (workout_exercise_id, set_index, duration_min, rpe, completed_at) values ('${WE}', 1, 20, null, now())`);
ok('a cardio bout saves with minutes and no RPE (RPE optional)', (await as(db, A, `select rpe from public.sets where workout_exercise_id = '${WE}'`))[0]?.rpe === null);

const base = { meso: { id: MESO }, day: { id: DAY }, units: 'imperial', today: '2026-12-20', now: '2026-12-20T10:00:00Z' };
const bike = CM.parse('assault_bike', { rpm: '62', watts: '140', calories: '150', level: '4' }).seg;
const p1 = CM.sessionPayload({ ...base, clientKey: '11111111-0000-0000-0000-000000000001', machineKey: 'assault_bike', slot: 'we:' + WE, name: 'Assault Bike', bouts: [{ minutes: 20, done: true, seg: bike }] });
ok('slot for a workout exercise fits (≤ 40 characters)', p1.session.slot.length <= 40, p1.session.slot.length);
let r = await save(A, p1);
ok('bike session saves', !r.e, r.e);
let seg = (await as(db, A, `select g.* from public.activity_segments g join public.activity_sessions s on s.id = g.session_id where s.slot = 'we:${WE}'`))[0];
ok('RPM, watts, calories, level stored', seg && seg.rpm === 62 && seg.watts === 140 && seg.calories === 150 && Number(seg.level) === 4 && seg.duration_s === 1200, JSON.stringify(seg));
ok('no speed on a bike', seg && seg.speed_mps === null);
const s1 = (await as(db, A, `select status, mode, category, modality, duration_s, session_rpe from public.activity_sessions where slot = 'we:${WE}'`))[0];
ok('steady cardio, done, 20 min, no RPE', s1.status === 'done' && s1.mode === 'steady' && s1.category === 'cardio' && s1.modality === 'assault_bike' && s1.duration_s === 1200 && s1.session_rpe === null, JSON.stringify(s1));
r = await save(A, p1); r = await save(A, { ...p1, segments: [{ ...p1.segments[0], rpm: 66 }] });
ok('replay and edit keep one session', (await as(db, A, `select count(*)::int n from public.activity_sessions where slot = 'we:${WE}'`))[0].n === 1);
ok('the edit is kept', (await as(db, A, `select g.rpm from public.activity_segments g join public.activity_sessions s on s.id = g.session_id where s.slot = 'we:${WE}'`))[0]?.rpm === 66);

const tm = CM.parse('treadmill', { speed: '3.5', incline: '6' }).seg;
r = await save(A, CM.sessionPayload({ ...base, clientKey: '22222222-0000-0000-0000-000000000002', machineKey: 'treadmill', slot: 'aerobic', name: 'Easy aerobic', bouts: [{ minutes: 25, done: true, seg: tm }] }));
ok('Hybrid aerobic treadmill session saves', !r.e, r.e);
seg = (await as(db, A, `select g.* from public.activity_segments g join public.activity_sessions s on s.id = g.session_id where s.slot = 'aerobic'`))[0];
ok('speed (m/s) and incline stored; shows 3.5 mph again', seg && CM.shown('treadmill', { speed_mps: Number(seg.speed_mps) }).speed === '3.5' && Number(seg.incline_pct) === 6, JSON.stringify(seg));
r = await save(A, { ...CM.sessionPayload({ ...base, clientKey: '33333333-0000-0000-0000-000000000003', machineKey: 'treadmill', slot: 'aerobic', name: 'x', bouts: [{ minutes: 25, done: true, seg: tm }] }), segments: [{ idx: 0, phase: 'work', done: true, speed_mps: 20 }] });
ok('the database refuses an impossible speed too', !!r.e);
ok('another account sees none of them', (await as(db, B, `select * from public.activity_sessions`)).length === 0 && (await as(db, B, `select * from public.activity_segments`)).length === 0);
ok('the cardio row is untouched (minutes 20, RPE empty)', (await as(db, A, `select duration_min::float d, rpe from public.sets where workout_exercise_id = '${WE}'`)).map(x => `${x.d}/${x.rpe}`).join() === '20/null');

for (const x of R) console.log(...x);
const f = R.filter(x => x[0] === 'FAIL');
console.log(f.length ? `CARDIO MEASURES DB CHECK FAILED (${f.length}/${R.length})` : `CARDIO MEASURES DB CHECK PASSED (${R.length} checks)`);
process.exit(f.length ? 1 : 0);
