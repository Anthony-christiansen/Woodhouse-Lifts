// WL-073 W1A: real-PostgreSQL races for the WHOOP pilot (PGlite is one connection, so whoop.test.mjs cannot show two
// requests overlapping). Starts a throwaway cluster, applies every migration, then over two separate connections:
//   1. the same OAuth state taken at the same moment, 50 times → exactly one wins each time (WP-02, WP-11)
//   2. the refresh claim taken at the same moment, 50 times → exactly one wins each time
//   3. two phones refreshing the same account at once through the real storage SQL and a simulated WHOOP that
//      rotates refresh tokens → one refresh at WHOOP, both get the same working token, no "reconnect" (WP-12)
// Usage: node test/pg.whoop.mjs (PG_BIN = folder with initdb/pg_ctl). REQUIRE_PG=1 makes a missing PostgreSQL a failure.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { SHIM } from './dbkit.mjs';
import * as W from '../supabase/functions/_shared/whoop.js';
import { makeStore } from '../supabase/functions/_shared/whoop-store.js';

const binDir = process.env.PG_BIN || ['/usr/lib/postgresql/17/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin', '/usr/lib/postgresql/14/bin'].find(d => existsSync(join(d, 'initdb')));
if (!binDir) { console.log('PG WHOOP: SKIPPED (no PostgreSQL server binaries found; set PG_BIN)'); process.exit(process.env.REQUIRE_PG ? 1 : 0); }
const asRoot = process.getuid?.() === 0;
const run = (cmd, args) => asRoot ? execFileSync('su', ['postgres', '-s', '/bin/sh', '-c', [join(binDir, cmd), ...args].map(a => `'${a}'`).join(' ')], { stdio: 'pipe' })
  : execFileSync(join(binDir, cmd), args, { stdio: 'pipe' });
const dir = mkdtempSync(join(tmpdir(), 'wl-pgw-')); chmodSync(dir, 0o777);
const data = join(dir, 'data'), port = String(54000 + Math.floor(Math.random() * 900));
run('initdb', ['-D', data, '-U', 'postgres', '--auth=trust', '-E', 'UTF8']);
run('pg_ctl', ['-D', data, '-l', join(dir, 'pg.log'), '-o', `-p ${port} -k ${dir} -c listen_addresses=''`, '-w', 'start']);
const cfg = { host: dir, port: Number(port), user: 'postgres', database: 'postgres' };
const A = 'aaaaaaaa-0000-0000-0000-0000000000a1';
let fail = null, n = 0;
try {
  const admin = new pg.Client(cfg); await admin.connect();
  await admin.query(SHIM);
  const mig = new URL('../supabase/migrations/', import.meta.url);
  for (const f of readdirSync(mig).filter(f => f.endsWith('.sql')).sort())
    await admin.query(readFileSync(new URL(f, mig), 'utf8').replace(/create extension if not exists pg_cron;?/gi, '-- pg_cron: shimmed'));
  await admin.query(`insert into auth.users (id, email) values ('${A}', 'a-pgw@example.com')`);
  const conn = async () => { const c = new pg.Client(cfg); await c.connect(); await c.query(`set statement_timeout = '20s'; set role service_role`); return c; };
  const c1 = await conn(), c2 = await conn();

  // 1. one state, two callbacks at once
  for (let i = 0; i < 50; i++) {
    const s = `Rc${String(i).padStart(6, '0')}`;
    await admin.query(`insert into whoop_private.oauth_states (state, user_id) values ($1, $2)`, [s, A]);
    const r = await Promise.all([c1, c2].map(c => c.query(`select whoop_private.consume_state($1) u`, [s]).then(x => x.rows[0].u)));
    assert.equal(r.filter(Boolean).length, 1, `race ${i}: exactly one callback gets the account`); n++;
  }
  // 2. one refresh claim, two callers at once
  await admin.query(`insert into whoop_private.connections (user_id) values ($1)`, [A]);
  await admin.query(`insert into whoop_private.tokens (user_id, access_token_enc, refresh_token_enc, access_expires_at) values ($1, 'x', 'y', now())`, [A]);
  for (let i = 0; i < 50; i++) {
    await admin.query(`update whoop_private.tokens set refresh_lock_until = null where user_id = $1`, [A]);
    const r = await Promise.all([c1, c2].map(c => c.query(`select whoop_private.claim_refresh($1, 30) ok`, [A]).then(x => x.rows[0].ok)));
    assert.equal(r.filter(Boolean).length, 1, `claim race ${i}: exactly one refresh may run`); n++;
  }
  // 3. two phones, one account, real storage SQL on two connections, WHOOP rotating refresh tokens
  const KEY = Buffer.alloc(32, 3).toString('base64');
  let seq = 0, refreshes = 0; const live = new Map([['r-0', true]]);
  const fetch = async (url, opt) => {
    const f = new URLSearchParams(opt.body);
    if (!live.get(f.get('refresh_token'))) return { ok: false, status: 400, json: async () => ({ error: 'invalid_grant' }) };
    live.delete(f.get('refresh_token')); refreshes++; seq++;
    await new Promise(r => setTimeout(r, 50));            // WHOOP takes a moment: the other phone must wait, not refresh
    live.set(`r-${seq}`, true);
    return { ok: true, status: 200, json: async () => ({ access_token: `a-${seq}`, refresh_token: `r-${seq}`, expires_in: 3600 }) };
  };
  await admin.query(`delete from whoop_private.tokens where user_id = $1`, [A]);
  const s1 = makeStore(async (t, p) => (await c1.query(t, p)).rows), s2 = makeStore(async (t, p) => (await c2.query(t, p)).rows);
  const now = () => Date.now();
  await W.saveGrant({ store: s1, crypto: globalThis.crypto, key: KEY, now, userId: A, grant: { access_token: 'a-0', refresh_token: 'r-0', expires_in: 1 } });
  const ctx = store => ({ store, fetch, crypto: globalThis.crypto, key: KEY, now, sleep: ms => new Promise(r => setTimeout(r, 20)), clientId: 'c', clientSecret: 's', userId: A });
  const [t1, t2] = await Promise.all([W.accessToken(ctx(s1)), W.accessToken(ctx(s2))]);
  assert.equal(refreshes, 1, 'WP-12: two phones at once → one refresh at WHOOP'); n++;
  assert.equal(t1, t2, 'both phones get the same new access token'); n++;
  assert.equal((await admin.query(`select status from whoop_private.connections where user_id = $1`, [A])).rows[0].status, 'connected', 'the account stays connected'); n++;
  for (const c of [c1, c2, admin]) await c.end();
} catch (e) { fail = e; }
finally { try { run('pg_ctl', ['-D', data, '-m', 'immediate', 'stop']); } catch {} rmSync(dir, { recursive: true, force: true }); }
if (fail) { console.error('PG WHOOP FAILED:', fail.message); process.exit(1); }
console.log(`PG WHOOP TESTS PASSED (real PostgreSQL, ${n} checks, 2 connections)`);
