// v1.23.0 (audit PR C): pure cardio/athletic rules — units, catalog, intervals, totals, like-for-like comparison, swaps.
import assert from 'node:assert/strict';
const A = await import('../activity.js');

// units: mph / km/h ↔ m/s, miles / km, yards, min:sec
assert.equal(A.speedFrom(6, 'imperial'), 2.682, '6 mph = 2.682 m/s');
assert.equal(A.speedIn(2.682, 'imperial'), 6, 'and back');
assert.equal(A.speedIn(A.speedFrom(10, 'metric'), 'metric'), 10, 'km/h round-trip');
assert.equal(A.distFrom(1.6, 'imperial'), 2575, '1.6 mi = 2575 m');
assert.equal(A.distIn(2575, 'imperial'), 1.6);
assert.equal(A.distFrom(20, 'imperial', true), 18.3, '20 yd = 18.3 m');
assert.equal(A.distIn(18.3, 'imperial', true), 20);
assert.equal(A.speedFrom('', 'imperial'), null); assert.equal(A.speedFrom(-3, 'imperial'), null);
assert.equal(A.parseDuration('1:30'), 90); assert.equal(A.parseDuration('25:00'), 1500); assert.equal(A.parseDuration('1:02:03'), 3723);
assert.equal(A.parseDuration('90'), 90); assert.equal(A.parseDuration('abc'), null); assert.equal(A.parseDuration(''), null);
assert.equal(A.fmtDuration(90), '1:30'); assert.equal(A.fmtDuration(3723), '1:02:03');
assert.equal(A.pace(A.speedFrom(6, 'imperial'), 'imperial'), '10:00 /mi', '6 mph = 10:00 per mile');

// catalog: every group has something; treadmill and assault bike are featured; athletic work is its own category
for (const g of ['Treadmill', 'Cycling', 'Outdoor', 'Machines', 'Low impact', 'Conditioning', 'Jumps & landings', 'Sprints & agility'])
  assert.ok(A.CATALOG.some(a => a.group === g), `group ${g}`);
assert.deepEqual(A.CATALOG.filter(a => a.featured).map(a => a.key), ['treadmill', 'assault_bike']);
assert.deepEqual(A.search('bike').slice(0, 1).map(a => a.key), ['assault_bike'], 'featured first in a search');
assert.ok(A.search('row').some(a => a.key === 'rower'));
assert.ok(A.CATALOG.filter(a => a.category === 'athletic').every(a => a.impact === 'high' && a.gate && a.modes.includes('drill')), 'athletic = high impact, gated, drills');
assert.ok(A.BY_KEY.treadmill.fields.includes('incline_pct') && !A.BY_KEY.treadmill.fields.includes('rpm'), 'no irrelevant fields: treadmill has incline, not RPM');
assert.ok(A.BY_KEY.assault_bike.fields.includes('rpm') && A.BY_KEY.assault_bike.fields.includes('watts') && !A.BY_KEY.assault_bike.fields.includes('incline_pct'));
assert.ok(A.BY_KEY.rower.fields.includes('split_s'));
assert.ok(A.BY_KEY.pogo_jumps.fields.includes('contacts') && A.BY_KEY.box_jump.fields.includes('height_cm'));
assert.ok(new Set(A.CATALOG.map(a => a.key)).size === A.CATALOG.length, 'unique keys');
const c = A.customActivity({ name: 'Hill sprints at the park', fields: ['reps', 'time_s', 'bogus'] });
assert.deepEqual(c.fields, ['reps', 'time_s'], 'custom: only known fields');

// intervals: warm-up, rounds × (work, rest), no rest after the last round, cool-down, one interval overridden
const segs = A.expandIntervals({ warmup_s: 300, work: { duration_s: 60, speed_mps: 3.58 }, rest: { duration_s: 90, speed_mps: 1.34 }, rounds: 3, cooldown_s: 180, overrides: { 2: { speed_mps: 3.8 } } });
assert.deepEqual(segs.map(s => s.phase), ['warmup', 'work', 'rest', 'work', 'rest', 'work', 'cooldown']);
assert.deepEqual(segs.map(s => s.idx), [0, 1, 2, 3, 4, 5, 6]);
assert.equal(segs[5].planned.speed_mps, 3.8, 'round 3 has its own target'); assert.equal(segs[1].planned.speed_mps, 3.58);

