// 1.33.0 (owner decision 2026-12-22, UX-EX-01): real-PostgreSQL tests of remove_planned_exercises / undo_exercise_removal.
// A throwaway PostgreSQL cluster, every migration applied, synthetic accounts only. Two or three connections race:
//   R1  a set is being saved (uncommitted) when the removal starts  → the removal waits, then refuses that row; set kept
//   R2  the removal is in flight (uncommitted) when a set is saved  → the save waits, then is refused (23503); the app
//       keeps it in Sync problems; nothing logged is deleted
//   R3  a later workout is started while the removal runs          → that row is refused ("workout started")
//   R4  the same request twice at once (double tap / retry)         → one removal; the other returns the same answer
//   R5  two different requests for the same rows at once           → one removes, the other reports "not found"; no error
//   R6  a workout is finished while Undo runs                       → Undo refuses that row ("workout done")
//   R7  200 random interleavings of a set save and a removal       → every set that the database accepted still exists
// and, on one connection: every refusal reason, today vs later rows, history byte-identical, Undo exact and idempotent,
// Undo never duplicates or overwrites, account isolation (another account, signed out), rollback and re-apply.
// Usage: node test/pg.removeex.mjs   (needs PostgreSQL server binaries; set PG_BIN). In CI REQUIRE_PG=1.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { SHIM } from './dbkit.mjs';

const binDir = process.env.PG_BIN || ['/usr/lib/postgresql/17/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin', '/usr/lib/postgresql/14/bin'].find(d => existsSync(join(d, 'initdb')));
if (!binDir) { console.log('PG REMOVE-EXERCISE: SKIPPED (no PostgreSQL server binaries found; set PG_BIN)'); process.exit(process.env.REQUIRE_PG ? 1 : 0); }
const asRoot = process.getuid?.() === 0;
const run = (cmd, args) => asRoot ? execFileSync('su', ['postgres', '-s', '/bin/sh', '-c', [join(binDir, cmd), ...args].map(a => `'${a}'`).join(' ')], { stdio: 'pipe' })
  : execFileSync(join(binDir, cmd), args, { stdio: 'pipe' });
