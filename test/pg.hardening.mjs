// PROPOSAL (audit 2026-12-30, PRG-11): real-PostgreSQL tests of 20261231000000_progression_hardening.sql.
// A throwaway PostgreSQL cluster, every migration applied, synthetic accounts only. apply_feedback_adjustment:
//   H1  refuses target_rir in a change (feedback never changes the prescribed RIR) — nothing is changed
//   H2  refuses a set change of more than ±2 on a lift, or more than +2 added in one adjustment — nothing is changed
//   and still accepts everything the app sends: +1 or +2 on one lift, −1 on several, a flag, the light-week sets;
//   retry returns false and changes nothing; another account can't use it; two connections at once apply it once;
//   the rollback file restores the old function (target_rir accepted again) and the migration re-applies cleanly.
// Usage: node test/pg.hardening.mjs   (needs PostgreSQL server binaries; set PG_BIN). In CI REQUIRE_PG=1.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { SHIM } from './dbkit.mjs';

const binDir = process.env.PG_BIN || ['/usr/lib/postgresql/17/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin', '/usr/lib/postgresql/14/bin'].find(d => existsSync(join(d, 'initdb')));
if (!binDir) { console.log('PG HARDENING: SKIPPED (no PostgreSQL server binaries found; set PG_BIN)'); process.exit(process.env.REQUIRE_PG ? 1 : 0); }
const asRoot = process.getuid?.() === 0;
const run = (cmd, args) => asRoot ? execFileSync('su', ['postgres', '-s', '/bin/sh', '-c', [join(binDir, cmd), ...args].map(a => `'${a}'`).join(' ')], { stdio: 'pipe' })
  : execFileSync(join(binDir, cmd), args, { stdio: 'pipe' });
