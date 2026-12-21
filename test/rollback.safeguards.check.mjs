// Proposal checks for 20261223000000_one_active_program and 20261223010000_signed_out_no_table_access (audit
// 2026-12-20 REL-02, SEC-06). Run: cd test && node rollback.safeguards.check.mjs
//   1. one active program: a second 'active' is refused; switch_mesocycle and fork_mesocycle still work (the
//      fork briefly has two inside its transaction, so the check is deferred to commit); forking a paused program
//      while another runs pauses the running one (fork fix) and leaves its in-progress workout untouched;
//   2. existing data: the migration refuses to apply when an account already has two active programs, and
//      changes nothing;
//   3. signed out: no rights on any table, including a table created later;
//   4. rollback both ways: rolled back → exactly the old state (constraint gone, the 12 anon grants back, fork_mesocycle
//      untouched); re-applied → as migrated;
//   5. order (Option A, owner decision 2026-12-21): refuses to apply before #89's fork_mesocycle, changing nothing.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID as uuid } from 'node:crypto';
import { freshDb, as } from './dbkit.mjs';

const mig = f => readFileSync(new URL(`../supabase/migrations/${f}.sql`, import.meta.url), 'utf8');
const rb = f => readFileSync(new URL(`../supabase/ops/rollback_${f}.sql`, import.meta.url), 'utf8');
const ONE = '20261223000000_one_active_program', ANON = '20261223010000_signed_out_no_table_access';
const OLD_ANON = ['activity_segments', 'activity_sessions', 'cardio_sessions', 'conditioning_logs', 'exercises', 'mesocycles',
  'muscle_feedback', 'profiles', 'sets', 'templates', 'workout_days', 'workout_exercises'];

const db = await freshDb();
const q = async (s, p) => (await db.query(s, p)).rows;
const A = 'cccccccc-0000-0000-0000-000000000003';
await db.exec(`insert into auth.users (id, email) values ('${A}', 'a3@example.com'); insert into public.profiles (id) values ('${A}') on conflict do nothing;`);
const meso = async (status, name = 'p') => (await q(`insert into public.mesocycles (user_id, name, weeks, days_per_week, status) values ($1, $2, 5, 3, $3) returning id`, [A, name, status]))[0].id;
const hasConstraint = async () => (await q(`select count(*)::int n from pg_constraint where conname = 'mesocycles_one_active_per_user'`))[0].n === 1;
const anonTables = async () => (await q(`select c.relname t from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('anon', c.oid, 'insert')
  or has_table_privilege('anon', c.oid, 'update') or has_table_privilege('anon', c.oid, 'delete') or has_table_privilege('anon', c.oid, 'truncate')) order by 1`)).map(r => r.t);

// ---------- 1. one active program ----------
assert.ok(await hasConstraint(), 'migrated: constraint present');
const m1 = await meso('active', 'first'), m2 = await meso('planned', 'second');
await assert.rejects(as(db, A, `update public.mesocycles set status = 'active' where id = $1`, [m2]), /mesocycles_one_active_per_user|conflicting key/,
  'a second active program is refused (direct update, as the app would send it)');
await assert.rejects(q(`insert into public.mesocycles (user_id, name, weeks, days_per_week, status) values ($1, 'third', 5, 3, 'active')`, [A]),
  /mesocycles_one_active_per_user|conflicting key/, 'a second active program is refused (insert, even by the database owner)');
const sw = (await as(db, A, `select public.switch_mesocycle($1) r`, [m2]))[0].r;
assert.equal(sw.active, m2, 'switch_mesocycle still works');
const st = Object.fromEntries((await q(`select id, status from public.mesocycles where user_id = $1`, [A])).map(r => [r.id, r.status]));
assert.deepEqual([st[m1], st[m2]], ['paused', 'active'], 'switch: old paused, new active, one active');
const B = 'dddddddd-0000-0000-0000-000000000004';
await db.exec(`insert into auth.users (id, email) values ('${B}', 'b4@example.com'); insert into public.profiles (id) values ('${B}') on conflict do nothing;`);
const other = (await q(`insert into public.mesocycles (user_id, name, weeks, days_per_week, status) values ($1, 'b', 5, 3, 'active') returning id`, [B]))[0].id;
assert.ok(other, 'another account keeps its own active program');
// fork_mesocycle inserts the copy as active, then pauses the old one, in one transaction; the same pattern by hand:
await db.exec('begin');
await db.query(`insert into public.mesocycles (user_id, name, weeks, days_per_week, status) values ($1, 'copy', 5, 3, 'active')`, [A]);
await db.query(`update public.mesocycles set status = 'paused' where id = $1`, [m2]);
await db.exec('commit');
assert.equal((await q(`select count(*)::int n from public.mesocycles where user_id = $1 and status = 'active'`, [A]))[0].n, 1, 'two active inside a transaction is fine if one is paused before commit');

