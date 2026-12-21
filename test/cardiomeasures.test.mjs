// v1.26.0 (CAR-03): machine numbers for steady cardio — fields per machine, units, ranges, the saved session.
import * as CM from '../cardio-measures.js';
let n = 0, bad = 0;
const ok = (name, cond, extra = '') => { n++; if (!cond) { bad++; console.log('FAIL', name, extra); } else console.log('PASS', name); };

// fields per machine (owner decision 2026-12-20)
ok('treadmill: mph + incline', JSON.stringify(CM.machine('treadmill').main) === '["speed","incline"]');
ok('assault bike: average RPM first; watts, calories, level optional', JSON.stringify(CM.machine('assault_bike').main) === '["rpm"]'
  && JSON.stringify(CM.machine('assault_bike').more) === '["watts","calories","level"]');
ok('no bike measures speed (stationary-bike mph is never a measure)', CM.MACHINES.filter(m => /bike/.test(m.key)).every(m => ![...m.main, ...m.more].includes('speed')));
ok('unknown machine → Other (minutes only)', CM.machine('nope').key === 'other' && CM.machine('nope').main.length === 0);
ok('built-in exercise names map to their machine', CM.fixedMachineFor('Treadmill Run') === 'treadmill' && CM.fixedMachineFor('assault bike') === 'assault_bike' && CM.fixedMachineFor('Stationary Bike') === 'upright_bike');
ok('generic cardio asks (no fixed machine)', CM.fixedMachineFor('Zone 2 Cardio') === null && CM.fixedMachineFor('My cardio') === null);

// units: typed mph → stored m/s → shown mph again
const t = CM.parse('treadmill', { speed: '3.5', incline: '6' }, 'imperial');
ok('3.5 mph stored as metres per second', Math.abs(t.seg.speed_mps - 1.565) < 0.001, t.seg.speed_mps);
ok('incline stored as typed', t.seg.incline_pct === 6);
ok('round trip shows 3.5 mph again', CM.shown('treadmill', t.seg, 'imperial').speed === '3.5');
ok('metric: km/h', Math.abs(CM.parse('treadmill', { speed: '10' }, 'metric').seg.speed_mps - 2.778) < 0.001);
ok('summary reads naturally', CM.summary('treadmill', t.seg, 'imperial') === '3.5 mph · 6% incline', CM.summary('treadmill', t.seg, 'imperial'));
ok('bike summary', CM.summary('assault_bike', { rpm: 62, watts: 140 }, 'imperial') === '62 avg RPM · 140 avg watts');

// ranges match the database's checks; empty = optional
ok('empty fields are fine (all optional)', !CM.parse('assault_bike', { rpm: '', watts: '' }).error && CM.parse('assault_bike', {}).seg.rpm === null);
ok('40 mph refused', CM.parse('treadmill', { speed: '40' }).error === 'speed');
ok('incline 45% refused, -3% allowed', CM.parse('treadmill', { incline: '45' }).error === 'incline' && !CM.parse('treadmill', { incline: '-3' }).error);
ok('RPM 5 refused (10–250)', CM.parse('assault_bike', { rpm: '5' }).error === 'rpm');
ok('negative watts refused', CM.parse('assault_bike', { watts: '-1' }).error === 'watts');
ok('text refused', CM.parse('assault_bike', { rpm: 'abc' }).error === 'rpm');
ok('error message names the field', /average RPM/.test(CM.parse('assault_bike', { rpm: '5' }).message));

// the saved session
const base = { clientKey: 'k1', machineKey: 'treadmill', meso: { id: 'm1' }, day: { id: 'd1' }, slot: 'we:w5', name: 'Treadmill Run', units: 'imperial', today: '2026-12-20', now: '2026-12-20T10:00:00Z' };
ok('nothing typed and nothing saved before → no session', CM.sessionPayload({ ...base, bouts: [{ minutes: 20, done: true, seg: { speed_mps: null } }] }) === null);
const p = CM.sessionPayload({ ...base, bouts: [{ minutes: 20, done: true, seg: t.seg }, { minutes: 10, done: false, seg: {} }] });
ok('session is steady cardio for that slot', p.session.category === 'cardio' && p.session.mode === 'steady' && p.session.slot === 'we:w5' && p.session.modality === 'treadmill');
ok('done when a bout is done; duration = done bouts only', p.session.status === 'done' && p.session.duration_s === 1200 && p.session.completed_at === base.now);
ok('one segment per bout, in order, with its numbers', p.segments.length === 2 && p.segments[0].idx === 0 && p.segments[0].speed_mps === t.seg.speed_mps && p.segments[1].done === false);
ok('no RPE written to the session (RPE stays on the cardio rows)', p.session.session_rpe === undefined);
const cleared = CM.sessionPayload({ ...base, existed: true, bouts: [{ minutes: 20, done: false, seg: {} }] });
ok('clearing numbers of a saved session still saves (not left stale)', cleared && cleared.session.status === 'planned' && cleared.session.completed_at === null);

console.log(bad ? `CARDIO MEASURES TEST FAILED (${bad}/${n})` : `CARDIO MEASURES TEST PASSED (${n})`);
process.exit(bad ? 1 : 0);
