// Account-isolation matrix (audit 2026-12-20 SEC-01). Run: cd test && node isolation.check.mjs
//
// Builds a fresh database from every migration (PGlite), gives a "victim" account one row in every table,
// then tries to reach that data from a second account and from a signed-out visitor:
//   1. every table: read, change, delete, forge a row in the victim's name, and attach own rows to the
//      victim's rows (a child row pointing at the victim's parent);
//   2. every database function the app can call, with the victim's ids;
//   3. afterwards the victim's data must be byte-identical, and nothing the attacker owns may point at it.
// The table list and the function list are read from the database itself, so a new table or function that
// this file doesn't know about fails the test until it is added here.
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
import { freshDb, as } from './dbkit.mjs';

const V = 'aaaaaaaa-0000-0000-0000-000000000001';   // victim
const X = 'bbbbbbbb-0000-0000-0000-000000000002';   // other signed-in account
const db = await freshDb();
const q = async (sql, p) => (await db.query(sql, p)).rows;
await db.exec(`insert into auth.users (id, email) values ('${V}', 'v@example.com'), ('${X}', 'x@example.com');
  insert into public.profiles (id) values ('${V}'), ('${X}') on conflict do nothing;`);

// ---------- the victim's data: one row in every table (inserted as the database owner) ----------
const id = {};
const ins = async (table, row) => {
  const cols = Object.keys(row);
  const r = await q(`insert into public.${table} (${cols.join(',')}) values (${cols.map((_, i) => `$${i + 1}`).join(',')}) returning *`, Object.values(row));
  return r[0];
};
const glob = (await q(`select id from public.exercises where owner_id is null order by name limit 2`));
assert.ok(glob.length === 2, 'seed: the migrations provide shared exercises');
id.exGlobal = glob[0].id;
id.exPriv = (await ins('exercises', { owner_id: V, name: 'Victim private press', muscle_group: 'Chest' })).id;
id.meso = (await ins('mesocycles', { user_id: V, name: 'Victim meso', weeks: 5, days_per_week: 3, status: 'active' })).id;
id.meso2 = (await ins('mesocycles', { user_id: V, name: 'Victim old meso', weeks: 5, days_per_week: 3, status: 'completed' })).id;
id.day = (await ins('workout_days', { user_id: V, mesocycle_id: id.meso, week: 1, day_index: 1 })).id;
id.we = (await ins('workout_exercises', { user_id: V, workout_day_id: id.day, exercise_id: id.exPriv })).id;
id.set = (await ins('sets', { user_id: V, workout_exercise_id: id.we, set_index: 1, weight: 70, reps: 10 })).id;
await ins('set_tombstones', { user_id: V, row_id: uuid(), workout_exercise_id: id.we, set_index: 9 });
id.mfb = (await ins('muscle_feedback', { user_id: V, workout_day_id: id.day, muscle_group: 'Chest', joint_pain: 1 })).id;
await ins('exercise_feedback', { user_id: V, workout_exercise_id: id.we, joint_pain: 1 });
await ins('exercise_prefs', { user_id: V, exercise_id: id.exPriv, pref: 'favorite' });
await ins('templates', { user_id: V, name: 'Victim template', days_per_week: 3, plan: '[]' });
await ins('cardio_sessions', { user_id: V, activity: 'Run', minutes: 20, rpe: 5 });
await ins('conditioning_logs', { user_id: V, mesocycle_id: id.meso, workout_day_id: id.day, kind: 'aerobic', minutes: 10 });
id.act = (await ins('activity_sessions', { user_id: V, client_key: uuid(), category: 'cardio', modality: 'treadmill', mesocycle_id: id.meso, workout_day_id: id.day })).id;
await ins('activity_segments', { user_id: V, session_id: id.act, idx: 0, phase: 'work', duration_s: 60 });
await ins('app_feedback', { user_id: V, kind: 'idea', message: 'victim note', app_version: '1.23.2' });
id.rm = (await ins('exercise_removals', { user_id: V, request_id: '00000000-0000-0000-0000-0000000000f1', removed: JSON.stringify([{ id: uuid(), user_id: V, workout_day_id: id.day, exercise_id: id.exPriv }]), result: '{}' })).id;   // 1.33.0

