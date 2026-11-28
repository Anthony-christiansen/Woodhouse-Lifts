// Proves the rollback script for 20261128000000_early_light_week_70 works both ways on a fresh database:
// migrated → 70% of the sets; rolled back → half, rounded up (as before); re-applied → 70% again. Grants unchanged.
import { readFileSync } from 'node:fs';
import { freshDb } from './dbkit.mjs';
const db = await freshDb();
const def = async () => (await db.query(`select pg_get_functiondef(p.oid) d from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'start_light_week'`)).rows.map(r => r.d);
const grants = async () => (await db.query(`select has_function_privilege('authenticated', 'public.start_light_week(uuid, integer)', 'execute') a,
  has_function_privilege('anon', 'public.start_light_week(uuid, integer)', 'execute') b`)).rows[0];
const must = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } };
let d = await def(); must(d.length === 1 && d[0].includes('* 7 / 10.0') && !d[0].includes('/ 2.0'), 'migrated: 70% rule');
let g = await grants(); must(g.a && !g.b, 'migrated: authenticated only');
await db.exec(readFileSync(new URL('../supabase/ops/rollback_20261128000000_early_light_week_70.sql', import.meta.url), 'utf8'));
d = await def(); must(d.length === 1 && d[0].includes('/ 2.0') && !d[0].includes('* 7 / 10.0'), 'rolled back: half the sets again');
must(/p_revision integer\)/.test(d[0]) && !/DEFAULT/i.test(d[0].split('\n')[0]), 'rolled back: revision still required');
g = await grants(); must(g.a && !g.b, 'rolled back: grants as before');
await db.exec(readFileSync(new URL('../supabase/migrations/20261128000000_early_light_week_70.sql', import.meta.url), 'utf8'));
d = await def(); must(d.length === 1 && d[0].includes('* 7 / 10.0'), 're-applied: 70% again');
g = await grants(); must(g.a && !g.b, 're-applied: grants as before');
console.log('EARLY LIGHT WEEK 70% ROLLBACK CHECK PASSED (migrate → rollback → re-apply, grants kept)');