// fork_mesocycle on a PAUSED program while another is running (the app offers "Make a Hybrid Athlete version…" on
// paused and planned programs). Before this migration that left two active; now the running one is paused instead,
// and nothing but its status changes (its in-progress workout is untouched).
{
  const C = 'eeeeeeee-0000-0000-0000-000000000005';
  await db.exec(`insert into auth.users (id, email) values ('${C}', 'c5@example.com'); insert into public.profiles (id) values ('${C}') on conflict do nothing;`);
  const mk = async (status, name) => (await q(`insert into public.mesocycles (user_id, name, weeks, days_per_week, status) values ($1, $2, 3, 1, $3) returning id`, [C, name, status]))[0].id;
  const running = await mk('active', 'running'), source = await mk('paused', 'paused source');
  const started = new Date(Date.now() - 1800e3).toISOString();
  const runDay = (await q(`insert into public.workout_days (user_id, mesocycle_id, week, day_index, label, started_at) values ($1, $2, 1, 1, 'D', $3) returning id`, [C, running, started]))[0].id;
  await q(`insert into public.workout_days (user_id, mesocycle_id, week, day_index, label) values ($1, $2, 1, 1, 'D')`, [C, source]);
  const daySnap = async () => JSON.stringify(await q(`select * from public.workout_days where id = $1`, [runDay]));
  const before = await daySnap();
  const f = (await as(db, C, 'select public.fork_mesocycle($1) r', [{ source, key: uuid(), plan: [] }]))[0].r;
  const stC = Object.fromEntries((await q(`select id, status from public.mesocycles where user_id = $1`, [C])).map(r => [r.id, r.status]));
  assert.deepEqual([stC[f.id], stC[running], stC[source]], ['active', 'paused', 'paused'], 'fork of a paused program: the copy runs, the running program is paused, the source stays paused');
  assert.equal(Object.values(stC).filter(x => x === 'active').length, 1, 'fork of a paused program: exactly one active');
  assert.equal(await daySnap(), before, 'the paused program\'s in-progress workout is untouched');
  assert.deepEqual((await as(db, C, 'select public.switch_mesocycle($1) r', [running]))[0].r.active, running, 'and switching back to it works');
}
assert.match((await q(`select prosrc from pg_proc where proname = 'fork_mesocycle'`))[0].prosrc, /where user_id = uid and status = 'active' and id <> mid/, 'migrated: fork_mesocycle is #89\'s (pauses whichever program was running)');

// ---------- 3. signed out: no table rights ----------
assert.deepEqual(await anonTables(), [], 'migrated: anon has no rights on any public table');
await db.exec(`create table public.zz_later (id int primary key); alter table public.zz_later enable row level security;`);
assert.deepEqual(await anonTables(), [], 'a table created later gets no anon rights');
await db.exec(`drop table public.zz_later;`);
assert.ok((await q(`select has_table_privilege('authenticated', 'public.sets', 'insert') a`))[0].a, 'signed-in users keep their rights');

// ---------- 4. rollback, then re-apply ----------
await db.exec(rb(ONE)); await db.exec(rb(ANON));
assert.ok(!(await hasConstraint()), 'rolled back: constraint gone');
const cnvFork = readFileSync(new URL('../supabase/migrations/20261222000000_hybrid_fork_cardio.sql', import.meta.url), 'utf8').match(/function public\.fork_mesocycle\(p jsonb\)[\s\S]*?as \$function\$(\n[\s\S]*?)\$function\$;/)[1];
assert.equal((await q(`select prosrc from pg_proc where proname = 'fork_mesocycle'`))[0].prosrc, cnvFork, 'rolled back: fork_mesocycle untouched (still #89\'s, Option A)');
assert.deepEqual(await anonTables(), OLD_ANON, 'rolled back: anon has exactly the 12 tables it had on 2026-12-20');
await q(`insert into public.mesocycles (user_id, name, weeks, days_per_week, status) values ($1, 'second active, allowed after rollback', 5, 3, 'active')`, [A]);

// ---------- 2. existing data: refuses to apply over two active programs, changes nothing ----------
const beforeRows = JSON.stringify(await q(`select id, status from public.mesocycles order by id`));
await assert.rejects(db.exec(mig(ONE)), /already have more than one active program/, 'migration refuses when data has two active');
assert.ok(!(await hasConstraint()), 'refused migration added nothing');
assert.equal(JSON.stringify(await q(`select id, status from public.mesocycles order by id`)), beforeRows, 'refused migration changed no data');
await db.query(`update public.mesocycles set status = 'paused' where user_id = $1 and name = 'second active, allowed after rollback'`, [A]);
// ---------- 5. order: refuses to apply over the old fork_mesocycle (Option A: #89's 20261222000000 must come first) ----------
await db.exec(readFileSync(new URL('../supabase/ops/rollback_20261222000000_hybrid_fork_cardio.sql', import.meta.url), 'utf8'));
const beforeOrder = JSON.stringify(await q(`select id, status from public.mesocycles order by id`));
await assert.rejects(db.exec(mig(ONE)), /apply 20261222000000_hybrid_fork_cardio first/, 'migration refuses while fork_mesocycle pauses only the source');
assert.ok(!(await hasConstraint()), 'refused (order) migration added nothing');
assert.equal(JSON.stringify(await q(`select id, status from public.mesocycles order by id`)), beforeOrder, 'refused (order) migration changed no data');
await db.exec(readFileSync(new URL('../supabase/migrations/20261222000000_hybrid_fork_cardio.sql', import.meta.url), 'utf8'));
await db.exec(mig(ONE)); await db.exec(mig(ANON));
assert.ok(await hasConstraint(), 're-applied: constraint back');
assert.deepEqual(await anonTables(), [], 're-applied: anon has no table rights');

console.log('SAFEGUARDS (proposal) CHECK PASSED: one active program (deferred; switch and fork pattern OK; existing-data guard), ' +
  'signed out has no table rights (also future tables), fork of a paused program (with #89), rollback restores the exact old grants and leaves fork_mesocycle alone, refuses to apply before #89, re-apply works');