// ---------- every public table, with its owner column ----------
const tables = (await q(`
  select c.relname as t, c.relrowsecurity as rls,
    coalesce((select a.attname from pg_attribute a where a.attrelid = c.oid and a.attname in ('user_id', 'owner_id') and not a.attisdropped limit 1),
             case when c.relname = 'profiles' then 'id' end) as oc
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p') order by 1`));
const KNOWN_TABLES = ['activity_segments', 'activity_sessions', 'app_feedback', 'cardio_sessions', 'conditioning_logs', 'exercise_feedback',
  'exercise_prefs', 'exercise_removals', 'exercises', 'mesocycles', 'muscle_feedback', 'profiles', 'set_tombstones', 'sets', 'templates', 'workout_days', 'workout_exercises'];
assert.deepEqual(tables.map(t => t.t), KNOWN_TABLES, 'a table was added or removed: add it to this matrix (and seed a victim row) before merging');
for (const t of tables) {
  assert.ok(t.rls, `${t.t}: row-level security must be on`);
  assert.ok(t.oc, `${t.t}: needs an owner column`);
  const n = (await q(`select count(*)::int n from public.${t.t} where ${t.oc} = $1`, [V]))[0].n;
  assert.ok(n >= 1, `seed: victim has a row in ${t.t}`);
}

// Foreign keys of each table: [{ cols: ['workout_day_id','user_id'], ref: 'workout_days', refcols: ['id','user_id'] }]
const fks = await q(`
  select c.conrelid::regclass::text as t, c.confrelid::regclass::text as ref,
    array(select a.attname from unnest(c.conkey) with ordinality k(n, o) join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.n order by o) as cols,
    array(select a.attname from unnest(c.confkey) with ordinality k(n, o) join pg_attribute a on a.attrelid = c.confrelid and a.attnum = k.n order by o) as refcols
  from pg_constraint c where c.contype = 'f' and c.connamespace = 'public'::regnamespace and c.confrelid::regclass::text not like 'auth.%'`);
const strip = s => s.replace(/^public\./, '');

// Snapshot of everything the victim owns, to prove nothing changed.
const snapshot = async () => {
  const out = {};
  for (const t of tables) out[t.t] = JSON.stringify(await q(`select to_jsonb(x) j from public.${t.t} x where ${t.oc} = $1 order by x::text`, [V]));
  return out;
};
const before = await snapshot();

// A role runs one statement; returns { rows } or { err }.
const anon = async (sql, params) => {
  await db.exec(`set role anon; select set_config('request.jwt.claim.sub', '', false);`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role;'); }
};
const run = async (who, sql, params) => {
  try { return { rows: await (who === 'anon' ? anon(sql, params) : as(db, X, sql, params)) }; } catch (e) { return { err: e.message }; }
};

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };

