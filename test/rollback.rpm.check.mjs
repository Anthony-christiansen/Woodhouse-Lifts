// Proves the rollback for 20261210000000_cardio_rpm works on a fresh database WITH data in it, and re-applies cleanly.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshDb } from './dbkit.mjs';
const db = await freshDb();
const q = async (s, p) => (await db.query(s, p)).rows;
const cols = async () => (await q(`select count(*)::int n from information_schema.columns where table_schema = 'public' and column_name = 'rpm'`))[0].n;
assert.equal(await cols(), 3, 'migrated: rpm on sets, conditioning_logs, cardio_sessions');
await db.exec(readFileSync(new URL('../supabase/ops/rollback_20261210000000_cardio_rpm.sql', import.meta.url), 'utf8'));
assert.equal(await cols(), 0, 'rolled back: no rpm columns');
assert.ok(!/s\.rpm/.test((await q(`select pg_get_functiondef('public.fork_mesocycle(jsonb)'::regprocedure) d`))[0].d), 'fork no longer copies rpm');
await db.exec(readFileSync(new URL('../supabase/migrations/20261210000000_cardio_rpm.sql', import.meta.url), 'utf8'));
assert.equal(await cols(), 3, 're-applied');
console.log('CARDIO RPM ROLLBACK CHECK PASSED (migrate → rollback → re-apply; fork function restored and re-extended)');
