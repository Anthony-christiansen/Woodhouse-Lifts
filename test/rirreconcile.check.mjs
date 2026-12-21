// PR D — RIR reconciliation on a fresh database (PGlite, every migration in order). Synthetic accounts and plans only.
// RIR-10 (statuses at commit time), RIR-11 (idempotent, rollback of only changed targets, race with starting a day,
// account isolation), plus: completed / started history byte-identical, functions callable by the service role only.
import { readFileSync } from 'node:fs';
import { freshDb, as } from './dbkit.mjs';
import * as L from '../logic.js';
import { planMeso } from '../supabase/ops/rir-reconcile-plan.mjs';

const db = await freshDb();
let n = 0; const must = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } n++; };
const A = 'aaaaaaaa-0000-0000-0000-000000000001', B = 'bbbbbbbb-0000-0000-0000-000000000002';
const id = (p, i) => `${p}${String(i).padStart(8 - p.length, '0')}-0000-0000-0000-000000000000`;
await db.exec(`insert into auth.users (id, email) values ('${A}', 'a-rir@example.com'), ('${B}', 'b-rir@example.com');
  insert into public.exercises (id, owner_id, name, muscle_group, kind, load_type) values
    ('${id('e', 1)}', null, 'Test Press', 'Chest', 'compound', 'weighted'), ('${id('e', 2)}', null, 'Test Fly', 'Chest', 'isolation', 'weighted');`);
// one 8-week, 2-day meso per user, built with the pre-1.31.0 schedule (standard effort)
async function seed(user, tag) {
  const meso = id('a' + tag, 1);
  await db.exec(`insert into public.mesocycles (id, user_id, name, weeks, days_per_week, status) values ('${meso}', '${user}', 'Synthetic ${tag}', 8, 2, 'active')`);
  let k = 0;
  for (let w = 1; w <= 8; w++) for (let d = 1; d <= 2; d++) {
    const day = id('d' + tag, w * 10 + d);
    await db.exec(`insert into public.workout_days (id, user_id, mesocycle_id, week, day_index) values ('${day}', '${user}', '${meso}', ${w}, ${d})`);
    for (const [e, kind] of [[1, 'compound'], [2, 'isolation']]) {
      const we = id('c' + tag, ++k);
      await db.exec(`insert into public.workout_exercises (id, user_id, workout_day_id, exercise_id, position, target_sets, target_rir)
        values ('${we}', '${user}', '${day}', '${id('e', e)}', ${e}, 3, ${L.effortRir(w, 8, 'hypertrophy', kind, 'standard', 'Chest', L.rirForWeekV1).rir})`);
    }
  }
  return meso;
}
const MA = await seed(A, 'a'), MB = await seed(B, 'b');
// A: week 1 done (sets + feedback), week 2 day 1 started with one set
const dayA = (w, d) => id('da', w * 10 + d);
for (const d of [1, 2]) {
  await db.exec(`update public.workout_days set completed_at = now() - interval '7 days', started_at = now() - interval '7 days' where id = '${dayA(1, d)}'`);
  await db.exec(`insert into public.sets (user_id, workout_exercise_id, set_index, weight, reps, rir, completed_at)
    select '${A}', we.id, 1, 90, 12, we.target_rir, now() - interval '7 days' from public.workout_exercises we where we.workout_day_id = '${dayA(1, d)}'`);
}
await db.exec(`insert into public.sets (user_id, workout_exercise_id, set_index, weight, reps, rir, completed_at)
  select '${A}', we.id, 1, 90, 10, we.target_rir, now() from public.workout_exercises we where we.workout_day_id = '${dayA(2, 1)}' limit 1`);

const snap = async () => JSON.stringify((await db.query(`select
  (select json_agg(t order by id) from public.workout_days t) d, (select json_agg(t order by id) from public.sets t) s,
  (select json_agg(t order by id) from public.workout_exercises t) w, (select json_agg(t order by id) from public.mesocycles t) m`)).rows[0]);
