// Woodhouse Lifts — sprint & HIIT logger (v1.23.0, owner request 2026-12-19).
// Pick the kind (treadmill sprints, open sprints on turf, hill, flying, shuttles, sled, assault bike, rower, SkiErg, rope …)
// and log each rep with the numbers that measure it: speed + seconds on a treadmill, distance + time on the ground,
// watts / RPM on a bike, split on an erg. No RPE, no "% effort": a day that feels harder but isn't faster isn't progress.
// After each rep the app shows how far it fell from today's best and says stop at 10 % slower. "Last time" compares
// only the same kind at the same rep distance or length. Saved as one activity session (offline-safe, replay-safe).
import { sb, durableWrite, isNetErr } from '../net.js?v=93';
import { esc } from '../format.js?v=93';
import { toast } from '../ui.js?v=93';
import * as A from '../activity.js?v=93';

const KEY = 'wl_sprint_kind';
const lsGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16)));

// how each field is typed and shown (imperial: mph, yd; metric: km/h, m)
const FIELD = {
  reps: null,                                   // reps are the rows themselves
  speed_mps: { label: u => A.speedUnit(u), step: '0.1', to: (v, u) => A.speedFrom(v, u), from: (v, u) => A.speedIn(v, u) },
  duration_s: { label: () => 'sec', step: '1', to: v => v === '' ? null : Math.round(+v) || null, from: v => v },
  distance_m: { label: u => A.distUnit(u, true), step: '1', to: (v, u) => A.distFrom(v, u, true), from: (v, u) => A.distIn(v, u, true) },
  time_s: { label: () => 'sec', step: '0.01', to: v => v === '' || !(+v > 0) ? null : Math.round(+v * 100) / 100, from: v => v },
  incline_pct: { label: () => 'incline %', step: '0.5', to: v => v === '' ? null : +v, from: v => v },
  watts: { label: () => 'watts', step: '1', to: v => v === '' ? null : Math.round(+v), from: v => v },
  rpm: { label: () => 'RPM', step: '1', to: v => v === '' ? null : Math.round(+v), from: v => v },
  calories: { label: () => 'cal', step: '1', to: v => v === '' ? null : Math.round(+v), from: v => v },
  level: { label: () => 'level / load', step: '0.5', to: v => v === '' ? null : +v, from: v => v },
  split_s: { label: () => '/500m sec', step: '0.1', to: v => v === '' ? null : +v, from: v => v },
  landing_quality: { label: () => 'landing 0–2', step: '1', to: v => v === '' ? null : Math.max(0, Math.min(2, Math.round(+v))), from: v => v },
  side: { select: ['both', 'left', 'right'] },
};
const HOW = { belt: 'Speed and seconds held per rep.', pace: 'Distance and time per rep — the app works out your speed.', time: 'Time for the same course each rep — lower is better.',
  power: 'Watts per sprint (or calories over the same time).', split: '500 m split per sprint — lower is better.', count: 'Reps in the same interval.', none: 'Distance to stop and landing quality.' };
export const sprintKinds = ({ running = true } = {}) => A.CATALOG.filter(a => a.group === 'Sprints & HIIT' && (running || a.category !== 'athletic'));

