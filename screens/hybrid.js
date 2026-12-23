// Woodhouse Lifts — Hybrid Athlete screens (v1.22.0, owner brief 2026-12-09): fork preview, program switch, hybrid
// settings and the conditioning card. Only shown for hybrid mesos (or on the meso page as the fork action).
import * as H from '../hybrid.js?v=119';
import { ic } from '../icons.js?v=119';
import { esc, today as localToday } from '../format.js?v=119';
import { plainError } from '../errors.js?v=119';
import * as CM from '../cardio-measures.js?v=119';
import * as A from '../activity.js?v=119';
import { toast, openSheet, closeSheet } from '../ui.js?v=119';
import { sb, durableWrite, isNetErr, lsGet, lsSet, oLoad } from '../net.js?v=119';
import { check, go, unit } from '../app.js?v=119';
import { sprintLogger, uuid } from './sprint.js?v=119';

const fmtWhen = iso => new Date(iso).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

// Lifts of every unstarted day of the source, from the first week that still has an unstarted day.
async function futureRows(meso, days) {
  const open = days.filter(d => !d.started_at && !d.completed_at && !d.skipped_at && !d.superseded_at);
  if (!open.length) return { rows: [], startWeek: null, open };
  const startWeek = Math.min(...open.map(d => d.week));
  const wes = check(await sb.from('workout_exercises').select('id, workout_day_id, position, target_sets, target_rir, exercises(name, muscle_group, secondary, load_type)')
    .in('workout_day_id', open.map(d => d.id)));
  const dayOf = Object.fromEntries(open.map(d => [d.id, d]));
  const rows = wes.filter(w => dayOf[w.workout_day_id] && w.exercises).map(w => ({ id: w.id, week: dayOf[w.workout_day_id].week, day_index: dayOf[w.workout_day_id].day_index, position: w.position,
    muscle: w.exercises.muscle_group, secondary: w.exercises.secondary || [], load_type: w.exercises.load_type, name: w.exercises.name,
    target_sets: w.target_sets || 0, target_rir: w.target_rir }));
  return { rows, startWeek, open };
}