async function input(meso) {
  const m = (await db.query(`select id, weeks, goal, status, source, variant, hybrid, light_week_undo from public.mesocycles where id = $1`, [meso])).rows[0];
  const days = (await db.query(`select d.id, d.week, d.day_index, d.completed_at, d.started_at, d.skipped_at, d.superseded_at,
      exists (select 1 from public.workout_exercises we join public.sets s on s.workout_exercise_id = we.id where we.workout_day_id = d.id) has_sets,
          exists (select 1 from public.workout_exercises we where we.workout_day_id = d.id and we.skipped_at is not null) has_skips
    from public.workout_days d where d.mesocycle_id = $1`, [meso])).rows;
  const wes = (await db.query(`select we.id, we.workout_day_id, we.target_rir, we.skipped_at, e.kind, e.muscle_group, e.load_type
    from public.workout_exercises we join public.exercises e on e.id = we.exercise_id join public.workout_days d on d.id = we.workout_day_id where d.mesocycle_id = $1`, [meso])).rows;
  return { meso: m, days, wes };
}
const svc = async (sql, params) => { await db.exec('set role service_role'); try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); } };
const apply = (u, run, ch) => svc(`select public.rir_reconcile_apply($1, $2, $3::jsonb) r`, [u, run, JSON.stringify(ch)]).then(r => r[0].r);
const rollback = (u, run) => svc(`select public.rir_reconcile_rollback($1, $2) r`, [u, run]).then(r => r[0].r);
const wesOf = async meso => (await db.query(`select we.id, we.target_rir from public.workout_exercises we join public.workout_days d on d.id = we.workout_day_id where d.mesocycle_id = $1 order by we.id`, [meso])).rows;

// ---- preview (read-only) ----
const before = await snap();
const plan = planMeso(await input(MA));
must(plan.decision === 'change' && plan.mode === 'standard', 'plan A: change, standard ' + JSON.stringify([plan.decision, plan.mode, plan.flags]));
must(plan.changes.every(c => c.week >= 3 || (c.week === 2 && c.day_id === dayA(2, 2)) === false), 'week 2 (started) not planned');
must(!plan.changes.some(c => c.day_id === dayA(2, 1) || c.day_id === dayA(2, 2)), 'current week protected');
must((await snap()) === before, 'planning wrote nothing');

// ---- permissions: never the app ----
for (const role of ['authenticated', 'anon']) {
  let denied = false;
  try { await db.exec(`set role ${role}`); await db.query(`select public.rir_reconcile_apply('${A}', 'x', '[]'::jsonb)`); } catch { denied = true; } finally { await db.exec('reset role'); }
  must(denied, `${role} cannot call apply`);
}

// ---- race: a future day gets started after the preview; a target gets edited after the preview ----
const race = plan.changes.find(c => c.week === 4), edited = plan.changes.find(c => c.week === 6);
await db.exec(`update public.workout_days set started_at = now() where id = '${race.day_id}'`);
await db.exec(`update public.workout_exercises set target_rir = 2 where id = '${edited.we_id}'`);
const histBefore = JSON.stringify((await db.query(`select (select json_agg(t order by id) from public.sets t) s, (select json_agg(t order by id) from public.workout_days t where completed_at is not null or started_at is not null) d,
  (select json_agg(we order by we.id) from public.workout_exercises we join public.workout_days d on d.id = we.workout_day_id where d.completed_at is not null or d.started_at is not null) w`)).rows[0]);