const dir = mkdtempSync(join(tmpdir(), 'wl-pghd-')); chmodSync(dir, 0o777);
const data = join(dir, 'data'), port = String(55000 + Math.floor(Math.random() * 900));
run('initdb', ['-D', data, '-U', 'postgres', '--auth=trust', '-E', 'UTF8']);
run('pg_ctl', ['-D', data, '-l', join(dir, 'pg.log'), '-o', `-p ${port} -k ${dir} -c listen_addresses=''`, '-w', 'start']);
const cfg = { host: dir, port: Number(port), user: 'postgres', database: 'postgres' };
const A = 'aaaaaaaa-0000-0000-0000-0000000000a1', Bu = 'bbbbbbbb-0000-0000-0000-0000000000b2';
const MIG = new URL('../supabase/migrations/20261231000000_progression_hardening.sql', import.meta.url);
const RB = new URL('../supabase/ops/rollback_20261231000000_progression_hardening.sql', import.meta.url);
let fail = null, checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const refuses = async (p, re, m) => { await assert.rejects(p, re, m); checks++; };
try {
  const admin = new pg.Client(cfg); await admin.connect();
  await admin.query(SHIM);
  const mig = new URL('../supabase/migrations/', import.meta.url);
  for (const f of readdirSync(mig).filter(f => f.endsWith('.sql')).sort())
    await admin.query(readFileSync(new URL(f, mig), 'utf8').replace(/create extension if not exists pg_cron;?/gi, '-- pg_cron: shimmed'));
  await admin.query(`insert into auth.users (id, email) values ('${A}', 'a@example.com'), ('${Bu}', 'b@example.com')`);
  const [PRESS, FLY, ROW] = (await admin.query(`insert into public.exercises (owner_id, name, muscle_group, load_type, kind) values
    (null, 'Test Press', 'Chest', 'weighted', 'compound'), (null, 'Test Fly', 'Chest', 'weighted', 'isolation'), (null, 'Test Row', 'Back', 'weighted', 'compound') returning id`)).rows.map(r => r.id);
  const conn = async (uid = A) => { const c = new pg.Client(cfg); await c.connect();
    await c.query(`set statement_timeout = '20s'; set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false)`); return c; };
  const c1 = await conn(), c2 = await conn(), cb = await conn(Bu);
  // a 6-week, 1-day program: Press + Fly (Chest) and Row (Back), 3 sets each
  const plan = { client_key: crypto.randomUUID(), name: 'Hardening test', weeks: 6, days_per_week: 1, focus: 'whole', priorities: {}, started_on: '2026-11-20',
    days: [1, 2, 3, 4, 5, 6].map(w => ({ week: w, day_index: 1, label: 'D1', exercises: [PRESS, FLY, ROW].map(e => ({ exercise_id: e, target_sets: 3, target_rir: 2 })) })) };
  const meso = (await c1.query('select public.create_mesocycle($1) id', [plan])).rows[0].id;
  const day = async w => (await c1.query('select id from public.workout_days where mesocycle_id = $1 and week = $2', [meso, w])).rows[0].id;
  const rows = async w => Object.fromEntries((await c1.query(`select w.id, w.exercise_id, w.target_sets, w.target_rir, w.flag from public.workout_exercises w
    where w.workout_day_id = $1`, [await day(w)])).rows.map(r => [r.exercise_id === PRESS ? 'press' : r.exercise_id === FLY ? 'fly' : 'row', r]));
  const fbFor = async w => { const d = await day(w); await c1.query('update public.workout_days set completed_at = now() where id = $1', [d]);
    return (await c1.query(`insert into public.muscle_feedback (workout_day_id, muscle_group, pump, workload, joint_pain, performance) values ($1, 'Chest', 2, 1, 0, 0) returning id`, [d])).rows[0].id; };
  const adjust = (c, fb, changes, deload = []) => c.query('select public.apply_feedback_adjustment($1, 1, $2, $3) r', [fb, JSON.stringify(changes), JSON.stringify(deload)]).then(r => r.rows[0].r);
  const snapshot = async () => JSON.stringify((await admin.query(`select id, target_sets, target_rir, flag from public.workout_exercises order by id`)).rows)
    + JSON.stringify((await admin.query(`select id, adjusted, soreness from public.muscle_feedback order by id`)).rows);

  // ---- week 1 → week 2: refusals change nothing; then +2 on one lift (Emphasize) is accepted
  const fb1 = await fbFor(1); let w2 = await rows(2); let before = await snapshot();
  await refuses(adjust(c1, fb1, [{ id: w2.press.id, target_sets: 3, target_rir: 1 }]), /Unexpected field target_rir/, 'H1: target_rir refused');
  await refuses(adjust(c1, fb1, [{ id: w2.press.id, target_rir: 0, flag: '' }]), /Unexpected field target_rir/, 'H1: target_rir alone refused');
  await refuses(adjust(c1, fb1, [{ id: w2.press.id, target_sets: 6 }]), /Set change too large/, 'H2: +3 on one lift refused');
  await refuses(adjust(c1, fb1, [{ id: w2.press.id, target_sets: 0 }]), /Set change too large/, 'H2: −3 on one lift refused');
  await refuses(adjust(c1, fb1, [{ id: w2.press.id, target_sets: 5 }, { id: w2.fly.id, target_sets: 4 }]), /Set change too large/, 'H2: +3 in all refused');
  eq(await snapshot(), before, 'every refusal left everything exactly as it was (sets, RIR, flags, the feedback not marked adjusted)');
  eq(await adjust(c1, fb1, [{ id: w2.press.id, target_sets: 5, flag: '' }, { id: w2.fly.id, flag: '' }]), true, 'the app\'s +2 on one lift (Emphasize) is accepted');
  w2 = await rows(2); eq([w2.press.target_sets, w2.fly.target_sets, w2.press.target_rir, w2.fly.target_rir], [5, 3, 2, 2], '+2 applied, RIR untouched');
  before = await snapshot();
  eq(await adjust(c1, fb1, [{ id: w2.press.id, target_sets: 7 }]), false, 'retry: returns false');
  eq(await snapshot(), before, '…and changes nothing');

  // ---- week 2 → week 3: +1 on two lifts (+2 in all) accepted; another account can't use the feedback
  const fb2 = await fbFor(2); const w3 = await rows(3);
  await refuses(adjust(cb, fb2, [{ id: w3.press.id, target_sets: 4 }]), /Feedback not found/, 'another account: refused');
  eq(await adjust(c1, fb2, [{ id: w3.press.id, target_sets: 4, flag: 'consider swapping this exercise' }, { id: w3.fly.id, target_sets: 4, flag: '' }]), true, '+1 on two lifts and a flag');
  const w3b = await rows(3); eq([w3b.press.target_sets, w3b.fly.target_sets, w3b.press.flag], [4, 4, 'consider swapping this exercise'], 'applied');

  // ---- week 3 → week 4: cuts of 1 on several lifts accepted (the app's −1 per rule, spread from the end)
  const fb3 = await fbFor(3); const w4 = await rows(4);
  eq(await adjust(c1, fb3, [{ id: w4.press.id, target_sets: 2, flag: '' }, { id: w4.fly.id, target_sets: 2, flag: '' }]), true, '−1 on two lifts');

  // ---- week 4 → week 5 (the last hard week): with the light-week sets, and two connections at once apply it once
  const fb4 = await fbFor(4); const w5 = await rows(5); const dl = await day(6);
  const deload = [{ workout_day_id: dl, exercise_id: PRESS, target_sets: 3 }, { workout_day_id: dl, exercise_id: FLY, target_sets: 2 }];
  await c1.query('begin'); await c2.query('begin');
  const p1 = adjust(c1, fb4, [{ id: w5.press.id, target_sets: 4, flag: '' }], deload), p2 = adjust(c2, fb4, [{ id: w5.press.id, target_sets: 4, flag: '' }], deload);
  const r1 = await p1; await c1.query('commit'); const r2 = await p2; await c2.query('commit');
  eq([r1, r2].sort(), [false, true], 'two connections at once: applied once, the other returns false');
  eq((await rows(5)).press.target_sets, 4, 'sets changed once (+1, not +2)');

  // ---- rollback restores the old function; the migration re-applies cleanly
  await admin.query(readFileSync(RB, 'utf8'));
  const fb5 = await fbFor(5);   // week 5 → 6 would be the light week; use a fresh meso for the RIR check instead
  const m2 = (await c1.query('select public.create_mesocycle($1) id', [{ ...plan, client_key: crypto.randomUUID() }])).rows[0].id;
  const d1 = (await c1.query('select id from public.workout_days where mesocycle_id = $1 and week = 1', [m2])).rows[0].id;
  await c1.query('update public.workout_days set completed_at = now() where id = $1', [d1]);
  const fbR = (await c1.query(`insert into public.muscle_feedback (workout_day_id, muscle_group, pump, workload, joint_pain, performance) values ($1, 'Chest', 2, 1, 0, 0) returning id`, [d1])).rows[0].id;
  const pR = (await c1.query(`select w.id from public.workout_exercises w join public.workout_days d on d.id = w.workout_day_id where d.mesocycle_id = $1 and d.week = 2 and w.exercise_id = $2`, [m2, PRESS])).rows[0].id;
  await admin.query(readFileSync(MIG, 'utf8'));
  await refuses(adjust(c1, fbR, [{ id: pR, target_sets: 3, target_rir: 1 }]), /Unexpected field target_rir/, 're-applied: H1 active again');
  await admin.query(readFileSync(RB, 'utf8'));
  eq(await adjust(c1, fbR, [{ id: pR, target_sets: 3, target_rir: 2 }]), true, 'after rollback the old function accepts target_rir (as before the migration)');
  await admin.query(readFileSync(MIG, 'utf8'));
  ok(fb5, 'week-5 feedback row exists');
  for (const c of [c1, c2, cb, admin]) await c.end();
  console.log(`PG HARDENING: ${checks} checks passed (H1 target_rir refused, H2 ±2 / +2 bound, app changes accepted, retry, isolation, concurrency, rollback + re-apply)`);
} catch (e) { fail = e; }
finally {
  try { run('pg_ctl', ['-D', data, '-m', 'immediate', '-w', 'stop']); } catch {}
  rmSync(dir, { recursive: true, force: true });
}
if (fail) { console.error('PG HARDENING: FAILED'); console.error(fail); process.exit(1); }