// "Make a Hybrid Athlete version…" — preview first (nothing is written), then one server call that copies and forks.
export async function forkSheet(meso, days) {
  const { rows, startWeek } = await futureRows(meso, days);
  if (!rows.length) return toast('There are no unstarted workouts left in this meso to make a hybrid version of', true);
  const key = crypto.randomUUID();
  const dry = await sb.rpc('fork_mesocycle', { p: { source: meso.id, key, dry_run: true, plan: [] } });
  if (dry.error) return toast(/function|schema cache|Could not find/i.test(dry.error.message) ? 'This needs a database update first — ask the app owner' : isNetErr(dry.error) ? 'No signal — try again when you’re back online' : plainError(dry.error), true);
  if (dry.data.id) { toast('A hybrid version of this meso already exists'); return go('#/meso/' + dry.data.id); }
  const d = dry.data, exCount = new Set(rows.map(r => r.name)).size;
  const draw = mode => {
    const { plan, weeks } = H.hybridPlan(rows, { startWeek, weeks: meso.weeks, mode });
    const w1 = weeks[startWeek], wk = w1?.muscles || [];
    const lifts = wk.filter(m => m.muscle !== 'Cardio');
    return { plan, html: `<h3>Hybrid Athlete version of ${esc(meso.name)}</h3>
      <p class="small">A copy you can switch to and back from. <b>${esc(meso.name)}</b> is kept exactly as it is (paused while you use the hybrid).</p>
      <div class="lw-sum"><div><span class="muted tiny">Copied up to</span><b>${esc(fmtWhen(d.cutoff))}</b></div><div><span class="muted tiny">Hybrid changes start</span><b>Week ${startWeek}</b></div></div>
      <ul class="small lw-list">
        <li><b>Copied as they are:</b> ${d.days} workouts, ${d.logged_sets} logged sets${d.partial_sets ? ` + ${d.partial_sets} entered but not finished` : ''}, ${d.exercise_ratings + d.muscle_ratings} ratings — including the workout in progress. They count once in your history.</li>
        <li><b>Same exercises, same order, same days</b> (${exCount} different lifts). Nothing added, removed or swapped.</li>
        <li><b>Changed:</b> only the ${plan.length} unstarted lift prescriptions from week ${startWeek} — fewer sets (every lift keeps at least one), lower body 3 reps short, upper body 3 then 2 reps short, and sets never go up automatically.</li>
        <li><b>Hybrid Athlete mode</b> drives it from here on, like choosing Strength or Athletic: your ratings can hold or trim sets but never add them, and weights progress as usual.</li>
        <li><b>Conditioning</b> starts at phase 1: 25 min easy aerobic on upper days (75 min a week), a sport warm-up on leg days. Walk-jog, sprints and jumps stay off until you confirm clearance.</li>
      </ul>
      <div class="seg c3 mb6" role="radiogroup" aria-label="Volume">
        ${[['retain', 'Keep the most muscle'], ['percent', '≈55% legs · 80% upper'], ['guide', 'Fit the guide ranges']].map(([k, t]) => `<button type="button" data-mode="${k}" class="${mode === k ? 'on' : ''}" role="radio" aria-checked="${mode === k}">${t}</button>`).join('')}</div>
      <div class="muted tiny mb6">${mode === 'retain' ? 'Per muscle, whichever of the other two keeps more sets: legs land in their 4–6 range, upper body keeps about 80%.' : mode === 'guide' ? 'Held inside the starting guide ranges where the original allows it.' : 'A straight cut: about 55% of leg and core sets, 80% of upper-body sets.'}</div>
      <table class="small hyb-table"><thead><tr><th>Muscle</th><th>Now</th><th>Hybrid</th><th>Guide</th></tr></thead><tbody>
        ${lifts.map(m => `<tr><td>${esc(m.muscle)}</td><td>${m.before}</td><td><b>${m.after}</b></td><td class="${m.within === false ? 'warn-text' : 'muted'}">${m.guide ? `${m.guide[0]}–${m.guide[1]}${m.within === false ? ' ⚠' : ''}` : '—'}</td></tr>`).join('')}
      </tbody></table>
      <p class="muted tiny">Weekly effective sets for week ${startWeek} (secondary muscles count half). ⚠ = outside the starting guide — usually because every exercise keeps at least one set. You can change any day's sets later.</p>
      <p class="muted tiny">${esc(H.CLEARANCE)}</p>
      <button class="primary block" id="fkGo">Create the hybrid version</button><button class="block mt6" id="fkNo">Cancel</button>` };
  };
  let mode = 'retain';
  const open = () => { const v = draw(mode);
    openSheet(v.html, panel => {
      panel.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { mode = b.dataset.mode; open(); });
      panel.querySelector('#fkNo').onclick = closeSheet;
      panel.querySelector('#fkGo').onclick = async e => {
        e.target.disabled = true; e.target.textContent = 'Creating…';
        const r = await sb.rpc('fork_mesocycle', { p: { source: meso.id, key, cutoff: d.cutoff, plan: v.plan, name: `${meso.name} — Hybrid Athlete`,
          hybrid: { start_week: startWeek, phase_offset: 0, impact_cleared: false, volume_mode: mode } } });
        if (r.error) { e.target.disabled = false; e.target.textContent = 'Create the hybrid version';
          return toast(isNetErr(r.error) ? 'No signal — nothing was created. Try again when you’re back online.' : plainError(r.error), true); }
        closeSheet(); toast(r.data.existing ? 'Opened your existing hybrid version' : 'Hybrid version created — it’s now your current program');
        go('#/meso/' + r.data.id);
      };
    }); };
  open();
}

// Switch the running program (keeps both exactly where they are).
export async function switchTo(meso, after) {
  const r = await sb.rpc('switch_mesocycle', { p_to: meso.id });
  if (r.error) return toast(isNetErr(r.error) ? 'No signal — try again when you’re back online' : plainError(r.error), true);
  toast(`${meso.name} is now your current program`); after?.();
}

