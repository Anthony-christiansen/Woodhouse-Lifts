// 1.31.0 (CNV-01): converting to Hybrid Athlete leaves out the extra cardio by default; history is always copied.
// Fresh database with every migration. A program (3 weeks), hybrid from week 2:
//   week 1: lift + Assault Bike with a logged bout                       → copied (before the start week)
//   week 2 day 1 (started): lift + Sprints, nothing logged               → left out (the owner's W2D2 case)
//   week 2 day 2 (finished): lift + Zone 2 Cardio, nothing logged        → copied (a finished day is history)
//   week 3 day 1: lift + Zone 2 Cardio with an entered, unfinished bout  → copied (something was entered)
//   week 3 day 1: Assault Bike rated, no sets                            → copied (it has a rating)
//   week 3 day 2: lift + Zone 2 Cardio, nothing logged                   → left out
//   week 3 day 2 skipped: Sprints                                        → copied (a skipped day is history)
// Then: the dry run names what would be left out; keep_cardio copies everything; the original is never changed;
// another account can't convert it; the rollback copies everything again.
// One active program (Option A, owner decision 2026-12-21): converting the active program, a paused one or a planned
// one while another runs always leaves exactly one active (the new Hybrid); the paused program's workouts, sets,
// ratings and recorded cardio are untouched; another account's program is never paused.
import { readFileSync } from 'node:fs';
import { freshDb, as } from './dbkit.mjs';
const A = 'aaaaaaaa-0000-0000-0000-00000000000a', B = 'bbbbbbbb-0000-0000-0000-00000000000b';
const db = await freshDb();
const R = []; const ok = (n, c, x = '') => R.push([c ? 'PASS' : 'FAIL', n, x]);
await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@example.com'), ('${B}', 'b@example.com');`);
const exId = async name => (await as(db, A, `select id from public.exercises where lower(name) = lower($1) and owner_id is null`, [name]))[0]?.id;
await as(db, A, `insert into public.exercises (id, name, muscle_group, equipment, kind, load_type, rep_min, rep_max) values ('cccccccc-0000-0000-0000-00000000000c', 'Test Squat', 'Quads', 'Machine', 'compound', 'weighted', 8, 12)`);
const LIFT = 'cccccccc-0000-0000-0000-00000000000c', BIKE = await exId('Assault Bike'), SPR = await exId('Sprints'), Z2 = await exId('Zone 2 Cardio');
if (!LIFT || !BIKE || !SPR || !Z2) { console.log('FAIL fixture exercises missing', { LIFT, BIKE, SPR, Z2 }); process.exit(1); }
let n = 0; const id = p => `${p}0000000-0000-0000-0000-${String(++n).padStart(12, '0')}`;

