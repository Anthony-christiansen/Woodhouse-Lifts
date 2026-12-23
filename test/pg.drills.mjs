// 1.34.0 (owner review 2026-12-23): real-PostgreSQL tests of the drill logger's database contract — no migration.
// A throwaway PostgreSQL cluster, every migration applied, synthetic accounts only. What the app sends is replayed as
// the signed-in user (role authenticated + RLS), exactly as PostgREST runs it:
//   S   every catalog drill + "Other" saves through save_activity_session; pain + landing answers stored apart
//   I   a replay (offline retry, double tap) with the same client_key is one session; segments replaced, not added
//   D1  delete guarded by the version the phone showed (client_key + completed_at) removes that session and its sets only
//   D2  a newer edit from another device (completed_at changed) → the late delete matches 0 rows; nothing removed
//   D3  race: the edit is in flight (uncommitted) when the delete arrives → the delete waits, then matches 0 rows
//   D4  race: the delete is in flight when the other device saves → the save waits, then keeps its work (one row)
//   D5  Undo = the same payload saved again → the same client_key, the same numbers and answers
//   A   another account can neither read nor delete it (0 rows); signed out deletes nothing and cannot save
//   X   account deleted → its sessions and sets go with it; the other account's stay
// Usage: node test/pg.drills.mjs   (needs PostgreSQL server binaries; set PG_BIN). In CI REQUIRE_PG=1.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { SHIM } from './dbkit.mjs';
import * as ACT from '../activity.js';

const binDir = process.env.PG_BIN || ['/usr/lib/postgresql/17/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin', '/usr/lib/postgresql/14/bin'].find(d => existsSync(join(d, 'initdb')));
if (!binDir) { console.log('PG DRILLS: SKIPPED (no PostgreSQL server binaries found; set PG_BIN)'); process.exit(process.env.REQUIRE_PG ? 1 : 0); }
const asRoot = process.getuid?.() === 0;
const run = (cmd, args) => asRoot ? execFileSync('su', ['postgres', '-s', '/bin/sh', '-c', [join(binDir, cmd), ...args].map(a => `'${a}'`).join(' ')], { stdio: 'pipe' })
  : execFileSync(join(binDir, cmd), args, { stdio: 'pipe' });
