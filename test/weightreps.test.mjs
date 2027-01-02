// Weight/reps audit (owner, 2026-12-31): manual weight changes and the reps shown afterwards.
//  1. The automatic ~5 % cap (safeMax) limits what the app suggests; a weight you choose past it is not a warning.
//     Notes only for a likely typo (≥ 1.5× / ≤ 0.5×) or a big jump (≥ +25 % and ≥ 2 weight steps).
//  2. The equivalent-effort estimate (repsAtLoad) is shown and one-tap logged only inside the exercise's rep range;
//     outside it the reps box shows the range, no number is suggested, and ✓ asks for the reps you did.
//  3. The automatic suggestion path is unchanged and never prescribes reps below the range.
// Fails on main before this change (manualWeightNote / manualRepsTarget don't exist).
import assert from 'node:assert/strict';
import * as L from '../logic.js';

let checks = 0; const ok = (c, m) => { assert.ok(c, m); checks++; };
const EX = {
  'dumbbell curl 8–15':   { load_type: 'weighted', equipment: 'Dumbbell', rep_min: 8,  rep_max: 15, kind: 'isolation' },
  'machine row 10–20':    { load_type: 'weighted', equipment: 'Machine',  rep_min: 10, rep_max: 20, kind: 'compound' },
  'cable fly 12–20':      { load_type: 'weighted', equipment: 'Cable',    rep_min: 12, rep_max: 20, kind: 'isolation' },
  'barbell bench 5–10':   { load_type: 'weighted', equipment: 'Barbell',  rep_min: 5,  rep_max: 10, kind: 'compound' },
  'leg press 8–15':       { load_type: 'weighted', equipment: 'Machine',  rep_min: 8,  rep_max: 15, kind: 'compound' },
};
// The owner's six cases: previous set at 2 RIR → manually entered weight.
const SIX = [[20, 10, 25], [50, 10, 55], [100, 10, 105], [100, 10, 110], [40, 12, 42.5], [200, 10, 210]];

// ---- 1. Manual weight notes: none of the six is a warning on any exercise type
for (const [name, ex] of Object.entries(EX)) for (const [w0, , w1] of SIX) {
  const n = L.manualWeightNote(w0, w1, ex, 'lb');
  // 20 → 25 is +25 %: one step on dumbbells (no note), two steps where the step is 2.5 lb (a neutral big-jump note).
  // The other five are never a note on any exercise type.
  const big = w0 === 20 && L.increment(ex, 'lb') <= 2.5;
  ok(big ? n?.kind === 'big' && !/injury|risk/i.test(n.text) : n === null, `${name} ${w0} → ${w1}: ${big ? 'neutral big-jump note' : 'no note'} (got ${JSON.stringify(n)})`);
  ok(w1 > L.safeMax(w0, ex, 'lb') + 1e-9 || w1 <= L.safeMax(w0, ex, 'lb'), 'safeMax still computes');   // cap untouched
}
// The automatic cap itself is unchanged (it still limits suggestions).
ok(L.safeMax(100, EX['barbell bench 5–10'], 'lb') === 102.5 && L.safeMax(200, EX['barbell bench 5–10'], 'lb') === 205, 'safeMax unchanged');
ok(L.safeMax(40, EX['dumbbell curl 8–15'], 'lb') === 40, 'dumbbell 40 lb: no automatic raise (one 5 lb step > 5 %) — unchanged');
// Typos and big jumps still get a note; the wording is neutral (no injury warning).
const typo = L.manualWeightNote(70, 700, EX['machine row 10–20'], 'lb');
ok(typo?.kind === 'high' && /typo/.test(typo.text), 'typo high flagged');
ok(L.manualWeightNote(225, 100, EX['barbell bench 5–10'], 'lb')?.kind === 'low', 'typo low flagged');
for (const [w0, w1, ex] of [[40, 50, 'dumbbell curl 8–15'], [100, 130, 'barbell bench 5–10'], [200, 250, 'leg press 8–15']]) {
  const n = L.manualWeightNote(w0, w1, EX[ex], 'lb');
  ok(n?.kind === 'big' && /big jump/.test(n.text) && !/injury|risk/i.test(n.text), `${ex} ${w0} → ${w1}: neutral big-jump note`);
}
for (const [w0, w1, ex] of [[20, 25, 'dumbbell curl 8–15'], [20, 30, 'dumbbell curl 8–15'], [100, 120, 'barbell bench 5–10'], [100, 95, 'machine row 10–20']]) {
  const n = L.manualWeightNote(w0, w1, EX[ex], 'lb');
  // 20 → 25 is one dumbbell step (no note); 20 → 30 is 1.5× (typo check, as before); +20 % has no note; lighter none
  ok(w1 / w0 >= 1.5 ? n?.kind === 'high' : n === null, `${ex} ${w0} → ${w1}: ${JSON.stringify(n)}`);
}
ok(L.manualWeightNote(null, 50, EX['dumbbell curl 8–15'], 'lb') === null && L.manualWeightNote(50, '', EX['dumbbell curl 8–15'], 'lb') === null, 'no history / no weight: no note');
ok(/kg/.test(L.manualWeightNote(20, 40, { ...EX['barbell bench 5–10'] }, 'kg').text), 'notes read in the unit shown');

