// Proves the rollback for 20261217000000_activity_sessions works on a fresh database WITH data in it, restores the
// previous fork and snapshot functions (both still work), and that the migration re-applies cleanly.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshDb } from './dbkit.mjs';
const db = await freshDb();
const q = async (s, p) => (await db.query(s, p)).rows;
const U = '11111111-1111-1111-1111-111111111111';
await q(`insert into auth.users (id) values ($1) on conflict do nothing`, [U]);
await q(`insert into public.activity_sessions (user_id, client_key, category, modality, status, performed_on, completed_at, duration_s) values ($1, gen_random_uuid(), 'cardio', 'treadmill', 'done', current_date, now(), 600)`, [U]);
await q(`insert into public.activity_segments (user_id, session_id, idx, duration_s, speed_mps) select $1, id, 0, 600, 2.5 from public.activity_sessions where user_id = $1`, [U]);
const tables = async () => (await q(`select count(*)::int n from information_schema.tables where table_schema = 'public' and table_name in ('activity_sessions', 'activity_segments')`))[0].n;
assert.equal(await tables(), 2, 'migrated, with data');
await db.exec(readFileSync(new URL('../supabase/ops/rollback_20261217000000_activity_sessions.sql', import.meta.url), 'utf8'));
assert.equal(await tables(), 0, 'rolled back: both tables gone');
assert.equal((await q(`select count(*)::int n from pg_proc where proname = 'save_activity_session'`))[0].n, 0, 'save function gone');
assert.ok(!/activity_sessions/.test((await q(`select pg_get_functiondef('public.fork_mesocycle(jsonb)'::regprocedure) d`))[0].d), 'fork no longer touches activity tables');
await q(`select backup.take_snapshot()`);   // the previous snapshot function works without the tables
assert.equal((await q(`select count(*)::int n from backup.snapshot where tbl like 'activity_%'`))[0].n, 0, 'snapshot without activity tables');
await db.exec(readFileSync(new URL('../supabase/migrations/20261217000000_activity_sessions.sql', import.meta.url), 'utf8'));
assert.equal(await tables(), 2, 're-applied');
await q(`select backup.take_snapshot()`);
assert.equal((await q(`select count(*)::int n from backup.snapshot where tbl like 'activity_%' and taken_at = (select max(taken_at) from backup.snapshot)`))[0].n, 2, 're-applied snapshot includes both tables');
console.log('ACTIVITY ROLLBACK CHECK PASSED (with data → rollback → fork + snapshot still work → re-apply)');