const dir = mkdtempSync(join(tmpdir(), 'wl-pgdr-')); chmodSync(dir, 0o777);
const data = join(dir, 'data'), port = String(56000 + Math.floor(Math.random() * 900));
run('initdb', ['-D', data, '-U', 'postgres', '--auth=trust', '-E', 'UTF8']);
run('pg_ctl', ['-D', data, '-l', join(dir, 'pg.log'), '-o', `-p ${port} -k ${dir} -c listen_addresses=''`, '-w', 'start']);
const cfg = { host: dir, port: Number(port), user: 'postgres', database: 'postgres' };
const A = 'aaaaaaaa-0000-0000-0000-0000000000a1', Bu = 'bbbbbbbb-0000-0000-0000-0000000000b2';
const uuid = () => crypto.randomUUID();
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fail = null, checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
// the payload the logger builds (screens/sprint.js save())
const payload = (act, rows, { ck = uuid(), at = new Date().toISOString(), pain = null, landing = null, name } = {}) => {
  const segs = rows.map((r, i) => ({ idx: i, phase: 'work', done: true, ...r, ...(act.feedback && landing != null ? { landing_quality: landing } : {}) }));
  const t = ACT.drillTotals(segs, act), s = ACT.summarize(segs);
  return { client_key: ck, segments: segs, session: { mesocycle_id: null, workout_day_id: null, slot: 'sprint', category: act.category, modality: act.key, mode: 'drill',
    name: name ?? act.name, status: 'done', performed_on: at.slice(0, 10), completed_at: at, units: 'imperial', reps: segs.length, duration_s: s.duration_s, distance_m: s.distance_m,
    calories: s.calories_sum, contacts: t.contacts != null ? Math.min(t.contacts, 2000) : null, symptoms: act.feedback ? pain : null } };
};
// the delete the app queues (net.js opQuery 'delete'), as PostgREST runs it
const del = (c, ck, at) => c.query('delete from public.activity_sessions where client_key = $1 and completed_at = $2 returning id', [ck, at]).then(r => r.rowCount);
try {
  const admin = new pg.Client(cfg); await admin.connect();
  await admin.query(SHIM);
  const mig = new URL('../supabase/migrations/', import.meta.url);
  for (const f of readdirSync(mig).filter(f => f.endsWith('.sql')).sort())
    await admin.query(readFileSync(new URL(f, mig), 'utf8').replace(/create extension if not exists pg_cron;?/gi, '-- pg_cron: shimmed'));
  await admin.query(`insert into auth.users (id, email) values ('${A}', 'a@example.com'), ('${Bu}', 'b@example.com')`);
  const conn = async (uid = A) => { const c = new pg.Client(cfg); await c.connect();
    await c.query(`set statement_timeout = '20s'; set lock_timeout = '15s'; set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false)`); return c; };
  const c1 = await conn(), c2 = await conn(), cb = await conn(Bu);
  const save = (c, p) => c.query('select public.save_activity_session($1) r', [p]).then(r => r.rows[0].r);
  const count = async (ck, c = admin) => (await c.query('select count(*)::int n from public.activity_sessions where client_key = $1', [ck])).rows[0].n;
  const segsOf = async ck => (await admin.query('select g.idx, g.reps, g.duration_s, g.landing_quality from public.activity_segments g join public.activity_sessions s on s.id = g.session_id where s.client_key = $1 order by g.idx', [ck])).rows;

  // ---------- S + I ----------
  { let n = 0;
    for (const act of ACT.pickable()) { const r = ACT.needOf(act)[0].reduce((o, f) => ({ ...o, [f]: f === 'side' ? 'left' : f === 'time_s' ? 3.1 : f === 'distance_m' ? 18.3 : f === 'speed_mps' ? 6 : f === 'split_s' ? 95 : 10 }), {});
      await save(c1, payload(act, [r, r])); n++; }
    ok(n === 38, 'S: all 38 catalog drills saved');
    const cu = ACT.customDrill({ name: 'Leg up to bench thing', track: 'count' });
    const pc = payload(cu, [{ reps: 60 }], { pain: 'none', landing: 2 });
    await save(c1, pc);
    const row = (await admin.query('select modality, name, category, contacts, symptoms from public.activity_sessions where client_key = $1', [pc.client_key])).rows[0];
    eq(row, { modality: 'custom', name: 'Leg up to bench thing', category: 'athletic', contacts: null, symptoms: 'none' }, 'S: "Other" kept by its name; reps not counted as contacts');
    const owner = payload(ACT.BY_KEY.drop_landing, [{ reps: 10 }, { reps: 10 }], { pain: 'mild', landing: 1 });
    await save(c1, owner);
    eq((await admin.query('select symptoms, contacts from public.activity_sessions where client_key = $1', [owner.client_key])).rows[0], { symptoms: 'mild', contacts: 20 }, 'S: pain on the session, contacts unchanged by it');
    eq((await segsOf(owner.client_key)).map(g => g.landing_quality), [1, 1], 'S: landing control on its sets');
    await save(c1, owner); await save(c1, owner);
    eq([await count(owner.client_key), (await segsOf(owner.client_key)).length], [1, 2], 'I: three sends of the same save = one session, two sets');
    console.log('S + I: 38 drills + "Other" saved; answers stored apart; a replay never duplicates'); }

  // ---------- D1 / D2 ----------
  { const t0 = '2026-12-23T08:00:00.000Z', keep = payload(ACT.BY_KEY.pogo_jumps, [{ reps: 20 }, { reps: 20 }], { at: '2026-12-23T08:05:00.000Z' });
    const p = payload(ACT.BY_KEY.drop_landing, [{ reps: 10 }, { reps: 10 }], { at: t0 }); await save(c1, p); await save(c1, keep);
    const segTotal = async () => (await admin.query('select count(*)::int n from public.activity_segments')).rows[0].n;
    const before = await segTotal();
    eq(await del(c1, p.client_key, '2026-12-23T08:00:00+00:00'), 1, 'D1: the version shown (same instant, PostgREST text form) deletes it');
    eq([await count(p.client_key), await count(keep.client_key), await segTotal()], [0, 1, before - 2], 'D1: only that session and its 2 sets go; the other drill stays');
    eq(await del(c1, p.client_key, t0), 0, 'D1: deleting again matches nothing (a replayed delete is harmless)');
    const q = payload(ACT.BY_KEY.drop_landing, [{ reps: 10 }], { at: t0 }); await save(c1, q);
    await save(c2, { ...q, session: { ...q.session, completed_at: '2026-12-23T09:00:00.000Z' }, segments: [{ ...q.segments[0], reps: 12 }] });   // another device edits it
    eq(await del(c1, q.client_key, t0), 0, 'D2: a late delete of the older version matches 0 rows');
    eq([await count(q.client_key), (await segsOf(q.client_key))[0].reps], [1, 12], 'D2: the newer edit is kept intact');
    console.log('D1 + D2: a delete removes exactly the version shown, never a newer edit'); }

  // ---------- D3 / D4: real races on two connections ----------
  { const t0 = '2026-12-23T10:00:00.000Z', p = payload(ACT.BY_KEY.pogo_jumps, [{ reps: 15 }], { at: t0 }); await save(c1, p);
    await c2.query('begin'); await save(c2, { ...p, session: { ...p.session, completed_at: '2026-12-23T10:30:00.000Z' }, segments: [{ ...p.segments[0], reps: 18 }] });
    let settled = false; const d = del(c1, p.client_key, t0).finally(() => { settled = true; });
    await sleep(400); ok(!settled, 'D3: the delete waits for the in-flight edit');
    await c2.query('commit');
    eq(await d, 0, 'D3: then matches 0 rows (the version changed)');
    eq([await count(p.client_key), (await segsOf(p.client_key))[0].reps], [1, 18], 'D3: the edit survives');
    const r = payload(ACT.BY_KEY.pogo_jumps, [{ reps: 15 }], { at: t0 }); await save(c1, r);
    await c1.query('begin'); eq(await del(c1, r.client_key, t0), 1, 'D4: delete in flight');
    settled = false; const s = save(c2, { ...r, session: { ...r.session, completed_at: '2026-12-23T10:40:00.000Z' }, segments: [{ ...r.segments[0], reps: 16 }] }).finally(() => { settled = true; });
    await sleep(400); ok(!settled, 'D4: the other device’s save waits for the delete');
    await c1.query('commit'); await s;
    eq([await count(r.client_key), (await segsOf(r.client_key))[0].reps], [1, 16], 'D4: the newer save is kept (one session, its numbers) — never lost to the delete');
    console.log('D3 + D4: races on two connections — newer work always survives'); }

  // ---------- D5 Undo ----------
  { const p = payload(ACT.BY_KEY.drop_landing, [{ reps: 10 }, { reps: 10 }], { at: '2026-12-23T11:00:00.000Z', pain: 'none', landing: 2 }); await save(c1, p);
    eq(await del(c1, p.client_key, p.session.completed_at), 1, 'D5: deleted');
    await save(c1, p);
    const row = (await admin.query('select modality, symptoms, contacts, completed_at = $2::timestamptz same from public.activity_sessions where client_key = $1', [p.client_key, p.session.completed_at])).rows[0];
    eq(row, { modality: 'drop_landing', symptoms: 'none', contacts: 20, same: true }, 'D5: Undo restores the same session (same client_key, numbers, answers, time)');
    eq((await segsOf(p.client_key)).map(g => [g.reps, g.landing_quality]), [[10, 2], [10, 2]], 'D5: and its sets');
    console.log('D5: Undo restores exactly what was deleted'); }

  // ---------- A ----------
  { const p = payload(ACT.BY_KEY.pogo_jumps, [{ reps: 20 }], { at: '2026-12-23T12:00:00.000Z' }); await save(c1, p);
    eq((await cb.query('select count(*)::int n from public.activity_sessions')).rows[0].n, 0, 'A: account B sees none of A’s sessions');
    eq(await del(cb, p.client_key, p.session.completed_at), 0, 'A: account B deleting A’s session (right key and time) matches 0 rows');
    eq(await count(p.client_key), 1, 'A: A’s session untouched');
    const anon = new pg.Client(cfg); await anon.connect(); await anon.query('set role anon');
    // signed out: no row policy applies to anon, so a delete matches nothing (or is refused outright if table rights are revoked)
    const ad = await anon.query('delete from public.activity_sessions where client_key = $1', [p.client_key]).then(r => r.rowCount, e => /permission denied/.test(e.message) ? 0 : -1);
    eq([ad, await count(p.client_key)], [0, 1], 'A: signed out deletes nothing');
    await assert.rejects(anon.query('select public.save_activity_session($1)', [p]), /permission denied/, 'A: signed out cannot save'); checks++;
    await anon.end();
    console.log('A: other accounts and signed-out callers can neither see nor delete'); }

  // ---------- X ----------
  { const pb = payload(ACT.BY_KEY.pogo_jumps, [{ reps: 5 }]); await save(cb, pb);
    await admin.query('delete from auth.users where id = $1', [A]);
    eq((await admin.query('select count(*)::int n from public.activity_sessions where user_id = $1', [A])).rows[0].n, 0, 'X: A’s sessions go with the account');
    eq((await admin.query('select count(*)::int n from public.activity_segments where user_id = $1', [A])).rows[0].n, 0, 'X: and their sets');
    eq(await count(pb.client_key), 1, 'X: B’s session stays');
    console.log('X: deleting an account removes its drills only'); }

  await c1.end(); await c2.end(); await cb.end(); await admin.end();
  console.log(`PG DRILL TESTS PASSED (real PostgreSQL ${binDir.match(/\d+/)?.[0]}, ${checks} checks, 3 connections, no migration)`);
} catch (e) { fail = e; }
finally {
  try { run('pg_ctl', ['-D', data, '-m', 'immediate', '-w', 'stop']); } catch {}
  rmSync(dir, { recursive: true, force: true });
}
if (fail) { console.error(fail); process.exit(1); }
