// Rehearsal of the RIR reconciliation on a REAL PostgreSQL server, through the real owner-run runner
// (supabase/ops/rir_reconcile.mjs): preview -> race -> apply -> consistency -> idempotent -> rollback -> re-apply.
// Synthetic accounts only (40 per population, random plans at every stage), several random populations.
// It always starts its own throwaway cluster (like pg.concurrency.mjs) and deletes it afterwards: it never takes a URL.
// Usage: node test/rirreconcile.rehearsal.mjs   (PostgreSQL server binaries: initdb/pg_ctl; PG_BIN = their folder;
//        SEEDS=1,2,3 to choose the populations)
import { readdirSync, readFileSync, writeFileSync, existsSync, rmSync, mkdtempSync, chmodSync, symlinkSync, lstatSync, unlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
const repo = resolve(new URL('..', import.meta.url).pathname);
if (!process.argv.includes('--child')) {
  const binDir = process.env.PG_BIN || ['/usr/lib/postgresql/17/bin', '/usr/lib/postgresql/16/bin', '/usr/lib/postgresql/15/bin', '/usr/lib/postgresql/14/bin'].find(d => existsSync(join(d, 'initdb')));
  if (!binDir) { console.log('RIR REHEARSAL: SKIPPED (no PostgreSQL server binaries found; set PG_BIN)'); process.exit(process.env.REQUIRE_PG ? 1 : 0); }
  const asRoot = process.getuid?.() === 0;
  const run = (cmd, args) => asRoot ? execFileSync('su', ['postgres', '-s', '/bin/sh', '-c', [join(binDir, cmd), ...args].map(a => `'${a}'`).join(' ')], { stdio: 'pipe' })
    : execFileSync(join(binDir, cmd), args, { stdio: 'pipe' });
  const dir = mkdtempSync(join(tmpdir(), 'wl-rir-')); chmodSync(dir, 0o777);
  const data = join(dir, 'data'), port = String(55000 + Math.floor(Math.random() * 900));
  // the runner imports `pg` from the repo root: borrow test/node_modules for the run when there is none
  const link = join(repo, 'node_modules'), linked = !existsSync(link);
  if (linked) symlinkSync(join(repo, 'test', 'node_modules'), link);
  let fail = 0;
  try {
    run('initdb', ['-D', data, '-U', 'postgres', '--auth=trust', '-E', 'UTF8']);
    run('pg_ctl', ['-D', data, '-l', join(dir, 'pg.log'), '-o', `-p ${port} -k ${dir} -c listen_addresses=''`, '-w', 'start']);
    for (const seed of (process.env.SEEDS || '20261221,7,424242,5150,3').split(',')) {
      try { process.stdout.write(execFileSync('node', [new URL(import.meta.url).pathname, '--child'], { env: { ...process.env, SEED: seed, REH_URL: `postgresql://postgres@localhost:${port}/postgres?host=${dir}` }, encoding: 'utf8' })); }
      catch (e) { fail++; process.stdout.write(e.stdout || ''); process.stderr.write(e.stderr || String(e)); }
    }
  } finally {
    try { run('pg_ctl', ['-D', data, '-m', 'immediate', '-w', 'stop']); } catch {}
    rmSync(dir, { recursive: true, force: true });
    if (linked && lstatSync(link).isSymbolicLink()) unlinkSync(link);
  }
  if (fail) { console.error(`RIR REHEARSAL FAILED (${fail} population(s))`); process.exit(1); }
  console.log('RIR REHEARSAL PASSED (real PostgreSQL ' + binDir.match(/\d+/)?.[0] + ', every population)');
  process.exit(0);
}
const url = process.env.REH_URL;
if (!/^postgresql:\/\/postgres@localhost:\d+\/postgres\?host=\/.*wl-rir-/.test(url || '')) throw new Error('child mode runs only on the throwaway cluster');
const { default: pg } = await import('pg');
const L = await import(repo + '/logic.js');
const { SHIM } = await import(repo + '/test/dbkit.mjs');
const db = new pg.Client({ connectionString: url }); await db.connect();
const q = (s, p) => db.query(s, p).then(r => r.rows);
let n = 0; const must = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } n++; };
const log = (...a) => console.log(...a);

// ---- fresh schema: the shim, then every migration in order ----
await db.query('drop schema if exists public cascade; drop schema if exists auth cascade; drop schema if exists cron cascade; create schema public;');
await db.query(SHIM);
for (const f of readdirSync(repo + '/supabase/migrations').filter(f => f.endsWith('.sql')).sort())
  await db.query(readFileSync(`${repo}/supabase/migrations/${f}`, 'utf8').replace(/create extension if not exists pg_cron;?/gi, '-- shim'));
