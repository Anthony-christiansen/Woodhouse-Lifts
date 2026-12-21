// 1.31.1 (owner, 2026-12-21): user-facing server errors are plain language; technical detail stays in the developer
// log and under "Technical detail" in Settings → Sync problems. Pure checks + a source scan.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { plainError, techDetail } from '../errors.js';
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const quiet = console.error; console.error = () => {};
const RAW = /violat|constraint|relation |column |schema cache|jwt|row-level|duplicate key|null value|invalid input|pgrst|[a-z]+_[a-z_]+|\bsql\b|%|unexpected/i;
// raw PostgreSQL / PostgREST errors never reach the lifter
const raw = [
  { code: '23514', message: 'new row for relation "sets" violates check constraint "sets_reps_check"' },
  { code: '23505', message: 'duplicate key value violates unique constraint "sets_we_idx_key"' },
  { code: '23503', message: 'insert or update on table "sets" violates foreign key constraint "sets_workout_exercise_id_fkey"' },
  { code: '23502', message: 'null value in column "reps" of relation "sets" violates not-null constraint' },
  { code: '22P02', message: 'invalid input syntax for type uuid: "x"' },
  { code: '22003', message: 'numeric field overflow' },
  { code: '42501', message: 'new row violates row-level security policy for table "sets"' },
  { code: 'PGRST301', message: 'JWT expired' },
  { code: 'PGRST202', message: 'Could not find the function public.switch_active_day(p_from, p_to) in the schema cache' },
  { code: '42883', message: 'function public.x(uuid) does not exist' },
  { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' },
  { code: 'XX000', message: 'internal error' }, { message: 'TypeError: Failed to fetch' }, {}, null, 'boom',
];
for (const e of raw) for (const what of ['', 'Couldn’t save that set']) {
  const s = plainError(e, what);
  ok(s && s.length < 200 && !RAW.test(s.replace(what, '')), `plain for ${JSON.stringify(e)}: ${s}`);
  ok(!what || s.startsWith(what + ': '), 'prefixed');
  ok(what || /^[A-Z]/.test(s), 'starts with a capital');
}
ok(/no signal/i.test(plainError({ message: 'TypeError: Failed to fetch' })), 'network → no signal');
ok(/numbers/i.test(plainError(raw[0])), 'check → numbers');
ok(/sign-in expired/i.test(plainError(raw[7])), 'JWT → sign in again');
ok(/database update/i.test(plainError(raw[8])), 'missing function → database update');
ok(/another phone/i.test(plainError(raw[2])), 'foreign key → removed on another phone');
// sentences our own database functions raise on purpose pass through unchanged (every one in the migrations)
const own = [...readdirSync(new URL('../supabase/migrations/', import.meta.url))].flatMap(f =>
  [...readFileSync(new URL('../supabase/migrations/' + f, import.meta.url), 'utf8').matchAll(/raise exception '((?:[^']|'')*)'[^;]*errcode = '(\w+)'/g)].map(m => ({ message: m[1].replace(/''/g, "'"), code: m[2] })));
ok(own.length >= 20, 'found the app’s own messages: ' + own.length);
for (const e of own) {
  const s = plainError(e);
  if (/^[A-Z]/.test(e.message) && !RAW.test(e.message)) ok(s.startsWith(e.message), `own message kept: ${e.message}`);
  else ok(!RAW.test(s), `own technical message replaced: ${e.message} → ${s}`);
}
// the detail keeps everything for the developer log / Sync problems
ok(techDetail(raw[0]) === '23514 · new row for relation "sets" violates check constraint "sets_reps_check"', 'techDetail');
let logged = ''; console.error = (...a) => { logged = a.join(' '); }; plainError(raw[0]); console.error = quiet;
ok(logged.includes('sets_reps_check') && logged.includes('23514'), 'the full detail goes to the developer log');
// source scan: no toast shows a raw server message any more
const files = ['app.js', 'net.js', ...readdirSync(new URL('../screens/', import.meta.url)).map(f => 'screens/' + f)].filter(f => f.endsWith('.js'));
for (const f of files) {
  const src = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  const bad = src.split('\n').filter(l => /toast\(/.test(l) && /(error|err|\.e|res)\??\.message(?!\s*\))?/.test(l) && !/plainError|missing\.e\.message|\.test\((error|r\.error|e)\??\.message\)/.test(l));
  const shown = src.split('\n').filter(l => /innerHTML|\$\{esc\(/.test(l) && /\$\{esc\((e|err|error|r\.error)\??\.message\)\}/.test(l));
  ok(shown.length === 0, `${f}: raw error text on screen:\n${shown.join('\n')}`);
  ok(bad.length === 0, `${f}: raw error text in a toast:\n${bad.join('\n')}`);
}
console.log(`PLAIN ERRORS PASSED (${n} checks: raw database text never shown, own messages kept, detail logged, source scan)`);
