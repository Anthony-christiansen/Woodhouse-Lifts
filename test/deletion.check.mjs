// Account deletion (proposal 20261221000000, PRIV-01; DEL-01..03). Run: cd test && node deletion.check.mjs
// Two accounts with a row in every table, a custom exercise used in a workout, a tombstone and backup snapshots.
//   - nobody but the service role can run the deletion: not the account itself, not another account, not signed out;
//   - DEL-01: before, deleting the auth user is refused (RESTRICT); after delete_account_data it succeeds;
//   - every row of the deleted account is gone, including tombstones (DEL-02) and snapshot copies (DEL-03);
//   - the other account is byte-identical, rows and snapshot copies;
//   - all or nothing: a failure part-way leaves every row; a table the function doesn't know about blocks it;
//   - running it again is harmless; rollback removes the function.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID as uuid } from 'node:crypto';
import { freshDb, as } from './dbkit.mjs';

const V = 'aaaaaaaa-0000-0000-0000-0000000000d1', X = 'bbbbbbbb-0000-0000-0000-0000000000d2';
const db = await freshDb();
const q = async (s, p) => (await db.query(s, p)).rows;
const TABLES = ['activity_segments', 'activity_sessions', 'app_feedback', 'cardio_sessions', 'conditioning_logs', 'exercise_feedback',
  'exercise_prefs', 'exercises', 'mesocycles', 'muscle_feedback', 'profiles', 'set_tombstones', 'sets', 'templates', 'workout_days', 'workout_exercises'];
const ownerCol = t => t === 'profiles' ? 'id' : t === 'exercises' ? 'owner_id' : 'user_id';

await db.exec(`insert into auth.users (id, email) values ('${V}', 'v-del@example.com'), ('${X}', 'x-del@example.com');
  insert into public.profiles (id) values ('${V}'), ('${X}') on conflict do nothing;`);
const ins = async (table, row) => { const k = Object.keys(row);
  return (await q(`insert into public.${table} (${k.join(',')}) values (${k.map((_, i) => `$${i + 1}`).join(',')}) returning *`, Object.values(row)))[0]; };
async function seed(u, tag) {
  const ex = await ins('exercises', { owner_id: u, name: `${tag} custom press`, muscle_group: 'Chest' });
  const m = await ins('mesocycles', { user_id: u, name: `${tag} meso`, weeks: 5, days_per_week: 3, status: 'active' });
  const d = await ins('workout_days', { user_id: u, mesocycle_id: m.id, week: 1, day_index: 1 });
  const we = await ins('workout_exercises', { user_id: u, workout_day_id: d.id, exercise_id: ex.id });   // the DEL-01 case
  await ins('sets', { user_id: u, workout_exercise_id: we.id, set_index: 1, weight: 70, reps: 10 });
  await ins('set_tombstones', { user_id: u, row_id: uuid(), workout_exercise_id: we.id, set_index: 9 });
  await ins('muscle_feedback', { user_id: u, workout_day_id: d.id, muscle_group: 'Chest', joint_pain: 1 });
  await ins('exercise_feedback', { user_id: u, workout_exercise_id: we.id, joint_pain: 1 });
  await ins('exercise_prefs', { user_id: u, exercise_id: ex.id, pref: 'favorite' });
  await ins('templates', { user_id: u, name: `${tag} template`, days_per_week: 3, plan: '[]' });
  await ins('cardio_sessions', { user_id: u, activity: 'Run', minutes: 20, rpe: 5 });
  await ins('conditioning_logs', { user_id: u, mesocycle_id: m.id, workout_day_id: d.id, kind: 'aerobic', minutes: 10 });
  const a = await ins('activity_sessions', { user_id: u, client_key: uuid(), category: 'cardio', modality: 'treadmill', mesocycle_id: m.id, workout_day_id: d.id });
  await ins('activity_segments', { user_id: u, session_id: a.id, idx: 0, phase: 'work', duration_s: 60 });
  await ins('app_feedback', { user_id: u, kind: 'idea', message: `${tag} note`, app_version: '1.23.3' });
}
await seed(V, 'V'); await seed(X, 'X');
await q(`select backup.take_snapshot()`);

const counts = async u => Object.fromEntries(await Promise.all(TABLES.map(async t =>
  [t, (await q(`select count(*)::int n from public.${t} where ${ownerCol(t)} = $1`, [u]))[0].n])));
const rowsOf = async u => JSON.stringify(await Promise.all(TABLES.map(t => q(`select * from public.${t} where ${ownerCol(t)} = $1 order by 1`, [u]))));
const snapOf = async u => JSON.stringify(await q(`select s.tbl, e.v from backup.snapshot s, jsonb_array_elements(s.data) e(v)
  where e.v->>'user_id' = $1 or e.v->>'owner_id' = $1 or (s.tbl = 'profiles' and e.v->>'id' = $1) order by 1, 2::text`, [u]));
const snapMentions = async u => (await q(`select count(*)::int n from backup.snapshot where strpos(data::text, $1) > 0`, [u]))[0].n;
const asService = async (sql, p) => { await db.exec('set role service_role'); try { return (await db.query(sql, p)).rows; } finally { await db.exec('reset role'); } };
const asAnon = async (sql, p) => { await db.exec(`set role anon; select set_config('request.jwt.claim.sub', '', false);`); try { return (await db.query(sql, p)).rows; } finally { await db.exec('reset role'); } };

// every table has a row for both accounts, and the snapshot holds copies
for (const [t, n] of Object.entries(await counts(V))) assert.ok(n > 0, `seed: V has a row in ${t}`);
assert.ok(await snapMentions(V) > 0, 'seed: snapshots hold V');
const xRows = await rowsOf(X), xSnap = await snapOf(X), vRows = await rowsOf(V);