log('migrations applied:', readdirSync(repo + '/supabase/migrations').filter(f => f.endsWith('.sql')).length);

// ---- synthetic population (deterministic) ----
let seed = Number(process.env.SEED || 20261221); const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = a => a[Math.floor(rnd() * a.length)];
const uid = (p, i) => `${p}${String(i).padStart(8 - p.length, '0')}-0000-0000-0000-${String(i).padStart(12, '0')}`;
const EX = [['Chest', 'compound'], ['Chest', 'isolation'], ['Back', 'compound'], ['Quads', 'compound'], ['Hamstrings', 'isolation'], ['Side Delts', 'isolation']];
for (const [i, [m, k]] of EX.entries()) await q(`insert into public.exercises (id, owner_id, name, muscle_group, kind, load_type) values ($1, null, $2, $3, $4, 'weighted')`, [uid('e', i + 1), `Synthetic ${m} ${k}`, m, k]);
let cardio = true;
try { await q(`insert into public.exercises (id, owner_id, name, muscle_group, kind, load_type) values ($1, null, 'Synthetic bike', 'Cardio', 'isolation', 'cardio')`, [uid('e', 99)]); } catch { cardio = false; }
const USERS = 40, kinds = { mesos: 0, days: 0, rows: 0 };
let mi = 0, di = 0, wi = 0;
for (let u = 1; u <= USERS; u++) {
  const user = uid('a', u);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [user, `rehearsal-${u}@example.com`]);
  for (let k = 0; k < (rnd() < 0.3 ? 2 : 1); k++) {
    const weeks = 3 + Math.floor(rnd() * 6), dpw = 2 + Math.floor(rnd() * 3), goal = pick(['hypertrophy', 'hypertrophy', 'strength']);
    const mode = pick(['standard', 'main1', 'conservative']);
    const status = k === 0 ? pick(['active', 'active', 'active', 'planned', 'completed']) : 'completed';
    const special = rnd(); const variant = special < 0.06 ? 'hybrid_soccer' : null, source = special > 0.95 ? 'rp_import' : 'app';
    const meso = uid('c', ++mi);
    await q(`insert into public.mesocycles (id, user_id, name, weeks, days_per_week, status, goal, source, variant, light_week_undo) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [meso, user, `Rehearsal ${mi}`, weeks, dpw, status, goal, source, variant, special > 0.9 && special <= 0.95 ? '{"synthetic":true}' : null]);
    kinds.mesos++;
    const total = weeks * dpw, done = status === 'completed' ? total : status === 'planned' ? 0 : Math.floor(rnd() * (total - 1));
    const supAfter = rnd() < 0.08 ? Math.max(1, Math.ceil(done / dpw)) : null;   // shortened meso: later weeks superseded
    const edited = rnd() < 0.08;   // a hand-edited future target -> manual review
    let idx = 0;
    for (let w = 1; w <= weeks; w++) for (let d = 1; d <= dpw; d++) {
      idx++; const day = uid('d', ++di);
      const completed = idx <= done, started = !completed && idx === done + 1 && status === 'active' && rnd() < 0.35;
      const skipped = !completed && !started && idx === done + 2 && rnd() < 0.15;
      await q(`insert into public.workout_days (id, user_id, mesocycle_id, week, day_index, completed_at, started_at, skipped_at, superseded_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [day, user, meso, w, d, completed ? '2026-11-01T10:00:00Z' : null, completed || started ? '2026-11-01T09:00:00Z' : null,
         skipped ? '2026-11-02T09:00:00Z' : null, supAfter && w > supAfter + 1 ? '2026-11-20T09:00:00Z' : null]);
      kinds.days++;
      const exs = [0, 1, 2, 3, 4, 5].filter(() => rnd() < 0.6).slice(0, 4); if (!exs.length) exs.push(0);
      for (const [pos, e] of exs.entries()) {
        const [muscle, kind] = EX[e]; const we = uid('b', ++wi);
        let t = variant ? Math.floor(rnd() * 4) : L.effortRir(w, weeks, goal, kind, mode, muscle, L.rirForWeekV1).rir;
        // the pre-1.31.0 recovery hold kept last week's (higher) target for one week
        if (!variant && w > 1 && w < weeks && rnd() < 0.1) { const prev = L.effortRir(w - 1, weeks, goal, kind, mode, muscle, L.rirForWeekV1).rir; if (prev > t) t = prev; }
        if (edited && !completed && w === weeks - 1 && pos === 0) t = 4;
        await q(`insert into public.workout_exercises (id, user_id, workout_day_id, exercise_id, position, target_sets, target_rir, skipped_at) values ($1,$2,$3,$4,$5,3,$6,$7)`,
          [we, user, day, uid('e', e + 1), pos + 1, t, !completed && rnd() < 0.03 ? '2026-11-03T09:00:00Z' : null]);
        kinds.rows++;
        if (completed || (started && pos === 0)) await q(`insert into public.sets (user_id, workout_exercise_id, set_index, weight, reps, rir, completed_at) values ($1,$2,1,100,10,$3,'2026-11-01T09:30:00Z')`, [user, we, t]);
      }
      if (cardio && rnd() < 0.2) { const we = uid('b', ++wi); await q(`insert into public.workout_exercises (id, user_id, workout_day_id, exercise_id, position, target_sets, target_rir) values ($1,$2,$3,$4,9,1,null)`, [we, user, day, uid('e', 99)]); kinds.rows++; }
    }
  }
}
log('synthetic population:', USERS, 'users,', kinds.mesos, 'mesos,', kinds.days, 'days,', kinds.rows, 'exercise rows; cardio rows:', cardio);

