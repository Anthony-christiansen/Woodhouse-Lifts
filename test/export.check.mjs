// "Download my data" (PRIV-01, part 1) against the real schema (every migration, PGlite). Run: cd test && node export.check.mjs
//   - coverage: every public table that holds an account's rows (a uuid user_id / owner_id column, plus profiles) is
//     in EXPORT_TABLES, with the right owner column and a unique paging key; a new table without an entry fails here;
//   - isolation: signed in as each of two accounts, the exact queries the app sends return all of that account's
//     rows and none of the other's; the shared exercise library is left out; signed out reads nothing.
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
import { freshDb, as } from './dbkit.mjs';
import { EXPORT_TABLES } from '../export.js';

const A = 'aaaaaaaa-0000-0000-0000-0000000000e1', B = 'bbbbbbbb-0000-0000-0000-0000000000e2';
const db = await freshDb();
const q = async (s, p) => (await db.query(s, p)).rows;

// ---------- coverage ----------
const owned = await q(`select table_name t, column_name c from information_schema.columns
  where table_schema = 'public' and data_type = 'uuid' and column_name in ('user_id', 'owner_id') order by 1`);
const listed = new Map(EXPORT_TABLES.map(([t, c, k]) => [t, { c, k }]));
// operator-only tables: owned by an account but closed to the app (no grant), so the signed-in export cannot read them
const OPERATOR_ONLY = ['rir_reconcile_log'];
for (const t of OPERATOR_ONLY) {
  const g = await q(`select privilege_type from information_schema.role_table_grants where table_schema = 'public' and table_name = $1 and grantee in ('anon', 'authenticated')`, [t]);
  assert.deepEqual(g, [], `${t} is operator-only: no app grants`);
}
owned.splice(0, owned.length, ...owned.filter(({ t }) => !OPERATOR_ONLY.includes(t)));
for (const { t, c } of owned) assert.equal(listed.get(t)?.c, c, `export covers ${t} (owner column ${c})`);
assert.equal(listed.get('profiles')?.c, 'id', 'export covers profiles by id');
assert.equal(listed.size, owned.length + 1, 'no extra or duplicate tables listed');
for (const [t, { k }] of listed) {
  const uniq = await q(`select 1 from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
    where i.indrelid = ('public.' || $1)::regclass and i.indisunique and a.attname = $2 and i.indnatts = 1`, [t, k]);
  // exercise_prefs: primary key (user_id, exercise_id), so exercise_id is unique within one account's rows
  assert.ok(uniq.length || (t === 'exercise_prefs' && k === 'exercise_id'), `${t}: paging key ${k} is unique`);
}

// ---------- isolation ----------
await db.exec(`insert into auth.users (id, email) values ('${A}', 'a-exp@example.com'), ('${B}', 'b-exp@example.com');
  insert into public.profiles (id) values ('${A}'), ('${B}') on conflict do nothing;`);
const ins = async (table, row) => { const k = Object.keys(row);
  return (await q(`insert into public.${table} (${k.join(',')}) values (${k.map((_, i) => `$${i + 1}`).join(',')}) returning *`, Object.values(row)))[0]; };
async function seed(u, tag) {
  const ex = await ins('exercises', { owner_id: u, name: `${tag} custom press`, muscle_group: 'Chest' });
  const m = await ins('mesocycles', { user_id: u, name: `${tag} meso`, weeks: 5, days_per_week: 3, status: 'active' });
  const d = await ins('workout_days', { user_id: u, mesocycle_id: m.id, week: 1, day_index: 1 });
  const we = await ins('workout_exercises', { user_id: u, workout_day_id: d.id, exercise_id: ex.id });
  for (let i = 1; i <= 3; i++) await ins('sets', { user_id: u, workout_exercise_id: we.id, set_index: i, weight: 70, reps: 10 });
  await ins('set_tombstones', { user_id: u, row_id: uuid(), workout_exercise_id: we.id, set_index: 9 });
  await ins('muscle_feedback', { user_id: u, workout_day_id: d.id, muscle_group: 'Chest', joint_pain: 1 });
  await ins('exercise_feedback', { user_id: u, workout_exercise_id: we.id, joint_pain: 1 });
  await ins('exercise_prefs', { user_id: u, exercise_id: ex.id, pref: 'favorite' });
  await ins('templates', { user_id: u, name: `${tag} template`, days_per_week: 3, plan: '[]' });
  await ins('cardio_sessions', { user_id: u, activity: 'Run', minutes: 20, rpe: 5 });
  await ins('conditioning_logs', { user_id: u, mesocycle_id: m.id, workout_day_id: d.id, kind: 'aerobic', minutes: 10 });
  const s = await ins('activity_sessions', { user_id: u, client_key: uuid(), category: 'cardio', modality: 'treadmill', mesocycle_id: m.id, workout_day_id: d.id });
  await ins('activity_segments', { user_id: u, session_id: s.id, idx: 0, phase: 'work', duration_s: 60 });
  await ins('app_feedback', { user_id: u, kind: 'idea', message: `${tag} note`, app_version: '1.25.0' });
}
await seed(A, 'A'); await seed(B, 'B');
const shared = (await q(`select count(*)::int n from public.exercises where owner_id is null`))[0].n;
assert.ok(shared > 0, 'the shared library has exercises (they must not be exported)');

// the query the app sends for one page: select * … where owner = me order by key limit 1000 offset 0
const page = (t, c, k, uid) => as(db, uid, `select * from public.${t} where ${c} = $1 order by ${k} asc limit 1000 offset 0`, [uid]);
for (const [me, other] of [[A, B], [B, A]]) {
  for (const [t, c, k] of EXPORT_TABLES) {
    const got = await page(t, c, k, me);
    const truth = await q(`select * from public.${t} where ${c} = $1 order by ${k} asc`, [me]);
    assert.ok(got.length > 0, `${t}: has rows for ${me.slice(0, 8)}`);
    assert.deepEqual(got, truth, `${t}: all of ${me.slice(0, 8)}'s rows, exactly`);
    assert.ok(!JSON.stringify(got).includes(other), `${t}: nothing that mentions the other account`);
    // even with the owner filter set to the OTHER account, row-level security returns nothing
    assert.equal((await as(db, me, `select * from public.${t} where ${c} = $1`, [other])).length, 0, `${t}: other account's rows unreadable`);
  }
}
// signed out (anon): every export read is refused or empty
for (const [t, c] of EXPORT_TABLES) {
  await db.exec(`set role anon; select set_config('request.jwt.claim.sub', '', false);`);
  let rows = []; try { rows = (await db.query(`select * from public.${t} where ${c} = $1`, [A])).rows; } catch { rows = []; } finally { await db.exec('reset role'); }
  assert.equal(rows.length, 0, `${t}: signed out reads nothing`);
}
console.log(`export.check: PASSED (${owned.length + 1} tables covered; isolation both ways; ${shared} shared exercises left out)`);