// Meso page: lineage, switch, hybrid settings.
export async function mesoBits(meso) {
  let html = '';
  const other = meso.forked_from
    ? (await sb.from('mesocycles').select('id, name, status').eq('id', meso.forked_from).maybeSingle()).data
    : (await sb.from('mesocycles').select('id, name, status').eq('forked_from', meso.id).neq('status', 'abandoned').maybeSingle()).data;
  if (meso.status === 'paused') html += `<div class="card info small"><b>Paused</b> — kept exactly where you left it. <button class="primary block mt6" id="swTo">Switch to this program</button></div>`;
  if (H.isHybrid(meso)) {
    const h = meso.hybrid || {};
    html += `<div class="card small"><b>${ic('heart')} Hybrid Athlete</b>${other ? ` · from <a href="#/meso/${other.id}">${esc(other.name)}</a>` : ''}
      <div class="muted tiny mt6">${meso.forked_from ? `Workouts before ${meso.fork_cutoff ? esc(fmtWhen(meso.fork_cutoff)) : 'the fork'} are shared history with the original and count once. ` : ''}Hybrid Athlete mode${meso.forked_from ? ` from week ${h.start_week ?? 1}` : ''}: fewer leg sets, legs 3 reps short, upper body 2–3, your ratings can trim sets but never add them, and a conditioning block on every day. <a href="#/learn/hybrid">More ›</a></div>
      <label class="switch small mt8"><input type="checkbox" id="hybClear" ${h.impact_cleared ? 'checked' : ''}> <span>My clinician / sports PT has cleared me for impact work (jogging, sprints, jumps)</span></label>
      <div class="muted tiny">${esc(H.CLEARANCE)}</div></div>`;
  } else if (other) html += `<div class="muted small mb6">${ic('heart')} Hybrid version: <a href="#/meso/${other.id}">${esc(other.name)}</a> (${esc(other.status)})</div>`;
  return { html, other, wire: rerender => {
    const sw = document.getElementById('swTo'); if (sw) sw.onclick = async () => { sw.disabled = true; await switchTo(meso, rerender); sw.disabled = false; };
    const c = document.getElementById('hybClear');
    if (c) c.onchange = async () => {
      if (c.checked && !confirm('Confirm: a clinician or sports physical therapist has cleared you for impact work (jogging, sprints, jumps)?\n\nThe app can’t clear you — it only follows what you tell it.')) { c.checked = false; return; }
      const r = await sb.from('mesocycles').update({ hybrid: { ...(meso.hybrid || {}), impact_cleared: c.checked } }).eq('id', meso.id);
      if (r.error) { c.checked = !c.checked; return toast(isNetErr(r.error) ? 'No signal — not saved' : plainError(r.error), true); }
      meso.hybrid = { ...(meso.hybrid || {}), impact_cleared: c.checked };
      toast(c.checked ? 'Impact work turned on' : 'Impact work off — low-impact only');
    };
  } };
}

