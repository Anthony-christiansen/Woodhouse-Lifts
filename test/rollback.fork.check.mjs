// Proves the rollback script for 20261209000000_hybrid_fork works on a fresh database WITH data in it:
// migrated → fork columns, conditioning_logs, fork/switch functions exist, a paused meso exists;
// rolled back → all gone, the paused meso is no longer 'paused', the dashboard + lift history functions still run;
// re-applied → back. RLS stays on throughout.
import { readFileSync } from 'node:fs';
import { freshDb } from './dbkit.mjs';
const db = await freshDb();
const q = async (s, p) => (await db.query(s, p)).rows;
const must = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } };
const has = async () => ({
  col: (await q(`select count(*)::int n from information_schema.columns where table_schema='public' and table_name='sets' and column_name='copied_from'`))[0].n,
  tbl: (await q(`select count(*)::int n from information_schema.tables where table_schema='public' and table_name='conditioning_logs'`))[0].n,
  fn: (await q(`select count(*)::int n from pg_proc where proname in ('fork_mesocycle','switch_mesocycle')`))[0].n });
const rls = async () => (await q(`select relrowsecurity r from pg_class where oid = 'public.sets'::regclass`))[0].r;
const A = '11111111-1111-1111-1111-111111111111';
await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@example.com');
  insert into public.mesocycles (id, user_id, name, weeks, days_per_week, focus, status) values ('aaaaaaaa-0000-0000-0000-000000000001', '${A}', 'Paused one', 4, 3, 'whole', 'paused');`);
let h = await has(); must(h.col === 1 && h.tbl === 1 && h.fn === 2 && await rls(), 'migrated');
await q(`update public.mesocycles set goal = 'hybrid' where id = 'aaaaaaaa-0000-0000-0000-000000000001'`);   // a Hybrid Soccer meso
await db.exec(readFileSync(new URL('../supabase/ops/rollback_20261209000000_hybrid_fork.sql', import.meta.url), 'utf8'));
h = await has(); must(h.col === 0 && h.tbl === 0 && h.fn === 0 && await rls(), 'rolled back: gone, RLS on');
must((await q(`select status from public.mesocycles where id = 'aaaaaaaa-0000-0000-0000-000000000001'`))[0].status === 'completed', 'paused meso moved to completed (old check allows it)');
must((await q(`select goal from public.mesocycles where id = 'aaaaaaaa-0000-0000-0000-000000000001'`))[0].goal === 'hypertrophy', 'hybrid goal back to hypertrophy (old check allows it)');
await db.exec(`set local role authenticated; select set_config('request.jwt.claims', '{"sub":"${A}","role":"authenticated"}', false);`);
await q(`select public.dashboard_stats('UTC')`); await q(`select * from public.lift_sessions()`);   // still run without the columns
await db.exec(`reset role;`);
await q(`select backup.take_snapshot()`);   // snapshots still work without conditioning_logs
must((await q(`select count(*)::int n from backup.snapshot where tbl = 'conditioning_logs' and taken_at = (select max(taken_at) from backup.snapshot)`))[0].n === 0, 'rolled-back snapshot skips the dropped table');
await db.exec(readFileSync(new URL('../supabase/migrations/20261209000000_hybrid_fork.sql', import.meta.url), 'utf8'));
h = await has(); must(h.col === 1 && h.tbl === 1 && h.fn === 2 && await rls(), 're-applied');
await q(`select backup.take_snapshot()`);
must((await q(`select count(*)::int n from backup.snapshot where tbl = 'conditioning_logs' and taken_at = (select max(taken_at) from backup.snapshot)`))[0].n === 1, 're-applied snapshot includes conditioning_logs');
console.log('HYBRID FORK ROLLBACK CHECK PASSED (migrate → rollback with data → functions still run → re-apply, RLS on)');
