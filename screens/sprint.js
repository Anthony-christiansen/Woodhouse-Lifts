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
  duration_s: { label: () => 'sec', step: '1', mode: 'numeric', max: 3600, to: v => v === '' ? null : +v, from: v => v },
  distance_m: { label: u => A.distUnit(u, true), step: '1', to: (v, u) => A.distFrom(v, u, true), from: (v, u) => A.distIn(v, u, true) },
  time_s: { label: () => 'sec', step: '0.01', to: v => v === '' ? null : +v, from: v => v },
  incline_pct: { label: () => 'incline %', step: '0.5', to: v => v === '' ? null : +v, from: v => v },
  watts: { label: () => 'watts', step: '1', to: v => v === '' ? null : +v, from: v => v },
  rpm: { label: () => 'RPM', step: '1', to: v => v === '' ? null : +v, from: v => v },
  calories: { label: () => 'cal', step: '1', to: v => v === '' ? null : +v, from: v => v },
  level: { label: () => 'level / load', step: '0.5', to: v => v === '' ? null : +v, from: v => v },
  split_s: { label: () => '/500m sec', step: '0.1', to: v => v === '' ? null : +v, from: v => v },
  height_cm: { label: () => 'height cm', step: '1', to: v => v === '' ? null : +v, from: v => v },
  // v1.34.0 (owner review 2026-12-23): landing control is a plain choice, never a 0–2 number (sprint drills keep it per rep)
  landing_quality: { label: () => 'landing', choices: [['', '—'], ...A.LANDING.map(([v, t]) => [String(v), t])], to: v => v === '' ? null : +v, from: v => v == null ? '' : String(v) },
  side: { select: ['both', 'left', 'right'] },
  // every typed number is kept exactly as typed; out-of-range values are explained on the row (A.repInvalid), never changed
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
  let saved = [], undo = null, customNames = [];
  async function loadSaved() {
    const base = sb.from('activity_sessions').select('*, activity_segments(*)').eq('slot', slot);
    const r = await (ctx.day?.id ? base.eq('workout_day_id', ctx.day.id) : base.is('workout_day_id', null).eq('performed_on', today)).order('created_at', { ascending: true });
    saved = (r.data || []).filter(s => !s.copied_from).map(s => ({ ...s }));
    // APP-02: a save still waiting in the offline queue is shown (and edited) as the session — same client_key, no duplicate
    const mine = o => o.kind === 'rpc' && o.fn === 'save_activity_session' && (o.args?.p?.session?.slot || 'sprint') === slot
      && (ctx.day?.id ? o.args.p.session.workout_day_id === ctx.day.id : !o.args.p.session.workout_day_id && o.args.p.session.performed_on === today);
    for (const o of oLoad().filter(mine)) { const p = o.args.p, i = saved.findIndex(s => s.client_key === p.client_key);
      const q = { ...(i >= 0 ? saved[i] : {}), ...p.session, client_key: p.client_key, activity_segments: p.segments, pending: true, payload: p };
      if (i >= 0) saved[i] = q; else saved.push(q); }
    // a delete still waiting in the queue: that session is already gone from here
    const gone = new Set(oLoad().filter(o => o.kind === 'delete' && o.table === 'activity_sessions').map(o => o.eq?.client_key));
    saved = saved.filter(x => !gone.has(x.client_key));
  }
  await loadSaved();
  // names of earlier "Other" drills, offered while typing so the same movement keeps the same name in History
  customNames = await sb.from('activity_sessions').select('name').eq('modality', 'custom').order('completed_at', { ascending: false }).limit(40)
    .then(r => [...new Set((r.data || []).map(x => x.name).filter(Boolean))].slice(0, 12), () => []);
  let edit = !multi ? saved.at(-1) || null : null;   // the planned accelerations slot stays one session (it fills the plan)
  const pick = key => A.BY_KEY[key] && kinds.includes(A.BY_KEY[key]) ? A.BY_KEY[key] : null;
  let act = (edit && A.actOf(edit)) || pick(lsGet(KEY)) || kinds[0];
  // C-03: pain and landing control, two optional answers for the whole drill (jumps & landings, and "Other" with jumping)
  let fb = { pain: null, landing: null };
  const loadFb = sx => { fb = { pain: A.painLabel(sx?.symptoms) ? sx.symptoms : null, landing: A.landingOf(sx?.activity_segments || []) }; };
  let clientKey = edit?.client_key || uuid();
  let rows = [], hints = [];
  const load = s => { rows = (s?.activity_segments || []).filter(x => x.phase === 'work').sort((a, b) => a.idx - b.idx).map(x => ({ ...x })); if (!rows.length) rows = [{}]; hints = rows.map(() => ({})); };
  load(edit); loadFb(edit);

  const fieldsOf = a => a.fields.filter(f => FIELD[f] && (f !== 'reps' || a.count));
  const sideOpts = a => a.sided ? ['', 'left', 'right'] : FIELD.side.select;
  const val = (r, f) => { const d = FIELD[f]; if (d.select) return r[f] ?? (act.sided ? '' : 'both'); const v = r[f]; return v == null ? '' : d.from(v, units); };
  const word = () => A.rowWord(act), Word = () => cap(word());
  const isDrill = a => !!a.track && !a.objective;   // timed / counted drills (footwork, jumps, ropes, bag): no drop-off, no speed

  async function lastTime() {
    const q = sb.from('activity_sessions').select('id, client_key, completed_at, modality, mode, name, equipment, session_rpe, symptoms, activity_segments(*)').eq('modality', act.key).eq('status', 'done').is('copied_from', null)
      .order('completed_at', { ascending: false }).limit(act.custom ? 30 : 6);
    const same = x => !act.custom || (x.name || '').trim().toLowerCase() === act.name.toLowerCase();   // "Other": only the same name compares
    const r = await q; return (r.data || []).filter(s => s.client_key !== clientKey && s.mode !== 'steady' && same(s));   // v1.26.0 (CAR-03): steady cardio isn't a sprint comparison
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
    const pk = act.key + '|' + (act.custom ? act.name.toLowerCase() : '');
    if (prevsFor !== pk) { prevs = act.custom && !act.name ? [] : await lastTime().catch(() => []); prevsFor = pk; }
    render();
  }
  const nameOf = s => s.modality === 'custom' ? (s.name || 'Other') : A.BY_KEY[s.modality]?.name || s.name || s.modality;
  const savedLine = s => { const a = A.actOf(s), segs = (s.activity_segments || []).filter(x => x.phase === 'work');
    return `${esc(nameOf(s))} · ${esc(a && isDrill(a) ? [A.drillLine(segs, a), A.feedbackLine(s)].filter(Boolean).join(' · ') : `${segs.length} ${a ? A.rowWord(a) : 'rep'}${segs.length === 1 ? '' : 's'}`)}`; };
  const radio = (name, legend, opts, cur) => `<fieldset class="sp-fb" data-fb="${name}"><legend class="tiny">${esc(legend)} <span class="muted">(optional)</span></legend><div class="sp-fb-opts">${opts.map(([v, t]) =>
    `<label class="sp-fb-opt"><input type="radio" name="sp-${name}" value="${esc(String(v))}"${cur != null && String(cur) === String(v) ? ' checked' : ''}><span>${esc(t)}</span></label>`).join('')}</div></fieldset>`;
  function render() {
    const segsNow = rows.map((r, i) => ({ ...r, idx: i, phase: 'work', done: rowDone(r) }));
    const same = prevs.filter(p => (p.equipment || '') === (act.equipment || ''));
    const prev = segsNow.some(x => x.done) ? same.find(p => sameRepShape(p.activity_segments || [], segsNow)) || null : same[0] || null;   // nothing typed yet: show the latest
    const drop = A.dropOff(segsNow, act);
    const locked = !!(edit && edit.client_key && saved.some(s => s.client_key === edit.client_key));   // never change the type under a saved session
    const opts = A.PICKER.map(([g, label]) => { const list = kinds.filter(a => a.pick === g); return list.length ? `<optgroup label="${esc(label)}">${list.map(a => `<option value="${a.key}" ${a === act ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</optgroup>` : ''; }).join('')
      + `<optgroup label="Other"><option value="custom" ${act.custom ? 'selected' : ''}>Other / not listed…</option></optgroup>`
      + (kinds.includes(act) || act.custom ? '' : `<option value="${act.key}" selected>${esc(act.name)}</option>`);   // a legacy / other type of a saved session stays shown
    el.innerHTML = `<div class="sprint-log" data-sprint>
      ${multi && saved.length ? `<div class="sp-saved" data-saved><div class="tiny muted">Logged here</div>${saved.map(s => `<div class="row sp-saved-row${edit?.client_key === s.client_key ? ' on' : ''}"><span class="grow small">${savedLine(s)}${s.pending ? ' <span class="pill tiny-pill">waiting to sync</span>' : ''}</span>
        ${A.actOf(s) ? `<button class="ghost sm" data-spedit="${esc(s.client_key)}" aria-label="Edit ${esc(nameOf(s))}"${edit?.client_key === s.client_key ? ' disabled' : ''}>Edit</button>` : ''}<button class="ghost sm" data-spdel="${esc(s.client_key)}" aria-label="Delete ${esc(nameOf(s))}">Delete</button></div>`).join('')}</div>` : ''}
      ${multi && locked ? `<div class="row mt6"><b class="small grow" data-editing>Editing ${esc(act.name)}</b><button class="ghost sm" data-newdrill>${ic('plus')} New instead</button></div>` : multi && saved.length ? '<div class="small mt6"><b>Add another</b></div>' : ''}
      <div class="row"><div class="grow"><label for="spKind">Type</label><select id="spKind" aria-label="Sprint, HIIT or drill type"${locked ? ' disabled aria-describedby="spLock"' : ''}>${opts}</select></div></div>
      ${locked ? '<div class="muted tiny" id="spLock">To log a different kind, tap “New instead”.</div>' : ''}
      ${undo ? `<div class="card info small mt6 row" data-undo role="status"><span class="grow">Deleted ${esc(undo.label)}.</span><button class="ghost sm" data-undobtn>Undo</button></div>` : ''}
      ${act.custom ? `<div class="sp-custom mt6"><label for="spName">What was it?</label><input id="spName" type="text" maxlength="80" autocomplete="off" list="spNames" placeholder="e.g. a name you’ll recognise later" value="${esc(act.name)}"${locked ? '' : ''}>
        <datalist id="spNames">${customNames.map(n => `<option value="${esc(n)}"></option>`).join('')}</datalist>
        <div class="row mt6"><div class="grow"><label for="spMeasure">Measured in</label><select id="spMeasure">${A.MEASURES.map(([v, t]) => `<option value="${v}"${act.track === v ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
        <div class="grow"><label for="spJump">Any jumping or landing?</label><select id="spJump"><option value="1"${act.category === 'athletic' ? ' selected' : ''}>Yes, or not sure</option><option value="0"${act.category !== 'athletic' ? ' selected' : ''}>No</option></select></div></div></div>` : ''}
      <details class="small mt6 sp-info" data-spinfo><summary>${ic('info')} ${act.custom ? 'About “Other”' : `What is ${esc(act.name.toLowerCase())}?`}</summary><div class="muted">${esc(act.desc || '')}</div>
        <div class="muted mt6" data-how>${esc(howOf(act))}${act.note ? ' ' + esc(cap(act.note)) + '.' : ''} No effort ratings — the numbers decide.${act.custom ? ' Its reps are never counted as jumps.' : ''}</div></details>
      ${ctx.advice ? `<div class="card info small mt6" data-advice>${esc(ctx.advice)}</div>` : ''}
      ${!multi && edit?.pending ? '<div class="muted tiny mt6" data-pending>Saved on this phone — will sync.</div>' : ''}
      <div data-lastbox>${prev ? lastLine(prev) : ''}</div>
      <div class="sp-rows">${rows.map((r, i) => `<div class="sp-row" data-rep="${i}" role="group" aria-label="${Word()} ${i + 1}"><b class="tiny">${isDrill(act) ? `${Word()} ${i + 1}` : `#${i + 1}`}</b>
        ${fieldsOf(act).map(f => FIELD[f].choices ? `<label class="sp-f"><span class="tiny muted">${esc(FIELD[f].label())}</span><select data-f="${f}" aria-label="${Word()} ${i + 1} ${FIELD[f].label()}">${FIELD[f].choices.map(([v, t]) => `<option value="${v}" ${val(r, f) === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`
          : FIELD[f].select ? `<label class="sp-f"><span class="tiny muted">side</span><select data-f="${f}" aria-label="${Word()} ${i + 1} side">${sideOpts(act).map(o => `<option value="${o}" ${val(r, f) === o ? 'selected' : ''}>${o || 'side…'}</option>`).join('')}</select></label>`
          : (() => { const L = FIELD[f].label(units, act) + (f === 'reps' && act.count?.optional ? ' (optional)' : ''), h = hints[i]?.[f];
            return `<label class="sp-f"><span class="tiny muted">${esc(L)}</span><input type="number" inputmode="${FIELD[f].mode || 'decimal'}" min="${f === 'landing_quality' ? 0 : FIELD[f].mode ? 1 : 0}"${FIELD[f].max ? ` max="${FIELD[f].max}"` : ''} step="${FIELD[f].step}" data-f="${f}" aria-label="${Word()} ${i + 1} ${esc(L)}" aria-describedby="spo-${i}" value="${esc(val(r, f))}"${h != null ? ` placeholder="${esc(FIELD[f].from(h, units))}"` : ''}></label>`; })()).join('')}
        <span class="tiny muted" data-out id="spo-${i}" aria-live="polite">${outText(segsNow, drop, i)}</span></div>`).join('')}</div>
      ${act.feedback ? `<div class="sp-fbs mt6" data-feedback>${radio('pain', 'Pain or discomfort', A.PAIN, fb.pain)}${radio('landing', 'Landing control', A.LANDING, fb.landing)}</div>` : ''}
      <div data-stopbox>${drop.stop ? `<div class="card warn small mt6" data-stop>${esc(drop.note)}</div>` : ''}</div>
      <div class="row mt6"><button class="ghost sm" data-addrep${rows.length >= 60 ? ' disabled' : ''}>+ ${word()}</button>${rows.length > 1 ? `<button class="ghost sm" data-rmrep aria-label="Remove the last ${word()}">− ${word()}</button>` : ''}<span class="grow"></span>
        ${!multi && edit && saved.some(x => x.client_key === edit.client_key) ? `<button class="ghost sm" data-spdel="${esc(edit.client_key)}" aria-label="Delete ${esc(nameOf(edit))}">Delete</button>` : ''}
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
    if (isDrill(act)) { const adv = act.feedback ? A.feedbackAdvice({ pain: p.symptoms, landing: A.landingOf(w) }) : '';   // facts only: no "better" from time alone
      return `<div class="small mt6" data-last><b>Last time</b> (${(p.completed_at || '').slice(5, 10)}): ${esc([A.drillLine(w, act), A.feedbackLine(p)].filter(Boolean).join(' · '))}</div>${adv ? `<div class="card warn small mt6" data-fbadvice>${esc(adv)}</div>` : ''}`; }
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
    if (act.feedback) for (const k of ['pain', 'landing']) { const c = el.querySelector(`input[name="sp-${k}"]:checked`); fb[k] = c ? (k === 'landing' ? +c.value : c.value) : null; }
    if (act.custom) { const n = el.querySelector('#spName'); if (n) act = { ...act, name: n.value.trim().slice(0, 80) }; }
  }
  const fresh = () => { edit = null; clientKey = uuid(); rows = [{}]; hints = [{}]; fb = { pain: null, landing: null }; };
  // switch to another type (or another "Other" measure): keep only the numbers the new one uses — asking first
  function switchTo(next, revert) {
    read();
    const keepF = new Set(fieldsOf(next));
    const lose = rows.some(r => Object.entries(r).some(([k, v]) => v != null && v !== '' && k !== 'side' && FIELD[k] && !keepF.has(k)));
    if (lose && !confirm(`Switch to ${next.custom ? 'this' : next.name}? Numbers it doesn't use will be cleared.`)) return revert();
    act = next; if (!next.custom) lsSet(KEY, act.key); if (!act.feedback) fb = { pain: null, landing: null };
    rows = rows.map(r => Object.fromEntries(Object.entries(r).filter(([k]) => keepF.has(k) && (k !== 'side' || !act.sided || r[k] !== 'both')))); hints = rows.map(() => ({})); draw();
  }
  function wire() {
    const kind = el.querySelector('#spKind');
    if (!kind.disabled) kind.onchange = e => {
      const next = e.target.value === 'custom' ? A.customDrill({}) : A.BY_KEY[e.target.value];
      switchTo(next, () => { e.target.value = act.custom ? 'custom' : act.key; });
      if (act.custom) el.querySelector('#spName')?.focus(); };
    const ms = el.querySelector('#spMeasure'); if (ms) ms.onchange = () => { read(); switchTo(A.customDrill({ name: act.name, track: ms.value, jumping: act.category === 'athletic' }), () => { ms.value = act.track; }); };
    const jp = el.querySelector('#spJump'); if (jp) jp.onchange = () => { read(); act = A.customDrill({ name: act.name, track: act.track, jumping: jp.value === '1' }); if (!act.feedback) fb = { pain: null, landing: null }; render(); };
    // a known name shows its "Last time" — only that line is redrawn (the form stays put while you tap Save)
    const nm = el.querySelector('#spName'); if (nm) nm.onchange = async () => { read(); const pk = act.key + '|' + act.name.toLowerCase();
      if (prevsFor !== pk) { prevs = act.name ? await lastTime().catch(() => []) : []; prevsFor = pk; }
      const box = el.querySelector('[data-lastbox]'); if (box && box.isConnected) box.innerHTML = prevs[0] ? lastLine(prevs[0]) : ''; };
    // a tap on the chosen answer clears it (both questions are optional)
    el.querySelectorAll('.sp-fb input[type=radio]').forEach(i => { i.onpointerdown = () => { i.dataset.was = i.checked ? '1' : ''; };
      i.onclick = () => { if (i.dataset.was === '1') { i.checked = false; i.dataset.was = ''; } read(); }; });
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
    el.querySelectorAll('[data-spedit]').forEach(b => b.onclick = () => { read();
      if (rows.some(touched) && !confirm('Leave what you’ve typed here and edit the saved one?')) return;
      const s = saved.find(x => x.client_key === b.dataset.spedit); if (!s) return;
      edit = s; clientKey = s.client_key; act = A.actOf(s); load(s); loadFb(s); undo = null; draw(); });
    const nd = el.querySelector('[data-newdrill]'); if (nd) nd.onclick = () => { fresh(); draw(); };
    el.querySelectorAll('[data-spdel]').forEach(b => b.onclick = () => del(b.dataset.spdel));
    const ub = el.querySelector('[data-undobtn]'); if (ub) ub.onclick = restore;
  }
  let saving = false;
  async function save() {
    if (saving) return;   // APP-02 / UX-10: one request at a time
    read();
    if (act.custom && !act.name) { el.querySelector('#spName')?.focus(); return toast('Give it a name first — what you’d call it, so you recognise it later', true); }
    // blank rows don't log; a started row must be finished or removed
    const partial = rows.findIndex(r => touched(r) && !rowDone(r));
    if (partial >= 0) { const inp = el.querySelector(`[data-rep="${partial}"] input`); inp?.focus();
      return toast(`${Word()} ${partial + 1}: ${A.repProblem(rows[partial], act).replace(/^needs /, 'still needs ')} — finish it or remove it`, true); }
    const done = rows.filter(rowDone);
    if (!done.length) return toast(isDrill(act) ? `Enter at least one ${word()}’s ${A.needOf(act).map(fs => fs.filter(f => f !== 'side').map(f => A.fieldName(f, act)).join(' and ')).join(' or ')}` : 'Enter at least one rep’s numbers (e.g. distance and time)', true);
    const bad = done.find(r => (r.speed_mps != null && r.speed_mps > 15) || (r.time_s != null && r.time_s < 0.5) || (r.rpm != null && (r.rpm < 10 || r.rpm > 250)));
    if (bad) return toast('One rep’s numbers look off — check speed, time and RPM', true);
    const segs = done.map((r, i) => ({ idx: i, phase: 'work', done: true, ...Object.fromEntries(Object.entries(r).filter(([k, v]) => v != null && v !== '' && !['id', 'user_id', 'session_id', 'idx', 'phase', 'done', 'landing_quality'].includes(k) || (k === 'landing_quality' && v != null && v !== '' && !act.feedback))) }));
    if (act.feedback) for (const g of segs) { if (fb.landing != null) g.landing_quality = fb.landing; }   // C-03: one answer for the drill, kept on its sets
    const s = A.summarize(segs), t = A.drillTotals(segs, act), now = new Date().toISOString();   // APP-03: the local training day, not the UTC date
    const tooBig = A.sessionProblem(s);   // C-04: the database's own whole-session limits, checked here so nothing is refused later
    if (tooBig) return toast(`This ${isDrill(act) ? 'drill' : 'session'} ${tooBig}`, true);
    const p = { client_key: clientKey, session: { mesocycle_id: ctx.meso?.id || null, workout_day_id: ctx.day?.id || null, slot,
        category: act.category, modality: act.key, mode: act.modes.includes('drill') ? 'drill' : 'intervals', name: act.name, equipment: act.equipment || null,
        symptoms: act.feedback ? fb.pain : (edit?.symptoms ?? null),
        // reps on the SESSION stays the number of rows (sprints / intervals / sets), as before; the physical count is per row
        status: 'done', performed_on: edit?.performed_on || today, completed_at: now, units, reps: segs.length, duration_s: s.duration_s, distance_m: s.distance_m, calories: s.calories_sum,
        contacts: t.contacts != null ? Math.min(t.contacts, 2000) : null },
      segments: segs };
    saving = true; const btn = el.querySelector('[data-spsave]'); if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
    const res = await durableWrite({ kind: 'rpc', fn: 'save_activity_session', args: { p } }).finally(() => { saving = false; });
    if (res === 'failed') { if (btn) { btn.disabled = false; btn.textContent = edit ? 'Update' : 'Save'; } return toast('Couldn’t save — check Sync problems', true); }
    lsSet(KEY, act.key);
    const entry = { ...(edit || {}), ...p.session, client_key: clientKey, activity_segments: segs, pending: res === 'queued', payload: p };
    undo = null;
    const i = saved.findIndex(x => x.client_key === clientKey); if (i >= 0) saved[i] = entry; else saved.push(entry);
    const what = isDrill(act) ? `${act.name}: ${A.drillLine(segs, act)}` : `${segs.length} rep${segs.length > 1 ? 's' : ''}`;
    toast(res === 'queued' ? `Saved on this phone — will sync (${what})` : `Saved ${what}`);
    if (act.feedback && fb.pain === 'significant') toast('Significant pain noted. Stop impact work for today; if it doesn’t settle, get it checked. ' + 'Hybrid keeps impact paused for a few days.', true, 9000);
    if (ctx.onSaved) await ctx.onSaved({ act, segments: segs, summary: s, totals: t, saved: saved.slice() }).catch(() => {});
    if (multi) fresh(); else edit = entry;   // multi: the next save is a NEW session; Edit reopens a saved one
    prevsFor = null; draw();
  }
  // ---------- C-02: delete a drill logged by mistake (confirm, then Undo while this screen is open) ----------
  // Only that one session is deleted, and only if it is still the version shown here (client_key + completed_at): a newer
  // edit from another device is never removed — that delete is kept aside in Sync problems instead.
  const payloadOf = x => x.payload || { client_key: x.client_key, segments: (x.activity_segments || []).filter(g => g.phase === 'work').map(({ id, user_id, session_id, created_at, ...g }) => g),
    session: Object.fromEntries(['mesocycle_id', 'workout_day_id', 'position', 'slot', 'category', 'modality', 'mode', 'name', 'equipment', 'status', 'performed_on', 'started_at', 'completed_at', 'planned', 'units',
      'duration_s', 'distance_m', 'session_rpe', 'avg_hr', 'max_hr', 'calories', 'reps', 'contacts', 'next_day', 'symptoms', 'notes'].filter(k => x[k] !== undefined).map(k => [k, x[k]])) };
  const busy = { on: false };
  async function del(key) {
    if (busy.on) return;
    const x = saved.find(y => y.client_key === key); if (!x) return;
    const label = `${nameOf(x)} (${A.drillSummary(x) || 'this session'})`;
    if (!confirm(`Delete ${label}? Only this one is deleted — your other drills and workouts stay. You can undo it right after.`)) return;
    busy.on = true;
    const p = payloadOf(x), stamp = x.completed_at || p.session?.completed_at;
    const res = await durableWrite({ kind: 'delete', table: 'activity_sessions', eq: { client_key: key, ...(stamp ? { completed_at: stamp } : {}) } }).finally(() => { busy.on = false; });
    if (res === 'failed') { await loadSaved(); toast('Not deleted — it was changed on another device, or is already gone. Nothing was removed; see Sync problems.', true, 7000); return draw(); }
    saved = saved.filter(y => y.client_key !== key);
    if (edit?.client_key === key || clientKey === key) fresh();
    undo = { label: nameOf(x), p };
    toast(res === 'queued' ? `Deleted on this phone — will sync (${nameOf(x)})` : `Deleted ${nameOf(x)}`);
    if (ctx.onSaved) await ctx.onSaved({ act: A.actOf(x), deleted: true, saved: saved.slice() }).catch(() => {});
    prevsFor = null; draw();
  }
  async function restore() {   // Undo: the same session saved again (same client_key, same numbers and answers)
    if (!undo || busy.on) return; const { p } = undo; busy.on = true;
    const res = await durableWrite({ kind: 'rpc', fn: 'save_activity_session', args: { p } }).finally(() => { busy.on = false; });
    if (res === 'failed') return toast('Couldn’t undo — check Sync problems', true);
    undo = null;
    saved.push({ ...p.session, client_key: p.client_key, activity_segments: p.segments, pending: res === 'queued', payload: p });
    toast(res === 'queued' ? 'Restored on this phone — will sync' : 'Restored');
    if (ctx.onSaved) await ctx.onSaved({ act: A.actOf(p.session), restored: true, saved: saved.slice() }).catch(() => {});
    prevsFor = null; draw();
  }
  await draw();
}
export { isNetErr };