// one program; returns { meso, rows: { label: we id } }
async function program(name, status = 'active') {
  const meso = id('c'); const rows = {};
  if (status === 'active') await as(db, A, `update public.mesocycles set status = 'paused' where status = 'active'`); // one running program at a time, as the app does
  await as(db, A, `insert into public.mesocycles (id, name, weeks, days_per_week, status) values ('${meso}', '${name}', 3, 2, '${status}')`);
  const day = async (week, di, extra = '') => { const d = id('d'); await as(db, A, `insert into public.workout_days (id, mesocycle_id, week, day_index${extra ? ', ' + extra.split('=')[0] : ''}) values ('${d}', '${meso}', ${week}, ${di}${extra ? ', ' + extra.split('=')[1] : ''})`); return d; };
  const we = async (d, ex, pos, label) => { const w = id('e'); await as(db, A, `insert into public.workout_exercises (id, workout_day_id, exercise_id, position, target_sets) values ('${w}', '${d}', '${ex}', ${pos}, 2)`); if (label) rows[label] = w; return w; };
  const w1 = await day(1, 1, 'completed_at=now()'); await we(w1, LIFT, 0, 'w1 lift');
  const b1 = await we(w1, BIKE, 1, 'w1 bike logged'); await as(db, A, `insert into public.sets (workout_exercise_id, set_index, duration_min, completed_at) values ('${b1}', 1, 20, now())`);
  const w21 = await day(2, 1, 'started_at=now()'); await we(w21, LIFT, 0, 'w2d1 lift'); await we(w21, SPR, 1, 'w2d1 sprints (drop)');
  const w22 = await day(2, 2, 'completed_at=now()'); await we(w22, LIFT, 0, 'w2d2 lift'); await we(w22, Z2, 1, 'w2d2 zone2 finished day');
  const w31 = await day(3, 1); await we(w31, LIFT, 0, 'w3d1 lift');
  const z = await we(w31, Z2, 1, 'w3d1 zone2 entered'); await as(db, A, `insert into public.sets (workout_exercise_id, set_index, duration_min) values ('${z}', 1, 15)`);
  const r = await we(w31, BIKE, 2, 'w3d1 bike rated'); await as(db, A, `insert into public.exercise_feedback (workout_exercise_id, workload) values ('${r}', 1)`);
  const w32 = await day(3, 2); await we(w32, LIFT, 0, 'w3d2 lift'); await we(w32, Z2, 1, 'w3d2 zone2 (drop)');
  const m = await we(w32, BIKE, 2, 'w3d2 bike measures typed, no set');
  await as(db, A, `insert into public.activity_sessions (client_key, mesocycle_id, workout_day_id, slot, category, modality, status, duration_s) values (gen_random_uuid(), '${meso}', '${w32}', 'we:${m}', 'cardio', 'assault_bike', 'planned', 600)`);
  const w33 = await day(3, 3, 'skipped_at=now()'); await we(w33, SPR, 0, 'w3 skipped day sprints');
  return { meso, rows };
}
const fork = async (uid, p) => { try { return { r: (await as(db, uid, `select public.fork_mesocycle($1::jsonb) as r`, [JSON.stringify(p)]))[0].r }; } catch (e) { return { e: e.message }; } };
const copiedFrom = async meso => new Set((await as(db, A, `select we.copied_from from public.workout_exercises we join public.workout_days d on d.id = we.workout_day_id where d.mesocycle_id = $1`, [meso])).map(x => x.copied_from));
const count = async meso => (await as(db, A, `select count(*)::int n from public.workout_exercises we join public.workout_days d on d.id = we.workout_day_id where d.mesocycle_id = $1`, [meso]))[0].n;
const sets = async meso => (await as(db, A, `select count(*)::int n from public.sets s join public.workout_exercises we on we.id = s.workout_exercise_id join public.workout_days d on d.id = we.workout_day_id where d.mesocycle_id = $1`, [meso]))[0].n;
const HYB = { start_week: 2, phase_offset: 0, impact_cleared: false, volume_mode: 'retain' };

// 1. default: extra cardio left out
const P1 = await program('Program One'); const total = Object.keys(P1.rows).length;
const before = { n: await count(P1.meso), s: await sets(P1.meso) };
let x = await fork(A, { source: P1.meso, dry_run: true, plan: [], hybrid: HYB });
ok('dry run: counts the extra cardio', !x.e && x.r.extra_cardio === 2, JSON.stringify(x.r || x.e));
ok('dry run: names them', !x.e && (x.r.extra_cardio_names || []).map(c => `${c.name}×${c.n}`).join() === 'Sprints×1,Zone 2 Cardio×1', JSON.stringify(x.r?.extra_cardio_names));
ok('dry run changes nothing', (await as(db, A, `select count(*)::int n from public.mesocycles`))[0].n === 1);
x = await fork(A, { source: P1.meso, plan: [], hybrid: HYB, name: 'One — Hybrid' });
ok('fork created', !x.e && x.r.id && x.r.extra_cardio_left_out === 2, JSON.stringify(x.r || x.e));
const cf = await copiedFrom(x.r.id);
for (const [label, w] of Object.entries(P1.rows)) ok(`${label.includes('(drop)') ? 'left out' : 'copied'}: ${label}`, label.includes('(drop)') ? !cf.has(w) : cf.has(w));
ok('every set copied (nothing logged is lost)', await sets(x.r.id) === before.s, `${await sets(x.r.id)} vs ${before.s}`);
ok('the original is unchanged', await count(P1.meso) === before.n && await sets(P1.meso) === before.s);
{ // machine numbers saved on a cardio row (1.26.0, slot 'we:<row>') follow the row to its copy, so the copy shows them
  const src = P1.rows['w3d2 bike measures typed, no set'];
  const copy = (await as(db, A, `select we.id from public.workout_exercises we join public.workout_days d on d.id = we.workout_day_id where d.mesocycle_id = $1 and we.copied_from = $2`, [x.r.id, src]))[0]?.id;
  const slots = (await as(db, A, `select slot from public.activity_sessions where mesocycle_id = $1`, [x.r.id])).map(r => r.slot);
  ok('copied machine numbers point at the copied row (they show on the Hybrid)', !!copy && slots.includes('we:' + copy) && !slots.includes('we:' + src), JSON.stringify(slots));
  ok('…and the original keeps its own', (await as(db, A, `select count(*)::int n from public.activity_sessions where slot = $1`, ['we:' + src]))[0].n === 1);
}

