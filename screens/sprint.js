// Woodhouse Lifts — sprint, HIIT & drill logger (v1.23.0, owner request 2026-12-19; v1.34.0 owner brief 2026-12-22
// "Conditioning, HIIT & Plyometrics").
// Pick the kind — running sprints, machine & HIIT, footwork & agility, or jumps & landings — and log each row with the
// numbers that measure it: speed + seconds on a treadmill, distance + time on the ground, watts / RPM on a bike, split on
// an erg, SECONDS for a timed drill (toe taps, high knees, shuffles), JUMPS for a set of jumps, or both. A row is a sprint,
// an interval or a set — never a made-up rep. No RPE, no "% effort": a day that feels harder but isn't faster isn't
// progress. Sprints show how far each rep fell from today's best (stop at 10 % slower). "Last time" shows only the same
// kind. Each save is one activity session (offline-safe, replay-safe); several different drills can be saved for the
// same workout, and Edit changes exactly the one you chose.
import { sb, durableWrite, isNetErr, oLoad } from '../net.js?v=119';
import { esc, today as localToday } from '../format.js?v=119';
import { toast } from '../ui.js?v=119';
import { ic } from '../icons.js?v=119';
import * as A from '../activity.js?v=119';

const KEY = 'wl_sprint_kind';
const lsGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
export const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16)));

// how each field is typed and shown (imperial: mph, yd; metric: km/h, m)
const FIELD = {
  reps: { label: (u, act) => act?.count?.label || 'reps', step: '1', mode: 'numeric', max: 500, to: v => v === '' ? null : +v, from: v => v },   // v1.34.0: a COUNT (jumps, taps, skips), only where the activity has one
  speed_mps: { label: u => A.speedUnit(u), step: '0.1', to: (v, u) => A.speedFrom(v, u), from: (v, u) => A.speedIn(v, u) },
  duration_s: { label: () => 'sec', step: '1', mode: 'numeric', max: 3600, to: v => v === '' ? null : +v || null, from: v => v },
  distance_m: { label: u => A.distUnit(u, true), step: '1', to: (v, u) => A.distFrom(v, u, true), from: (v, u) => A.distIn(v, u, true) },
  time_s: { label: () => 'sec', step: '0.01', to: v => v === '' || !(+v > 0) ? null : Math.round(+v * 100) / 100, from: v => v },
  incline_pct: { label: () => 'incline %', step: '0.5', to: v => v === '' ? null : +v, from: v => v },
  watts: { label: () => 'watts', step: '1', to: v => v === '' ? null : Math.round(+v), from: v => v },
  rpm: { label: () => 'RPM', step: '1', to: v => v === '' ? null : Math.round(+v), from: v => v },
  calories: { label: () => 'cal', step: '1', to: v => v === '' ? null : Math.round(+v), from: v => v },
  level: { label: () => 'level / load', step: '0.5', to: v => v === '' ? null : +v, from: v => v },
  split_s: { label: () => '/500m sec', step: '0.1', to: v => v === '' ? null : +v, from: v => v },
  height_cm: { label: () => 'height cm', step: '1', to: v => v === '' ? null : +v, from: v => v },
  landing_quality: { label: () => 'landing 0–2', step: '1', to: v => v === '' ? null : Math.max(0, Math.min(2, Math.round(+v))), from: v => v },
  side: { select: ['both', 'left', 'right'] },
};
const HOW = { belt: 'Speed and seconds held per rep.', pace: 'Distance and time per rep — the app works out your speed.', time: 'Time for the same course each rep — lower is better.',
  power: 'Watts per sprint (or calories over the same time).', split: '500 m split per sprint — lower is better.', count: 'Seconds per interval; add the count if you kept one.', none: 'Distance to stop and landing quality.' };
