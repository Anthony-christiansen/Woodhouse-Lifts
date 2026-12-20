// 1.27.0 (EX-DEL): the "hidden" exercise preference, on a fresh database with every migration.
// - an exercise used by a workout can't be deleted (history keeps it), but can be hidden by its owner;
// - 'hidden' is accepted, an unknown value is refused, a substitute is only allowed with 'exclude';
// - one account can't read or change another's hidden list;
// - the rollback turns hidden into exclude (still never suggested), restores the old constraint, and re-applies cleanly.
import { readFileSync } from 'node:fs';
import { freshDb, as } from './dbkit.mjs';
const A = 'aaaaaaaa-0000-0000-0000-00000000000a', B = 'bbbbbbbb-0000-0000-0000-00000000000b';
const db = await freshDb();
const R = []; const ok = (n, c) => R.push([c ? 'PASS' : 'FAIL', n]);
const tryq = async (uid, sql) => { try { await as(db, uid, sql); return null; } catch (e) { return e.message; } };
await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@example.test'), ('${B}', 'b@example.test');`);
// A's own exercise, used in a workout
await as(db, A, `insert into public.exercises (id, name, muscle_group, equipment, kind, load_type, rep_min, rep_max) values ('cccccccc-0000-0000-0000-00000000000c', 'Test Curl', 'Biceps', 'Dumbbell', 'isolation', 'weighted', 8, 15)`);
await as(db, A, `insert into public.mesocycles (id, name, weeks, days_per_week) values ('dddddddd-0000-0000-0000-00000000000d', 'Test Program', 4, 3)`);
await as(db, A, `insert into public.workout_days (id, mesocycle_id, week, day_index) values ('eeeeeeee-0000-0000-0000-00000000000e', 'dddddddd-0000-0000-0000-00000000000d', 1, 1)`);
await as(db, A, `insert into public.workout_exercises (id, workout_day_id, exercise_id) values ('ffffffff-0000-0000-0000-00000000000f', 'eeeeeeee-0000-0000-0000-00000000000e', 'cccccccc-0000-0000-0000-00000000000c')`);
ok('a used exercise cannot be deleted (history keeps it)', (await tryq(A, `delete from public.exercises where id = 'cccccccc-0000-0000-0000-00000000000c'`)) !== null);
ok('owner can hide it', (await tryq(A, `insert into public.exercise_prefs (exercise_id, pref) values ('cccccccc-0000-0000-0000-00000000000c', 'hidden')`)) === null);
ok('an unknown preference is refused', (await tryq(A, `update public.exercise_prefs set pref = 'gone' where exercise_id = 'cccccccc-0000-0000-0000-00000000000c'`)) !== null);
ok('a substitute is refused with hidden', (await tryq(A, `update public.exercise_prefs set substitute_id = 'cccccccc-0000-0000-0000-00000000000c' where exercise_id = 'cccccccc-0000-0000-0000-00000000000c'`)) !== null);
ok('the workout still points at the hidden exercise', (await as(db, A, `select exercise_id from public.workout_exercises where id = 'ffffffff-0000-0000-0000-00000000000f'`))[0]?.exercise_id === 'cccccccc-0000-0000-0000-00000000000c');
ok('another account sees none of A\'s hidden list', (await as(db, B, `select * from public.exercise_prefs`)).length === 0);
await tryq(B, `update public.exercise_prefs set pref = 'favorite'`); await tryq(B, `delete from public.exercise_prefs`);
ok('another account can\'t change or delete it', (await as(db, A, `select pref from public.exercise_prefs`))[0]?.pref === 'hidden');
ok('restore = remove the preference', (await tryq(A, `delete from public.exercise_prefs where exercise_id = 'cccccccc-0000-0000-0000-00000000000c'`)) === null && (await as(db, A, `select * from public.exercise_prefs`)).length === 0);
// rollback both ways
await as(db, A, `insert into public.exercise_prefs (exercise_id, pref) values ('cccccccc-0000-0000-0000-00000000000c', 'hidden')`);
await db.exec(readFileSync(new URL('../supabase/ops/rollback_20261221000000_exercise_hide.sql', import.meta.url), 'utf8'));
ok('rollback: hidden becomes exclude (still never suggested)', (await as(db, A, `select pref from public.exercise_prefs`))[0]?.pref === 'exclude');
ok('rollback: hidden refused again', (await tryq(A, `update public.exercise_prefs set pref = 'hidden'`)) !== null);
await db.exec(readFileSync(new URL('../supabase/migrations/20261221000000_exercise_hide.sql', import.meta.url), 'utf8'));
ok('re-applied: hidden accepted', (await tryq(A, `update public.exercise_prefs set pref = 'hidden'`)) === null);
ok('RLS still on', (await db.query(`select relrowsecurity r from pg_class where oid = 'public.exercise_prefs'::regclass`)).rows[0].r === true);
for (const r of R) console.log(...r);
const f = R.filter(r => r[0] === 'FAIL');
console.log(f.length ? `EXHIDE CHECK FAILED (${f.length})` : `EXHIDE CHECK PASSED (${R.length} checks)`); process.exit(f.length ? 1 : 0);