// ---- helpers ----
const TABLES = ['mesocycles', 'workout_days', 'workout_exercises', 'sets', 'exercises'];
const hash = async (t, where = '') => createHash('sha256').update(JSON.stringify(await q(`select * from public.${t} t ${where} order by 1`))).digest('hex');
const snapAll = async () => Object.fromEntries(await Promise.all(TABLES.map(async t => [t, await hash(t)])));
const wes = async () => new Map((await q(`select * from public.workout_exercises`)).map(r => [r.id, r]));
const PRIV = (await import('node:os')).tmpdir() + '/rir-rehearsal-' + process.pid; rmSync(PRIV, { recursive: true, force: true }); execFileSync('mkdir', ['-p', PRIV]);
const runner = (...a) => execFileSync('node', [repo + '/supabase/ops/rir_reconcile.mjs', ...a], { env: { ...process.env, DATABASE_URL: url }, encoding: 'utf8' });
const lines = s => s.trim().split('\n').filter(l => l.startsWith('{"')).map(JSON.parse);

// ---- 1. preview is read-only and prints counts only ----
const s0 = await snapAll(), w0 = await wes();
const out1 = runner('--out', PRIV + '/p1.json');
const sum1 = JSON.parse(out1), p1 = JSON.parse(readFileSync(PRIV + '/p1.json', 'utf8'));
must(JSON.stringify(await snapAll()) === JSON.stringify(s0), 'preview wrote nothing');
must(!/[0-9a-f]{8}-0000-0000|example\.com|Rehearsal \d/.test(out1), 'printed summary holds no ids, emails or names');
must(sum1.changes > 0 && sum1.users_affected > 0, 'preview finds changes');
log('preview summary:', JSON.stringify({ mesos: sum1.mesos, by_decision: sum1.by_decision, changes: sum1.changes, by_shift: sum1.by_shift, users: sum1.users_affected }));
log('kept:', JSON.stringify(sum1.kept)); log('flags:', JSON.stringify(sum1.flags));
const planned = new Map(p1.plans.flatMap(p => p.changes.map(c => [c.we_id, { ...c, meso: p.meso_id }])));

// ---- 2. race: between preview and apply, one user starts a day in a planned week (offline sync lands), and another
//         edits a planned target by hand. Both must be left alone. ----
const users = Object.keys(p1.byUser); must(users.length >= 2, 'two users to race');
const raceC = p1.plans.find(p => p.changes.length && (w0.get(p.changes[0].we_id).user_id === users[0])).changes[0];
await q(`update public.workout_days set started_at = now() where id = $1`, [raceC.day_id]);
const raceWeek = new Set((await q(`select we.id from public.workout_exercises we join public.workout_days d on d.id = we.workout_day_id
  join public.workout_days d0 on d0.id = $1 where d.mesocycle_id = d0.mesocycle_id and d.week <= d0.week`, [raceC.day_id])).map(r => r.id));
const editC = p1.byUser[users[1]][0];
const editTo = [0, 1, 2, 3, 4].find(v => v !== editC.from && v !== editC.to);
await q(`update public.workout_exercises set target_rir = $2 where id = $1`, [editC.we_id, editTo]);
const sPre = await snapAll(), wPre = await wes();

