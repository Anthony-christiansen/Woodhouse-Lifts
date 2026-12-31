// Applied to production 2026-12-31 (audit 2026-12-30, PRG-11): real-PostgreSQL tests of 20261231000000_progression_hardening.sql.
// A throwaway PostgreSQL cluster, every migration applied, synthetic accounts only. apply_feedback_adjustment:
//   H1  refuses target_rir in a change (feedback never changes the prescribed RIR) — nothing is changed
//   H2  refuses a set change of more than ±2 on a lift, or more than +2 added in one adjustment — nothing is changed
//   H3  refuses light-week sets above the last hard week's sets for that lift (min 1) — the whole call rolls back
//   and still accepts everything the app sends: +1 or +2 on one lift, −1 on several, a flag, the light-week sets for
//   every hard-week count 0–15 (logic.js deloadSets);
//   retry returns false and changes nothing; another account can't use it; two connections at once apply it once;
//   the rollback file restores the old function (target_rir accepted again) and the migration re-applies cleanly.
// Usage: node test/pg.hardening.mjs   (needs PostgreSQL server binaries; set PG_BIN). In CI REQUIRE_PG=1.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { SHIM } from './dbkit.mjs';

const binDir = process.env.PG_BIN || ['/usr/lib/postgresql/17/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin', '/usr/lib/postgresql/14/bin'].find(d => existsSync(join(d, 'initdb')));
if (!binDir) { console.log('PG HARDENING: SKIPPED (no PostgreSQL server binaries found; set PG_BIN)'); process.exit(process.env.REQUIRE_PG ? 1 : 0); }
const asRoot = process.getuid?.() === 0;
const run = (cmd, args) => asRoot ? execFileSync('su', ['postgres', '-s', '/bin/sh', '-c', [join(binDir, cmd), ...args].map(a => `'${a}'`).join(' ')], { stdio: 'pipe' })
  : execFileSync(join(binDir, cmd), args, { stdio: 'pipe' });