// isolation: smuggle one of B's rows into A's run
const bRow = (await wesOf(MB)).find(w => w.target_rir === 1);
const r1 = await apply(A, 'run-1', [...plan.changes, { we_id: bRow.id, from: 1, to: 2 }]);
// whole weeks: starting a week-4 day after the preview protects every row in week 4 and before it (never half a week)
const inRace = c => c.week <= race.week;
const raceRows = plan.changes.filter(inRace).length;
must(raceRows > plan.changes.filter(c => c.day_id === race.day_id).length, 'the race week has rows on other days too (the case this guards)');
must(r1.skipped['week in progress'] === raceRows, 'RIR-11 the whole week started after the preview is skipped ' + JSON.stringify(r1));
must(r1.skipped['target changed since the preview'] === 1, 'RIR-11 an edited target is skipped');
must(r1.skipped['not this user'] === 1, 'RIR-11 another account’s row is refused');
must(r1.applied === plan.changes.length - raceRows - 1, 'applied the rest ' + JSON.stringify(r1));
const histAfter = JSON.stringify((await db.query(`select (select json_agg(t order by id) from public.sets t) s, (select json_agg(t order by id) from public.workout_days t where completed_at is not null or started_at is not null) d,
  (select json_agg(we order by we.id) from public.workout_exercises we join public.workout_days d on d.id = we.workout_day_id where d.completed_at is not null or d.started_at is not null) w`)).rows[0]);
