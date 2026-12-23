// Rollback drill (docs/PLAYBOOK.md §5): snapshot → damage one user's data → restore with supabase/ops/
// restore_user_from_snapshot.sql → every row matches the snapshot again, and the other user is untouched.
// Runs on a throwaway PGlite database, never production. Run: node test/restore.drill.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshDb } from './dbkit.mjs';
import { runChecks } from './db.checks.mjs';
const db = await freshDb(); await runChecks(db);
const T = ['profiles','exercises','templates','mesocycles','workout_days','workout_exercises','sets','muscle_feedback','exercise_feedback','exercise_prefs','cardio_sessions','app_feedback','conditioning_logs','activity_sessions','activity_segments','exercise_removals'];
const own = t => t === 'profiles' ? 'id' : t === 'exercises' ? 'owner_id' : 'user_id';
const dump = async uid => { const o = {}; for (const t of T) o[t] = (await db.query(`select to_jsonb(x) j from public.${t} x where ${own(t)} = $1 order by 1::text`, [uid])).rows.map(r => JSON.stringify(r.j)).sort(); return o; };
const users = (await db.query('select id from public.profiles order by id')).rows.map(r => r.id);
const [A, B] = users;
// v1.19.1: the early-light-week columns and app_feedback must survive a restore too
await db.query(`update public.workout_days set superseded_at = now() where id = (select id from public.workout_days where user_id = $1 order by week desc limit 1)`, [A]);
await db.query(`update public.mesocycles set revision = 3, light_week_undo = '{"weeks": 6, "week": 4, "targets": []}' where id = (select id from public.mesocycles where user_id = $1 limit 1)`, [A]);
// v1.22.0: hybrid conditioning logs survive a restore too
await db.query(`insert into public.conditioning_logs (user_id, mesocycle_id, workout_day_id, kind, minutes, session_rpe)
  select d.user_id, d.mesocycle_id, d.id, 'warmup', 9, 3 from public.workout_days d where d.user_id = $1
  and not exists (select 1 from public.conditioning_logs c where c.workout_day_id = d.id and c.kind = 'warmup') order by d.week, d.day_index limit 1`, [A]);
// v1.23.0: activity sessions + segments survive a restore too
await db.query(`insert into public.activity_sessions (user_id, client_key, category, modality, mode, status, performed_on, completed_at, duration_s, session_rpe)
  select $1, gen_random_uuid(), 'cardio', 'treadmill', 'steady', 'done', current_date, now(), 1200, 4 where not exists (select 1 from public.activity_sessions where user_id = $1)`, [A]);
await db.query(`insert into public.activity_segments (user_id, session_id, idx, phase, done, duration_s, speed_mps, incline_pct)
  select $1, id, 0, 'work', true, 1200, 2.68, 1 from public.activity_sessions where user_id = $1 and not exists (select 1 from public.activity_segments where user_id = $1) limit 1`, [A]);
