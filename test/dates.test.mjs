// v1.22.5 (audit 2026-12-15 WL-09): the date lines that tell same-name mesos apart.
process.env.TZ = 'America/Denver';   // west of UTC: the case where a date-only value could slip a day back
import assert from 'node:assert/strict';
const F = await import('../format.js');
const Y = new Date().getFullYear();

// date-only values are calendar days (no UTC shift); timestamps are the local day they happened on
assert.equal(F.fmtDay('2026-12-03'), 'Dec 3, 2026', 'a date-only start stays Dec 3 in Denver');
assert.equal(F.fmtDay('2026-12-13T03:30:00Z'), 'Dec 12, 2026', '8:30 pm Dec 12 in Denver is Dec 13 in UTC — shown as Dec 12');
assert.equal(F.fmtDay('2026-12-13T03:30:00Z', false), 'Dec 12');
assert.equal(F.fmtDay(null), null); assert.equal(F.fmtDay('not a date'), null);

// trained mesos: actual first and last workouts; no projected end date
const m = { id: 'a', name: 'AC VIII', status: 'paused', created_at: '2026-11-30T18:00:00Z', started_on: '2026-12-01', weeks: 5 };
assert.equal(F.mesoDates(m, { first: '2026-12-03T19:55:00Z', last: '2026-12-12T19:00:00Z' }), 'Started Dec 3, 2026 · Last trained Dec 12');
assert.ok(!/end|ends|finish/i.test(F.mesoDates(m, { first: '2026-12-03T19:55:00Z', last: '2026-12-12T19:00:00Z' })), 'no end date from the planned weeks');
assert.equal(F.mesoDates(m, { first: '2026-12-03T19:55:00Z', last: '2026-12-03T21:00:00Z' }), 'Started Dec 3, 2026', 'one training day: no repeated "Last trained"');
assert.equal(F.mesoDates(m, { first: '2025-12-29T19:00:00Z', last: '2026-01-05T19:00:00Z' }), 'Started Dec 29, 2025 · Last trained Jan 5, 2026', 'year shown when it changes');

// planned / not started: created date, honest "Not started", planned start only for a planned meso
assert.equal(F.mesoDates({ ...m, status: 'planned', started_on: '2026-12-20' }, {}), 'Created Nov 30, 2026 · Not started · Planned start Dec 20, 2026');
assert.equal(F.mesoDates({ ...m, status: 'active', started_on: null }, {}), 'Created Nov 30, 2026 · Not started');
assert.equal(F.mesoDates({ id: 'x', name: 'Old', status: 'completed' }, {}), 'No dates recorded', 'honest fallback with no dates at all');
assert.equal(F.mesoDates({ ...m, created_at: null }, { last: '2026-12-12T19:00:00Z' }), 'Started Dec 1, 2026 · Last trained Dec 12', 'imported without a first date: the planned start is used');

// two mesos with the SAME name and the SAME created_at (imports) still read differently and sort newest-trained first
const a = { id: 'a1', name: 'Fall 2026', status: 'completed', created_at: '2026-10-01T00:00:00Z' };
const b = { id: 'b1', name: 'Fall 2026', status: 'completed', created_at: '2026-10-01T00:00:00Z' };
const ranges = { a1: { first: '2026-09-01T18:00:00Z', last: '2026-10-02T18:00:00Z' }, b1: { first: '2026-10-20T18:00:00Z', last: '2026-11-25T18:00:00Z' } };
assert.notEqual(F.mesoDates(a, ranges.a1), F.mesoDates(b, ranges.b1), 'same name, different date lines');
assert.deepEqual([a, b].sort(F.mesoOrder(ranges)).map(x => x.id), ['b1', 'a1'], 'newest start first');
const c = { id: 'c1', name: 'Fall 2026', status: 'completed', created_at: '2026-10-01T00:00:00Z' };
assert.deepEqual([c, a].sort(F.mesoOrder({ ...ranges, c1: { first: ranges.a1.first, last: '2026-09-15T18:00:00Z' } })).map(x => x.id), ['a1', 'c1'], 'same start: latest training first');
assert.deepEqual([a, c].sort(F.mesoOrder({})).map(x => x.id), [c, a].sort(F.mesoOrder({})).map(x => x.id), 'total order: stable whatever the input order');
console.log(`MESO DATES TESTS PASSED (TZ ${process.env.TZ}; year ${Y})`);