// ---- 2b. the run stops partway (crash, lost connection): only the first half of the users got their call ----
const halfUsers = users.slice(0, Math.ceil(users.length / 2));
writeFileSync(PRIV + '/half.json', JSON.stringify({ ...p1, byUser: Object.fromEntries(halfUsers.map(u => [u, p1.byUser[u]])) }));
const apHalf = lines(runner('--apply', '--run', 'rehearsal-1', '--from', PRIV + '/half.json'));
const wH = await wes(), appliedHalf = apHalf.reduce((a, r) => a + (r.applied || 0), 0);
const changedH = [...wH.values()].filter(r => r.target_rir !== wPre.get(r.id).target_rir);
must(changedH.length === appliedHalf && changedH.every(r => halfUsers.includes(r.user_id)), 'stopped partway: only the users whose call ran changed');
// what every screen reads (the saved rows) is consistent in this in-between state: each week one target per kind
const midRows = await q(`select we.id, we.target_rir, e.kind, e.load_type, d.week, d.mesocycle_id from public.workout_exercises we
  join public.exercises e on e.id = we.exercise_id join public.workout_days d on d.id = we.workout_day_id where d.superseded_at is null`);
const midMesos = new Set(changedH.map(r => planned.get(r.id).meso)); let midWeeks = 0;
for (const m of midMesos) for (const w of new Set(changedH.filter(r => planned.get(r.id).meso === m).map(r => planned.get(r.id).week))) {
  for (const k of ['compound', 'isolation']) { const t = new Set(midRows.filter(r => r.mesocycle_id === m && r.week === w && r.kind === k && r.load_type !== 'cardio' && r.target_rir != null && r.id !== editC.we_id).map(r => r.target_rir));
    must(t.size <= 1, `stopped partway: meso week ${w} still has one ${k} target`); }
  midWeeks++; }
log('stopped partway:', halfUsers.length, 'of', users.length, 'users applied,', appliedHalf, 'rows; weeks checked', midWeeks);

// ---- 3. apply (resume the same run: users already done are skipped as "already applied") ----
const ap = lines(runner('--apply', '--run', 'rehearsal-1', '--from', PRIV + '/p1.json'));
const wA = await wes();
const changed = [...wA.values()].filter(r => r.target_rir !== wPre.get(r.id).target_rir);
const already = ap.reduce((a, r) => a + (r.skipped?.['already applied'] || 0), 0);
must(already === appliedHalf, `resume: the ${appliedHalf} rows done before the stop are "already applied" (${already})`);
const applied = appliedHalf + ap.reduce((a, r) => a + (r.applied || 0), 0);
log('apply results (per user, counts):', JSON.stringify(ap.slice(0, 3)), '…', ap.length, 'users');
must(changed.length === applied, `changed rows (${changed.length}) = reported (${applied})`);
must(changed.every(r => planned.has(r.id) && planned.get(r.id).to === r.target_rir), 'only planned rows, only to the planned value');
must(!changed.some(r => raceWeek.has(r.id)), 'nothing changed in the week that was started or any earlier week after the preview');
must(wA.get(editC.we_id).target_rir === editTo, 'hand edit after the preview kept');
for (const r of changed) { const a = { ...r, target_rir: 0, updated_at: 0 }, b = { ...wPre.get(r.id), target_rir: 0, updated_at: 0 }; must(JSON.stringify(a) === JSON.stringify(b), 'only target_rir changed'); }
for (const t of ['sets', 'mesocycles', 'exercises', 'workout_days']) must((await hash(t)) === sPre[t], `${t} untouched by apply`);
const touchedRows = await q(`select we.id from public.workout_exercises we join public.workout_days d on d.id = we.workout_day_id
  where d.completed_at is not null or d.started_at is not null or d.skipped_at is not null or d.superseded_at is not null
     or exists (select 1 from public.sets s where s.workout_exercise_id = we.id)`);
must(touchedRows.every(r => wA.get(r.id).target_rir === wPre.get(r.id).target_rir), 'every started/completed/skipped/superseded day byte-identical');
const skippedWhy = ap.flatMap(r => Object.keys(r.skipped || {})); log('apply skip reasons:', JSON.stringify([...new Set(skippedWhy)]));

// ---- 4. consistency: for every meso, the overview's week value equals every workout in that week ----
const rows = await q(`select we.id, we.target_rir, e.kind, e.load_type, e.muscle_group, d.week, d.mesocycle_id, m.weeks, m.goal, m.status, m.variant
  from public.workout_exercises we join public.exercises e on e.id = we.exercise_id join public.workout_days d on d.id = we.workout_day_id
  join public.mesocycles m on m.id = d.mesocycle_id where d.superseded_at is null`);
