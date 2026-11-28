// Proves the rollback script for 20261128010000_switch_active_day works both ways on a fresh database:
// migrated → function exists (authenticated only); rolled back → gone; re-applied → back, grants as before.
import { readFileSync } from 'node:fs';
import { freshDb } from './dbkit.mjs';
const db = await freshDb();
const has = async () => (await db.query(`select count(*)::int n from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'switch_active_day'`)).rows[0].n;
const grants = async () => (await db.query(`select has_function_privilege('authenticated', 'public.switch_active_day(uuid, uuid)', 'execute') a,
  has_function_privilege('anon', 'public.switch_active_day(uuid, uuid)', 'execute') b`)).rows[0];
const must = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } };
must(await has() === 1, 'migrated: function exists');
let g = await grants(); must(g.a && !g.b, 'migrated: authenticated only');
await db.exec(readFileSync(new URL('../supabase/ops/rollback_20261128010000_switch_active_day.sql', import.meta.url), 'utf8'));
must(await has() === 0, 'rolled back: function gone');
await db.exec(readFileSync(new URL('../supabase/migrations/20261128010000_switch_active_day.sql', import.meta.url), 'utf8'));
must(await has() === 1, 're-applied: function back');
g = await grants(); must(g.a && !g.b, 're-applied: grants as before');
console.log('SWITCH ACTIVE DAY ROLLBACK CHECK PASSED (migrate → rollback → re-apply, grants kept)');
