// Proves the rollback script for 20261203000000_workout_exercise_skip works both ways on a fresh database:
// migrated → workout_exercises.skipped_at exists; rolled back → gone; re-applied → back. RLS stays on throughout.
import { readFileSync } from 'node:fs';
import { freshDb } from './dbkit.mjs';
const db = await freshDb();
const col = async () => (await db.query(`select count(*)::int n from information_schema.columns where table_schema = 'public' and table_name = 'workout_exercises' and column_name = 'skipped_at'`)).rows[0].n;
const rls = async () => (await db.query(`select relrowsecurity r from pg_class where oid = 'public.workout_exercises'::regclass`)).rows[0].r;
const must = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } };
must(await col() === 1 && await rls(), 'migrated: column + RLS');
await db.exec(readFileSync(new URL('../supabase/ops/rollback_20261203000000_workout_exercise_skip.sql', import.meta.url), 'utf8'));
must(await col() === 0 && await rls(), 'rolled back: no column, RLS on');
await db.exec(readFileSync(new URL('../supabase/migrations/20261203000000_workout_exercise_skip.sql', import.meta.url), 'utf8'));
must(await col() === 1 && await rls(), 're-applied');
console.log('WORKOUT EXERCISE SKIP ROLLBACK CHECK PASSED (migrate → rollback → re-apply, RLS on)');
