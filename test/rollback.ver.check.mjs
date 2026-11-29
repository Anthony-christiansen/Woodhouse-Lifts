// Proves the rollback script for 20261128020000_set_app_version_tombstone_year works both ways on a fresh database:
// migrated → sets.app_version exists and tombstones are kept 365 days; rolled back → column gone, 30 days again;
// re-applied → back to the new state. RLS on sets stays on throughout.
import { readFileSync } from 'node:fs';
import { freshDb } from './dbkit.mjs';
const db = await freshDb();
const col = async () => (await db.query(`select count(*)::int n from information_schema.columns where table_schema = 'public' and table_name = 'sets' and column_name = 'app_version'`)).rows[0].n;
const days = async () => (await db.query(`select pg_get_functiondef('public.sets_remember_delete()'::regprocedure) d`)).rows[0].d.match(/interval '(\d+) days'/)?.[1];
const rls = async () => (await db.query(`select relrowsecurity r from pg_class where oid = 'public.sets'::regclass`)).rows[0].r;
const must = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } };
must(await col() === 1 && await days() === '365' && await rls(), 'migrated: column + 365 days + RLS');
await db.exec(readFileSync(new URL('../supabase/ops/rollback_20261128020000_set_app_version_tombstone_year.sql', import.meta.url), 'utf8'));
must(await col() === 0 && await days() === '30' && await rls(), 'rolled back: no column, 30 days, RLS on');
await db.exec(readFileSync(new URL('../supabase/migrations/20261128020000_set_app_version_tombstone_year.sql', import.meta.url), 'utf8'));
must(await col() === 1 && await days() === '365' && await rls(), 're-applied');
console.log('SET APP VERSION + 365-DAY TOMBSTONES ROLLBACK CHECK PASSED (migrate → rollback → re-apply, RLS on)');