// ---------- 1. every table × every operation × (other account, signed out) ----------
for (const who of ['other account', 'anon']) {
  const W = who === 'anon' ? 'anon' : 'x';
  for (const { t, oc } of tables) {
    const r1 = await run(W, `select count(*)::int n from public.${t} where ${oc} = $1`, [V]);
    ok(r1.err || r1.rows[0].n === 0, `${who} can read ${t} rows of another account`);
    const r1b = await run(W, `select count(*)::int n from public.${t} x where x::text like '%' || $1 || '%'`, [V]);
    ok(r1b.err || r1b.rows[0].n === 0, `${who} can see a ${t} row mentioning another account`);
    const r2 = await run(W, `update public.${t} set ${oc} = ${oc} where ${oc} = $1 returning 1`, [V]);
    ok(r2.err || r2.rows.length === 0, `${who} can update ${t} rows of another account`);
    const r3 = await run(W, `delete from public.${t} where ${oc} = $1 returning 1`, [V]);
    ok(r3.err || r3.rows.length === 0, `${who} can delete ${t} rows of another account`);
    // Forge: a copy of the victim's row (fresh primary key), still in the victim's name.
    const src = (await q(`select to_jsonb(x) j from public.${t} x where ${oc} = $1 limit 1`, [V]))[0].j;
    const forged = { ...src }; if ('id' in forged && t !== 'profiles') forged.id = uuid(); if ('client_key' in forged) forged.client_key = uuid();
    if ('row_id' in forged) forged.row_id = uuid(); if ('set_index' in forged) forged.set_index = 50; if ('idx' in forged) forged.idx = 50;
    if ('name' in forged && t === 'exercises') forged.name = 'Forged ' + uuid();
    const r4 = await run(W, `insert into public.${t} select * from jsonb_populate_record(null::public.${t}, $1) returning 1`, [forged]);
    ok(r4.err, `${who} can insert a ${t} row in another account's name`);
  }
}

// Attach: the other account's own rows pointing at the victim's rows (re-owned copies with fresh keys).
// A composite (parent id, user_id) foreign key must refuse these. Single-column references to the victim's
// rows are listed in REFERENCE_ONLY: they can store the id but must never reveal the row (checked below).
const REFERENCE_ONLY = new Set(['exercise_prefs.exercise_id', 'exercise_prefs.substitute_id', 'workout_exercises.exercise_id',
  'mesocycles.carry_meso_id', 'mesocycles.forked_from']);
const victimIds = new Set(); for (const { t, oc } of tables) for (const r of await q(`select id::text from public.${t} where ${oc} = $1`, [V]).catch(() => [])) victimIds.add(r.id);
const refOnlySeen = [];
for (const { t, oc } of tables) {
  if (t === 'profiles') continue;
  const myFks = fks.filter(f => strip(f.t) === t);
  if (!myFks.length) continue;
  const src = (await q(`select to_jsonb(x) j from public.${t} x where ${oc} = $1 limit 1`, [V]))[0].j;
  const row = { ...src, [oc]: X }; if ('id' in row) row.id = uuid(); if ('client_key' in row) row.client_key = uuid(); if ('row_id' in row) row.row_id = uuid();
  const pointsAtVictim = myFks.filter(f => f.cols.some(c => c !== 'user_id' && c !== 'owner_id' && victimIds.has(String(row[c]))));
  if (!pointsAtVictim.length) continue;
  const r = await run('x', `insert into public.${t} select * from jsonb_populate_record(null::public.${t}, $1) returning 1`, [row]);
  const single = pointsAtVictim.filter(f => !f.cols.includes('user_id') && !f.cols.includes('owner_id')).map(f => `${t}.${f.cols[0]}`);
  if (r.err) { ok(true, ''); continue; }
  for (const s of single) { ok(REFERENCE_ONLY.has(s), `another account attached ${t} to a victim row through ${s} (not a known reference-only link)`); refOnlySeen.push(s); }
  ok(single.length > 0, `another account attached a ${t} row to a victim row through a composite owner key`);
}

