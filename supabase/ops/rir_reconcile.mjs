// RIR reconciliation runner (PR D). Owner-run only, never by the app, never by CI against production.
//   PREVIEW (default, read-only transaction):  DATABASE_URL=… node supabase/ops/rir_reconcile.mjs --out preview.json
//   APPLY (needs the owner's separate written approval of that exact preview):
//     DATABASE_URL=… node supabase/ops/rir_reconcile.mjs --apply --run <run-key> --from preview.json
//   ROLLBACK: DATABASE_URL=… node supabase/ops/rir_reconcile.mjs --rollback --run <run-key> --from preview.json
// The preview file holds row ids and is PRIVATE: keep it out of the repo, PRs, CI logs and Drive docs; share only the
// summary it prints (counts, no ids, names or dates). Needs `npm i pg` in a private working folder.
import { readFileSync, writeFileSync } from 'node:fs';
import { planMeso, POLICY } from './rir-reconcile-plan.mjs';

const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const has = k => process.argv.includes(k);
if (!process.env.DATABASE_URL) { console.error('DATABASE_URL is required'); process.exit(2); }
const { default: pg } = await import('pg');
const db = new pg.Client({ connectionString: process.env.DATABASE_URL }); await db.connect();
try {
  if (has('--apply') || has('--rollback')) {
    const run = arg('--run'), prev = JSON.parse(readFileSync(arg('--from'), 'utf8'));
    if (!run || prev.policy !== POLICY) throw new Error('--run and a preview file for this policy are required');
    for (const [user, changes] of Object.entries(prev.byUser)) {
      const q = has('--apply') ? ['select public.rir_reconcile_apply($1, $2, $3::jsonb) r', [user, run, JSON.stringify(changes)]]
        : ['select public.rir_reconcile_rollback($1, $2) r', [user, run]];
      const r = (await db.query(...q)).rows[0].r;
      console.log(JSON.stringify(r));   // counts only
    }
  } else {
    await db.query('begin transaction read only');
    const mesos = (await db.query(`select id, user_id, weeks, goal, status, source, variant, hybrid, light_week_undo from public.mesocycles`)).rows;
    const plans = [], byUser = {};
    for (const m of mesos) {
      const days = (await db.query(`select d.id, d.week, d.day_index, d.completed_at, d.started_at, d.skipped_at, d.superseded_at,
          exists (select 1 from public.workout_exercises we join public.sets s on s.workout_exercise_id = we.id where we.workout_day_id = d.id) has_sets,
          exists (select 1 from public.workout_exercises we where we.workout_day_id = d.id and we.skipped_at is not null) has_skips
        from public.workout_days d where d.mesocycle_id = $1`, [m.id])).rows;
      const wes = (await db.query(`select we.id, we.workout_day_id, we.target_rir, we.skipped_at, e.kind, e.muscle_group, e.load_type
        from public.workout_exercises we join public.exercises e on e.id = we.exercise_id join public.workout_days d on d.id = we.workout_day_id
        where d.mesocycle_id = $1`, [m.id])).rows;
      const p = planMeso({ meso: m, days, wes }); plans.push(p);
      if (p.changes.length) (byUser[m.user_id] = byUser[m.user_id] || []).push(...p.changes.map(({ we_id, from, to }) => ({ we_id, from, to })));
    }
    await db.query('rollback');
    const sum = { policy: POLICY, mesos: plans.length, by_decision: {}, changes: 0, by_shift: {}, kept: {}, flags: {} };
    for (const p of plans) { sum.by_decision[p.decision] = (sum.by_decision[p.decision] || 0) + 1; sum.changes += p.changes.length;
      for (const c of p.changes) sum.by_shift[`${c.from}→${c.to}`] = (sum.by_shift[`${c.from}→${c.to}`] || 0) + 1;
      for (const [k, v] of Object.entries(p.kept)) sum.kept[k] = (sum.kept[k] || 0) + v;
      for (const f of p.flags) sum.flags[f.replace(/week \d+/, 'week n')] = (sum.flags[f.replace(/week \d+/, 'week n')] || 0) + 1; }
    sum.users_affected = Object.keys(byUser).length;
    const out = arg('--out'); if (out) writeFileSync(out, JSON.stringify({ policy: POLICY, summary: sum, plans, byUser }, null, 1));
    console.log(JSON.stringify(sum, null, 1));
  }
} finally { await db.end(); }