// totals from done segments; treadmill distance from speed × time when not entered
const done = segs.map(s => ({ ...s, done: true, duration_s: s.planned.duration_s, speed_mps: s.planned.speed_mps ?? 1.34 }));
done[3].done = false;   // round 2 not done
const sum = A.summarize(done);
assert.equal(sum.rounds, 2, 'only done rounds count'); assert.equal(sum.work_s, 120);
assert.equal(sum.duration_s, 300 + 60 + 90 + 90 + 60 + 180);
assert.equal(sum.distance_m, Math.round((300 * 1.34 + 60 * 3.58 + 90 * 1.34 + 90 * 1.34 + 60 * 3.8 + 180 * 1.34) * 10) / 10);
assert.equal(sum.avg_speed_mps, 3.7, 'time-weighted work speed');
const bike = A.summarize([{ phase: 'work', done: true, duration_s: 600, rpm: 60, watts: 120 }, { phase: 'work', done: true, duration_s: 300, rpm: 70, watts: 150 }]);
assert.equal(bike.avg_rpm, 63.3); assert.equal(bike.avg_watts, 130);
const jumps = A.summarize([{ phase: 'work', done: true, reps: 10, contacts: 10, landing_quality: 2 }, { phase: 'work', done: true, reps: 10, contacts: 10, landing_quality: 1 }]);
assert.equal(jumps.contacts, 20); assert.equal(jumps.landing_avg, 1.5); assert.equal(jumps.duration_s, null, 'jumps add no cardio minutes');
assert.equal(A.internalLoad({ session_rpe: 5, duration_s: 1500 }), 125, 'internal load = RPE × minutes');

// comparison: like with like only; direction per measure; more effort for the same output is not progress
const T = (speed, rpe, rounds = 6, equip = 'Treadmill') => ({ session: { modality: 'treadmill', mode: 'intervals', equipment: equip, session_rpe: rpe },
  segments: A.expandIntervals({ work: { duration_s: 60 }, rest: { duration_s: 90 }, rounds }).map(s => ({ ...s, done: true, duration_s: s.planned.duration_s, speed_mps: s.phase === 'work' ? speed : 1.3, incline_pct: 1 })) });
const up = A.compare(T(3.7, 6), T(3.58, 6));
assert.ok(up.improved, 'faster work intervals at the same RPE = progress'); assert.equal(up.rows.find(r => r.measure === 'speed_mps').dir, 'better');
const harder = A.compare(T(3.58, 8), T(3.58, 6));
assert.ok(!harder.improved && harder.effortUp && harder.note, 'same speed, higher RPE: flagged, not progress');
assert.equal(A.compare(T(3.7, 6, 8), T(3.58, 6, 6)), null, 'different structure (8 vs 6 rounds): not compared');
assert.equal(A.compare(T(3.7, 6, 6, 'Hotel treadmill'), T(3.58, 6)), null, 'different equipment: not compared');
const sprint = (t) => ({ session: { modality: 'acceleration', mode: 'drill' }, segments: [1, 2, 3, 4].map(i => ({ idx: i, phase: 'work', done: true, reps: 1, distance_m: 18.3, time_s: t + i * 0.01 })) });
assert.equal(A.compare(sprint(3.1), sprint(3.2)).rows.find(r => r.measure === 'time_s').dir, 'better', 'sprint: lower time is better');

// swapping treadmill → assault bike keeps time and effort, never copies mph into RPM
const sw = A.translateTarget({ duration_s: 1500, speed_mps: 2.68, incline_pct: 2, session_rpe: 4, rounds: 1 }, 'assault_bike');
assert.deepEqual(Object.keys(sw).sort(), ['duration_s', 'from_speed', 'rounds', 'session_rpe']);
assert.ok(!('rpm' in sw) && !('speed_mps' in sw) && !('incline_pct' in sw));
console.log('ACTIVITY RULES PASSED (units, catalog, custom, intervals + overrides, totals, internal load, like-for-like comparison, treadmill↔bike swap)');