// 2. keep_cardio: everything copied
const P2 = await program('Program Two');
x = await fork(A, { source: P2.meso, plan: [], hybrid: HYB, keep_cardio: true });
ok('keep my extra cardio: every row copied', !x.e && await count(x.r.id) === total && x.r.extra_cardio_left_out === 0, JSON.stringify(x.r || x.e));

// 3. start week 1: week-1 extra cardio counts too (still only rows with nothing logged)
const P3 = await program('Program Three');
x = await fork(A, { source: P3.meso, dry_run: true, plan: [], hybrid: { ...HYB, start_week: 1 } });
ok('from week 1: the logged week-1 bike is still kept', !x.e && x.r.extra_cardio === 2);
// 4. older clients (no hybrid start week sent): week 1 is the start, same rules
x = await fork(A, { source: P3.meso, dry_run: true, plan: [] });
ok('no start week sent → from week 1, same rules', !x.e && x.r.extra_cardio === 2 && x.r.start_week === 1);
// 5. another account
x = await fork(B, { source: P3.meso, dry_run: true, plan: [], hybrid: HYB });
ok('another account can\'t convert or see it', !!x.e);

// 7. one active program (Option A). Snapshot of a program's history: days (with started/finished/skipped), rows, sets
// (every value), ratings and recorded cardio, so "untouched" means byte-for-byte.
const history = async meso => JSON.stringify(await as(db, A, `select
  (select json_agg(x order by x.id) from (select id, week, day_index, started_at, completed_at, skipped_at from public.workout_days where mesocycle_id = $1) x) days,
  (select json_agg(x order by x.id) from (select we.id, we.exercise_id, we.position, we.target_sets, we.skipped_at from public.workout_exercises we join public.workout_days d on d.id = we.workout_day_id where d.mesocycle_id = $1) x) wes,
  (select json_agg(x order by x.id) from (select s.id, s.set_index, s.weight, s.reps, s.rir, s.duration_min, s.rpe, s.completed_at from public.sets s join public.workout_exercises we on we.id = s.workout_exercise_id join public.workout_days d on d.id = we.workout_day_id where d.mesocycle_id = $1) x) sets,
  (select json_agg(x order by x.workout_exercise_id) from (select f.workout_exercise_id, f.workload from public.exercise_feedback f join public.workout_exercises we on we.id = f.workout_exercise_id join public.workout_days d on d.id = we.workout_day_id where d.mesocycle_id = $1) x) ratings,
  (select json_agg(x order by x.slot) from (select slot, modality, status, duration_s from public.activity_sessions where mesocycle_id = $1) x) cardio`, [meso]));