// ---- 2. Reps after a manual weight change, at every target RIR
const table = [];
for (const [name, ex] of Object.entries(EX)) for (const [w0, r0, w1] of SIX) for (const t of [0, 1, 2, 3]) {
  const args = { prev: { weight: w0, reps: r0, rir: 2 }, ex, weight: w1, targetRir: t, prevTargetRir: 2 };
  const old = L.repsAtLoad(args), now = L.manualRepsTarget(args);
  if (t === 2) table.push(`${name.padEnd(20)} ${`${w0}×${r0}`.padEnd(7)} → ${String(w1).padEnd(5)} old "${old.lo}–${old.hi}"${old.outside ? ` (${old.outside}, ✓ logs ${old.lo})` : ''}  →  new "${now.placeholder}"${now.sug == null ? ' (✓ asks for reps)' : `, ✓ logs ${now.sug}`}`);
  if (old.outside) {
    ok(now.sug === null && now.placeholder === `${ex.rep_min}–${ex.rep_max}` && now.note, `${name} ${w0}×${r0} → ${w1} @${t}: outside → range shown, nothing suggested`);
    ok(!/\b[12] reps?\b/.test(now.note) && !/~\d/.test(now.note), 'no 1–2 rep prescription in the note');
  } else ok(now.sug === old.lo && now.placeholder === `${old.lo}–${old.hi}`, `${name} ${w0}×${r0} → ${w1} @${t}: inside the range → unchanged`);
  ok(now.sug == null || (now.sug >= ex.rep_min && now.sug <= ex.rep_max), 'a suggested number is always inside the rep range');
}
// The motivating case on every exercise type: 20 × 10 @2 → 25 lb is ~2 reps by the model; never shown or logged.
for (const [name, ex] of Object.entries(EX)) {
  const r = L.manualRepsTarget({ prev: { weight: 20, reps: 10, rir: 2 }, ex, weight: 25, targetRir: 2 });
  ok(r.sug === null && r.outside === 'heavy' && /heavier than the programmed/.test(r.note) && /may get fewer than/.test(r.note), `${name}: 20 × 10 → 25 never suggests ~2 reps`);
}
// Light side: matching would need more than the top of the range → no number either.
const light = L.manualRepsTarget({ prev: { weight: 100, reps: 10, rir: 2 }, ex: EX['barbell bench 5–10'], weight: 60, targetRir: 2 });
ok(light.sug === null && light.outside === 'light' && /lighter than the programmed 5–10/.test(light.note) && /more than 10/.test(light.note), 'light side: no runaway rep target');
// Very light dumbbells (5–15 lb), every one-step change, both directions: never a suggestion outside the range.
for (let w = 5; w <= 15; w += 2.5) for (const d of [-5, -2.5, 2.5, 5]) for (let r = 8; r <= 15; r++) {
  const w1 = w + d; if (w1 <= 0) continue;
  const m = L.manualRepsTarget({ prev: { weight: w, reps: r, rir: 2 }, ex: EX['dumbbell curl 8–15'], weight: w1, targetRir: 2 });
  ok(m.sug == null || (m.sug >= 8 && m.sug <= 15), `light dumbbell ${w}×${r} → ${w1}`);
}
// WL-001 (#115 refinement): the note names the programmed range, last time, and the weight that keeps you in range.
const h = L.manualRepsTarget({ prev: { weight: 70, reps: 10, rir: 2 }, ex: EX['dumbbell curl 8–15'], weight: 80, targetRir: 2, unit: 'lb' });
ok(h.note === '80 lb is heavier than the programmed 8–15 reps usually allow (last time 70 lb × 10), so you may get fewer than 8. Do the reps you can with good form and type them — or use up to about 70 lb to stay in the range.', h.note);
const hk = L.manualRepsTarget({ prev: { weight: 30, reps: 10, rir: 2 }, ex: EX['barbell bench 5–10'], weight: 50, targetRir: 2, unit: 'kg' });
ok(hk.outside === 'heavy' && / kg/.test(hk.note) && !/ lb/.test(hk.note), 'kg: the note reads in kg: ' + hk.note);
for (const [name, ex] of Object.entries(EX)) for (const [w0, r0, w1] of [...SIX, [100, 10, 60]]) {
  const m = L.manualRepsTarget({ prev: { weight: w0, reps: r0, rir: 2 }, ex, weight: w1, targetRir: 2, unit: 'lb' });
  if (m.note) ok(!/\d+–\d+ reps? at|aim for \d|~\d/.test(m.note) && m.note.includes(`${ex.rep_min}–${ex.rep_max}`), `${name} ${w0}→${w1}: names the range, no rep target: ${m.note}`);
}
// Missing history / no weight / bodyweight-only: nothing invented.
ok(L.manualRepsTarget({ prev: null, ex: EX['leg press 8–15'], weight: 100, targetRir: 2 }) === null, 'no history → null (no estimate)');
ok(L.manualRepsTarget({ prev: { weight: 100, reps: null }, ex: EX['leg press 8–15'], weight: 100, targetRir: 2 }) === null, 'no reps last time → null');
ok(L.manualRepsTarget({ prev: { weight: 100, reps: 10, rir: 2 }, ex: EX['leg press 8–15'], weight: '', targetRir: 2 }) === null, 'empty weight → null');

// ---- 3. Automatic suggestions are unchanged: never below the rep range (sweep)
let n = 0;
for (const ex of Object.values(EX)) for (let w = 5; w <= 300; w += 5) for (let r = ex.rep_min; r <= ex.rep_max + 2; r++)
  for (const [pt, tt] of [[3, 2], [2, 1], [1, 0], [2, 2]]) for (const sp of ['slow', 'normal', 'fast']) {
    const s = L.suggestSet({ prev: { weight: w, reps: r, rir: pt }, ex, targetRir: tt, prevTargetRir: pt, unit: 'lb', speed: { speed: sp } });
    if (s?.reps != null) { ok(s.reps >= ex.rep_min, `auto ${w}×${r} → ${s.weight}×${s.reps} below range`); n++; }
  }

console.log('Old vs new after a manual weight change (previous set at 2 RIR, target 2 RIR):\n' + table.join('\n'));
console.log(`WEIGHT/REPS TESTS PASSED (${checks} checks; ${n} automatic suggestions, none below the rep range)`);