/** Mount the logger. ctx: { meso, day, slot, running (impact allowed), units, onSaved } */
export async function sprintLogger(el, ctx = {}) {
  if (!el) return;
  const units = ctx.units || 'imperial', kinds = sprintKinds({ running: ctx.running !== false });
  let existing = null;
  if (ctx.day?.id) {
    const r = await sb.from('activity_sessions').select('*, activity_segments(*)').eq('workout_day_id', ctx.day.id).eq('slot', ctx.slot || 'sprint').order('created_at', { ascending: false }).limit(1);
    existing = (r.data || [])[0] || null;
  }
  let act = A.BY_KEY[existing?.modality] || A.BY_KEY[lsGet(KEY)] || kinds[0];
  if (!kinds.includes(act)) act = kinds[0];
  const clientKey = existing?.client_key || uuid();
  let rows = (existing?.activity_segments || []).filter(s => s.phase === 'work').sort((a, b) => a.idx - b.idx).map(s => ({ ...s }));
  if (!rows.length) rows = [{}];

  const fieldsOf = a => a.fields.filter(f => f !== 'reps' && FIELD[f]);
  const val = (r, f) => { const d = FIELD[f]; if (d.select) return r[f] ?? 'both'; const v = r[f]; return v == null ? '' : d.from(v, units); };

  async function lastTime() {
    const q = sb.from('activity_sessions').select('id, completed_at, modality, mode, equipment, session_rpe, activity_segments(*)').eq('modality', act.key).eq('status', 'done').is('copied_from', null)
      .order('completed_at', { ascending: false }).limit(6);
    const r = await q; return (r.data || []).filter(s => s.id !== existing?.id);
  }
  const fmtOut = (seg) => {
    if (act.output === 'pace' && seg.distance_m && seg.time_s) return `${A.speedIn(seg.distance_m / seg.time_s, units)} ${A.speedUnit(units)}`;
    if (act.output === 'belt' && seg.speed_mps) return `${A.speedIn(seg.speed_mps, units)} ${A.speedUnit(units)}${seg.duration_s ? ` × ${seg.duration_s}s` : ''}`;
    if (act.output === 'power' && seg.watts) return `${seg.watts} W`;
    if (act.output === 'split' && seg.split_s) return `${A.fmtDuration(seg.split_s)}/500m`;
    return '';
  };
  let prevs = [], prevsFor = null;
  async function draw() {   // (re)load "last time" for the chosen type, then render
    if (prevsFor !== act.key) { prevs = await lastTime().catch(() => []); prevsFor = act.key; }
    render();
  }
  function render() {
    const segsNow = rows.map((r, i) => ({ ...r, idx: i, phase: 'work', done: rowDone(r) }));
    const same = prevs.filter(p => (p.equipment || '') === (act.equipment || ''));
    const prev = segsNow.some(x => x.done) ? same.find(p => sameRepShape(p.activity_segments || [], segsNow)) || null : same[0] || null;   // nothing typed yet: show the latest
    const drop = A.dropOff(segsNow, act);
    el.innerHTML = `<div class="sprint-log" data-sprint>
      <div class="row"><div class="grow"><label for="spKind">Type</label><select id="spKind" aria-label="Sprint or HIIT type">
        ${['athletic', 'cardio'].map(c => { const g = kinds.filter(a => a.category === c); return g.length ? `<optgroup label="${c === 'athletic' ? 'Running sprints' : 'Machine & HIIT'}">${g.map(a => `<option value="${a.key}" ${a === act ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</optgroup>` : ''; }).join('')}
      </select></div></div>
      <div class="muted tiny mt6" data-how>${esc(HOW[act.output || 'none'])}${act.note ? ' ' + esc(act.note[0].toUpperCase() + act.note.slice(1)) + '.' : ''} No effort ratings — the numbers decide.</div>
      ${prev ? lastLine(prev) : '<div class="muted tiny" data-last>No earlier session of this kind yet — today sets your baseline.</div>'}
      <div class="sp-rows">${rows.map((r, i) => `<div class="sp-row" data-rep="${i}"><b class="tiny">#${i + 1}</b>
        ${fieldsOf(act).map(f => FIELD[f].select ? `<select data-f="${f}" aria-label="Rep ${i + 1} ${f}">${FIELD[f].select.map(o => `<option ${val(r, f) === o ? 'selected' : ''}>${o}</option>`).join('')}</select>`
          : `<input type="number" inputmode="decimal" min="0" step="${FIELD[f].step}" data-f="${f}" placeholder="${esc(FIELD[f].label(units))}" aria-label="Rep ${i + 1} ${esc(FIELD[f].label(units))}" value="${esc(val(r, f))}">`).join('')}
        <span class="tiny muted" data-out>${outText(segsNow, drop, i)}</span></div>`).join('')}</div>
      <div data-stopbox>${drop.stop ? `<div class="card warn small mt6" data-stop>${esc(drop.note)}</div>` : ''}</div>
      <div class="row mt6"><button class="ghost sm" data-addrep>+ rep</button>${rows.length > 1 ? '<button class="ghost sm" data-rmrep>− rep</button>' : ''}<span class="grow"></span>
        <button class="sm primary" data-spsave>${existing ? 'Update' : 'Save'}</button></div>
    </div>`;
    wire();
  }
  const outText = (segsNow, drop, i) => { const d = drop.reps.find(x => x.idx === i)?.drop;
    return (segsNow[i]?.done ? esc(fmtOut(segsNow[i])) : '') + (d > 0 ? ` · ${Math.round(d * 100)}% off best` : ''); };
  // typing never rebuilds the rows (that would swap out the box you're tapping into): only the speed / drop-off text updates
  function refresh() {
    const segsNow = rows.map((r, i) => ({ ...r, idx: i, phase: 'work', done: rowDone(r) })), drop = A.dropOff(segsNow, act);
    el.querySelectorAll('.sp-row').forEach(rowEl => { const o = rowEl.querySelector('[data-out]'); if (o) o.innerHTML = outText(segsNow, drop, +rowEl.dataset.rep); });
    const sb_ = el.querySelector('[data-stopbox]'); if (sb_) sb_.innerHTML = drop.stop ? `<div class="card warn small mt6" data-stop>${esc(drop.note)}</div>` : '';
  }
  const rowDone = r => fieldsOf(act).some(f => !FIELD[f].select && r[f] != null);
  const sameRepShape = (segs, now) => { const w = segs.filter(s => s.phase === 'work'), n = now.filter(s => s.done);
    if (!w.length || !n.length) return false;
    const d1 = Math.round(+(w[0].distance_m || 0)), d2 = Math.round(+(n[0].distance_m || 0)), t1 = Math.round(+(w[0].duration_s || 0) / 5), t2 = Math.round(+(n[0].duration_s || 0) / 5);
    return d1 === d2 && t1 === t2; };
  function lastLine(p) {
    const s = A.summarize(p.activity_segments || []), w = (p.activity_segments || []).filter(x => x.phase === 'work');
    const bits = [];
    if (s.best_time_s != null) bits.push(`best ${s.best_time_s}s · avg ${s.avg_time_s}s`);
    if (s.best_rep_speed_mps) bits.push(`top ${A.speedIn(s.best_rep_speed_mps, units)} ${A.speedUnit(units)}`);
    if (act.output === 'belt' && s.avg_speed_mps) bits.push(`${A.speedIn(s.avg_speed_mps, units)} ${A.speedUnit(units)} avg`);
    if (s.best_watts) bits.push(`best ${s.best_watts} W`);
    if (s.best_split_s) bits.push(`best ${A.fmtDuration(s.best_split_s)}/500m`);
    const shape = w[0]?.distance_m ? ` × ${A.distIn(w[0].distance_m, units, true)} ${A.distUnit(units, true)}` : w[0]?.duration_s ? ` × ${w[0].duration_s}s` : '';
    return `<div class="small mt6" data-last><b>Last time</b> (${(p.completed_at || '').slice(5, 10)}, ${w.length} reps${shape}): ${bits.join(' · ') || '—'}</div>`;
  }
  function read() {
    el.querySelectorAll('.sp-row').forEach(rowEl => { const r = rows[+rowEl.dataset.rep] = { ...rows[+rowEl.dataset.rep] };
      rowEl.querySelectorAll('[data-f]').forEach(i => { const d = FIELD[i.dataset.f]; r[i.dataset.f] = d.select ? i.value : d.to(i.value.trim(), units); }); });
  }
  function wire() {
    el.querySelector('#spKind').onchange = e => { read(); act = A.BY_KEY[e.target.value]; lsSet(KEY, act.key);
      const keep = new Set(fieldsOf(act)); rows = rows.map(r => Object.fromEntries(Object.entries(r).filter(([k]) => keep.has(k)))); draw(); };
    el.querySelectorAll('[data-f]').forEach(i => { i.oninput = i.onchange = () => { read(); refresh(); }; });
    el.querySelector('[data-addrep]').onclick = () => { read(); const last = rows.at(-1) || {};
      // the next rep starts with the same course / setting; the result (time, watts, split) is left for you to enter
      const carry = ['distance_m', 'speed_mps', 'duration_s', 'incline_pct', 'level', 'side'];
      rows.push(Object.fromEntries(carry.filter(k => last[k] != null).map(k => [k, last[k]]))); render(); };
    const rm = el.querySelector('[data-rmrep]'); if (rm) rm.onclick = () => { read(); rows.pop(); render(); };
    el.querySelector('[data-spsave]').onclick = save;
  }
  async function save() {
    read();
    const done = rows.filter(rowDone);
    if (!done.length) return toast('Enter at least one rep’s numbers (e.g. distance and time)', true);
    const bad = done.find(r => (r.speed_mps != null && r.speed_mps > 15) || (r.time_s != null && r.time_s < 0.5) || (r.rpm != null && (r.rpm < 10 || r.rpm > 250)));
    if (bad) return toast('One rep’s numbers look off — check speed, time and RPM', true);
    const segs = done.map((r, i) => ({ idx: i, phase: 'work', done: true, ...r }));
    const s = A.summarize(segs), now = new Date().toISOString();
    const p = { client_key: clientKey, session: { mesocycle_id: ctx.meso?.id || null, workout_day_id: ctx.day?.id || null, slot: ctx.slot || 'sprint',
        category: act.category, modality: act.key, mode: act.modes.includes('drill') ? 'drill' : 'intervals', name: act.name, equipment: act.equipment || null,
        status: 'done', performed_on: now.slice(0, 10), completed_at: now, units, reps: segs.length, duration_s: s.duration_s, distance_m: s.distance_m, calories: s.calories_sum },
      segments: segs };
    const res = await durableWrite({ kind: 'rpc', fn: 'save_activity_session', args: { p } });
    if (res === 'failed') return toast('Couldn’t save — check Sync problems', true);
    lsSet(KEY, act.key); existing = existing || { id: null, client_key: clientKey, modality: act.key };
    toast(res === 'queued' ? 'Saved on this phone — will sync' : `Saved ${segs.length} rep${segs.length > 1 ? 's' : ''}`);
    if (ctx.onSaved) await ctx.onSaved({ act, segments: segs, summary: s }).catch(() => {});
    render();
  }
  await draw();
}
export { isNetErr };
