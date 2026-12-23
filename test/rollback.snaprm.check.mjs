// 20261223000000_snapshot_exercise_removals: the weekly snapshot copies the exercise-removal log; nothing else changes.
// On a fresh database WITH data: 16 tables copied (the log included, right row count); app roles can neither run the
// snapshot nor read it; applying twice is harmless; if the removal log table is ever rolled back the snapshot still
// works (skips it); the rollback puts back the 15-table function exactly; and it re-applies cleanly.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshDb } from './dbkit.mjs';
const db = await freshDb();
const q = async (s, p) => (await db.query(s, p)).rows;
const MIG = readFileSync(new URL('../supabase/migrations/20261223000000_snapshot_exercise_removals.sql', import.meta.url), 'utf8');
const RB = readFileSync(new URL('../supabase/ops/rollback_20261223000000_snapshot_exercise_removals.sql', import.meta.url), 'utf8');
const RB_RM = readFileSync(new URL('../supabase/ops/rollback_20261222020000_remove_planned_exercises.sql', import.meta.url), 'utf8');
const U = '11111111-1111-1111-1111-111111111111', V = '22222222-2222-2222-2222-222222222222';
await q(`insert into auth.users (id) values ($1), ($2) on conflict do nothing`, [U, V]);
await q(`insert into public.exercise_removals (user_id, request_id, removed) values ($1, gen_random_uuid(), '[]'), ($1, gen_random_uuid(), '[]'), ($2, gen_random_uuid(), '[]')`, [U, V]);
const latest = async () => q(`select tbl, row_count from backup.snapshot where taken_at = (select max(taken_at) from backup.snapshot) order by tbl`);
const snap = async () => (await q(`select backup.take_snapshot() n`))[0].n;
let n = await snap(), t = await latest();
assert.equal(n, 16, '16 tables copied'); assert.equal(t.length, 16);
assert.equal(t.find(r => r.tbl === 'exercise_removals')?.row_count, 3, 'the removal log is copied, every row');
for (const x of ['profiles', 'sets', 'workout_exercises', 'conditioning_logs', 'activity_segments']) assert.ok(t.some(r => r.tbl === x), `${x} still copied`);
const def = (await q(`select prosecdef, proconfig from pg_proc where oid = 'backup.take_snapshot(interval)'::regprocedure`))[0];
assert.ok(def.prosecdef && String(def.proconfig).includes('search_path=""'), 'still security definer with an empty search_path');
for (const role of ['anon', 'authenticated']) {
  await db.exec(`set role ${role}`);
  await assert.rejects(db.query('select backup.take_snapshot()'), /permission denied/, `${role} cannot run the snapshot`);
  await assert.rejects(db.query('select count(*) from backup.snapshot'), /permission denied/, `${role} cannot read snapshots`);
  await db.exec('reset role');
}
await db.exec(MIG); assert.equal(await snap(), 16, 'applying twice is harmless');
await db.exec(RB_RM);   // the removal migration's own rollback drops the log table: the snapshot must keep working
assert.equal(await snap(), 15, 'removal log gone: snapshot skips it instead of failing');
await db.exec(readFileSync(new URL('../supabase/migrations/20261222020000_remove_planned_exercises.sql', import.meta.url), 'utf8'));
await db.exec(RB);
assert.equal(await snap(), 15, 'rolled back: the previous 15-table snapshot');
assert.ok(!(await latest()).some(r => r.tbl === 'exercise_removals'));
await db.exec(MIG);
assert.equal(await snap(), 16, 're-applied');
console.log('SNAPSHOT + REMOVAL LOG CHECK PASSED (16 tables with data, app roles refused, twice-safe, survives the log’s rollback → rollback → re-apply)');