// ---------- DEL-01: today, deleting the auth user is refused and deletes nothing ----------
await assert.rejects(q(`delete from auth.users where id = $1`, [V]), /RESTRICT|violates/i, 'DEL-01 reproduced: direct auth delete refused');
assert.equal(await rowsOf(V), vRows, 'DEL-01: the refused delete changed nothing');

// ---------- nobody but the service role can run it ----------
await assert.rejects(as(db, V, 'select public.delete_account_data($1)', [V]), /permission denied/i, 'the account itself (signed in) cannot call it');
await assert.rejects(as(db, X, 'select public.delete_account_data($1)', [V]), /permission denied/i, 'another account cannot delete V');
await assert.rejects(asAnon('select public.delete_account_data($1)', [V]), /permission denied/i, 'signed out cannot call it');
for (const role of ['anon', 'authenticated'])
  assert.equal((await q(`select has_function_privilege($1, 'public.delete_account_data(uuid)', 'execute') e`, [role]))[0].e, false, `${role} has no EXECUTE`);
assert.equal((await q(`select has_function_privilege('service_role', 'public.delete_account_data(uuid)', 'execute') e`))[0].e, true, 'service_role has EXECUTE');
// even run as its owner, it refuses inside a signed-in request (defence in depth)
await db.exec(`select set_config('request.jwt.claim.sub', '${X}', false)`);
await assert.rejects(q('select public.delete_account_data($1)', [V]), /signed-in session/, 'refused inside a signed-in request');
await db.exec(`select set_config('request.jwt.claim.sub', '', false)`);
assert.equal(await rowsOf(V), vRows, 'every refused attempt changed nothing');
await assert.rejects(asService('select public.delete_account_data(null)'), /required/, 'no id → refused');

// ---------- all or nothing: a failure part-way leaves everything ----------
await db.exec(`create function public.zz_boom() returns trigger language plpgsql as $$ begin raise exception 'injected failure'; end $$;
  create trigger zz_boom before delete on public.profiles for each row execute function public.zz_boom();`);
await assert.rejects(asService('select public.delete_account_data($1)', [V]), /injected failure/);
assert.equal(await rowsOf(V), vRows, 'failure on the last step: every row of V is still there');
assert.ok(await snapMentions(V) > 0, 'failure: snapshots untouched');
await db.exec(`drop trigger zz_boom on public.profiles; drop function public.zz_boom();`);

// a table the function doesn't know about blocks the deletion instead of being missed
await db.exec(`create table public.zz_new (id uuid primary key default gen_random_uuid(), user_id uuid not null);
  insert into public.zz_new (user_id) values ('${V}');`);
await assert.rejects(asService('select public.delete_account_data($1)', [V]), /left in zz_new; nothing was deleted/);
assert.equal(await rowsOf(V), vRows, 'unknown table: nothing deleted');
await db.exec(`drop table public.zz_new;`);

// ---------- the real deletion ----------
const r = (await asService('select public.delete_account_data($1) r', [V]))[0].r;
assert.equal(r.verified, true); assert.ok(r.snapshots_cleaned > 0, 'snapshots cleaned');
for (const t of TABLES) assert.ok(r[t] >= 1, `reported deleting ${t}`);
for (const [t, n] of Object.entries(await counts(V))) assert.equal(n, 0, `V: nothing left in ${t}`);
assert.equal(await snapMentions(V), 0, 'DEL-03: V appears in no snapshot');
assert.equal((await q(`select count(*)::int n from public.set_tombstones where user_id = $1`, [V]))[0].n, 0, 'DEL-02: tombstones gone');
await q(`delete from auth.users where id = $1`, [V]);   // DEL-01: now succeeds
assert.equal((await q(`select count(*)::int n from auth.users where id = $1`, [V]))[0].n, 0, 'auth user removed');
// the other account is exactly as it was
assert.equal(await rowsOf(X), xRows, 'X: every row byte-identical');
assert.equal(await snapOf(X), xSnap, 'X: snapshot copies byte-identical');
for (const [t, n] of Object.entries(await counts(X))) assert.ok(n > 0, `X still has ${t}`);
// snapshot row counts match their contents
for (const s of await q(`select row_count, jsonb_array_length(data) n from backup.snapshot`)) assert.equal(s.row_count, s.n, 'snapshot row_count updated');

// ---------- again: harmless ----------
const r2 = (await asService('select public.delete_account_data($1) r', [V]))[0].r;
assert.equal(r2.verified, true); for (const t of TABLES) assert.equal(r2[t], 0, `second run deletes nothing in ${t}`);
assert.equal(await rowsOf(X), xRows, 'second run: X unchanged');

// ---------- rollback, then re-apply ----------
await db.exec(readFileSync(new URL('../supabase/ops/rollback_20261221000000_account_deletion.sql', import.meta.url), 'utf8'));
assert.equal((await q(`select count(*)::int n from pg_proc where proname = 'delete_account_data'`))[0].n, 0, 'rolled back: function gone');
await db.exec(readFileSync(new URL('../supabase/migrations/20261221000000_account_deletion.sql', import.meta.url), 'utf8'));
assert.equal((await q(`select has_function_privilege('anon', 'public.delete_account_data(uuid)', 'execute') e`))[0].e, false, 're-applied: anon still has no EXECUTE');

console.log('DELETION CHECK PASSED: service role only (self, other account, signed out refused), DEL-01 fixed (auth delete then succeeds), ' +
  'every table + tombstones + snapshot copies removed and verified, other account byte-identical, all-or-nothing on failure and on an unknown table, re-run harmless, rollback');