must(histAfter === histBefore, 'RIR-10 completed and started days, their exercises and every set are byte-identical');
const cur = Object.fromEntries((await wesOf(MA)).map(w => [w.id, w.target_rir]));
for (const c of plan.changes) {
  const want = inRace(c) ? c.from : c.we_id === edited.we_id ? 2 : c.to;
  must(cur[c.we_id] === want, `row week ${c.week}: ${cur[c.we_id]} = ${want}`);
}
must((await wesOf(MB)).find(w => w.id === bRow.id).target_rir === 1, 'B untouched');
// ---- idempotent ----
const r2 = await apply(A, 'run-1', plan.changes);
must(r2.applied === 0, 'RIR-11 re-running applies nothing ' + JSON.stringify(r2));
const again = planMeso(await input(MA));
must(!again.changes.some(c => !inRace(c) && c.we_id !== edited.we_id && !plan.changes.some(p => p.we_id === c.we_id && cur[c.we_id] !== p.to)), 'a fresh plan proposes nothing new for applied rows');
// ---- the log: operator-only (the app can neither read nor write it) ----
must((await db.query(`select count(*)::int c from public.rir_reconcile_log where user_id = $1`, [A])).rows[0].c === r1.applied, 'the log holds A’s changes');
let read = true; try { await as(db, A, `select count(*) from public.rir_reconcile_log`); } catch { read = false; }
must(!read, 'the lifter cannot read the log');
let wrote = true; try { await as(db, A, `insert into public.rir_reconcile_log (user_id, run_key, workout_exercise_id, from_rir, to_rir) values ('${A}', 'x', '${bRow.id}', 1, 1)`); } catch { wrote = false; }
must(!wrote, 'the lifter cannot write the log');
// ---- rollback: whole weeks only, rows still at the new target, weeks still untouched ----
const applied = plan.changes.filter(c => !inRace(c) && c.we_id !== edited.we_id);
must(applied.length > 1, 'rows to roll back');
const wkMax = Math.max(...applied.map(c => c.week)), later = applied.find(c => c.week === wkMax);
await db.exec(`update public.workout_days set started_at = now() where id = '${later.day_id}'`);
const rb0 = await rollback(A, 'run-1');
must(rb0.rolled_back === 0 && rb0.skipped['week in progress since the run'] === applied.length, 'RIR-11 rollback leaves weeks that started since (and earlier ones) alone ' + JSON.stringify(rb0));
const cur1 = Object.fromEntries((await wesOf(MA)).map(w => [w.id, w.target_rir]));
must(applied.every(c => cur1[c.we_id] === c.to), 'nothing half-restored');
await db.exec(`update public.workout_days set started_at = null where id = '${later.day_id}'`);
const rb = await rollback(A, 'run-1');
must(rb.rolled_back === applied.length, 'RIR-11 rollback restores every untouched row ' + JSON.stringify(rb));
const cur2 = Object.fromEntries((await wesOf(MA)).map(w => [w.id, w.target_rir]));
for (const c of applied) must(cur2[c.we_id] === c.from, `rollback row week ${c.week}`);
must((await rollback(A, 'run-1')).rolled_back === 0, 'rollback twice changes nothing');
// ---- re-apply after rollback works ----
const r3 = await apply(A, 'run-1', applied);
must(r3.applied === applied.length, 'RIR-11 re-apply after rollback ' + JSON.stringify(r3));
// ---- a skipped exercise counts as "started" (rehearsal finding, 21 Dec): preview B, then the lifter opens a week-4 day
//      and skips one exercise without logging a set. Week 4 and every week before it must be left alone. ----
const planB = planMeso(await input(MB));
must(planB.changes.some(c => c.week === 4) && planB.changes.some(c => c.week > 4), 'B has changes in and after week 4');
// ---- a failure partway through one call changes nothing for that user (one transaction per user) ----
const bBefore = JSON.stringify(await wesOf(MB));
let threw = false; try { await apply(B, 'run-bad', [...planB.changes, { we_id: 'not-a-row-id', from: 1, to: 2 }]); } catch { threw = true; }
must(threw && JSON.stringify(await wesOf(MB)) === bBefore, 'a call that fails partway leaves every target as it was');
must((await db.query(`select count(*)::int c from public.rir_reconcile_log where run_key = 'run-bad'`)).rows[0].c === 0, 'and logs nothing');
const skipRow = planB.changes.find(c => c.week === 4);
await db.exec(`update public.workout_exercises set skipped_at = now() where id = '${skipRow.we_id}'`);
const rB = await apply(B, 'run-b', planB.changes.filter(c => c.we_id !== skipRow.we_id));
const inSkip = planB.changes.filter(c => c.week <= 4 && c.we_id !== skipRow.we_id).length;
must(rB.skipped['exercise skipped in this or a later week (week protected)'] === inSkip && !rB.skipped['week in progress'] && rB.applied === planB.changes.length - 1 - inSkip, 'a skipped exercise protects its whole week ' + JSON.stringify(rB));
const skipDay = (await db.query(`select d.started_at, d.completed_at, d.skipped_at from public.workout_days d join public.workout_exercises we on we.workout_day_id = d.id where we.id = $1`, [skipRow.we_id])).rows[0];
must(skipDay.started_at === null && skipDay.completed_at === null && skipDay.skipped_at === null, 'the day with the skipped exercise is still not started, completed or skipped');
must((await db.query(`select public.rir_reconcile_day_unstarted($1) u`, [skipRow.day_id])).rows[0].u === true, 'a skipped exercise does not make the day "started"');
must(!planMeso(await input(MB)).changes.some(c => c.week <= 4), 'a fresh plan also leaves week 4 and earlier alone');
// ---- migration rollback script: functions gone, log kept ----
await db.exec(readFileSync(new URL('../supabase/ops/rollback_20261230000000_rir_reconcile.sql', import.meta.url), 'utf8'));
must((await db.query(`select count(*)::int c from pg_proc where proname like 'rir_reconcile%'`)).rows[0].c === 0, 'rollback script drops the functions');
must((await db.query(`select count(*)::int c from public.rir_reconcile_log`)).rows[0].c > 0, 'rollback script keeps the log');
await db.exec(readFileSync(new URL('../supabase/migrations/20261230000000_rir_reconcile.sql', import.meta.url), 'utf8'));
must((await db.query(`select count(*)::int c from pg_proc where proname like 'rir_reconcile%'`)).rows[0].c === 4, 're-applying the migration restores them');
console.log(`RIR RECONCILE DATABASE CHECK PASSED (${n} checks: preview read-only, race, edits, isolation, history byte-identical, idempotent, rollback, migration rollback)`);