const dir = mkdtempSync(join(tmpdir(), 'wl-pghd-')); chmodSync(dir, 0o777);
const data = join(dir, 'data'), port = String(55000 + Math.floor(Math.random() * 900));
run('initdb', ['-D', data, '-U', 'postgres', '--auth=trust', '-E', 'UTF8']);
run('pg_ctl', ['-D', data, '-l', join(dir, 'pg.log'), '-o', `-p ${port} -k ${dir} -c listen_addresses=''`, '-w', 'start']);
const cfg = { host: dir, port: Number(port), user: 'postgres', database: 'postgres' };
const A = 'aaaaaaaa-0000-0000-0000-0000000000a1', Bu = 'bbbbbbbb-0000-0000-0000-0000000000b2';
const MIG = new URL('../supabase/migrations/20261231000000_progression_hardening.sql', import.meta.url);
const RB = new URL('../supabase/ops/rollback_20261231000000_progression_hardening.sql', import.meta.url);
let fail = null, checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const refuses = async (p, re, m) => { await assert.rejects(p, re, m); checks++; };
try {
  const admin = new pg.Client(cfg); await admin.connect();
  await admin.query(SHIM);
  const mig = new URL('../supabase/migrations/', import.meta.url);
  for (const f of readdirSync(mig).filter(f => f.endsWith('.sql')).sort())
    await admin.query(readFileSync(new URL(f, mig), 'utf8').replace(/create extension if not exists pg_cron;?/gi, '-- pg_cron: shimmed'));
  await admin.query(`insert into auth.users (id, email) values ('${A}', 'a@example.com'), ('${Bu}', 'b@example.com')`);
  const [PRESS, FLY, ROW] = (await admin.query(`insert into public.exercises (owner_id, name, muscle_group, load_type, kind) values
    (null, 'Test Press', 'Chest', 'weighted', 'compound'), (null, 'Test Fly', 'Chest', 'weighted', 'isolation'), (null, 'Test Row', 'Back', 'weighted', 'compound') returning id`)).rows.map(r => r.id);
  const conn = async (uid = A) => { const c = new pg.Client(cfg); await c.connect();
    await c.query(`set statement_timeout = '20s'; set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false)`); return c; };
  const c1 = await conn(), c2 = await conn(), cb = await conn(Bu);
  // a 6-week, 1-day program: Press + Fly (Chest) and Row (Back), 3 sets each
  const plan = { client_key: crypto.randomUUID(), name: 'Hardening test', weeks: 6, days_per_week: 1, focus: 'whole', priorities: {}, started_on: '2026-11-20',
    days: [1, 2, 3, 4, 5, 6].map(w => ({ week: w, day_index: 1, label: 'D1', exercises: [PRESS, FLY, ROW].map(e => ({ exercise_id: e, target_sets: 3, target_rir: 2 })) })) };
  const meso = (await c1.query('select public.create_mesocycle($1) id', [plan])).rows[0].id;
  const day = async w => (await c1.query('select id from public.workout_days where mesocycle_id = $1 and week = $2', [meso, w])).rows[0].id;
  const rows = async w => Object.fromEntries((await c1.query(`select w.id, w.exercise_id, w.target_sets, w.target_rir, w.flag from public.workout_exercises w
    where w.workout_day_id = $1`, [await day(w)])).rows.map(r => [r.exercise_id === PRESS ? 'press' : r.exercise_id === FLY ? 'fly' : 'row', r]));
  const fbFor = async w => { const d = await day(w); await c1.query('update public.workout_days set completed_at = now() where id = $1', [d]);
    return (await c1.query(`insert into public.muscle_feedback (workout_day_id, muscle_group, pump, workload, joint_pain, performance) values ($1, 'Chest', 2, 1, 0, 0) returning id`, [d])).rows[0].id; };
  const adjust = (c, fb, changes, deload = []) => c.query('select public.apply_feedback_adjustment($1, 1, $2, $3) r', [fb, JSON.stringify(changes), JSON.stringify(deload)]).then(r => r.rows[0].r);
  const snapshot = async () => JSON.stringify((await admin.query(`select id, target_sets, target_rir, flag from public.workout_exercises order by id`)).rows)
    + JSON.stringify((await admin.query(`select id, adjusted, soreness from public.muscle_feedback order by id`)).rows);

  // ---- week 1 → week 2: refusals change nothing; then +2 on one lift (Emphasize) is accepted
  const fb1 = await fbFor(1); let w2 = await rows(2); let before = await snapshot();
  await refuses(adjust(c1, fb1, [{ id: w2.press.id, target_sets: 3, target_rir: 1 }]), /Unexpected field target_rir/, 'H1: target_rir refused');
  await refuses(adjust(c1, fb1, [{ id: w2.press.id, target_rir: 0, flag: '' }]), /Unexpected field target_rir/, 'H1: target_rir alone refused');
  await refuses(adjust(c1, fb1, [{ id: w2.press.id, target_sets: 6 }]), /Set change too large/, 'H2: +3 on one lift refused');
  await refuses(adjust(c1, fb1, [{ id: w2.press.id, target_sets: 0 }]), /Set change too large/, 'H2: −3 on one lift refused');
  await refuses(adjust(c1, fb1, [{ id: w2.press.id, target_sets: 5 }, { id: w2.fly.id, target_sets: 4 }]), /Set change too large/, 'H2: +3 in all refused');
  eq(await snapshot(), before, 'every refusal left everything exactly as it was (sets, RIR, flags, the feedback not marked adjusted)');
  eq(await adjust(c1, fb1, [{ id: w2.press.id, target_sets: 5, flag: '' }, { id: w2.fly.id, flag: '' }]), true, 'the app\'s +2 on one lift (Emphasize) is accepted');
  w2 = await rows(2); eq([w2.press.target_sets, w2.fly.target_sets, w2.press.target_rir, w2.fly.target_rir], [5, 3, 2, 2], '+2 applied, RIR untouched');
  before = await snapshot();
  eq(await adjust(c1, fb1, [{ id: w2.press.id, target_sets: 7 }]), false, 'retry: returns false');
  eq(await snapshot(), before, '…and changes nothing');

  // ---- week 2 → week 3: +1 on two lifts (+2 in all) accepted; another account can't use the feedback
  const fb2 = await fbFor(2); const w3 = await rows(3);
  await refuses(adjust(cb, fb2, [{ id: w3.press.id, target_sets: 4 }]), /Feedback not found/, 'another account: refused');
  eq(await adjust(c1, fb2, [{ id: w3.press.id, target_sets: 4, flag: 'consider swapping this exercise' }, { id: w3.fly.id, target_sets: 4, flag: '' }]), true, '+1 on two lifts and a flag');
  const w3b = await rows(3); eq([w3b.press.target_sets, w3b.fly.target_sets, w3b.press.flag], [4, 4, 'consider swapping this exercise'], 'applied');

  // ---- week 3 → week 4: cuts of 1 on several lifts accepted (the app's −1 per rule, spread from the end)
  const fb3 = await fbFor(3); const w4 = await rows(4);
  eq(await adjust(c1, fb3, [{ id: w4.press.id, target_sets: 2, flag: '' }, { id: w4.fly.id, target_sets: 2, flag: '' }]), true, '−1 on two lifts');

  // ---- week 4 → week 5 (the last hard week): with the light-week sets, and two connections at once apply it once
  const fb4 = await fbFor(4); const w5 = await rows(5); const dl = await day(6);
  const deload = [{ workout_day_id: dl, exercise_id: PRESS, target_sets: 3 }, { workout_day_id: dl, exercise_id: FLY, target_sets: 2 }];
  await c1.query('begin'); await c2.query('begin');
  const p1 = adjust(c1, fb4, [{ id: w5.press.id, target_sets: 4, flag: '' }], deload), p2 = adjust(c2, fb4, [{ id: w5.press.id, target_sets: 4, flag: '' }], deload);
  const r1 = await p1; await c1.query('commit'); const r2 = await p2; await c2.query('commit');
  eq([r1, r2].sort(), [false, true], 'two connections at once: applied once, the other returns false');
  eq((await rows(5)).press.target_sets, 4, 'sets changed once (+1, not +2)');

  // ---- H3: the light-week path. For every hard-week set count the app can have (0–15), the light-week sets the app
  // sends (logic.js deloadSets) are accepted, with and without a set change in the same call; more is refused, the
  // whole call rolls back (next week's change too), and a lift that isn't on the hard day is refused.
  const L = await import(process.env.LOGIC ? 'file://' + process.env.LOGIC : '../logic.js');   // LOGIC=…: another branch's engine
  const lightMeso = async () => { const m = (await c1.query('select public.create_mesocycle($1) id', [{ ...plan, client_key: crypto.randomUUID(), weeks: 5,
      days: [1, 2, 3, 4, 5].map(w => ({ week: w, day_index: 1, label: 'D1', exercises: [PRESS, FLY].map(e => ({ exercise_id: e, target_sets: 3, target_rir: 2 })) })) }])).rows[0].id;
    const d = async w => (await c1.query('select id from public.workout_days where mesocycle_id = $1 and week = $2', [m, w])).rows[0].id;
    const d3 = await d(3), d4 = await d(4), d5 = await d(5);
    await c1.query('update public.workout_days set completed_at = now() where id = $1', [d3]);
    const fb = (await c1.query(`insert into public.muscle_feedback (workout_day_id, muscle_group, pump, workload, joint_pain, performance) values ($1, 'Chest', 2, 1, 0, 0) returning id`, [d3])).rows[0].id;
    const we = async (day, e) => (await c1.query('select id, target_sets from public.workout_exercises where workout_day_id = $1 and exercise_id = $2', [day, e])).rows[0];
    return { m, d4, d5, fb, we }; };
  let lightOk = 0;
  for (let x = 0; x <= 15; x++) {
    const t = await lightMeso(); const hard = await t.we(t.d4, PRESS), fly = await t.we(t.d4, FLY);
    await admin.query('update public.workout_exercises set target_sets = $1 where id = $2', [x, hard.id]);   // the hard week as the plan has it
    // the app's call: no set change on Press this time (+1 on Fly), light week from what the hard week will be
    const changes = [{ id: hard.id, flag: '' }, { id: fly.id, target_sets: 4, flag: '' }];
    const deload = [{ workout_day_id: t.d5, exercise_id: PRESS, target_sets: L.deloadSets(x) }, { workout_day_id: t.d5, exercise_id: FLY, target_sets: L.deloadSets(4) }];
    eq(await adjust(c1, t.fb, changes, deload), true, `hard week ${x} sets: the app's light week (${L.deloadSets(x)}) is accepted`);
    eq([(await t.we(t.d5, PRESS)).target_sets, (await t.we(t.d5, FLY)).target_sets], [L.deloadSets(x), L.deloadSets(4)], `light week written (${x})`);
    lightOk++;
  }
  { // +2 on the last hard week and its light week in one call (Emphasize), as the app sends it
    const t = await lightMeso(); const hard = await t.we(t.d4, PRESS);
    eq(await adjust(c1, t.fb, [{ id: hard.id, target_sets: 5, flag: '' }], [{ workout_day_id: t.d5, exercise_id: PRESS, target_sets: L.deloadSets(5) }]), true, '+2 with its light week');
    eq((await t.we(t.d5, PRESS)).target_sets, L.deloadSets(5), 'light week follows the new hard week');
  }
  { // refusals: more light-week sets than the hard week; a lift not on the hard day; nothing at all is changed
    const t = await lightMeso(); const hard = await t.we(t.d4, PRESS);
    const before = await snapshot();
    await refuses(adjust(c1, t.fb, [{ id: hard.id, target_sets: 4, flag: '' }], [{ workout_day_id: t.d5, exercise_id: PRESS, target_sets: 5 }]), /Set change too large/, 'H3: light week above the hard week refused');
    await refuses(adjust(c1, t.fb, [{ id: hard.id, flag: '' }], [{ workout_day_id: t.d5, exercise_id: ROW, target_sets: 1 }]), /not part of this adjustment/, 'a lift that is not this muscle\'s refused');
    eq(await snapshot(), before, 'each refusal rolled back the whole call: next week\'s +1 and the light week are both unchanged');
    // (the old function accepted 15 here — shown after the rollback below)
    t.refuseCase = { hard, d5: t.d5, fb: t.fb };
    var H3 = t;
  }
  ok(lightOk === 16, 'every hard-week count 0–15 checked');
  // the property behind it: the app's light-week rule never exceeds max(1, the hard week's sets)
  for (let x = 0; x <= 15; x++) ok(L.deloadSets(x) <= Math.max(1, x), `deloadSets(${x}) within the bound`);

  // ---- what the app sends is never refused: 200 random states, each payload built exactly as screens/workout.js
  // builds it (setAdjustment → goalSetDelta → distributeDelta, light week from deloadSets), on mid-block weeks and on
  // the last hard week (with its light week). Every call must be accepted and write exactly what was sent.
  let seed = 7; const rnd = n => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) % n; };   // mulberry32
  const pick = a => a[rnd(a.length)];
  const lifts3 = [PRESS, FLY];
  let accepted = 0, grew2 = 0, grewSome = 0, cutSome = 0, lightSome = 0;
  for (let i = 0; i < 200; i++) {
    const weeks = pick([4, 5, 6]), srcWeek = pick([...Array(weeks - 2).keys()].map(k => k + 1));   // target = src + 1 ≤ weeks − 1
    const nLifts = 1 + rnd(2), sets = lifts3.slice(0, nLifts).map(() => 1 + rnd(8));
    const m = (await c1.query('select public.create_mesocycle($1) id', [{ ...plan, client_key: crypto.randomUUID(), weeks,
      days: [...Array(weeks).keys()].map(k => ({ week: k + 1, day_index: 1, label: 'D1', exercises: lifts3.slice(0, nLifts).map((e, j) => ({ exercise_id: e, target_sets: sets[j], target_rir: 2 })) })) }])).rows[0].id;
    const dayOf = async w => (await c1.query('select id from public.workout_days where mesocycle_id = $1 and week = $2', [m, w])).rows[0].id;
    const src = await dayOf(srcWeek), tgt = await dayOf(srcWeek + 1);
    await c1.query('update public.workout_days set completed_at = now() where id = $1', [src]);
    const fb = (await c1.query(`insert into public.muscle_feedback (workout_day_id, muscle_group, pump, workload, joint_pain, performance) values ($1, 'Chest', 2, 1, 0, 0) returning id`, [src])).rows[0].id;
    const sess = (await c1.query('select id, exercise_id, target_sets, position from public.workout_exercises where workout_day_id = $1 order by position', [tgt])).rows;
    // half the cases are "ready for more" (good recovery, no joint pain, a repeated plateau) so additions, including
    // Emphasize's +2, are well covered; the rest are any ratings at all
    const st = i % 10 === 1 ? { R: 0, L: 0, J: 0, P: 1, F: 0, priority: 'emphasize', stalls: 3, justAdded: false } : i % 2 ? { R: rnd(2), L: rnd(2), J: 0, P: pick([0, 1, 2]), F: 0, priority: pick(['emphasize', 'grow']), stalls: 2 + rnd(3), justAdded: false }
      : { R: rnd(4), L: rnd(4), J: pick([0, 0, 0, 1, 2, 3, null]), P: pick([0, 1, 2, 3, null]), F: pick([-1, 0, 0, 1, null]),
          priority: pick(['emphasize', 'grow', 'maintain']), stalls: rnd(5), justAdded: rnd(4) === 0 };
    const adj = L.setAdjustment(st), gd = L.goalSetDelta(pick(['hypertrophy', 'strength', 'hybrid']), adj.delta);
    const tot = sess.reduce((a, w) => a + w.target_sets, 0);
    const changes = L.distributeDelta(sess, gd.delta, { sessionTotal: tot, weeklyTotal: tot, prevWeeklyTotal: tot });
    const pChanges = sess.map(w => { const c = changes.find(x => x.id === w.id), patch = { id: w.id, flag: adj.flag || '' }; if (c) patch.target_sets = c.target_sets; return patch; });
    let pDeload = [];
    if (srcWeek + 1 === weeks - 1 && weeks >= 3) { const dl = await dayOf(weeks); pDeload = sess.map(w => ({ workout_day_id: dl, exercise_id: w.exercise_id, target_sets: L.deloadSets(changes.find(c => c.id === w.id)?.target_sets ?? w.target_sets) })); }
    const r = await adjust(c1, fb, pChanges, pDeload);
    ok(r === true, `random case ${i}: the app's payload was accepted (${JSON.stringify({ st, gd: gd.delta, pChanges, pDeload })})`);
    const after = (await c1.query('select id, target_sets, flag from public.workout_exercises where workout_day_id = $1', [tgt])).rows;
    for (const c of pChanges) { const row = after.find(x => x.id === c.id); if (c.target_sets != null) ok(row.target_sets === c.target_sets, `case ${i}: sets written`); }
    accepted++; if (changes.some(c => c.target_sets > sess.find(w => w.id === c.id).target_sets)) grewSome++; if (changes.some(c => c.target_sets < sess.find(w => w.id === c.id).target_sets)) cutSome++; if (pDeload.length) lightSome++; if (changes.some(c => c.target_sets - sess.find(w => w.id === c.id).target_sets === 2)) grew2++;
  }
  ok(accepted === 200 && grewSome > 30 && cutSome > 10 && lightSome > 10 && grew2 > 3, `coverage: ${accepted} accepted, ${grewSome} with sets added, ${cutSome} with a cut, ${lightSome} with a light week`);
  console.log(`  app payloads: ${accepted}/200 accepted (${grewSome} adds, ${grew2} of +2, ${cutSome} cuts, ${lightSome} with a light week)`);

  // ---- rollback restores the old function; the migration re-applies cleanly
  await admin.query(readFileSync(RB, 'utf8'));
  const fb5 = await fbFor(5);   // week 5 → 6 would be the light week; use a fresh meso for the RIR check instead
  const m2 = (await c1.query('select public.create_mesocycle($1) id', [{ ...plan, client_key: crypto.randomUUID() }])).rows[0].id;
  const d1 = (await c1.query('select id from public.workout_days where mesocycle_id = $1 and week = 1', [m2])).rows[0].id;
  await c1.query('update public.workout_days set completed_at = now() where id = $1', [d1]);
  const fbR = (await c1.query(`insert into public.muscle_feedback (workout_day_id, muscle_group, pump, workload, joint_pain, performance) values ($1, 'Chest', 2, 1, 0, 0) returning id`, [d1])).rows[0].id;
  const pR = (await c1.query(`select w.id from public.workout_exercises w join public.workout_days d on d.id = w.workout_day_id where d.mesocycle_id = $1 and d.week = 2 and w.exercise_id = $2`, [m2, PRESS])).rows[0].id;
  await admin.query(readFileSync(MIG, 'utf8'));
  await refuses(adjust(c1, fbR, [{ id: pR, target_sets: 3, target_rir: 1 }]), /Unexpected field target_rir/, 're-applied: H1 active again');
  await admin.query(readFileSync(RB, 'utf8'));
  eq(await adjust(c1, fbR, [{ id: pR, target_sets: 3, target_rir: 2 }]), true, 'after rollback the old function accepts target_rir (as before the migration)');
  eq(await adjust(c1, H3.refuseCase.fb, [{ id: H3.refuseCase.hard.id, flag: '' }], [{ workout_day_id: H3.refuseCase.d5, exercise_id: PRESS, target_sets: 15 }]), true, 'after rollback the old function accepts any light week 0–15 (as before)');
  await admin.query(readFileSync(MIG, 'utf8'));
  ok(fb5, 'week-5 feedback row exists');
  for (const c of [c1, c2, cb, admin]) await c.end();
  console.log(`PG HARDENING: ${checks} checks passed (H1 target_rir refused, H2 ±2 / +2 bound, H3 light week ≤ hard week, every app change accepted, retry, isolation, concurrency, rollback + re-apply)`);
} catch (e) { fail = e; }
finally {
  try { run('pg_ctl', ['-D', data, '-m', 'immediate', '-w', 'stop']); } catch {}
  rmSync(dir, { recursive: true, force: true });
}
if (fail) { console.error('PG HARDENING: FAILED'); console.error(fail); process.exit(1); }
