// "Download my data" (export.js, PRIV-01, part 1) — the collector against a fake client. Run: node test/export.test.mjs
// Pages through big tables, filters every read on the owner column, never returns a partial copy, refuses rows that aren't yours.
import assert from 'node:assert/strict';
import { collectExport, EXPORT_TABLES, exportFileName, totalRows } from '../export.js';

const ME = 'aaaaaaaa-0000-0000-0000-0000000000e1', OTHER = 'bbbbbbbb-0000-0000-0000-0000000000e2';
// a fake supabase client: each table holds rows for two accounts; records every query
function fakeSb(db, { failOn = null, leak = false } = {}) {
  const log = [];
  return { log, from(t) {
    const q = { t, eqs: [], order: null, range: null };
    const b = {
      select() { return b; }, eq(c, v) { q.eqs.push([c, v]); return b; },
      order(c, o) { q.order = [c, o?.ascending]; return b; }, range(a, z) { q.range = [a, z]; return b; },
      then(res, rej) { log.push(q);
        if (failOn === t) return Promise.resolve({ data: null, error: { message: 'TypeError: Failed to fetch' } }).then(res, rej);
        let rows = (db[t] || []).filter(r => leak || q.eqs.every(([c, v]) => r[c] === v));
        rows = rows.slice(q.range[0], q.range[1] + 1);
        return Promise.resolve({ data: rows, error: null }).then(res, rej); },
    };
    return b;
  } };
}
const own = Object.fromEntries(EXPORT_TABLES.map(([t, c]) => [t, c]));
const mk = (t, uid, n) => Array.from({ length: n }, (_, i) => ({ id: `${t}-${uid.slice(0, 2)}-${i}`, row_id: `${t}-${i}`, exercise_id: `x${i}`, [own[t]]: uid }));
const db = Object.fromEntries(EXPORT_TABLES.map(([t]) => [t, [...mk(t, ME, t === 'sets' ? 2501 : 2), ...mk(t, OTHER, 3)]]));
db.profiles = [{ id: ME, display_name: 'Test' }, { id: OTHER }];
db.exercises.push({ id: 'shared', owner_id: null, name: 'Library lift' });

const user = { id: ME, email: 'me@example.com', created_at: '2026-01-01T00:00:00Z' };
let sb = fakeSb(db);
const got = await collectExport(sb, user, { appVersion: '9.9.9', now: new Date('2026-12-20T12:00:00Z') });

// every table, every own row, nothing else
assert.deepEqual(Object.keys(got.tables), EXPORT_TABLES.map(([t]) => t), 'all tables, in order');
assert.equal(got.tables.sets.length, 2501, 'paged past 1000: all 2501 sets');
assert.equal(new Set(got.tables.sets.map(r => r.id)).size, 2501, 'no set repeated across pages');
assert.equal(got.tables.profiles.length, 1, 'only my profile');
assert.equal(got.tables.exercises.length, 2, 'only the exercises I added (not the shared library, not the other account\'s)');
for (const [t, c] of EXPORT_TABLES) assert.ok(got.tables[t].every(r => r[c] === ME), `${t}: only my rows`);
assert.equal(got.counts.sets, 2501); assert.equal(totalRows(got), 2501 + 2 * (EXPORT_TABLES.length - 1) - 1, 'total');
assert.equal(got.format, 'woodhouse-lifts-export'); assert.equal(got.format_version, 1); assert.equal(got.app_version, '9.9.9');
assert.equal(got.exported_at, '2026-12-20T12:00:00.000Z'); assert.deepEqual(got.account, user);
assert.equal(exportFileName(new Date('2026-12-20T12:00:00Z')), 'woodhouse-lifts-data-2026-12-20.json');

// every read filtered on the owner column, ordered by a unique key, paged in 1000s
for (const q of sb.log) {
  assert.deepEqual(q.eqs, [[own[q.t], ME]], `${q.t}: filtered on ${own[q.t]} = me`);
  assert.ok(q.order && q.order[1] === true, `${q.t}: stable order`);
  assert.equal(q.range[1] - q.range[0], 999, `${q.t}: pages of 1000`);
}
assert.equal(sb.log.filter(q => q.t === 'sets').length, 3, 'sets: 3 pages');

// a failed read: nothing returned (no partial file), and the error says which table
sb = fakeSb(db, { failOn: 'cardio_sessions' });
await assert.rejects(collectExport(sb, user), e => e.table === 'cardio_sessions' && /Failed to fetch/.test(e.cause.message), 'failure throws');

// a server that ignored the owner filter: refused, nothing returned
sb = fakeSb(db, { leak: true });
await assert.rejects(collectExport(sb, user), /isn't yours/, 'another account\'s row is refused');

// signed out: refused before any read
sb = fakeSb(db);
await assert.rejects(collectExport(sb, null), /Not signed in/); assert.equal(sb.log.length, 0);

console.log('export.test: PASSED');
