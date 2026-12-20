// 1.29.0 (CNV-01): converting to Hybrid Athlete leaves out the extra cardio by default; history is always copied.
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
async function program(name) {
  const meso = id('c'); const rows = {};
  await as(db, A, `insert into public.mesocycles (id, name, weeks, days_per_week, status) values ('${meso}', '${name}', 3, 2, 'active')`);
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

// 6. rollback: everything copied again; re-apply
await db.exec(readFileSync(new URL('../supabase/ops/rollback_20261222000000_hybrid_fork_cardio.sql', import.meta.url), 'utf8'));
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