const byMeso = Map.groupBy ? Map.groupBy(rows, r => r.mesocycle_id) : rows.reduce((m, r) => m.set(r.mesocycle_id, [...(m.get(r.mesocycle_id) || []), r]), new Map());
const changedMesos = new Set(changed.map(r => planned.get(r.id).meso)); let mixed = 0, checkedWeeks = 0;
for (const [meso, rs] of byMeso) {
  if (!changedMesos.has(meso)) continue;
  for (let w = 1; w <= rs[0].weeks; w++) {
    const wk = rs.filter(r => r.week === w && r.load_type !== 'cardio' && r.target_rir != null && r.id !== editC.we_id);   // the deliberate concurrent edit is kept on purpose if (!wk.length) continue;
    const ov = L.weekRirFromTargets(rs.map(r => ({ ...r, kind: r.kind })), w, rs[0].weeks, rs[0].goal);
    const comp = wk.filter(r => r.kind === 'compound');
    const isNew = wk.some(r => changed.some(c => c.id === r.id)), anyOld = wk.some(r => !changed.some(c => c.id === r.id) && planned.has(r.id) && !raceWeek.has(r.id) && r.id !== editC.we_id);
    if (isNew && anyOld) mixed++;
    if (isNew) for (const k of ['compound', 'isolation']) { const t = new Set(wk.filter(r => r.kind === k).map(r => r.target_rir)); must(t.size <= 1, `meso week ${w}: one ${k} target (${[...t]})`); }
    if (isNew && comp.length) { must(new Set(comp.map(r => r.target_rir)).size === 1 && ov.rir === comp[0].target_rir, `meso week ${w}: overview ${ov.rir} = every main lift's target`); checkedWeeks++; }
  }
}
must(mixed === 0, 'no week is half old, half new');
log('consistency: weeks checked', checkedWeeks, '· half-old/half-new weeks', mixed);

// ---- 5. idempotent: a second apply of the same run changes nothing; a fresh preview finds only the kept race rows ----
const ap2 = lines(runner('--apply', '--run', 'rehearsal-1', '--from', PRIV + '/p1.json'));
must(ap2.reduce((a, r) => a + (r.applied || 0), 0) === 0 && JSON.stringify([...(await wes()).values()]) === JSON.stringify([...wA.values()]), 'second apply: 0 changes');
const sum2 = JSON.parse(runner('--out', PRIV + '/p2.json'));
log('re-preview after apply:', JSON.stringify({ changes: sum2.changes, by_decision: sum2.by_decision }));
must(sum2.changes <= raceWeek.size, 're-preview: nothing left except rows protected during the race');

// ---- 6. the app can't see or run any of it ----
for (const role of ['authenticated', 'anon']) {
  await db.query(`set role ${role}; select set_config('request.jwt.claim.sub', '${users[0]}', false)`);
  let deniedLog = false, deniedFn = false;
  try { await db.query('select * from public.rir_reconcile_log limit 1'); } catch { deniedLog = true; }
  try { await db.query(`select public.rir_reconcile_rollback('${users[0]}', 'rehearsal-1')`); } catch { deniedFn = true; }
  await db.query('reset role'); must(deniedLog && deniedFn, `${role}: no access to the log or the functions`);
}

// ---- 7. rollback restores exactly the pre-apply state (the user's own later edit stays) ----
const rb = lines(runner('--rollback', '--run', 'rehearsal-1', '--from', PRIV + '/p1.json'));
const restored = rb.reduce((a, r) => a + (r.rolled_back || 0), 0);
const sR = await snapAll();
for (const t of TABLES) must(sR[t] === sPre[t] || t === 'workout_exercises' && JSON.stringify([...(await wes()).values()].map(r => [r.id, r.target_rir])) === JSON.stringify([...wPre.values()].map(r => [r.id, r.target_rir])), `${t} back to the pre-apply state`);
log('rollback: rows restored', restored, 'of', applied);
must(restored === applied, 'rollback count = apply count');
const rb2 = lines(runner('--rollback', '--run', 'rehearsal-1', '--from', PRIV + '/p1.json'));
must(rb2.reduce((a, r) => a + (r.rolled_back || 0), 0) === 0, 'second rollback: 0');

// ---- 8. re-apply after rollback works; history still untouched ----
const ap3 = lines(runner('--apply', '--run', 'rehearsal-2', '--from', PRIV + '/p1.json'));
must(ap3.reduce((a, r) => a + (r.applied || 0), 0) === applied, 're-apply after rollback changes the same rows');
must((await hash('sets')) === s0.sets, 'sets byte-identical to before the whole rehearsal');
rmSync(PRIV, { recursive: true, force: true });
await db.end();
log(`population ${process.env.SEED}: ${n} checks passed`);