// 20261223000000: the exercise-removal log (what Undo reads) is in the snapshot and survives a restore too
await db.query(`insert into public.exercise_removals (user_id, request_id, removed, result) values ($1, gen_random_uuid(), '[{"id":"x","target_sets":3}]', '{"removed":["x"]}'), ($2, gen_random_uuid(), '[]', '{}')`, [A, B]);
const before = await dump(A), beforeB = await dump(B); const before0 = before;
assert.ok(before0.exercise_removals.length > 0 && beforeB.exercise_removals.length > 0, 'drill needs removal log rows for both users');
assert.ok(before0.activity_sessions.length > 0 && before0.activity_segments.length > 0 && before0.conditioning_logs.length > 0 && before0.app_feedback.length > 0 && before0.workout_days.some(r => JSON.parse(r).superseded_at) && before0.mesocycles.some(r => JSON.parse(r).light_week_undo), 'drill covers app_feedback + light-week columns');
assert.ok(before.sets.length > 0 && before.muscle_feedback.length > 0, 'drill needs data');
await db.query('select backup.take_snapshot()');
const ts = (await db.query('select max(taken_at)::text t from backup.snapshot')).rows[0].t;
// Damage 1: a bad release edits values. Damage 2: a bad data op deletes the whole meso (cascades to days/sets/feedback).
await db.query(`update public.sets set reps = reps + 1, weight = weight + 5 where user_id = $1`, [A]);
await db.query(`delete from public.mesocycles where user_id = $1`, [A]);
await db.query(`update public.profiles set unit = 'kg' where id = $1`, [A]);
await db.query(`delete from public.app_feedback where user_id = $1`, [A]);
await db.query(`delete from public.exercise_removals where user_id = $1`, [A]);
const mid = await dump(A);
assert.equal(mid.sets.length, 0, 'damage applied'); assert.equal(mid.exercise_removals.length, 0, 'removal log deleted');
assert.ok((await db.query(`select 1 from backup.snapshot where taken_at = $1 and tbl = 'exercise_removals'`, [ts])).rows.length === 1, 'the snapshot holds the removal log');
const tpl = readFileSync(new URL('../supabase/ops/restore_user_from_snapshot.sql', import.meta.url), 'utf8');
const fill = mode => tpl.replaceAll('__USER__', A).replaceAll('__TAKEN_AT__', ts).replaceAll('__MODE__', mode);
await db.exec(fill('overwrite'));
const after = await dump(A), afterB = await dump(B);
for (const t of T) assert.deepEqual(after[t], before[t], `user A ${t} restored exactly`);
for (const t of T) assert.deepEqual(afterB[t], beforeB[t], `user B ${t} untouched`);
// 'missing' mode puts deleted rows back but leaves edits alone
await db.query(`delete from public.sets where user_id = $1`, [A]);
await db.query(`update public.profiles set unit = 'kg' where id = $1`, [A]);
await db.exec(fill('missing'));
const m = await dump(A);
assert.deepEqual(m.sets, before.sets, 'missing mode: deleted sets back');
assert.equal(JSON.parse(m.profiles[0]).unit, 'kg', 'missing mode: existing edits left alone');
// Off-project copy (Playbook §6.5): export the snapshot in the Drive backup format, load it with --full into a fresh database.
const { gzipSync } = await import('node:zlib'); const { writeFileSync, rmSync } = await import('node:fs');
const { readBackup, fullSql, snapshotSql } = await import('../supabase/ops/load_backup_file.mjs');
const snap = (await db.query(`select tbl, row_count, data from backup.snapshot where taken_at = $1`, [ts])).rows;
const file = `/tmp/wl-drill-backup-${process.pid}.json.gz`;
writeFileSync(file, gzipSync(JSON.stringify({ format: 'woodhouse-lifts-backup/1', taken_at: ts, tables: Object.fromEntries(snap.map(r => [r.tbl, { row_count: r.row_count, rows: r.data }])) })));
const bk = readBackup(file); rmSync(file);
const db2 = await freshDb();
for (const r of (await db.query('select id, email from auth.users')).rows) await db2.query('insert into auth.users (id, email) values ($1, $2)', [r.id, r.email]);
await db2.exec(fullSql(bk));
for (const t of T) { const a = (await db2.query(`select to_jsonb(x) j from public.${t} x`)).rows.map(r => JSON.stringify(r.j)).sort();
  const want = (bk.tables[t]?.rows || []).map(r => JSON.stringify(r)).sort(); assert.deepEqual(a.length, want.length, `full load ${t} row count`); }
await assert.rejects(db2.exec(fullSql(bk)), /not empty/, '--full refuses a database that already has data');
await db2.exec('rollback');
await db2.exec(snapshotSql(bk)); assert.equal((await db2.query('select count(*)::int n from backup.snapshot where taken_at = $1', [ts])).rows[0].n, Object.keys(bk.tables).length);
console.log(`RESTORE DRILL PASSED (${T.length} tables, overwrite + missing modes, other user untouched; Drive backup file → fresh database)`);