// ---------- 2. every database function the app can call, with the victim's ids ----------
const fns = (await q(`select p.proname as f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and has_function_privilege('authenticated', p.oid, 'execute') and p.prorettype <> 'trigger'::regtype order by 1`)).map(r => r.f);
const ATTACKS = {
  apply_feedback_adjustment: [`select public.apply_feedback_adjustment($1, 1, '[]'::jsonb, null)`, [id.mfb]],
  create_mesocycle: [`select public.create_mesocycle($1)`, [{ name: 'x', weeks: 4, days_per_week: 3, carry_meso_id: id.meso, carry_week: 1, days: [] }]],
  dashboard_stats: [`select public.dashboard_stats('UTC') r`, []],
  fork_mesocycle: [`select public.fork_mesocycle($1)`, [{ source: id.meso, key: uuid(), plan: [] }]],
  lift_recent: [`select * from public.lift_recent($1::uuid[], 5, 3650)`, [[id.exPriv, id.exGlobal]]],
  lift_sessions: [`select * from public.lift_sessions($1)`, [id.exPriv]],
  light_week_preview: [`select public.light_week_preview($1) r`, [id.meso]],
  // 1.33.0: the answer echoes the ids the caller sent ("not found"); those are allowed back, nothing else of the victim's
  remove_planned_exercises: [`select public.remove_planned_exercises($1, $2, $3) r`, [[id.we], id.we, uuid()], [id.we]],
  save_activity_session: [`select public.save_activity_session($1)`, [{ client_key: uuid(), session: { category: 'cardio', modality: 'treadmill', mesocycle_id: id.meso, workout_day_id: id.day, status: 'done' }, segments: [] }]],
  start_light_week: [`select public.start_light_week($1, 0)`, [id.meso]],
  strength_summary: [`select * from public.strength_summary()`, []],
  switch_active_day: [`select public.switch_active_day($1, $1)`, [id.day]],
  switch_mesocycle: [`select public.switch_mesocycle($1)`, [id.meso2]],
  undo_exercise_removal: [`select public.undo_exercise_removal($1) r`, [id.rm]],
  undo_light_week: [`select public.undo_light_week($1, 0)`, [id.meso]],
};
assert.deepEqual(fns, Object.keys(ATTACKS).sort(), 'a callable database function was added or removed: add an attack for it here before merging');
for (const [f, [sql, params, echo = []]] of Object.entries(ATTACKS)) {
  for (const who of ['x', 'anon']) {
    const r = await run(who, sql, params);
    if (r.err) { ok(true, ''); continue; }
    const text = echo.reduce((t, e) => t.split(e).join('<sent>'), JSON.stringify(r.rows));
    ok(![...victimIds].some(v => text.includes(v)) && !text.includes('Victim'), `${f} as ${who === 'x' ? 'another account' : 'signed out'} returned the victim's data: ${text.slice(0, 200)}`);
  }
}

// ---------- 3. nothing changed, nothing of the attacker's points at the victim ----------
const after = await snapshot();
for (const t of Object.keys(before)) ok(before[t] === after[t], `victim's ${t} rows changed`);
for (const f of fks) {
  const t = strip(f.t), oc = tables.find(x => x.t === t)?.oc; if (!oc) continue;
  for (const c of f.cols.filter(c => c !== 'user_id' && c !== 'owner_id')) {
    const bad = await q(`select ${c}::text v from public.${t} where ${oc} = $1 and ${c} is not null`, [X]);
    const hits = bad.filter(b => victimIds.has(b.v));
    ok(!hits.length || REFERENCE_ONLY.has(`${t}.${c}`), `attacker's ${t}.${c} points at a victim row`);
  }
}
// Reference-only links never reveal the row they point at.
const seen = await as(db, X, `select count(*)::int n from public.exercises where id = $1`, [id.exPriv]);
ok(seen[0].n === 0, "another account can read a private exercise it references");
const viaJoin = await as(db, X, `select count(e.id)::int n from public.workout_exercises w left join public.exercises e on e.id = w.exercise_id where e.owner_id = $1`, [V]);
ok(viaJoin[0].n === 0, "a join through a reference-only link reveals the victim's exercise");

console.log(`ISOLATION: ${tables.length} tables × 5 operations × (other account, signed out), ${fns.length} database functions, ` +
  `victim data unchanged — ${checks} checks OK${refOnlySeen.length ? ` · reference-only links (id stored, row hidden): ${[...new Set(refOnlySeen)].join(', ')}` : ''}`);