const statusOf = async m => (await as(db, A, `select status from public.mesocycles where id = $1`, [m]))[0].status;
const activeA = async () => (await as(db, A, `select id from public.mesocycles where status = 'active'`)).map(r => r.id);
await db.query(`insert into public.mesocycles (user_id, name, weeks, days_per_week, status) values ($1, 'B runs', 3, 2, 'active')`, [B]);
const activeB = async () => (await db.query(`select count(*)::int n from public.mesocycles where user_id = $1 and status = 'active'`, [B])).rows[0].n;
{ // 7a. converting the active program
  const P = await program('Seven A'); const h = await history(P.meso);
  const r = await fork(A, { source: P.meso, plan: [], hybrid: HYB });
  const act = await activeA();
  ok('convert the active program: the Hybrid is the one active program', !r.e && act.length === 1 && act[0] === r.r.id, JSON.stringify(r.e || act));
  ok('convert the active program: the original is paused, its history untouched', await statusOf(P.meso) === 'paused' && await history(P.meso) === h);
}
{ // 7b. converting a PAUSED program while another one runs (fails on the old function: two active)
  const S = await program('Seven B source', 'paused'); const R = await program('Seven B running');
  const w = id('d'); await as(db, A, `insert into public.workout_days (id, mesocycle_id, week, day_index, started_at) values ('${w}', '${R.meso}', 1, 3, now())`); // a workout in progress
  const hS = await history(S.meso), hR = await history(R.meso);
  const r = await fork(A, { source: S.meso, plan: [], hybrid: HYB });
  const act = await activeA();
  ok('convert a paused program while another runs: exactly one active (the Hybrid)', !r.e && act.length === 1 && act[0] === r.r.id, JSON.stringify(r.e || act));
  ok('…the running program is paused, nothing else about it changes (its workout in progress included)', await statusOf(R.meso) === 'paused' && await history(R.meso) === hR);
  ok('…the converted program stays paused and untouched', await statusOf(S.meso) === 'paused' && await history(S.meso) === hS);
  ok('…its logged sets and recorded cardio are copied to the Hybrid', await sets(r.r.id) === await sets(S.meso)
    && (await as(db, A, `select count(*)::int n from public.workout_exercises we join public.workout_days d on d.id = we.workout_day_id where d.mesocycle_id = $1 and we.copied_from = $2`, [r.r.id, S.rows['w3d2 bike measures typed, no set']]))[0].n === 1);
}
{ // 7c. converting a PLANNED program while another runs
  const S = await program('Seven C source', 'planned'); await program('Seven C running');
  const r = await fork(A, { source: S.meso, plan: [], hybrid: HYB, keep_cardio: true });
  const act = await activeA();
  ok('convert a planned program while another runs: exactly one active (the Hybrid)', !r.e && act.length === 1 && act[0] === r.r.id, JSON.stringify(r.e || act));
  ok('…keep my extra cardio still copies every row', !r.e && await count(r.r.id) === total);
}
ok('another account keeps its own active program', await activeB() === 1);
{ // 7d. a retry (same key) changes nothing and pauses nothing
  const S = await program('Seven D', 'paused'); const key = 'f0000000-0000-0000-0000-00000000000d';
  const r1 = await fork(A, { source: S.meso, plan: [], hybrid: HYB, key });
  const runner = await program('Seven D runner');
  const r2 = await fork(A, { source: S.meso, plan: [], hybrid: HYB, key });
  ok('a retry returns the first Hybrid and pauses nothing', !r1.e && !r2.e && r2.r.existing === true && r2.r.id === r1.r.id && await statusOf(runner.meso) === 'active', JSON.stringify(r2.r || r2.e));
}

// 6. rollback: everything copied again; re-apply
await db.exec(readFileSync(new URL('../supabase/ops/rollback_20261222000000_hybrid_fork_cardio.sql', import.meta.url), 'utf8'));
// the old function pauses only an active source: nothing else running here, so this also holds where the database
// refuses a second active program (#80's 20261223000000, which is rolled back before this one in any case)
await as(db, A, `update public.mesocycles set status = 'paused' where status = 'active'`);
x = await fork(A, { source: P3.meso, plan: [], hybrid: HYB });
ok('rolled back: every row copied (old behaviour)', !x.e && await count(x.r.id) === total, JSON.stringify(x.r || x.e));
await db.exec(readFileSync(new URL('../supabase/migrations/20261222000000_hybrid_fork_cardio.sql', import.meta.url), 'utf8'));
const P4 = await program('Program Four');
x = await fork(A, { source: P4.meso, plan: [], hybrid: HYB });
ok('re-applied: extra cardio left out again', !x.e && await count(x.r.id) === total - 2, JSON.stringify(x.r || x.e));
ok('RLS still on', (await db.query(`select relrowsecurity r from pg_class where oid = 'public.workout_exercises'::regclass`)).rows[0].r === true);

for (const r of R) console.log(...r);
const f = R.filter(r => r[0] === 'FAIL');
console.log(f.length ? `HYBRID CARDIO CHECK FAILED (${f.length}/${R.length})` : `HYBRID CARDIO CHECK PASSED (${R.length} checks)`);
process.exit(f.length ? 1 : 0);