const howOf = act => act.track === 'time' ? `Seconds per ${A.rowWord(act)}${act.count ? ` — add the ${act.count.label} only if you counted them` : ''}. No count needed.`
  : act.track === 'count' ? `${cap(act.count.label)} per set — no time needed.`
  : act.track === 'either' && !act.output ? `Seconds, ${act.count.label}, or both — whatever you tracked.${act.sided ? ' One leg per set.' : ''}`
  : HOW[act.output || 'none'];
const cap = t => t[0].toUpperCase() + t.slice(1);
/** Every type the logger offers (in its four groups). `groups` limits it: Hybrid's planned jumps show only jumps. */
export const sprintKinds = ({ groups } = {}) => A.pickable(groups);

/** Mount the logger. ctx: { meso, day, slot, units, advice (text shown above, never a block), onSaved, groups, multi }
 *  Logging is never blocked by the plan's gates (audit 2026-12-19 HYB-01 / F4): what you actually did gets recorded;
 *  the plan's advice (impact not cleared, poor sleep, light week) is shown as advice.
 *  multi (default: every slot but Hybrid's planned 'accel'): several sessions for the same workout / day — a save adds a
 *  NEW session, Edit reopens exactly that one (same client_key), and the type can't be changed under a saved session. */
export async function sprintLogger(el, ctx = {}) {
  if (!el) return;
  const units = ctx.units || 'imperial', slot = ctx.slot || 'sprint', kinds = sprintKinds({ groups: ctx.groups });
  const multi = ctx.multi ?? slot !== 'accel', today = localToday();
  // ---------- what's already saved here (server + this phone's queue, same client_key = same session) ----------
  let saved = [];
  {
    const base = sb.from('activity_sessions').select('*, activity_segments(*)').eq('slot', slot);
    const r = await (ctx.day?.id ? base.eq('workout_day_id', ctx.day.id) : base.is('workout_day_id', null).eq('performed_on', today)).order('created_at', { ascending: true });
    saved = (r.data || []).filter(s => !s.copied_from).map(s => ({ ...s }));
    // APP-02: a save still waiting in the offline queue is shown (and edited) as the session — same client_key, no duplicate
    const mine = o => o.kind === 'rpc' && o.fn === 'save_activity_session' && (o.args?.p?.session?.slot || 'sprint') === slot
      && (ctx.day?.id ? o.args.p.session.workout_day_id === ctx.day.id : !o.args.p.session.workout_day_id && o.args.p.session.performed_on === today);
    for (const o of oLoad().filter(mine)) { const p = o.args.p, i = saved.findIndex(s => s.client_key === p.client_key);
      const q = { ...(i >= 0 ? saved[i] : {}), client_key: p.client_key, modality: p.session.modality, name: p.session.name, activity_segments: p.segments, pending: true };
      if (i >= 0) saved[i] = q; else saved.push(q); }
  }
  let edit = !multi ? saved.at(-1) || null : null;   // the planned accelerations slot stays one session (it fills the plan)
  const pick = key => A.BY_KEY[key] && kinds.includes(A.BY_KEY[key]) ? A.BY_KEY[key] : null;
  let act = (edit && A.BY_KEY[edit.modality]) || pick(lsGet(KEY)) || kinds[0];
  let clientKey = edit?.client_key || uuid();
  let rows = [], hints = [];
  const load = s => { rows = (s?.activity_segments || []).filter(x => x.phase === 'work').sort((a, b) => a.idx - b.idx).map(x => ({ ...x })); if (!rows.length) rows = [{}]; hints = rows.map(() => ({})); };
  load(edit);

  const fieldsOf = a => a.fields.filter(f => FIELD[f] && (f !== 'reps' || a.count));
  const sideOpts = a => a.sided ? ['', 'left', 'right'] : FIELD.side.select;
  const val = (r, f) => { const d = FIELD[f]; if (d.select) return r[f] ?? (act.sided ? '' : 'both'); const v = r[f]; return v == null ? '' : d.from(v, units); };
  const word = () => A.rowWord(act), Word = () => cap(word());
  const isDrill = a => !!a.track && !a.objective;   // timed / counted drills (footwork, jumps, ropes, bag): no drop-off, no speed

  async function lastTime() {
    const q = sb.from('activity_sessions').select('id, client_key, completed_at, modality, mode, equipment, session_rpe, activity_segments(*)').eq('modality', act.key).eq('status', 'done').is('copied_from', null)
      .order('completed_at', { ascending: false }).limit(6);
    const r = await q; return (r.data || []).filter(s => s.client_key !== clientKey && s.mode !== 'steady');   // v1.26.0 (CAR-03): steady cardio isn't a sprint comparison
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
  const savedLine = s => { const a = A.BY_KEY[s.modality], segs = (s.activity_segments || []).filter(x => x.phase === 'work');
    return `${esc(a?.name || s.name || s.modality)} · ${esc(a && isDrill(a) ? A.drillLine(segs, a) : `${segs.length} ${a ? A.rowWord(a) : 'rep'}${segs.length === 1 ? '' : 's'}`)}`; };
  function render() {
    const segsNow = rows.map((r, i) => ({ ...r, idx: i, phase: 'work', done: rowDone(r) }));
    const same = prevs.filter(p => (p.equipment || '') === (act.equipment || ''));
    const prev = segsNow.some(x => x.done) ? same.find(p => sameRepShape(p.activity_segments || [], segsNow)) || null : same[0] || null;   // nothing typed yet: show the latest
    const drop = A.dropOff(segsNow, act);
    const locked = !!(edit && edit.client_key && saved.some(s => s.client_key === edit.client_key));   // never change the type under a saved session
    const opts = A.PICKER.map(([g, label]) => { const list = kinds.filter(a => a.pick === g); return list.length ? `<optgroup label="${esc(label)}">${list.map(a => `<option value="${a.key}" ${a === act ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</optgroup>` : ''; }).join('')
      + (kinds.includes(act) ? '' : `<option value="${act.key}" selected>${esc(act.name)}</option>`);   // a legacy / other type of a saved session stays shown
    el.innerHTML = `<div class="sprint-log" data-sprint>
      ${multi && saved.length ? `<div class="sp-saved" data-saved><div class="tiny muted">Logged here</div>${saved.map(s => `<div class="row sp-saved-row${edit?.client_key === s.client_key ? ' on' : ''}"><span class="grow small">${savedLine(s)}${s.pending ? ' <span class="pill tiny-pill">waiting to sync</span>' : ''}</span>
        ${A.BY_KEY[s.modality] ? `<button class="ghost sm" data-edit="${esc(s.client_key)}" aria-label="Edit ${esc(A.BY_KEY[s.modality].name)}"${edit?.client_key === s.client_key ? ' disabled' : ''}>Edit</button>` : ''}</div>`).join('')}</div>` : ''}
      ${multi && locked ? `<div class="row mt6"><b class="small grow" data-editing>Editing ${esc(act.name)}</b><button class="ghost sm" data-newdrill>${ic('plus')} New instead</button></div>` : multi && saved.length ? '<div class="small mt6"><b>Add another</b></div>' : ''}
      <div class="row"><div class="grow"><label for="spKind">Type</label><select id="spKind" aria-label="Sprint, HIIT or drill type"${locked ? ' disabled aria-describedby="spLock"' : ''}>${opts}</select></div></div>
      ${locked ? '<div class="muted tiny" id="spLock">To log a different kind, tap “New instead”.</div>' : ''}
      ${act.desc ? `<details class="small mt6 sp-info" data-info><summary>${ic('info')} What is ${esc(act.name.toLowerCase())}?</summary><div class="muted">${esc(act.desc)}</div></details>` : ''}
      <div class="muted tiny mt6" data-how>${esc(howOf(act))}${act.note ? ' ' + esc(cap(act.note)) + '.' : ''} No effort ratings — the numbers decide.</div>
      ${ctx.advice ? `<div class="card info small mt6" data-advice>${esc(ctx.advice)}</div>` : ''}
      ${!multi && edit?.pending ? '<div class="muted tiny mt6" data-pending>Saved on this phone — will sync.</div>' : ''}
      ${prev ? lastLine(prev) : `<div class="muted tiny" data-last>No earlier session of this kind yet — today sets your baseline.</div>`}
      <div class="sp-rows">${rows.map((r, i) => `<div class="sp-row" data-rep="${i}" role="group" aria-label="${Word()} ${i + 1}"><b class="tiny">${isDrill(act) ? `${Word()} ${i + 1}` : `#${i + 1}`}</b>
        ${fieldsOf(act).map(f => FIELD[f].select ? `<label class="sp-f"><span class="tiny muted">side</span><select data-f="${f}" aria-label="${Word()} ${i + 1} side">${sideOpts(act).map(o => `<option value="${o}" ${val(r, f) === o ? 'selected' : ''}>${o || 'side…'}</option>`).join('')}</select></label>`
          : (() => { const L = FIELD[f].label(units, act) + (f === 'reps' && act.count?.optional ? ' (optional)' : ''), h = hints[i]?.[f];
            return `<label class="sp-f"><span class="tiny muted">${esc(L)}</span><input type="number" inputmode="${FIELD[f].mode || 'decimal'}" min="${f === 'landing_quality' ? 0 : FIELD[f].mode ? 1 : 0}"${FIELD[f].max ? ` max="${FIELD[f].max}"` : ''} step="${FIELD[f].step}" data-f="${f}" aria-label="${Word()} ${i + 1} ${esc(L)}" aria-describedby="spo-${i}" value="${esc(val(r, f))}"${h != null ? ` placeholder="${esc(FIELD[f].from(h, units))}"` : ''}></label>`; })()).join('')}
        <span class="tiny muted" data-out id="spo-${i}" aria-live="polite">${outText(segsNow, drop, i)}</span></div>`).join('')}</div>
      <div data-stopbox>${drop.stop ? `<div class="card warn small mt6" data-stop>${esc(drop.note)}</div>` : ''}</div>
      <div class="row mt6"><button class="ghost sm" data-addrep${rows.length >= 60 ? ' disabled' : ''}>+ ${word()}</button>${rows.length > 1 ? `<button class="ghost sm" data-rmrep aria-label="Remove the last ${word()}">− ${word()}</button>` : ''}<span class="grow"></span>
        <button class="sm primary" data-spsave>${locked || (!multi && edit) ? 'Update' : 'Save'}</button></div>
    </div>`;
    wire();
  }
  const outText = (segsNow, drop, i) => { const d = drop.reps.find(x => x.idx === i)?.drop, miss = A.repProblem(rows[i] || {}, act);
    if (miss) return esc(miss);
    return (segsNow[i]?.done ? esc(fmtOut(segsNow[i])) : '') + (d > 0 ? ` · ${Math.round(d * 100)}% off best` : ''); };
  // typing never rebuilds the rows (that would swap out the box you're tapping into): only the speed / drop-off text updates
  function refresh() {
    const segsNow = rows.map((r, i) => ({ ...r, idx: i, phase: 'work', done: rowDone(r) })), drop = A.dropOff(segsNow, act);
    el.querySelectorAll('.sp-row').forEach(rowEl => { const o = rowEl.querySelector('[data-out]'); if (o) o.innerHTML = outText(segsNow, drop, +rowEl.dataset.rep); });
    const sb_ = el.querySelector('[data-stopbox]'); if (sb_) sb_.innerHTML = drop.stop ? `<div class="card warn small mt6" data-stop>${esc(drop.note)}</div>` : '';
  }
  const rowDone = r => A.repComplete(r, act);   // APP-02: only a row with its required numbers counts
  const touched = r => fieldsOf(act).some(f => f !== 'side' && r[f] != null && r[f] !== '');
  const sameRepShape = (segs, now) => { const w = segs.filter(s => s.phase === 'work'), n = now.filter(s => s.done);
    if (!w.length || !n.length) return false;
    const d1 = Math.round(+(w[0].distance_m || 0)), d2 = Math.round(+(n[0].distance_m || 0)), t1 = Math.round(+(w[0].duration_s || 0) / 5), t2 = Math.round(+(n[0].duration_s || 0) / 5);
    const c1 = w[0].reps != null, c2 = n[0].reps != null, s1 = w[0].side || '', s2 = n[0].side || '';   // v1.34.0: timed vs counted, and left vs right, are different shapes
    return d1 === d2 && t1 === t2 && (!isDrill(act) || (c1 === c2 && s1 === s2)); };
  function lastLine(p) {
    const s = A.summarize(p.activity_segments || []), w = (p.activity_segments || []).filter(x => x.phase === 'work');
    if (isDrill(act)) return `<div class="small mt6" data-last><b>Last time</b> (${(p.completed_at || '').slice(5, 10)}): ${esc(A.drillLine(w, act))}</div>`;   // facts only: no "better" from time alone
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
      rowEl.querySelectorAll('[data-f]').forEach(i => { const d = FIELD[i.dataset.f]; r[i.dataset.f] = d.select ? (i.value || null) : d.to(i.value.trim(), units); }); });
  }
  const fresh = () => { edit = null; clientKey = uuid(); rows = [{}]; hints = [{}]; };
  function wire() {
    const kind = el.querySelector('#spKind');
    if (!kind.disabled) kind.onchange = e => { read();
      const next = A.BY_KEY[e.target.value], keepF = new Set(fieldsOf(next));
      const lose = rows.some(r => Object.entries(r).some(([k, v]) => v != null && v !== '' && k !== 'side' && FIELD[k] && !keepF.has(k)));
      if (lose && !confirm(`Switch to ${next.name}? Numbers that ${next.name} doesn't use will be cleared.`)) { e.target.value = act.key; return; }
      act = next; lsSet(KEY, act.key);
      const keep = new Set(fieldsOf(act)); rows = rows.map(r => Object.fromEntries(Object.entries(r).filter(([k]) => keep.has(k) && (k !== 'side' || !act.sided || r[k] !== 'both')))); hints = rows.map(() => ({})); draw(); };
    el.querySelectorAll('[data-f]').forEach(i => { i.oninput = i.onchange = () => { read(); refresh(); }; });
    el.querySelector('[data-addrep]').onclick = () => { read(); if (rows.length >= 60) return;
      // v1.34.0 (brief LOG-02): the next row keeps the SETTINGS (course, speed, incline, level, side, box height), never a
      // finished result — anything that would make the new row already complete is shown as a hint, not filled in
      const last = rows.at(-1) || {}, row = {}, hint = {};
      for (const k of ['distance_m', 'speed_mps', 'duration_s', 'incline_pct', 'level', 'side', 'height_cm']) if (last[k] != null && fieldsOf(act).includes(k)) row[k] = last[k];
      for (const k of ['duration_s', 'reps', 'time_s', 'speed_mps', 'distance_m', 'height_cm']) { if (!A.repComplete(row, act)) break; if (row[k] != null) { hint[k] = row[k]; delete row[k]; } }
      rows.push(row); hints.push(hint); render();
      el.querySelector(`[data-rep="${rows.length - 1}"] input`)?.focus(); };
    const rm = el.querySelector('[data-rmrep]'); if (rm) rm.onclick = () => { read(); rows.pop(); hints.pop(); render(); };
    el.querySelector('[data-spsave]').onclick = save;
    el.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => { read();
      if (rows.some(touched) && !confirm('Leave what you’ve typed here and edit the saved one?')) return;
      const s = saved.find(x => x.client_key === b.dataset.edit); if (!s) return;
      edit = s; clientKey = s.client_key; act = A.BY_KEY[s.modality]; load(s); draw(); });
    const nd = el.querySelector('[data-newdrill]'); if (nd) nd.onclick = () => { fresh(); draw(); };
  }
  let saving = false;
  async function save() {
    if (saving) return;   // APP-02 / UX-10: one request at a time
    read();
    // blank rows don't log; a started row must be finished or removed
    const partial = rows.findIndex(r => touched(r) && !rowDone(r));
    if (partial >= 0) { const inp = el.querySelector(`[data-rep="${partial}"] input`); inp?.focus();
      return toast(`${Word()} ${partial + 1}: ${A.repProblem(rows[partial], act).replace(/^needs /, 'still needs ')} — finish it or remove it`, true); }
    const done = rows.filter(rowDone);
    if (!done.length) return toast(isDrill(act) ? `Enter at least one ${word()}’s ${A.needOf(act).map(fs => fs.filter(f => f !== 'side').map(f => A.fieldName(f, act)).join(' and ')).join(' or ')}` : 'Enter at least one rep’s numbers (e.g. distance and time)', true);
    const bad = done.find(r => (r.speed_mps != null && r.speed_mps > 15) || (r.time_s != null && r.time_s < 0.5) || (r.rpm != null && (r.rpm < 10 || r.rpm > 250)));
    if (bad) return toast('One rep’s numbers look off — check speed, time and RPM', true);
    const segs = done.map((r, i) => ({ idx: i, phase: 'work', done: true, ...Object.fromEntries(Object.entries(r).filter(([k, v]) => v != null && v !== '' && !['id', 'user_id', 'session_id', 'idx', 'phase', 'done'].includes(k))) }));
    const s = A.summarize(segs), t = A.drillTotals(segs, act), now = new Date().toISOString();   // APP-03: the local training day, not the UTC date
    const p = { client_key: clientKey, session: { mesocycle_id: ctx.meso?.id || null, workout_day_id: ctx.day?.id || null, slot,
        category: act.category, modality: act.key, mode: act.modes.includes('drill') ? 'drill' : 'intervals', name: act.name, equipment: act.equipment || null,
        // reps on the SESSION stays the number of rows (sprints / intervals / sets), as before; the physical count is per row
        status: 'done', performed_on: edit?.performed_on || today, completed_at: now, units, reps: segs.length, duration_s: s.duration_s, distance_m: s.distance_m, calories: s.calories_sum,
        contacts: t.contacts != null ? Math.min(t.contacts, 2000) : null },
      segments: segs };
    saving = true; const btn = el.querySelector('[data-spsave]'); if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
    const res = await durableWrite({ kind: 'rpc', fn: 'save_activity_session', args: { p } }).finally(() => { saving = false; });
    if (res === 'failed') { if (btn) { btn.disabled = false; btn.textContent = edit ? 'Update' : 'Save'; } return toast('Couldn’t save — check Sync problems', true); }
    lsSet(KEY, act.key);
    const entry = { ...(edit || {}), client_key: clientKey, modality: act.key, name: act.name, performed_on: p.session.performed_on, activity_segments: segs, pending: res === 'queued' };
    const i = saved.findIndex(x => x.client_key === clientKey); if (i >= 0) saved[i] = entry; else saved.push(entry);
    const what = isDrill(act) ? `${act.name}: ${A.drillLine(segs, act)}` : `${segs.length} rep${segs.length > 1 ? 's' : ''}`;
    toast(res === 'queued' ? `Saved on this phone — will sync (${what})` : `Saved ${what}`);
    if (ctx.onSaved) await ctx.onSaved({ act, segments: segs, summary: s, totals: t, saved: saved.slice() }).catch(() => {});
    if (multi) fresh(); else edit = entry;   // multi: the next save is a NEW session; Edit reopens a saved one
    prevsFor = null; draw();
  }
  await draw();
}
export { isNetErr };