// ---------- the conditioning card on a hybrid workout ----------
const FIELDS = {
  warmup: [['minutes', 'min']],
  aerobic: [['minutes', 'min'], ['session_rpe', 'RPE 0–10'], ['activity', 'bike / walk…']],   // v1.26.0: drawn by aerobicHtml (machine numbers, RPE optional)
  walk_jog: [['minutes', 'min'], ['distance_m', 'miles', 'mi'], ['session_rpe', 'RPE 0–10']],
  accel: [['reps', 'reps'], ['distance_m', 'yd each', 'yd'], ['intensity_pct', '% effort'], ['session_rpe', 'RPE 0–10']],
  plyo: [['contacts', 'jump contacts'], ['session_rpe', 'RPE 0–10']],
};
// v1.22.7: distance is typed in miles (tenths: 0.1, 1.6 …) or yards for sprints, and stored in metres as before.
const M_PER = { mi: 1609.344, yd: 0.9144 };
export const toMetres = (v, u) => v == null || v === '' || !(+v > 0) ? null : Math.round(+v * M_PER[u] * 10) / 10;
export const fromMetres = (m, u) => m == null ? '' : u === 'mi' ? String(Math.round(m / M_PER.mi * 10) / 10) : String(Math.round(m / M_PER.yd));
// v1.22.7: cardio after lifting so strength work isn't done tired. v1.22.8 (owner choice): sprints and jumps too —
// only the warm-up stays before lifting.
export const AFTER_LIFTING = new Set(['aerobic', 'walk_jog', 'accel', 'plyo']);
export async function conditioningCard(el, { meso, day, wes, preview, after }) {
  const phase = H.conditioningPhase(meso, day.week);
  if (!phase || !el) { if (el) el.innerHTML = ''; if (after) after.innerHTML = ''; return; }
  const redraw = () => conditioningCard(el, { meso, day, wes, preview, after }).catch(() => {});   // offline: keep what's shown
  // which slot is today (upper / first lower / second lower day of the week)?
  const r = await sb.from('workout_days').select('id, day_index, workout_exercises(target_sets, exercises(muscle_group, load_type))').eq('mesocycle_id', meso.id).eq('week', day.week);
  const kinds = (r.data || []).map(d => ({ day_index: d.day_index, kind: H.dayKind(d.workout_exercises || []) }));
  const slot = H.slotsFor(kinds)[day.day_index] || (H.dayKind(wes) === 'lower' ? 'lower1' : 'upper');
  const logs = check(await sb.from('conditioning_logs').select('*').eq('mesocycle_id', meso.id));
  const mine = Object.fromEntries(logs.filter(l => l.workout_day_id === day.id).map(l => [l.kind, l]));
  // next-day check: the most recent earlier impact session (walk-jog / accel / jumps) without an answer
  // v1.22.6 (WL-01): only sessions that recorded activity count (a "slept poorly" answer alone is not an impact session)
  // v1.23.1 (audit 2026-12-19 HYB-01): sprint / jump sessions logged anywhere (the Cardio page, "Add a sprint / HIIT
  // session") count as impact sessions too — for the next-day question and the "worse → impact paused" rule. A workout's
  // Accelerations item writes both records; it is counted once (its conditioning row).
  const since = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10);
  // v1.34.0 (brief HYB-01): EVERY impact activity counts — jumps, footwork & agility drills, jump rope, burpees, sport
  // practice — whether it was logged with seconds, a count, or both (the catalog says which activities are impact work).
  const acts = await sb.from('activity_sessions').select('id, workout_day_id, modality, name, category, status, performed_on, completed_at, next_day, symptoms, copied_from')
    .eq('status', 'done').is('copied_from', null).gte('performed_on', since).then(r => r.data || [], () => []);
  const bridged = new Set(logs.filter(l => ['accel', 'plyo'].includes(l.kind) && H.hasActivity(l)).map(l => l.workout_day_id));
  const actImpact = acts.filter(a => (a.category === 'athletic' || A.countsForImpact(A.BY_KEY[a.modality])) && a.status === 'done' && !a.copied_from && a.workout_day_id !== day.id && !(a.workout_day_id && bridged.has(a.workout_day_id)))
    .map(a => ({ id: a.id, src: 'activity', kind: 'sprint', what: (A.BY_KEY[a.modality]?.name || a.name || '').toLowerCase(), next_day: a.next_day, performed_on: a.performed_on, created_at: a.completed_at }));
  const impact = [...logs.filter(l => ['walk_jog', 'accel', 'plyo'].includes(l.kind) && l.workout_day_id !== day.id && H.hasActivity(l)), ...actImpact]
    .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
  // v1.26.0 (CAR-03): easy aerobic logs the machine's numbers (treadmill mph + incline, assault bike RPM …) in
  // activity_sessions (slot 'aerobic'); its minutes stay on the conditioning row, which is what the week counts.
  const units = unit() === 'kg' ? 'metric' : 'imperial';
  let aer = await sb.from('activity_sessions').select('id, client_key, modality, activity_segments(*)').eq('workout_day_id', day.id).eq('slot', 'aerobic').limit(1).then(r => r.data?.[0] || null, () => null);
  const aerQ = oLoad().filter(o => o.kind === 'rpc' && o.fn === 'save_activity_session' && o.args?.p?.session?.workout_day_id === day.id && o.args.p.session.slot === 'aerobic').at(-1);
  if (aerQ) aer = { ...(aer || {}), client_key: aerQ.args.p.client_key, modality: aerQ.args.p.session.modality, activity_segments: aerQ.args.p.segments, pending: true };
  const aerMk = aer?.modality || (mine.aerobic?.activity ? CM.MACHINES.find(x => x.name.toLowerCase() === mine.aerobic.activity.toLowerCase())?.key || 'other' : null) || lsGet('wl_cm_aerobic') || 'treadmill';
  const moreSum = m => `${m.more.length ? 'RPE, ' + m.more.map(f => CM.FIELDS[f].label(units)).join(', ') : 'RPE'} (optional)`;
  const aerobicHtml = (it, l, done) => { const m = CM.machine(aerMk), vals = CM.shown(aerMk, aer?.activity_segments?.[0] || {}, units);
    return `<label class="small cm-pick">Machine <select data-cm-aer aria-label="${esc(it.title)}: machine">${CM.MACHINES.map(x => `<option value="${x.key}"${x.key === aerMk ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
      <div class="hyb-fields"><input type="number" inputmode="decimal" min="0" data-hf="minutes" placeholder="min" aria-label="${esc(it.title)} minutes" value="${esc(l.minutes ?? '')}"><span class="cm-more" data-cm-main>${CM.inputsHtml(aerMk, m.main, vals, units, it.title, esc)}</span>
        <input type="text" maxlength="60" data-hf="activity" placeholder="what you did" aria-label="${esc(it.title)}: what you did" value="${esc(l.activity ?? '')}"${aerMk === 'other' ? '' : ' hidden'}>
        <button class="sm ${done ? '' : 'primary'}" data-hsave="${it.kind}">${done ? 'Update' : 'Log'}</button></div>
      <details class="small mt6"${l.session_rpe != null || m.more.some(f => vals[f] !== '') ? ' open' : ''}><summary data-cm-sum>${esc(moreSum(m))}</summary>
        <div class="hyb-fields"><input type="number" inputmode="numeric" min="0" max="10" data-hf="session_rpe" placeholder="RPE 0–10" aria-label="${esc(it.title)} RPE 0–10 (optional)" value="${esc(l.session_rpe ?? '')}"><span class="cm-more" data-cm-extra>${CM.inputsHtml(aerMk, m.more, vals, units, it.title, esc)}</span></div></details>`; };
  const d3 = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10);
  // v1.34.0 (owner review 2026-12-23, C-03): "significant" pain answered on a jump / landing drill in the last 3 days pauses
  // impact exactly like a "worse" next day (any day, including a workout whose jumps row is the bridged copy). A pain-free
  // answer never adds anything.
  const painful = acts.some(a => a.symptoms === 'significant' && a.performed_on >= d3);
  const ask = impact.find(l => l.next_day == null), worse = painful || impact.some(l => l.next_day === 2 && l.performed_on >= d3);
  const poorSleep = !!Object.values(mine).find(l => l.poor_sleep);
  const deload = meso.weeks >= 3 && day.week === meso.weeks;
  const items = H.conditioningFor(phase, slot, { cleared: !!meso.hybrid?.impact_cleared, deload, poorSleep, worse });
  // v1.34.0: a jumps row logged before 1.34.0 (contacts + RPE boxes) is shown as it was, read-only — never rewritten
  const plyoEarlier = l => l.session_rpe != null || (l.contacts != null && l.reps == null)
    ? `<div class="muted tiny" data-plyo-earlier>Logged earlier: ${[l.contacts != null ? `${l.contacts} jump contacts` : '', l.session_rpe != null ? `RPE ${l.session_rpe}` : ''].filter(Boolean).join(' · ')}</div>` : '';
  const itemHtml = it => { const l = mine[it.kind] || {}, done = H.hasActivity(l);   // v1.22.6 (WL-01): logged = activity recorded, not "a row exists"
    return `<div class="hyb-item ${done ? 'done' : ''}" data-kind="${it.kind}"${it.kind === 'aerobic' ? ` data-cm="${aerMk}"` : ''}><div class="row"><div class="grow"><b>${esc(it.title)}</b>${done ? ' <span class="pill on tiny-pill">logged</span>' : ''}<div class="muted small">${esc(it.detail)}</div></div></div>
      ${preview ? '' : it.kind === 'accel' ? '<div data-sprint-mount="accel"></div>' : it.kind === 'plyo' ? `${plyoEarlier(l)}<div data-sprint-mount="plyo"></div>` : it.kind === 'aerobic' ? aerobicHtml(it, l, done) : `<div class="hyb-fields">${FIELDS[it.kind].map(([f, ph, u]) => `<input ${f === 'activity' ? 'type="text" maxlength="60"' : `type="number" inputmode="decimal" min="0"${u === 'mi' ? ' step="0.1"' : ''}`} data-hf="${f}"${u ? ` data-u="${u}"` : ''} placeholder="${ph}" aria-label="${esc(it.title)} ${ph}" value="${esc(u ? fromMetres(l[f], u) : (l[f] ?? ''))}">`).join('')}
        <button class="sm ${done ? '' : 'primary'}" data-hsave="${it.kind}">${done ? 'Update' : 'Log'}</button></div>`}</div>`; };
  const before = items.filter(it => !AFTER_LIFTING.has(it.kind)), later = items.filter(it => AFTER_LIFTING.has(it.kind))
    .sort((x, y) => ['accel', 'plyo'].includes(y.kind) - ['accel', 'plyo'].includes(x.kind));   // sprints/jumps before steady cardio: freshest legs
  const laterHere = !after;   // no bottom slot (older callers): everything in one card
  el.innerHTML = `<div class="card hyb-card" data-cond>
    <div class="row"><div class="grow"><b>${ic('heart')} Conditioning · phase ${phase}${deload ? ' · light week' : ''}</b>
      <div class="muted tiny">${slot === 'upper' ? 'Upper day' : 'Leg day'} · this week about ${H.weeklyAerobic(phase, { deload })} min easy aerobic in total</div></div></div>
    ${ask && !preview ? `<div class="card info small mt6" id="ndAsk"><b>How did you feel the day after your last ${ask.kind === 'plyo' ? 'jumps' : ask.kind === 'accel' ? 'accelerations' : ask.kind === 'sprint' ? esc(ask.what || 'sprints') : 'walk-jog'}?</b>
      <div class="seg mt6">${['Fine', 'A bit sore or stiff', 'Worse (back, leg symptoms)'].map((t, i) => `<button type="button" data-nd="${i}">${t}</button>`).join('')}</div></div>` : ''}
    ${worse ? `<div class="card warn small mt6"><b>Impact paused.</b> ${painful ? 'You noted significant pain during recent impact work' : 'Your symptoms were worse after recent impact work'}, so today is low-impact only. ${esc(H.STOP_RULES)}</div>` : ''}
    ${(laterHere ? items : before).map(itemHtml).join('')}
    ${!laterHere && later.length ? `<div class="muted small mt6">${ic('heart')} ${later.map(it => esc(it.title.split(' · ')[0])).join(' + ')} ${later.length > 1 ? 'are' : 'is'} at the bottom — after your lifts, so strength work isn’t done tired.</div>` : ''}
    ${preview ? '' : `<label class="switch small mt6"><input type="checkbox" id="hybSleep" ${poorSleep ? 'checked' : ''}> <span>Slept poorly 2+ nights — keep today easy (no sprints or jumps)</span></label>`}
    <details class="small mt6"><summary>Safety and how this adapts</summary>
      <p>${esc(H.STOP_RULES)}</p><p>${esc(H.CLEARANCE)}</p>
      <p>Leave 2–3 days between hard impact sessions. If running goes up, leg sets don’t. Soreness that lasts into the next session holds or trims that muscle’s sets (your recovery answers already do this). Heart-rate variability is context only.</p></details>
  </div>`;
  if (after) after.innerHTML = later.length ? `<div class="card hyb-card" data-cardio-after><b>${ic('heart')} ${later.some(it => it.kind === 'accel' || it.kind === 'plyo') ? 'Conditioning' : 'Cardio'} · after lifting</b>
    <div class="muted tiny">Done last so your lifts aren’t fatigued. Distance in miles (0.1 = a tenth), sprints in yards.</div>
    ${later.map(itemHtml).join('')}
    ${preview ? '' : `<details class="mt6" data-extra-sprint><summary class="small">${ic('plus')} Add sprints, HIIT or drills</summary><div data-sprint-mount="sprint"></div></details>`}</div>` : '';
  // v1.23.0: sprints are logged rep by rep with the numbers that measure them (speed, time, watts …), never RPE
  // HYB-01 / F4: the plan's gates are advice — what you actually did is always loggable (any sprint or HIIT type).
  const advice = !meso.hybrid?.impact_cleared ? 'Your plan has impact work off until you confirm clearance — log what you did; machine intervals are the low-impact choice.'
    : worse ? 'Impact paused: symptoms were worse, or you noted significant pain, after recent impact work. Log what you did; keep it low-impact until they settle.'
    : poorSleep ? 'Slept poorly: the plan skips sprints and hard intervals today — keep anything you do easy.'
    : deload ? 'Light week: keep any intervals short and easy.' : null;
  // v1.34.0: planned accelerations = running sprints / machine intervals, one session; planned jumps = the jump list,
  // as many drills as you did (sets of jumps, timed sets, or both) — never an RPE box, never a target that grows by itself
  const mountSprint = (box, slot) => box && sprintLogger(box, { meso, day, slot, advice: slot === 'accel' || slot === 'plyo' ? null : advice, units: unit() === 'kg' ? 'metric' : 'imperial',
    groups: slot === 'accel' ? ['sprints', 'hiit'] : slot === 'plyo' ? ['jumps'] : undefined, multi: slot !== 'accel',
    // the clearance / next-day checks read conditioning rows: a saved sprint session also marks today's sprint row as done
    // v1.34.0 (C-02): a deleted (or restored) session recomputes the day's row from what is left
    onSaved: slot === 'accel' ? async ({ segments, deleted }) => { segments = deleted ? [] : segments || []; await durableWrite({ kind: 'upsert', table: 'conditioning_logs', onConflict: 'workout_day_id,kind',
      values: { mesocycle_id: meso.id, workout_day_id: day.id, kind: 'accel', reps: segments.length || null, distance_m: segments[0]?.distance_m ?? null, poor_sleep: el.querySelector('#hybSleep')?.checked || false, updated_at: new Date().toISOString() } }); }
    : slot === 'plyo' ? async ({ saved }) => { const sets = saved.reduce((n, x) => n + (x.activity_segments || []).filter(g => g.phase === 'work').length, 0);
      const c = saved.reduce((n, x) => n + (A.drillTotals(x.activity_segments || [], A.actOf(x)).contacts || 0), 0);
      // the day's jumps row (what the week and the next-day check read): sets done + known ground contacts; a legacy RPE stays
      await durableWrite({ kind: 'upsert', table: 'conditioning_logs', onConflict: 'workout_day_id,kind',
        values: { mesocycle_id: meso.id, workout_day_id: day.id, kind: 'plyo', reps: sets ? Math.min(60, sets) : null, contacts: c > 0 ? Math.min(400, c) : (mine.plyo?.contacts ?? null), poor_sleep: el.querySelector('#hybSleep')?.checked || false, updated_at: new Date().toISOString() } }); }
    : null })
    .catch(e => { console.error(e); box.innerHTML = '<div class="muted small">Couldn’t load the sprint log.</div>'; });
  if (!preview) [el, after].filter(Boolean).forEach(c => c.querySelectorAll('[data-sprint-mount]').forEach(b => {
    if (b.dataset.sprintMount === 'accel' || b.dataset.sprintMount === 'plyo') mountSprint(b, b.dataset.sprintMount);
    else b.closest('details')?.addEventListener('toggle', function once() { mountSprint(b, 'sprint'); this.removeEventListener('toggle', once); });
  }));
  if (preview) return;
  const save = async (kind, extra = {}) => {
    const box = el.querySelector(`[data-kind="${kind}"]`) || after?.querySelector(`[data-kind="${kind}"]`), values = { mesocycle_id: meso.id, workout_day_id: day.id, kind, poor_sleep: el.querySelector('#hybSleep')?.checked || false, updated_at: new Date().toISOString(), ...extra };
    box?.querySelectorAll('[data-hf]').forEach(i => { const v = i.value.trim(); values[i.dataset.hf] = v === '' ? null : i.dataset.hf === 'activity' ? v : i.dataset.u ? toMetres(v, i.dataset.u) : Number(v); });
    let cmSeg = null; const mk = kind === 'aerobic' ? box?.dataset.cm : null;
    if (mk) { const pr = CM.parse(mk, Object.fromEntries([...box.querySelectorAll('[data-m]')].map(i => [i.dataset.m, i.value])), units);
      box.querySelectorAll('[data-m]').forEach(i => i.dataset.m === pr.error ? i.setAttribute('aria-invalid', 'true') : i.removeAttribute('aria-invalid'));
      if (pr.error) { box.querySelector(`[data-m="${pr.error}"]`)?.closest('details')?.setAttribute('open', ''); return toast(pr.message, true); }
      cmSeg = pr.seg; if (mk !== 'other') values.activity = CM.machine(mk).name; }
    if (!extra.next_day && !H.hasActivity(values)) return toast('Enter what you did (minutes, reps, contacts or RPE) to log it', true);   // v1.22.6 (WL-01): no empty "logged" rows
    if (values.session_rpe != null && (values.session_rpe < 0 || values.session_rpe > 10)) return toast('RPE is 0–10', true);
    if (values.minutes != null && (values.minutes <= 0 || values.minutes > 300)) return toast('Minutes: 1–300', true);
    if (values.distance_m != null && values.distance_m > 80000) return toast('Distance looks too long — miles, e.g. 1.6', true);
    const res = await durableWrite({ kind: 'upsert', table: 'conditioning_logs', values, onConflict: 'workout_day_id,kind' });
    if (res === 'failed') return toast('Couldn’t save — check Sync problems', true);
    if (mk) { lsSet('wl_cm_aerobic', mk);
      const p = CM.sessionPayload({ clientKey: aer?.client_key || uuid(), machineKey: mk, meso, day, slot: 'aerobic', name: items.find(x => x.kind === 'aerobic')?.title || 'Easy aerobic',
        bouts: [{ minutes: values.minutes || 0, done: values.minutes > 0, seg: cmSeg }], units, today: localToday(), now: new Date().toISOString(), existed: !!aer });
      if (p && await durableWrite({ kind: 'rpc', fn: 'save_activity_session', args: { p } }) === 'failed') toast('Minutes logged, but the machine numbers weren’t saved — check Sync problems', true); }
    toast(res === 'queued' ? 'Saved on this phone — will sync' : 'Logged'); redraw();
  };
  [el, after].filter(Boolean).forEach(c => c.querySelectorAll('[data-hsave]').forEach(b => b.onclick = () => save(b.dataset.hsave)));
  // v1.26.0 (CAR-03): another machine → its own fields (minutes and RPE stay as typed)
  [el, after].filter(Boolean).forEach(c => c.querySelectorAll('[data-cm-aer]').forEach(sel => sel.onchange = () => {
    const box = sel.closest('[data-kind]'), mk = sel.value, m = CM.machine(mk), title = items.find(x => x.kind === 'aerobic')?.title || '';
    box.dataset.cm = mk;
    box.querySelector('[data-cm-main]').innerHTML = CM.inputsHtml(mk, m.main, {}, units, title, esc);
    box.querySelector('[data-cm-extra]').innerHTML = CM.inputsHtml(mk, m.more, {}, units, title, esc);
    box.querySelector('[data-cm-sum]').textContent = moreSum(m);
    box.querySelector('[data-hf="activity"]').hidden = mk !== 'other';
  }));
  // v1.22.6 (WL-01): "Slept poorly" is a readiness answer. It's stored on the day's first conditioning row as poor_sleep
  // only — no activity values, no "logged" badge, no impact session, no totals — and changes only that one column if the
  // row already holds an activity. Unticking it just clears the flag.
  el.querySelector('#hybSleep')?.addEventListener('change', async e => {
    const k = items[0]?.kind; if (!k) return;
    const on = e.target.checked, row = mine[k];
    const res = row?.id
      ? await durableWrite({ kind: 'update', table: 'conditioning_logs', values: { poor_sleep: on, updated_at: new Date().toISOString() }, eq: { id: row.id } })
      : on ? await durableWrite({ kind: 'upsert', table: 'conditioning_logs', values: { mesocycle_id: meso.id, workout_day_id: day.id, kind: k, poor_sleep: true, updated_at: new Date().toISOString() }, onConflict: 'workout_day_id,kind' })
      : 'ok';
    if (res === 'failed') { e.target.checked = !on; return; }
    toast(on ? 'Noted — no sprints or jumps today' : 'Okay — normal plan today'); redraw();
  });
  el.querySelectorAll('[data-nd]').forEach(b => b.onclick = async () => {
    const res = await durableWrite({ kind: 'update', table: ask.src === 'activity' ? 'activity_sessions' : 'conditioning_logs', values: { next_day: +b.dataset.nd, updated_at: new Date().toISOString() }, eq: { id: ask.id } });
    if (res === 'failed') return toast('Couldn’t save — check Sync problems', true);
    if (+b.dataset.nd === 2) toast('Impact paused — low-impact only for now. ' + H.STOP_RULES, false, 9000);
    redraw();
  });
}