const dir = mkdtempSync(join(tmpdir(), 'wl-pgrm-')); chmodSync(dir, 0o777);
const data = join(dir, 'data'), port = String(55000 + Math.floor(Math.random() * 900));
run('initdb', ['-D', data, '-U', 'postgres', '--auth=trust', '-E', 'UTF8']);
run('pg_ctl', ['-D', data, '-l', join(dir, 'pg.log'), '-o', `-p ${port} -k ${dir} -c listen_addresses=''`, '-w', 'start']);
const cfg = { host: dir, port: Number(port), user: 'postgres', database: 'postgres' };
const A = 'aaaaaaaa-0000-0000-0000-0000000000a1', Bu = 'bbbbbbbb-0000-0000-0000-0000000000b2';
const MIG = new URL('../supabase/migrations/20261222020000_remove_planned_exercises.sql', import.meta.url), RB = new URL('../supabase/ops/rollback_20261222020000_remove_planned_exercises.sql', import.meta.url);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const uuid = () => crypto.randomUUID();
let fail = null, checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
try {
  const admin = new pg.Client(cfg); await admin.connect();
  await admin.query(SHIM);
  const mig = new URL('../supabase/migrations/', import.meta.url);
  for (const f of readdirSync(mig).filter(f => f.endsWith('.sql')).sort())
    await admin.query(readFileSync(new URL(f, mig), 'utf8').replace(/create extension if not exists pg_cron;?/gi, '-- pg_cron: shimmed'));
  await admin.query(`insert into auth.users (id, email) values ('${A}', 'a@example.com'), ('${Bu}', 'b@example.com')`);
  const exIds = (await admin.query(`insert into public.exercises (owner_id, name, muscle_group, load_type, kind) values
    (null, 'Test Press', 'Chest', 'weighted', 'compound'), (null, 'Test Row', 'Back', 'weighted', 'compound'), (null, 'Test Curl', 'Biceps', 'weighted', 'isolation') returning id`)).rows.map(r => r.id);
  const [PRESS, ROW, CURL] = exIds;
  const conn = async (uid = A) => { const c = new pg.Client(cfg); await c.connect();
    await c.query(`set statement_timeout = '20s'; set lock_timeout = '15s'; set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false)`); return c; };
  const c1 = await conn(), c2 = await conn(), cb = await conn(Bu);
  // a 5-week, 2-day program: day 1 = Press + Row, day 2 = Press only (a one-exercise day). Weeks 1–2 done with sets,
  // week 3 day 1 is "today" (started, one Row set logged).
  const newMeso = async (c = c1) => {
    const plan = { client_key: uuid(), name: 'Remove test', weeks: 5, days_per_week: 2, focus: 'whole', priorities: {}, started_on: '2026-11-20',
      days: [1, 2, 3, 4, 5].flatMap(w => [1, 2].map(di => ({ week: w, day_index: di, label: 'D' + di,
        exercises: di === 1 ? [{ exercise_id: PRESS, target_sets: 3, target_rir: 2 }, { exercise_id: ROW, target_sets: 3, target_rir: 2 }] : [{ exercise_id: PRESS, target_sets: 3, target_rir: 2 }] }))) };
    const m = (await c.query('select public.create_mesocycle($1) id', [plan])).rows[0].id;
    for (const w of [1, 2]) for (const di of [1, 2]) { const d = await dayId(m, w, di, c);
      for (const we of (await c.query('select id from public.workout_exercises where workout_day_id = $1', [d])).rows)
        await c.query(`insert into public.sets (workout_exercise_id, set_index, weight, reps, rir, completed_at) values ($1, 1, 100, 10, 2, now())`, [we.id]);
      await c.query('update public.workout_days set started_at = now(), completed_at = now() where id = $1', [d]); }
    const t = await dayId(m, 3, 1, c); await c.query('update public.workout_days set started_at = now() where id = $1', [t]);
    await c.query(`insert into public.sets (workout_exercise_id, set_index, weight, reps, rir, completed_at) values ($1, 1, 100, 10, 2, now())`, [await weOf(m, 3, 1, ROW, c)]);
    return m;
  };
  const dayId = async (m, w, di, c = c1) => (await c.query('select id from public.workout_days where mesocycle_id = $1 and week = $2 and day_index = $3', [m, w, di])).rows[0].id;
  const weOf = async (m, w, di, ex, c = c1) => (await c.query('select we.id from public.workout_exercises we join public.workout_days d on d.id = we.workout_day_id where d.mesocycle_id = $1 and d.week = $2 and d.day_index = $3 and we.exercise_id = $4', [m, w, di, ex])).rows[0]?.id;
  const remove = (ids, today = null, req = uuid(), c = c1) => c.query('select public.remove_planned_exercises($1, $2, $3) r', [ids, today, req]).then(x => x.rows[0].r);
  const undo = (id, c = c1) => c.query('select public.undo_exercise_removal($1) r', [id]).then(x => x.rows[0].r);
  const reasons = r => Object.fromEntries(r.refused.map(x => [x.id, x.reason]));
  // everything the account has, as one comparable text (history check)
  const snapshot = async (m, where = 'true') => (await admin.query(`select coalesce(string_agg(t, '|' order by t), '') s from (
      select 'we:' || to_jsonb(we.*)::text t from public.workout_exercises we join public.workout_days d on d.id = we.workout_day_id where d.mesocycle_id = $1 and ${where}
      union all select 'set:' || to_jsonb(s.*)::text from public.sets s join public.workout_exercises we on we.id = s.workout_exercise_id join public.workout_days d on d.id = we.workout_day_id where d.mesocycle_id = $1 and ${where}
      union all select 'day:' || to_jsonb(d.*)::text from public.workout_days d where d.mesocycle_id = $1 and ${where}) x`, [m])).rows[0].s;

  // ---------- F. one connection: what is removed, what is refused, history, Undo ----------
  { const m = await newMeso();
    const done = await snapshot(m, 'd.completed_at is not null');
    const todayPress = await weOf(m, 3, 1, PRESS), todayRow = await weOf(m, 3, 1, ROW);
    const p41 = await weOf(m, 4, 1, PRESS), p51 = await weOf(m, 5, 1, PRESS), p11 = await weOf(m, 1, 1, PRESS), p42 = await weOf(m, 4, 2, PRESS);
    const before = (await admin.query('select to_jsonb(we.*) j from public.workout_exercises we where id = any($1) order by id', [[todayPress, p41, p51]])).rows.map(r => r.j);
    // a later week that was started, a rated one and a skipped one
    const r31 = await weOf(m, 4, 1, ROW); await c1.query('insert into public.exercise_feedback (workout_exercise_id, joint_pain, workload) values ($1, 0, 1)', [r31]);
    const r51 = await weOf(m, 5, 1, ROW); await c1.query('update public.workout_exercises set skipped_at = now() where id = $1', [r51]);
    const req = uuid();
    const res = await remove([todayPress, todayRow, p41, p51, p11, p42, r31, r51, uuid()], todayPress, req);
    const why = reasons(res);
    eq(res.removed.slice().sort(), [todayPress, p41, p51].sort(), 'removes today’s unlogged row and the eligible later rows: ' + JSON.stringify(res));
    eq(why[todayRow], 'has sets', 'today’s row with a logged set is refused');
    eq(why[p11], 'has sets', 'a completed week’s row is refused (it has sets)');
    eq(why[p42], 'only exercise that day', 'a workout is never left empty');
    eq(why[r31], 'rated', 'a rated row is refused');
    eq(why[r51], 'skipped', 'a skipped row is refused');
    eq(Object.values(why).filter(x => x === 'not found').length, 1, 'an unknown id is reported, not an error');
    eq(await snapshot(m, 'd.completed_at is not null'), done, 'completed workouts, their rows and sets are byte-identical');
    const again = await remove([todayPress, p41], todayPress, req);
    eq({ ...again, repeat: undefined }, { ...res, repeat: undefined }, 'a retry with the same request id returns the same answer');
    ok(again.repeat === true, '…marked as a repeat, and changes nothing');
    const u = await undo(res.removal_id);
    eq(u.restored.slice().sort(), [todayPress, p41, p51].sort(), 'Undo restores the removed rows');
    const after = (await admin.query('select to_jsonb(we.*) j from public.workout_exercises we where id = any($1) order by id', [[todayPress, p41, p51]])).rows.map(r => r.j);
    eq(after, before, 'Undo puts back exactly the same rows (ids and every value)');
    const u2 = await undo(res.removal_id);
    ok(u2.repeat === true && u2.restored.length === 3, 'a second Undo changes nothing and returns the same answer');
    eq(await snapshot(m, 'd.completed_at is not null'), done, 'history still byte-identical after Undo');
    // a later week started: refused unless it is today's row
    const d41 = await dayId(m, 4, 1); await c1.query('update public.workout_days set started_at = now() where id = $1', [d41]);
    const rs = await remove([p41], null);
    eq(reasons(rs)[p41], 'workout started', 'a later workout that was started is refused');
    // Undo never duplicates and never writes into a finished workout
    const rr = await remove([p51]); ok(rr.removed.length === 1, 'removed week 5 press');
    await c1.query('insert into public.workout_exercises (workout_day_id, exercise_id, position, target_sets, target_rir) values ($1, $2, 9, 2, 2)', [await dayId(m, 5, 1), PRESS]);
    const ud = await undo(rr.removal_id);
    eq(ud.not_restored.map(x => x.reason), ['already in that workout'], 'Undo doesn’t add a second copy of an exercise put back meanwhile');
    const q = await remove([p41], p41); ok(q.removed.length === 1, 'removed (as today) week 4 press');
    await c1.query('update public.workout_days set completed_at = now() where id = $1', [d41]);
    const ud2 = await undo(q.removal_id);
    eq(ud2.not_restored.map(x => x.reason), ['workout done'], 'Undo never writes into a finished workout');
    console.log('F (one connection): removed/refused for every reason, history byte-identical, retry and Undo exact and idempotent'); }

  // ---------- I. account isolation ----------
  { const m = await newMeso(); const p41 = await weOf(m, 4, 1, PRESS);
    const before = await snapshot(m);
    const rb = await remove([p41], null, uuid(), cb);
    eq(reasons(rb)[p41], 'not found', 'another account can’t remove my rows (it can’t even see them)');
    eq(await snapshot(m), before, '…and nothing of mine changed');
    const mine = await remove([p41]); ok(mine.removed.length === 1, 'I can remove it');
    await assert.rejects(undo(mine.removal_id, cb), /removal not found/, 'another account can’t undo my removal'); checks++;
    eq((await cb.query('select count(*)::int n from public.exercise_removals where id = $1', [mine.removal_id])).rows[0].n, 0, 'another account can’t read my removal log');
    eq((await cb.query('select count(*)::int n from public.exercise_removals')).rows[0].n, 1, '…it sees only its own (its refused attempt)');
    await assert.rejects(cb.query(`update public.exercise_removals set removed = '[]' where id = $1`, [mine.removal_id]).then(x => { if (x.rowCount) throw new Error('changed'); throw new Error('removal not found'); }), /removal not found/); checks++;
    const anon = new pg.Client(cfg); await anon.connect(); await anon.query('set role anon');
    await assert.rejects(anon.query('select public.remove_planned_exercises($1, null, $2)', [[p41], uuid()]), /permission denied/, 'signed out: no access'); checks++;
    await assert.rejects(anon.query('select count(*) from public.exercise_removals'), /permission denied/, 'signed out: the log is closed'); checks++;
    await anon.end();
    const u = await undo(mine.removal_id); ok(u.restored.length === 1, 'my Undo still works');
    console.log('I (isolation): other accounts and signed-out callers can’t remove, undo or read'); }

  // ---------- R1. a set saving (uncommitted) when the removal starts ----------
  { const m = await newMeso(); const p41 = await weOf(m, 4, 1, PRESS);
    await c1.query('begin'); await c1.query(`insert into public.sets (workout_exercise_id, set_index, weight, reps, rir, completed_at) values ($1, 1, 100, 10, 2, now())`, [p41]);
    let settled = false; const rm = remove([p41], p41, uuid(), c2).finally(() => { settled = true; });
    await sleep(400); ok(!settled, 'R1: the removal waits for the set being saved');
    await c1.query('commit'); const r = await rm;
    eq(reasons(r)[p41], 'has sets', 'R1: then refuses that row');
    eq((await admin.query('select count(*)::int n from public.sets where workout_exercise_id = $1', [p41])).rows[0].n, 1, 'R1: the set is kept');
    console.log('R1 (set saving first): removal waited, then refused; set kept'); }

  // ---------- R2. the removal in flight (uncommitted) when a set is saved ----------
  { const m = await newMeso(); const p41 = await weOf(m, 4, 1, PRESS);
    await c1.query('begin'); const r = (await c1.query('select public.remove_planned_exercises($1, null, $2) r', [[p41], uuid()])).rows[0].r;
    ok(r.removed.length === 1, 'R2: the removal is in progress');
    let settled = false; const ins = c2.query(`insert into public.sets (workout_exercise_id, set_index, weight, reps, rir, completed_at) values ($1, 1, 100, 10, 2, now())`, [p41]).finally(() => { settled = true; });
    const insP = ins.then(() => null, e => e);
    await sleep(400); ok(!settled, 'R2: the set save waits for the removal');
    await c1.query('commit'); const err = await insP;
    ok(err && err.code === '23503', 'R2: then the save is refused by its foreign key (the app keeps it in Sync problems): ' + (err && err.code));
    eq((await admin.query('select count(*)::int n from public.sets where workout_exercise_id = $1', [p41])).rows[0].n, 0, 'R2: no orphan set');
    console.log('R2 (removal first): set save waited, then refused (23503) — nothing that was saved is deleted'); }

  // ---------- R3. a later workout started during the removal ----------
  { const m = await newMeso(); const p41 = await weOf(m, 4, 1, PRESS), d41 = await dayId(m, 4, 1);
    await c1.query('begin'); await c1.query('update public.workout_days set started_at = now() where id = $1', [d41]);
    const rm = remove([p41], null, uuid(), c2); await sleep(300); await c1.query('commit'); const r = await rm;
    eq(reasons(r)[p41], 'workout started', 'R3: waits for the day, then refuses the started workout');
    console.log('R3 (workout started meanwhile): refused'); }

  // ---------- R4. the same request twice at once ----------
  { const m = await newMeso(); const p41 = await weOf(m, 4, 1, PRESS), p51 = await weOf(m, 5, 1, PRESS); const req = uuid();
    const [a, b] = await Promise.all([remove([p41, p51], null, req, c1), remove([p41, p51], null, req, c2)]);
    const first = a.repeat ? b : a, rep = a.repeat ? a : b;
    ok(!first.repeat && rep.repeat, 'R4: one is the removal, the other a repeat');
    eq(rep.removed, first.removed, 'R4: both return the same answer');
    eq((await admin.query('select count(*)::int n from public.exercise_removals where request_id = $1', [req])).rows[0].n, 1, 'R4: one log entry');
    console.log('R4 (double tap): one removal, same answer twice'); }

  // ---------- R5. two different requests for the same rows ----------
  { const m = await newMeso(); const p41 = await weOf(m, 4, 1, PRESS);
    const [a, b] = await Promise.all([remove([p41], null, uuid(), c1), remove([p41], null, uuid(), c2)]);
    eq([a.removed.length, b.removed.length].sort(), [0, 1], 'R5: exactly one removes it');
    eq([...a.refused, ...b.refused].map(x => x.reason), ['not found'], 'R5: the other reports it gone, without an error');
    console.log('R5 (two requests): one removed, the other "not found"'); }

  // ---------- R6. a workout finished while Undo runs ----------
  { const m = await newMeso(); const p41 = await weOf(m, 4, 1, PRESS), d41 = await dayId(m, 4, 1);
    const r = await remove([p41]);
    await c1.query('begin'); await c1.query('update public.workout_days set started_at = now(), completed_at = now() where id = $1', [d41]);
    const u = undo(r.removal_id, c2); await sleep(300); await c1.query('commit');
    eq((await u).not_restored.map(x => x.reason), ['workout done'], 'R6: Undo waits, then doesn’t write into the finished workout');
    console.log('R6 (finished during Undo): not restored into it'); }

  // ---------- R7. random interleavings: a set save against a removal ----------
  { const m = await newMeso(); let removedN = 0, keptN = 0;
    for (let i = 0; i < 200; i++) {
      const d = await dayId(m, 5, 1);
      const id = (await c1.query('insert into public.workout_exercises (workout_day_id, exercise_id, position, target_sets, target_rir) values ($1, $2, 20, 2, 2) returning id', [d, CURL])).rows[0].id;
      const delay = Math.random() * 6, first = Math.random() < 0.5;
      const save = () => c2.query(`insert into public.sets (workout_exercise_id, set_index, weight, reps, rir, completed_at) values ($1, 1, 50, 10, 2, now()) returning id`, [id]).then(x => x.rows[0].id, e => { if (e.code !== '23503') throw e; return null; });
      const rm = () => remove([id], null, uuid(), c1);
      const [s, r] = first ? await Promise.all([save(), sleep(delay).then(rm)]) : await Promise.all([sleep(delay).then(save), rm()]);
      const left = (await admin.query('select (select count(*)::int from public.sets where workout_exercise_id = $1) n, exists (select 1 from public.workout_exercises where id = $1) e', [id])).rows[0];
      if (s) { ok(left.n === 1 && left.e && r.removed.length === 0, `R7 #${i}: a saved set is never deleted (${JSON.stringify(r)})`); keptN++; }
      else { ok(left.n === 0 && !left.e && r.removed.length === 1, `R7 #${i}: refused save ⇔ row removed`); removedN++; }
      if (left.e) { await c1.query('delete from public.sets where workout_exercise_id = $1', [id]); await c1.query('delete from public.workout_exercises where id = $1', [id]); }
    }
    console.log(`R7 (200 random interleavings): every accepted set kept (${keptN} kept / ${removedN} removed before the save)`); }

  // ---------- RB. rollback and re-apply ----------
  { const m = await newMeso(); const r = await remove([await weOf(m, 4, 1, PRESS)]);
    const before = await snapshot(m);
    await admin.query(readFileSync(RB, 'utf8'));
    eq(await snapshot(m), before, 'RB: rollback changes no workout, row or set');
    await assert.rejects(c1.query('select public.remove_planned_exercises($1, null, $2)', [[uuid()], uuid()]), /does not exist/, 'RB: the functions are gone'); checks++;
    eq((await admin.query(`select to_regclass('public.exercise_removals') is null g`)).rows[0].g, true, 'RB: the log table is gone');
    await admin.query(readFileSync(RB, 'utf8')); checks++;   // a second rollback is harmless
    await admin.query('set role postgres; ' + readFileSync(MIG, 'utf8')); checks++;
    const r2 = await remove([await weOf(m, 5, 1, PRESS)]); ok(r2.removed.length === 1, 'RB: re-applied, it works again');
    eq((await undo(r2.removal_id)).restored.length, 1, 'RB: and Undo works again');
    await admin.query('set role postgres; ' + readFileSync(MIG, 'utf8')); checks++;   // applying twice is harmless
    void r; console.log('RB (rollback): nothing in the workouts changes; re-apply and a second apply work'); }

  // ---------- D. deleting an account removes its removal log (and nothing of another account's) ----------
  { const nB = (await admin.query('select count(*)::int n from public.exercise_removals where user_id = $1', [A])).rows[0].n;
    ok(nB > 0, 'D: account A has removal log rows');
    const before = (await admin.query('select count(*)::int n from public.exercise_removals where user_id = $1', [Bu])).rows[0].n;
    await admin.query('delete from auth.users where id = $1', [A]);
    eq((await admin.query('select count(*)::int n from public.exercise_removals where user_id = $1', [A])).rows[0].n, 0, 'D: deleting account A removes its log');
    eq((await admin.query('select count(*)::int n from public.exercise_removals where user_id = $1', [Bu])).rows[0].n, before, 'D: account B’s log is untouched');
    console.log('D (account deleted): its removal log goes with it'); }

  await c1.end(); await c2.end(); await cb.end(); await admin.end();
  console.log(`PG REMOVE-EXERCISE TESTS PASSED (real PostgreSQL ${binDir.match(/\d+/)?.[0]}, ${checks} checks, 3 connections)`);
} catch (e) { fail = e; }
finally {
  try { run('pg_ctl', ['-D', data, '-m', 'immediate', '-w', 'stop']); } catch {}
  rmSync(dir, { recursive: true, force: true });
}
if (fail) { console.error(fail); process.exit(1); }
