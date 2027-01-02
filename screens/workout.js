// Woodhouse Lifts — recovery follow-ups (doc §3, §5), workout logger, cardio (moved out of app.js in 1.20.3, code unchanged).
import * as L from '../logic.js?v=121';
import { ic } from '../icons.js?v=121';
import { esc, fmtNum, fmt, today, dayName, weekStart, isoDay } from '../format.js?v=121';
import { plainError } from '../errors.js?v=121';
import { toast, openSheet, closeSheet } from '../ui.js?v=121';
import { conditioningCard } from '../screens/hybrid.js?v=121';
import { sprintLogger, uuid } from '../screens/sprint.js?v=121';
import { isHybrid } from '../hybrid.js?v=121';
import * as CM from '../cardio-measures.js?v=121';
import { profile, setBuilder } from '../state.js?v=121';
import { sb, deleteSet, durableWrite, flushQueue, isNetErr, lastSent, lsGet, lsSet, oLoad, overlayDays, pendingOps, qLoad, qStore, queueOnly, saveSet, saveState, setKey, storageAtRisk, syncBadge } from '../net.js?v=121';
import { $, $$, OPTIONAL, RATINGS, W, activeMeso, app, bwD, cardioItems, cardioSince, check, effortShort, effortText, fetchAll, go, haptic, liftInsights, loadExercises, loadPrefs, mesoDays, needKeys, openDays, rateKeys, segHtml, setHeader, sheet, slipFor, statusPill, toLb, unit, warnList, workoutCardioSince } from '../app.js?v=121';

// ---------- recovery follow-ups (doc §3, §5) ----------
// v1.21.6: recovery questions whose save failed this session are asked again next session, not on every screen —
// so a failed save (no signal, database not updated) never stops you starting the workout.
const REC_LATER = 'wl_recovery_later';
// v1.33.0 (UX-EX-01): the last removal on this screen (its rows, for Undo). Cleared when another workout is opened.
let lastRemoval = null;
const recLater = () => { try { return new Set(JSON.parse(sessionStorage.getItem(REC_LATER) || '[]')); } catch { return new Set(); } };
const addRecLater = id => { const s = recLater(); s.add(id); try { sessionStorage.setItem(REC_LATER, JSON.stringify([...s])); } catch {} };
export async function pendingRecovery(day, muscles) {
  if (!muscles.length) return [];
  const later = recLater();
  const rows = check(await sb.from('muscle_feedback')
    .select('*, workout_days!inner(id, week, day_index, label, mesocycle_id, completed_at)')
    .eq('workout_days.mesocycle_id', day.mesocycle_id).is('soreness', null).in('muscle_group', muscles));
  const best = {};
  for (const r of rows) {
    const src = r.workout_days;
    // days can be done in any order inside a week, so "last time" = the most recently FINISHED session for that muscle
    if (!src.completed_at || src.id === day.id || src.week > day.week || later.has(r.id)) continue;
    if (!best[r.muscle_group] || src.completed_at > best[r.muscle_group].workout_days.completed_at) best[r.muscle_group] = r;
  }
  return Object.values(best);
}

export async function applyAdjustment(fb, R, meso) {
  const src = fb.workout_days;
  const update = { soreness: R, recovery_at: new Date().toISOString() };
  const srcDeload = L.rirForWeek(src.week, meso.weeks).deload;
  const target = !srcDeload && check(await sb.from('workout_days').select('id, week, completed_at, skipped_at')
    .eq('mesocycle_id', meso.id).eq('week', src.week + 1).eq('day_index', src.day_index).maybeSingle());
  if (fb.muscle_group !== 'Cardio' && target && !target.completed_at && !target.skipped_at && !L.rirForWeek(target.week, meso.weeks).deload && !fb.adjusted) {
    // Mesos imported from RP (or made before v1.9) have no stored priorities: keep their original behaviour (Emphasize rules).
    const rawP = meso.priorities?.[fb.muscle_group];
    const priority = rawP ? L.normPriority(rawP, meso.focus) : 'emphasize';
    const bothWeeks = check(await sb.from('workout_exercises').select('id, workout_day_id, exercise_id, target_sets, target_rir, position, exercises!inner(muscle_group), workout_days!inner(week, mesocycle_id)')
      .eq('workout_days.mesocycle_id', meso.id).in('workout_days.week', [src.week - 1, src.week, target.week]).eq('exercises.muscle_group', fb.muscle_group));
    // v1.16.0 (audit T3) / v1.18.0 (audit T1): how many of this muscle's sessions in a row — on any day, in the order
    // you did them — had flat or lower comparable performance; and whether sets were just added. One flat session
    // isn't a plateau, an improvement on any day resets the run, and an increase gets a week to show.
    const hist = check(await sb.from('muscle_feedback').select('id, performance, workout_days!inner(week, completed_at, mesocycle_id)')
      .eq('muscle_group', fb.muscle_group).eq('workout_days.mesocycle_id', meso.id).not('workout_days.completed_at', 'is', null));
    const sessions = hist.filter(h => h.workout_days.completed_at <= (src.completed_at || new Date().toISOString()) || h.id === fb.id)
      .map(h => ({ at: h.id === fb.id ? (src.completed_at || new Date().toISOString()) : h.workout_days.completed_at, week: h.workout_days.week, performance: h.id === fb.id ? fb.performance : h.performance, deload: L.rirForWeek(h.workout_days.week, meso.weeks).deload }));
    if (!hist.some(h => h.id === fb.id)) sessions.push({ at: src.completed_at || new Date().toISOString(), week: src.week, performance: fb.performance, deload: false });
    const ev = L.stallEvidence(sessions), stalls = ev.weeks;   // PRG-06: separate weeks with no progress; a drop ends the run
    const wkTotal = w => bothWeeks.filter(x => x.workout_days.week === w).reduce((a, x) => a + (x.target_sets || 0), 0);
    const justAdded = src.week > 1 && wkTotal(src.week) > wkTotal(src.week - 1);
    const adj = L.setAdjustment({ R, L: fb.workload, J: fb.joint_pain, P: fb.pump, F: fb.performance, priority, stalls, justAdded, afterDecline: ev.endedBy === 'decline' });
    const weekWes = bothWeeks.filter(w => w.workout_days.week === target.week);
    const prevWeeklyTotal = bothWeeks.filter(w => w.workout_days.week === src.week).reduce((a, w) => a + (w.target_sets || 0), 0);
    const sess = weekWes.filter(w => w.workout_day_id === target.id).sort((a, b) => a.position - b.position);
    const weeklyTotal = weekWes.reduce((a, w) => a + w.target_sets, 0);
    // v1.22.0: the meso's goal (mode) has the last word on the change — Hybrid Athlete holds or trims, never adds.
    const gd = L.goalSetDelta(isHybrid(meso) ? 'hybrid' : meso.goal, adj.delta);
    const changes = L.distributeDelta(sess, gd.delta, { sessionTotal: sess.reduce((a, w) => a + w.target_sets, 0), weeklyTotal, prevWeeklyTotal });
    // Everything below goes to the database as ONE call that runs at most once per feedback entry
    // (apply_feedback_adjustment) — a retry after a dropped connection can't add the sets twice.
    const pChanges = sess.map(w => { const c = changes.find(x => x.id === w.id), patch = { id: w.id, flag: adj.flag || '' };
      if (c) patch.target_sets = c.target_sets;
      return patch; });
    let pDeload = [];
    if (target.week === meso.weeks - 1 && meso.weeks >= 3) {   // deload volume follows the last accumulation week (doc §1.8)
      const dl = check(await sb.from('workout_days').select('id').eq('mesocycle_id', meso.id).eq('week', meso.weeks).eq('day_index', src.day_index).maybeSingle());
      if (dl) pDeload = sess.map(w => ({ workout_day_id: dl.id, exercise_id: w.exercise_id, target_sets: L.deloadSets(changes.find(c => c.id === w.id)?.target_sets ?? w.target_sets) }));
    }
    let applied;
    const rr = await sb.rpc('apply_feedback_adjustment', { p_feedback_id: fb.id, p_soreness: R, p_changes: pChanges, p_deload: pDeload });
    // v1.21.6 (QA audit v1.21.4 F04): no step-by-step fallback any more. The old one made several separate writes, so a
    // failure halfway could leave next week's sets half-changed. If the database function is missing, nothing is written
    // and the recovery question is asked again later (the gate lets you start the workout meanwhile).
    if (rr.error && /PGRST202|could not find the function/i.test((rr.error.code || '') + ' ' + rr.error.message))
      throw Object.assign(new Error('Next week’s sets can’t be updated until the database is updated — ask the app owner. Nothing was changed.'), { code: 'RPC_MISSING' });
    applied = check(rr);
    // Explain the decision like a coach (review #2): what changed, and why.
    const applied_delta = changes.reduce((a, c) => a + c.target_sets - (sess.find(w => w.id === c.id)?.target_sets || 0), 0);
    const after = weeklyTotal + applied_delta;
    const why = gd.capped ? `${adj.why.replace(/ — (one|two) sets? added$/, '')}, but ${gd.why}` : adj.delta > 0 && applied_delta < adj.delta ? `${adj.why.replace(/ — (one|two) sets? added$/, '')}, but it's at the weekly limit for this muscle — ${applied_delta > 0 ? `+${applied_delta} only` : 'held'}` : adj.why;
    if (applied) toast(`${fb.muscle_group}: ${applied_delta ? `${weeklyTotal} → ${after}` : `kept at ${weeklyTotal}`} weekly sets — ${why}.`, false, 5000);
    return;
  }
  check(await sb.from('muscle_feedback').update(update).eq('id', fb.id));
}

// ---------- workout logger ----------
// lookCtx (v1.21.1): set when you open another day while a workout is in progress — the day opens to look at.
export async function renderWorkout(dayId, mode, lookCtx = null) {
  const preview = mode === 'view';
  if (!dayId) {
    setHeader('Workout', null, 'workout');
    const m = await activeMeso(); const ds = m ? await mesoDays(m.id) : [];
    const cur = ds.find(d => d.started_at && !d.completed_at && !d.skipped_at) || openDays(ds)[0];
    if (cur) return renderWorkout(cur.id);
    app.innerHTML = `<div class="card"><h3>No workout queued</h3><p class="muted">${m ? 'This mesocycle is finished.' : 'Start a mesocycle to get your next workout here.'}</p>
      <div class="grid2"><button class="primary" data-go="#/new">+ New mesocycle</button><button data-go="#/templates">Templates</button></div></div>
      <button class="list-btn" data-go="#/cardio"><span class="list-ico">${ic('heart')}</span><div class="grow"><b>Just cardio today?</b><div class="muted small">Log time and intensity</div></div>›</button>`;
    return $$('[data-go]').forEach(b => b.onclick = () => { if (b.dataset.go === '#/new') setBuilder(null); go(b.dataset.go); });
  }
  const day = overlayDays([check(await sb.from('workout_days').select('*, mesocycles(*)').eq('id', dayId).single())])[0];
  const meso = day.mesocycles;
  if (day.superseded_at && mode !== 'view') {   // v1.17.1: replaced by an early light week
    toast(`Week ${day.week} was replaced by the light week — showing it read-only. Anything already logged here is kept.`, false, 5000);
    return renderWorkout(dayId, 'view');
  }
  setHeader(dayName(day), '#/meso/' + meso.id, 'workout');   // 1.35.0: the week and progress are in the compact header below
  // Audit 2026-12-20 MESO-01/02: one program at a time. A paused program's day — or a planned program's while another
  // one is running — opens read-only until you switch; the switch is switch_mesocycle, which pauses the running program
  // in the same transaction. This lives here, not in the pickers, so a direct #/workout/<id> link can't skip it.
  // Nothing is written on the way in: a workout already in progress in a paused program stays exactly as it is.
  if (!preview && !day.completed_at && !day.skipped_at && ['paused', 'planned'].includes(meso.status)) {
    let cur = null; try { cur = await activeMeso(); } catch {}
    const other = cur && cur.status === 'active' && cur.id !== meso.id ? cur : null;
    if (meso.status === 'paused' || other) return renderWorkout(dayId, 'view', { gate: { other } });
  }
  const all = await mesoDays(meso.id);

  // Guards (in progress elsewhere / an earlier WEEK not done). Days inside a week can be done in any order —
  // legs today instead of back is fine; each day still progresses from the same day last week (doc §5.3).
  if (!day.completed_at && !day.skipped_at && !preview) {
    const live = all.find(d => d.started_at && !d.completed_at && !d.skipped_at && d.id !== day.id);
    const earlier = all.filter(d => d.week < day.week && !d.completed_at && !d.skipped_at);
    if (live) {
      const cr = await sb.from('sets').select('id, workout_exercises!inner(workout_day_id)', { count: 'exact', head: true })
        .eq('workout_exercises.workout_day_id', live.id).not('completed_at', 'is', null);
      const liveSets = cr.error ? 1 : (cr.count ?? 0);   // unsure → treat as logged (don't offer a switch)
      const loggedAny = Object.values(qLoad()).some(p => p.completed_at) || liveSets > 0;
      // v1.21.1 (owner request): don't make you switch just to look. Another day opens straight away to look at;
      // logging stays with the one workout in progress. With nothing logged there yet, you can start this one instead.
      return renderWorkout(dayId, 'view', { live, loggedAny });
    }
    if (earlier.length) {
      const e = earlier[0];
      app.innerHTML = `<div class="card warn"><h3>Week ${e.week} isn't finished</h3>
        <p class="small">Week ${e.week} · ${esc(dayName(e))} is still open${earlier.length > 1 ? ` (and ${earlier.length - 1} more)` : ''}. Weeks go in order so each one can progress from the last — but you can look at this day now.</p>
        <div class="grid2"><button class="primary" data-go="#/workout/${e.id}">Go to it</button><button id="skip">Skip it</button></div>
        <button class="ghost block" data-go="#/workout/${day.id}/view">Just look at Week ${day.week} · ${esc(dayName(day))}</button></div>`;
      $$('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
      $('#skip').onclick = async () => {
        if (!confirm(`Skip Week ${e.week} · ${dayName(e)}? You can still open it later.`)) return;
        check(await sb.from('workout_days').update({ skipped_at: new Date().toISOString() }).eq('id', e.id));
        renderWorkout(dayId);
      }; return;
    }
  }

  const wes = check(await sb.from('workout_exercises').select('*, exercises(*), sets(*)').eq('workout_day_id', dayId).order('position'));
  // v1.21.17: a skip (or undo) still waiting for signal is shown as made
  oLoad().filter(o => o.table === 'workout_exercises' && o.values && 'skipped_at' in o.values).forEach(o => { const w = wes.find(x => x.id === o.eq?.id); if (w) w.skipped_at = o.values.skipped_at; });
  // Sets saved on the phone but not yet synced win over the server copy, so nothing typed offline disappears.
  const pending = qLoad();
  wes.forEach(w => Object.values(pending).filter(p => p.workout_exercise_id === w.id).forEach(p => {
    const i = w.sets.findIndex(x => x.set_index === p.set_index); const row = { ...(w.sets[i] || {}), ...p, _queued: true };
    if (i >= 0) w.sets[i] = row; else w.sets.push(row); }));
  wes.forEach(w => w.sets.sort((a, b) => a.set_index - b.set_index));
  // v1.22.7: cardio after lifting, so strength work isn't done tired — lifts keep their order, cardio moves to the end.
  wes.sort((a, b) => (a.exercises?.load_type === 'cardio') - (b.exercises?.load_type === 'cardio') || a.position - b.position);
  // v1.12.3: a copy in stored units (lb), used if you finish with no signal.
  const loadedRaw = wes.map(w => ({ id: w.id, exercise_id: w.exercise_id, target_sets: w.target_sets, target_rir: w.target_rir, exercises: w.exercises, sets: w.sets.map(x => ({ ...x })) }));
  wes.forEach(w => w.sets.forEach(x => { x.weight = W(x.weight); }));
  // The meso's goal sets each exercise's rep range (hypertrophy keeps the exercise's own range).
  const goal = L.goalOf(meso.goal);
  wes.forEach(w => { w.exercises = { ...w.exercises, ...L.repRange(w.exercises, goal) }; });
  const isCardio = w => w.exercises.load_type === 'cardio';
  // v1.26.0 (CAR-03): each cardio exercise's machine numbers (speed + incline, RPM, watts …) live in activity_sessions
  // (slot 'we:<workout exercise>'); minutes and the optional RPE stay on the cardio rows as before. Offline: none shown.
  const cmUnits = unit() === 'kg' ? 'metric' : 'imperial', cmActs = {}, cmLast = {}, cmChain = {};
  if (wes.some(isCardio)) {
    const [cur, past] = await Promise.all([
      sb.from('activity_sessions').select('id, client_key, slot, modality, activity_segments(*)').eq('workout_day_id', day.id).then(r => r.data || [], () => []),
      sb.from('activity_sessions').select('id, slot, modality, mode, completed_at, workout_day_id, activity_segments(*)').eq('category', 'cardio').eq('status', 'done').is('copied_from', null)
        .order('completed_at', { ascending: false }).limit(40).then(r => r.data || [], () => []),
    ]);
    cur.filter(a => (a.slot || '').startsWith('we:')).forEach(a => { cmActs[a.slot] = a; });
    oLoad().filter(o => o.kind === 'rpc' && o.fn === 'save_activity_session' && o.args?.p?.session?.workout_day_id === day.id && (o.args.p.session.slot || '').startsWith('we:'))
      .forEach(o => { const p = o.args.p; cmActs[p.session.slot] = { ...(cmActs[p.session.slot] || {}), client_key: p.client_key, modality: p.session.modality, activity_segments: p.segments, pending: true }; });
    past.filter(a => a.workout_day_id !== day.id && a.mode === 'steady').forEach(a => { if (!cmLast[a.modality]) cmLast[a.modality] = a; });
  }
  const cmMachine = we => CM.fixedMachineFor(we.exercises.name) || cmActs['we:' + we.id]?.modality || lsGet('wl_cm_' + we.exercise_id) || 'other';
  const cmLastLine = mk => { const a = cmLast[mk]; if (!a) return '';
    const segs = (a.activity_segments || []).filter(x => x.done), min = Math.round(segs.reduce((t, x) => t + (x.duration_s || 0), 0) / 60);
    const nums = segs.map(x => CM.summary(mk, x, cmUnits)).filter(Boolean)[0] || '';
    return `Last time (${esc(new Date(a.completed_at).toLocaleDateString([], { month: 'short', day: 'numeric' }))}): ${min ? `${min} min` : ''}${min && nums ? ' · ' : ''}${esc(nums)}`; };
  const cmHint = m => `minutes${m.main.length ? ' + ' + m.main.map(f => CM.FIELDS[f].name).join(' + ') : ''} · RPE optional`;
  const cmHead = m => `<div>#</div><div>min</div>${m.main.map(f => `<div>${esc(CM.FIELDS[f].label(cmUnits))}</div>`).join('')}<div></div>`;
  const cmMore = (mk, m, i, s, vals) => `<details class="set-more"${s.rpe != null || m.more.some(f => vals[f] !== '') ? ' open' : ''}><summary>${m.more.length ? 'RPE, ' + m.more.map(f => CM.FIELDS[f].label(cmUnits)).join(', ') : 'RPE'} (optional)</summary>
              <div class="hyb-fields"><input type="number" inputmode="numeric" min="0" max="10" data-f="rpe" value="${s.rpe ?? ''}" placeholder="RPE 0–10" aria-label="Bout ${i + 1} intensity, RPE 0–10 (optional)"><span class="cm-more">${CM.inputsHtml(mk, m.more, vals, cmUnits, `Bout ${i + 1}`, esc)}</span></div></details>`;
  const muscles = [...new Set(wes.filter(w => !isCardio(w)).map(w => w.exercises.muscle_group))];
  const groups = wes.some(isCardio) ? [...muscles, 'Cardio'] : muscles; // everything that gets rated
  const { deload } = L.rirForWeek(day.week, meso.weeks);

  // Recovery questions about last time come first (asked before you start).
  if (!day.completed_at && !preview) {
    const pending = await pendingRecovery(day, groups);
    if (pending.length) return renderRecoveryGate(day, meso, pending);
  }

  // Last week's same session → auto-matched weights and rep targets.
  const prev = {}, staleCarry = {}; let prevFb = {}; const prevExFb = {};   // exercise_id → last week's exercise rating (v1.10)
  const trail = {};   // exercise_id → [{ week, weight, reps }] first working set per earlier meso week (doc §4.0)
  // Only FINISHED sets count, and when a lift appears on more than one day a week, the same day (day_index) as
  // today wins — so the trend compares like with like (review #2).
  // v1.23.1 (review R75-02a): each entry also carries what shortStreak needs to judge it comparable — the set's RIR
  // (null = not recorded), the week's target RIR, whether it was a deload week, and that the set was completed.
  const addTrail = (id, week, sets, dayIndex, targetRir = null) => { const f = (sets || []).filter(z => z.reps != null && z.duration_min == null && z.completed_at).sort((a, b) => a.set_index - b.set_index)[0];
    if (!f) return; const t = trail[id] = trail[id] || []; const same = dayIndex === day.day_index, i = t.findIndex(x => x.week === week);
    const e = { week, weight: Number(f.weight), reps: Number(f.reps), same, rir: f.rir ?? null, targetRir, deload: L.rirForWeek(week, meso.weeks).deload, completed: true };
    if (i < 0) t.push(e); else if (same && !t[i].same) t[i] = e; };
  if (day.week > 1) {
    const ids0 = [...new Set(wes.map(w => w.exercise_id))];
    if (ids0.length) check(await sb.from('workout_exercises').select('exercise_id, target_rir, sets(set_index, weight, reps, rir, duration_min, completed_at), workout_days!inner(week, day_index, mesocycle_id)')
      .in('exercise_id', ids0).eq('workout_days.mesocycle_id', meso.id).lt('workout_days.week', day.week).order('id'))
      .forEach(x => addTrail(x.exercise_id, x.workout_days.week, x.sets, x.workout_days.day_index, x.target_rir ?? null));
    // v1.21.10 (owner request): the same day last week — or, if that day was skipped, the most recent week it was done.
    const pall = check(await sb.from('workout_exercises').select('id, exercise_id, target_rir, workout_day_id, sets(set_index, weight, reps, rir, duration_min, rpe, completed_at), workout_days!inner(id, week, day_index, skipped_at, mesocycle_id)')
      .eq('workout_days.mesocycle_id', meso.id).eq('workout_days.day_index', day.day_index).lt('workout_days.week', day.week));
    const picked = L.previousSessions(pall.map(x => ({ ...x, week: x.workout_days.week, skipped: !!x.workout_days.skipped_at })), day.week);
    for (const [id, v] of Object.entries(picked)) prev[id] = { rir: v.rir, wk: v.week, back: day.week - v.week, sets: v.sets.map(z => ({ ...z, weight: W(z.weight) })) };
    const srcRows = pall.filter(x => picked[x.exercise_id]?.week === x.workout_days.week);
    if (srcRows.length) { const r = await sb.from('exercise_feedback').select('workout_exercise_id, workload, joint_pain').in('workout_exercise_id', srcRows.map(x => x.id));
      if (!r.error) r.data.forEach(f => { const x = srcRows.find(w => w.id === f.workout_exercise_id); if (x) prevExFb[x.exercise_id] = f; }); }
    // muscle ratings from the most recent of those source days
    const srcDay = srcRows.map(x => x.workout_days).sort((a, b) => b.week - a.week)[0];
    if (srcDay) check(await sb.from('muscle_feedback').select('*').eq('workout_day_id', srcDay.id)).forEach(f => prevFb[f.muscle_group] = f);
  } else {
    // Week 1 carries over from your last finished mesocycle: its final working week for the same exercise.
    const ids = [...new Set(wes.map(w => w.exercise_id))];
    const hist = ids.length ? await fetchAll(() => sb.from('workout_exercises')
      .select('exercise_id, target_rir, sets(set_index, weight, reps, rir, duration_min, rpe, completed_at), workout_days!inner(week, day_index, completed_at, mesocycle_id, mesocycles(weeks, name))')
      .in('exercise_id', ids).neq('workout_days.mesocycle_id', meso.id).not('workout_days.completed_at', 'is', null).order('id')) : [];
    // Week 1 progresses from your PREVIOUS meso only (the one you trained most recently, finished or not) — doc §5.6.
    // An exercise that wasn't in it gets no auto weight: older history (e.g. a 2025 rehab block) can't be translated,
    // so it's shown for reference only.
    // "Run it again from week N" pins the source meso and week instead.
    // v1.22.3 (bug report 2026-12-09): a forked meso and its original are ONE program —
    // the original's finished days are the very workouts the fork copied. So neither counts as the other's "previous meso":
    // week 1 of a Hybrid Athlete copy carries from the meso before the fork (like the original's own week 1 did), never from
    // the original's week 1 — which had made a later day start from an earlier day's numbers that same week.
    const family = new Set([meso.id, meso.forked_from].filter(Boolean));
    const forks = check(await sb.from('mesocycles').select('id').eq('forked_from', meso.id));
    forks.forEach(f => family.add(f.id));
    const lastRows = meso.carry_meso_id ? [] : check(await sb.from('workout_days').select('mesocycle_id, completed_at')
      .not('mesocycle_id', 'in', `(${[...family].join(',')})`).not('completed_at', 'is', null).order('completed_at', { ascending: false }).limit(5));
    const last = lastRows.find(r => !family.has(r.mesocycle_id)) || null;
    const prevMesoId = meso.carry_meso_id || last?.mesocycle_id || null;
    for (const h of hist) {
      h.sets = (h.sets || []).filter(z => z.completed_at);   // unfinished sets never set next week's numbers
      const d = h.workout_days; if (!h.sets.length || L.rirForWeek(d.week, d.mesocycles?.weeks || 99).deload) continue;
      if (family.has(d.mesocycle_id)) continue;   // the same program (fork / original): not an earlier meso
      if (meso.carry_week && d.mesocycle_id === meso.carry_meso_id && d.week !== meso.carry_week) continue;
      if (d.mesocycle_id === prevMesoId) addTrail(h.exercise_id, d.week, h.sets, d.day_index);
      const into = d.mesocycle_id === prevMesoId ? prev : staleCarry;
      // v1.21.18 (owner report): a lift done on two days of the last meso's week carries from the SAME day as today
      // (chest day's 75s, not the upper day's 60s) — like weeks 2+. Only with no same-day session does the most recent win.
      const cur = into[h.exercise_id], same = d.day_index === day.day_index;
      if (!cur || (same && !cur.same) || (same === cur.same && d.completed_at > cur.at)) into[h.exercise_id] = { same, rir: h.target_rir, at: d.completed_at, carried: true, wk: d.week, mname: d.mesocycles?.name || 'earlier meso', sets: h.sets.sort((a, b) => a.set_index - b.set_index).map(z => ({ ...z, weight: W(z.weight) })) };
    }
    for (const id of Object.keys(staleCarry)) if (prev[id]) delete staleCarry[id];
  }
  // PRG-02 (owner decision 2026-12-30): today's hold / slow / extra-rep decision uses the most recent ANSWERED rating
  // for each exercise and each muscle from any finished session of this meso — another day this week, or the recovery
  // answer just given at today's check-in — not only the same day last week. The weight and rep baseline above is
  // unchanged (same day last week). A failed read falls back to the same-day ratings, never blocks the workout.
  const freshEx = {}, freshM = {};
  {
    const ids = [...new Set(wes.filter(w => !isCardio(w)).map(w => w.exercise_id))];
    const okDay = d => d && d.completed_at && d.id !== day.id && d.week <= day.week;
    const exRows = ids.length ? await sb.from('workout_exercises').select('id, exercise_id, workout_days!inner(id, week, completed_at, mesocycle_id)')
      .eq('workout_days.mesocycle_id', meso.id).in('exercise_id', ids).not('workout_days.completed_at', 'is', null).then(r => r.error ? [] : r.data || [], () => []) : [];
    const exDone = exRows.filter(x => okDay(x.workout_days));
    const exFbRows = exDone.length ? await sb.from('exercise_feedback').select('workout_exercise_id, workload, joint_pain').in('workout_exercise_id', exDone.map(x => x.id))
      .then(r => r.error ? [] : r.data || [], () => []) : [];
    Object.entries(L.latestRatings(exFbRows.map(f => { const x = exDone.find(w => w.id === f.workout_exercise_id);
      return x && { ...f, key: x.exercise_id, at: x.workout_days.completed_at }; }), r => r && (r.workload != null || r.joint_pain != null)))
      .forEach(([k, v]) => { freshEx[k] = v; });
    const mRows = muscles.length ? await sb.from('muscle_feedback').select('*, workout_days!inner(id, week, completed_at, mesocycle_id)')
      .eq('workout_days.mesocycle_id', meso.id).in('muscle_group', muscles).not('workout_days.completed_at', 'is', null).then(r => r.error ? [] : r.data || [], () => []) : [];
    Object.entries(L.latestRatings(mRows.filter(f => okDay(f.workout_days)).map(f => ({ ...f, key: f.muscle_group, at: f.workout_days.completed_at }))))
      .forEach(([k, v]) => { freshM[k] = v; });
  }
  const exFbFor = id => freshEx[id] || prevExFb[id], mFbFor = m => freshM[m] || prevFb[m];
  // Per-lift status from earlier sessions (today excluded) → flag + recommendation on the lift (doc §6.1).
  const liftIdsToday = [...new Set(wes.filter(w => !isCardio(w)).map(w => w.exercise_id))];
  const insights = await liftInsights(liftIdsToday, { excludeSessions: wes.map(w => w.id), meso: meso.id,
    rirFor: Object.fromEntries(wes.map(w => [w.exercise_id, w.target_rir])) }).catch(() => ({}));
  // Reference only: how last week compares with your all-time best. Never changes today's targets (those come from last week).
  const histNote = we => { const x = insights[we.exercise_id]; if (!x || deload || day.completed_at || day.week === 1) return '';   // v1.21.18: no "below your best" at a new meso's fresh start
    const lastE = x.entries.at(-1)?.e, best = Math.max(x.prior || 0, ...x.entries.map(w => w.e));
    if (!lastE || !(best > lastE * 1.05)) return '';
    return `<span class="hist-note">${ic('pin')} ${Math.round((1 - lastE / best) * 100)}% below your all-time best estimate — for reference only; today's targets come from last week.</span>`; };
  const FLAG = { stalled: 'minus', regressing: 'trendDown', pr: 'trophy' };
  // One coach note per lift (v1.11): this week's plan, plus last weeks' trend if it needs attention. Tap → what to do.
  // v1.21.0 (owner request): a small recommended weight range for today, under the last set (above + set / − set).
  // Inside the automatic-increase limits; display only — suggestions, reps re-targeting and sets are unchanged.
  const rangeLine = we => {
    if (deload && !day.completed_at && !isCardio(we) && prev[we.exercise_id]?.sets.length) {
      // v1.21.3: light week — a band around the lighter weight, and reps stay inside the lift's range.
      const sg = suggestionFor(we, 0);
      return sg?.low != null && sg.high != null && sg.low < sg.high ? `<div class="wt-range" data-range="${we.id}">${ic('scale')} Light week <b>${fmt(sg.low)}–${fmt(sg.high)} ${unit()}</b> <span class="muted">· ${sg.exposure === 'later' ? '50%, same reps' : '80%, half the reps'}</span></div>` : '';
    }
    if (day.completed_at || deload || isCardio(we) || we.exercises.load_type !== 'weighted' || !prev[we.exercise_id]?.sets.length) return '';
    const rr = L.recommendedRange({ prevWeight: baseFor(we, 0)?.weight, suggested: suggestionFor(we, 0)?.weight, window: windowFor(we), ex: we.exercises, unit: unit() });
    return rr ? `<div class="wt-range" data-range="${we.id}">${ic('scale')} Range today <b>${fmt(rr.low)}–${fmt(rr.high)} ${unit()}</b> <span class="muted">· reps adjust</span></div>` : '';
  };
  const coachLine = we => {
    if (day.completed_at || isCardio(we)) return we.flag && !day.completed_at ? `<div class="coach-flag">${esc(we.flag)}</div>` : '';
    const n = suggestionFor(we, 0)?.note, x = insights[we.exercise_id];
    // v1.21.18 (owner request): a stall or drop from the PREVIOUS meso isn't shown in a new one — it starts lighter on purpose.
    const oldMeso = x && x.entries?.length && x.entries.at(-1).meso !== meso.id && x.status.status !== 'pr';
    const st = !deload && x && !oldMeso && FLAG[x.status.status] ? x.status : null;   // v1.21.3: no trend warnings on the light week
    const plan = n && n !== 'Deload' ? `${ic(/faster|extra rep/i.test(n) ? 'trendUp' : /holding|smaller|same weight/i.test(n) ? 'pause' : 'arrowUpRight')} <span class="prog-note">This week: ${esc(n)}</span>` : '';
    const trend = !st ? '' : st.status === 'pr' ? `${ic('trophy', 'pr')} New best last time (+${st.pct.toFixed(1)}%)`
      : st.status === 'stalled' ? `${ic('minus')} Same as the last 2 weeks — tap for a tip` : `${ic('trendDown')} ${Math.abs(st.pct).toFixed(1)}% under 2 weeks ago — tap for a tip`;
    const flag = we.flag ? `<div class="coach-flag">${esc(we.flag)}</div>` : '';
    if (!plan && !trend) return flag;
    const inner = `${plan ? `<div>${plan}</div>` : ''}${trend ? `<div class="coach-trend">${trend}</div>` : ''}`;
    return (st ? `<button class="coach lift-flag st-${st.status}" data-flag="${we.id}">${inner}<span class="sr-only"> Show the tip for ${esc(we.exercises.name)}.</span></button>` : `<div class="coach">${inner}</div>`) + flag;
  };
  const feedback = {};
  check(await sb.from('muscle_feedback').select('*').eq('workout_day_id', dayId)).forEach(f => feedback[f.muscle_group] = f);
  for (const o of pendingOps('muscle_feedback', o => o.values?.workout_day_id === dayId)) feedback[o.values.muscle_group] = { ...(feedback[o.values.muscle_group] || {}), ...o.values, _queued: true };
  // workout_exercise_id → this session's exercise rating (v1.10).
  // v1.21.14 (QA 1.21.13 F01): a failed read used to turn exercise ratings off, so every exercise counted as rated and
  // no question was asked. Now only a missing table (a database from before v1.10) turns them off. Any other failure is
  // retried once; if it still fails, a notice says so (Try again) and the questions keep coming — answers are upserts
  // on workout_exercise_id, so asking again replaces an earlier answer, never duplicates it.
  const exFb = {}, ratingSaving = new Set(); let exFbOn = true, exFbFailed = null, rateReady = false;   // rateReady: the screen is drawn, so finished-ness can be read from it
  { const liftIds = wes.filter(w => !isCardio(w)).map(w => w.id);
    const read = () => liftIds.length ? sb.from('exercise_feedback').select('*').in('workout_exercise_id', liftIds) : Promise.resolve({ data: [] });
    const missing = e => ['42P01', 'PGRST205'].includes(e?.code) || /exercise_feedback/.test(e?.message || '') && /does not exist|schema cache|Could not find/i.test(e?.message || '');
    let r = await read();
    if (r.error && !missing(r.error)) { await new Promise(t => setTimeout(t, 600)); r = await read(); }
    if (r.error) { if (missing(r.error)) exFbOn = false; else exFbFailed = r.error; } else r.data.forEach(f => exFb[f.workout_exercise_id] = f);
    for (const o of pendingOps('exercise_feedback', o => liftIds.includes(o.values?.workout_exercise_id))) exFb[o.values.workout_exercise_id] = { ...(exFb[o.values.workout_exercise_id] || {}), ...o.values, _queued: true }; }
  if (!day.started_at && !day.completed_at && !preview) {
    await sb.from('workout_days').update({ started_at: new Date().toISOString() }).eq('id', dayId);
    if (meso.status === 'planned') await sb.rpc('switch_mesocycle', { p_to: meso.id });   // MESO-01: never a second active program
  }

  // v1.21.4 (owner's rule): the light week goes by DAY. A day that mostly repeats muscles from earlier days this week
  // (e.g. the second leg day) is a "repeat" day: half the weight, same reps. Otherwise it's a "first" day: 80% of the
  // weight, half the reps. Skipped and hidden days don't count (doc §1.8).
  let deloadDay = 'first';
  if (deload) {
    const r = await sb.from('workout_days').select('id, day_index, skipped_at, superseded_at, workout_exercises(exercises(muscle_group))')
      .eq('mesocycle_id', meso.id).eq('week', day.week).lt('day_index', day.day_index);
    const earlier = r.error ? new Set() : L.earlierMuscles((r.data || []).map(d => ({ ...d, muscles: (d.workout_exercises || []).map(w => w.exercises?.muscle_group) })), day);
    deloadDay = L.deloadDayExposure(wes.map(w => ({ muscle: w.exercises.muscle_group, sets: w.target_sets })), earlier);
  }
  const deloadExposure = () => deloadDay;
  // WL-005 (owner decision 2027-01-02, D1): a dumbbell lift's weight is per dumbbell — "lb each" / "kg each".
  const wLabel = ex => ex.load_type === 'bodyweight' ? `+${unit()}` : ex.load_type === 'assisted' ? `assist ${unit()}` : ex.equipment === 'Dumbbell' ? `${unit()} each` : unit();
  // v1.23.1 (review R75-02b): last week's set with the same set_index — a skipped slot falls back to the nearest logged
  // set below it (then the top set), never to a later set by array position
  const baseFor = (we, i) => { const p = prev[we.exercise_id]; return p?.sets.length ? L.prevSetFor(p.sets, i + 1) : null; };
  // Doc §4.1: if you pick a different weight, re-target reps to match (lo) or beat (hi) last time's effort.
  const targetFor = (we, i, weight) => deload ? null : L.manualRepsTarget({ prev: baseFor(we, i), ex: we.exercises, weight,
    targetRir: we.target_rir, prevTargetRir: prev[we.exercise_id]?.rir, bodyweight: bwD(), unit: unit() });
  const windowFor = we => deload ? null : L.weightRange({ prev: baseFor(we, 0), ex: we.exercises, targetRir: we.target_rir,
    prevTargetRir: prev[we.exercise_id]?.rir, bodyweight: bwD(), unit: unit() });
  Object.values(trail).forEach(t => t.sort((a, b) => a.week - b.week));
  const modeFor = we => L.progressionMode((trail[we.exercise_id] || []).map(x => ({ ...x, weight: W(x.weight) })), we.exercises, unit());
  const suggestionFor = (we, i) => {
    const p = prev[we.exercise_id]; if (!p?.sets.length) return null;
    const base = baseFor(we, i);
    return L.suggestSet({ prev: base, ex: we.exercises, targetRir: we.target_rir, prevTargetRir: p.rir, deload, deloadExposure: deloadExposure(we),
      unit: unit(), mode: modeFor(we),
      shortStreak: L.shortStreak((trail[we.exercise_id] || []).map(x => ({ ...x, weight: W(x.weight) })), we.exercises, { weight: base?.weight, inc: L.increment(we.exercises, unit()) }),
      speed: L.liftSpeed(exFbFor(we.exercise_id), mFbFor(we.exercises.muscle_group)),
      declining: L.declining((trail[we.exercise_id] || []).map(x => ({ ...x, weight: W(x.weight) })), we.exercises, { inc: L.increment(we.exercises, unit()) }),
      // WL-003 (D3/D4): the faster step needs logged improvement and a goal that allows it, not only an "Easy" rating
      fastOk: L.fastEvidence((trail[we.exercise_id] || []).map(x => ({ ...x, weight: W(x.weight) })), we.exercises,
        { inc: L.increment(we.exercises, unit()), goal: isHybrid(meso) ? 'hybrid' : meso.goal }),
      // PRG-04: estimated strength (effort credited) falling week after week → hold, then one step lighter
      slide: L.slide((trail[we.exercise_id] || []).map(x => ({ ...x, weight: W(x.weight) })), we.exercises, { bodyweight: bwD() }), bodyweight: bwD(),
      poorRecovery: mFbFor(we.exercises.muscle_group)?.soreness === 3,   // owner review: recovery outranks the minimum reps
      mesoStart: day.week > 1 && trail[we.exercise_id]?.[0] ? W(trail[we.exercise_id][0].weight) : null, firstWeek: day.week === 1 });
  };
  const lastOfMuscle = {}; wes.forEach(w => lastOfMuscle[isCardio(w) ? 'Cardio' : w.exercises.muscle_group] = w.id);
  const firstOfMuscle = {}; wes.filter(w => !isCardio(w)).forEach(w => { firstOfMuscle[w.exercises.muscle_group] ??= w.id; });
  const infoBtn = we => `<button class="ghost sm" data-info="${we.id}" aria-label="Warm-up and tips for ${esc(we.exercises.name)}" title="Warm-up & tips">${ic('info')}</button>`;
  // v1.11: only how today's muscles recovered; missed sets and lift trends live on the meso page / each lift's note.
  const todayWarn = day.completed_at ? [] : (await slipFor(meso)).filter(w => ['recovery', 'joints', 'workload'].includes(w.kind) && muscles.includes(w.muscle));
  // v1.21.17 (owner request): skip an exercise for today. The row and any sets already done are kept; it's left out of
  // the rating questions, the next-set bar, the rated count, Finish's "not checked off" check and the performance
  // comparison. Undo brings it back. Later weeks are unaffected.
  const skipBtn = we => `<button class="ghost sm skip-btn" data-skip="${we.id}" ${we.skipped_at ? 'hidden' : ''} aria-label="Skip ${esc(we.exercises.name)} today">Skip</button>`;
  // v1.33.0 (owner decision 2026-12-22, UX-EX-01): a visible Remove on every exercise (was a link at the bottom of Replace)
  const removeBtn = we => `<button class="ghost sm" data-remove="${we.id}" aria-label="Remove ${esc(we.exercises.name)}" title="Remove exercise">${ic('x')}</button>`;
  const skipText = (we, card) => { const done = card ? card.querySelectorAll('.set.done').length : we.sets.filter(x => x.completed_at).length,
    total = card ? card.querySelectorAll('.set').length : Math.max(we.sets.length, we.target_sets || 0, 1);
    return `${ic('skip')} Skipped today${done ? ` after ${done} of ${total} ${isCardio(we) ? 'bouts' : 'sets'}` : ''}`; };
  const skipLine = we => `<div class="skip-line small" data-skipline="${we.id}" ${we.skipped_at ? '' : 'hidden'}><span>${skipText(we)}</span>${!day.completed_at && !preview ? `<button class="ghost sm" data-unskip="${we.id}">Undo</button>` : ''}</div>`;
  const cardioCard = we => {
    const n = Math.max(we.sets.length, we.target_sets || 0, 1);
    // v1.26.0 (CAR-03): the machine's own numbers on each bout (treadmill: mph + incline; assault bike: RPM, with watts,
    // calories and level optional …); RPE is optional, under the bout. Minutes still log the bout.
    const mk = cmMachine(we), m = CM.machine(mk), segs = cmActs['we:' + we.id]?.activity_segments || [], last = cmLastLine(mk);
    return `<div class="card${we.skipped_at ? ' skipped' : ''}" data-we="${we.id}" data-muscle="Cardio" data-cm="${mk}">
      <div class="row"><div class="grow"><h3>${ic('heart')} ${esc(we.exercises.name)} <span class="trend" data-trend="${we.id}"></span></h3>
        <div class="muted small" data-cm-hint>Cardio · ${esc(cmHint(m))}</div></div>
        ${infoBtn(we)}${!day.completed_at && !preview ? skipBtn(we) : ''}</div>
      ${skipLine(we)}
      ${preview || CM.fixedMachineFor(we.exercises.name) ? '' : `<label class="small cm-pick">Machine <select data-cm-pick aria-label="${esc(we.exercises.name)}: machine">${CM.MACHINES.map(x => `<option value="${x.key}"${x.key === mk ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>`}
      <div class="muted small" data-cm-last${last ? '' : ' hidden'}>${last}</div>
      <div class="sets"><div class="set-head cm${m.main.length}">${cmHead(m)}</div>
        ${Array.from({ length: n }, (_, i) => { const s = we.sets.find(x => x.set_index === i + 1) || {}, vals = CM.shown(mk, segs.find(x => x.idx === i) || {}, cmUnits);
          return `<div class="set cm${m.main.length} ${s.completed_at ? 'done' : ''} ${s._queued ? 'queued' : ''}" data-idx="${i + 1}" data-key="${we.id}:${i + 1}" data-sid="${esc(s.id || '')}"><div class="n">${i + 1}</div>
            <input type="number" inputmode="decimal" step="any" data-f="duration" value="${s.duration_min ?? ''}" placeholder="min" aria-label="Bout ${i + 1} minutes">
            ${CM.inputsHtml(mk, m.main, vals, cmUnits, `Bout ${i + 1}`, esc)}
            <button class="check" aria-label="Log bout ${i + 1}" aria-pressed="${s.completed_at ? 'true' : 'false'}">✓</button>
            ${cmMore(mk, m, i, s, vals)}</div>`; }).join('')}
      </div>
      <div class="row mt8"><button class="ghost sm" data-addset>+ bout</button><button class="ghost sm" data-rmset>− bout</button></div>
      ${lastOfMuscle.Cardio === we.id ? `<div data-rate="Cardio">${rateLine('Cardio', feedback.Cardio)}</div>` : ''}</div>`;
  };

  // v1.21.12 (QA 1.21.11 P2): sets that reached this day after it stopped being the workout in progress (another phone
  // synced late, after a switch) — say so on the "Just looking" banner, so the way to carry on is clear.
  // 1.35.0 (UI cleanup PR 1, spec §5): one compact header: week of the program, a mode chip, the save state and
  // ONE progress bar of working LIFTING sets (owner, 2026-12-24: it must never read as the whole workout being done
  // while cardio or conditioning is still to come, so it says "lifting sets"). Both lines never wrap, so the header's height can't change mid-workout (a save
  // state appearing must never shift the set rows under your thumb). Presentation only: it reads the set rows already on screen (the same rows the
  // Next-set bar uses), so it can never disagree with them, and skipped exercises don't count as done or as planned.
  const modeChip = deload ? ['Light week', 'info'] : isHybrid(meso) ? ['Hybrid', ''] : goal === 'strength' ? ['Strength', ''] : goal === 'athletic' ? ['Athletic', ''] : null;
  const headHtml = `<section class="wk-head" id="wkHead" aria-label="Workout progress">
    <div class="wk-line"><span class="wk-week">Week ${day.week} of ${meso.weeks}</span><span class="wk-count small muted" id="wkCount"></span></div>
    <div class="wk-bar">${modeChip ? `<span class="pill${modeChip[1] ? ' ' + modeChip[1] : ''}">${modeChip[0]}</span>` : ''}<progress id="wkProg" max="1" value="0" aria-labelledby="wkCount"></progress><span class="wk-save small" id="wkSave"></span></div></section>`;
  const loggedHere = preview && lookCtx?.live ? wes.reduce((n, w) => n + (w.sets || []).filter(x => x.completed_at).length, 0) : 0;
  app.innerHTML = `${headHtml}
    ${exFbFailed ? `<div class="card warn small" id="exFbProblem" role="alert"><b>Couldn’t load this workout’s exercise ratings</b>${isNetErr(exFbFailed) ? ' (no signal)' : ''}. You may be asked again about an exercise you already rated — your latest answer replaces the earlier one. <button class="sm mt6" type="button">Try again</button></div>` : ''}${preview && lookCtx?.live ? `<div class="card info small preview-banner" id="lookBanner"><b>${ic('eye')} Just looking</b> — ${esc(dayName(lookCtx.live))} is in progress${lookCtx.loggedAny ? ', so new sets go there. Finish or skip it to log this day.' : ', but nothing is logged there yet.'}
      ${loggedHere ? `<div class="mt6" id="lateHere"><b>${loggedHere} set${loggedHere > 1 ? 's are' : ' is'} already logged on this day</b> — probably from another phone that synced after the switch. ${lookCtx.loggedAny ? `${loggedHere > 1 ? 'They’re' : 'It’s'} kept. Finish or skip ${esc(dayName(lookCtx.live))} to carry on here.` : `${loggedHere > 1 ? 'They’re' : 'It’s'} kept. Start this day instead to carry on where ${loggedHere > 1 ? 'they' : 'it'} left off.`}</div>` : ''}
      <div class="grid2 mt8"><button class="primary sm" data-go="#/workout/${lookCtx.live.id}">Back to ${esc(dayName(lookCtx.live))}</button>${lookCtx.loggedAny ? `<button class="sm" data-go="#/meso/${meso.id}">All days</button>` : `<button class="sm" id="startInstead">Start ${esc(dayName(day))} instead</button>`}</div></div>`
    : preview && lookCtx?.gate ? `<div class="card info small preview-banner" id="switchGate" role="status"><b>${ic('eye')} ${meso.status === 'paused' ? 'Paused program' : 'Not your current program'}</b> — <b>${esc(meso.name)}</b> is ${meso.status === 'paused' ? 'paused' : 'not started'}, so nothing can be logged here yet.
      ${lookCtx.gate.other ? `<b>${esc(lookCtx.gate.other.name)}</b> is your current program; switching pauses it, kept exactly as it is.` : 'Switch to it to log this day.'}${day.started_at ? ' Sets already logged on this day are kept.' : ''}
      <div class="grid2 mt8"><button class="primary sm" id="switchProg">Switch to ${esc(meso.name)}</button><button class="sm" data-go="#/meso/${meso.id}">All days</button></div></div>`
    : preview ? `<div class="card info small preview-banner"><b>${ic('eye')} Preview</b> — not started, nothing can be logged here.
      <div class="grid2 mt8"><button class="primary sm" data-go="#/workout/${day.id}">Start this day</button><button class="sm" data-go="#/meso/${meso.id}">All days</button></div></div>` : ''}
    ${day.completed_at ? '<div class="card good small">Finished ✓ — you can still edit sets and ratings.</div>' : ''}
    ${day.completed_at ? '' : (() => { let seen = false; try { seen = localStorage.getItem('wl_warmup_seen') === '1'; } catch {}
      return seen ? `<div class="muted small warm-line">${ic('flame')} Warm up first — tap ${ic('info')} on each muscle’s first exercise for ramp-up sets. Warm-ups aren’t logged.</div>`
        : `<div class="card info small" id="warmNote"><b>${ic('flame')} Warm up before your first set</b>
          <ol class="tight"><li>5 min easy cardio + a few dynamic moves (leg swings, arm circles, bodyweight squats).</li>
          <li>On the <b>first exercise for each muscle</b>, tap <b>${ic('info')}</b> for 2–3 light ramp-up sets worked out from today’s weight.</li>
          <li>Warm-up sets are <b>not logged</b> and never count toward your sets or progress — only log working sets.</li></ol>
          <button class="ghost sm" id="warmOk">Got it</button></div>`; })()}
    ${deload ? `<div class="card info small"><b>Light (deload) week.</b> ${deloadDay === 'later' ? 'Repeat day: half of last week’s weight, same reps, 70% of the sets.' : 'First day for these muscles this week: 80% of last week’s weight, half the reps, 70% of the sets. Later days that repeat these muscles: half the weight, same reps.'}</div>` : ''}
    ${!deload && goal === 'athletic' ? '<div class="card info small"><b>Athleticism (experimental).</b> Move every rep of the main lifts as fast as you can with good form, and end the set when the speed drops — even if reps are left.</div>' : ''}
    ${day.copied_from && (day.completed_at || day.started_at) ? `<div class="muted small mb6">${ic('history')} Logged before this hybrid version was made — shared history with the original, counted once.</div>` : ''}
    ${isHybrid(meso) ? '<div id="hybridCond"></div>' : ''}
    ${!deload && isHybrid(meso) ? '<div class="card info small"><b>Hybrid Athlete.</b> Legs 3 reps short, upper body about 2 — keep the weights heavy, that’s what holds muscle. Your ratings can trim sets but won’t add them. Warm-up first; cardio, sprints and jumps are at the bottom, after your lifts.</div>' : ''}
    ${!deload && goal === 'strength' ? '<div class="card info small"><b>Strength.</b> Heavy main lifts first while you’re fresh; rest 3–5 min between them. Never grind to failure.</div>' : ''}
    ${todayWarn.length ? `<details class="heads-up"><summary>${ic('alert')} ${esc(todayWarn[0].msg)}${todayWarn.length > 1 ? `&nbsp;·&nbsp;<span class="muted">+${todayWarn.length - 1} more</span>` : ''}</summary>${warnList(todayWarn)}</details>` : ''}
    ${wes.map(we => {
      if (isCardio(we)) return cardioCard(we);
      const ex = we.exercises; const n = Math.max(we.sets.length, we.target_sets || 0, 1);
      const p = prev[we.exercise_id];
      return `<div class="card${we.skipped_at ? ' skipped' : ''}" data-we="${we.id}" data-muscle="${esc(ex.muscle_group)}">
        <div class="row"><div class="grow"><h3>${esc(ex.name)} <span class="trend" data-trend="${we.id}"></span></h3>
          <div class="meta">${esc(ex.muscle_group)} · ${we.target_sets} × ${ex.rep_min}–${ex.rep_max} reps · ${deload ? 'light week' : effortShort(we.target_rir)}</div></div>
          ${infoBtn(we)}${!day.completed_at && !preview ? `<button class="ghost sm" data-replace="${we.id}" aria-label="Replace ${esc(ex.name)}" title="Replace exercise">${ic('swap')}</button>${skipBtn(we)}${removeBtn(we)}` : ''}</div>
        ${skipLine(we)}
        <button type="button" class="fold-line" data-unfold="${we.id}" aria-expanded="false"></button>
        ${coachLine(we)}
        <div class="sets"><div class="set-head"><div>#</div><div>${wLabel(ex)}</div><div>reps</div><div></div></div>
          ${Array.from({ length: n }, (_, i) => {
            const s = we.sets.find(x => x.set_index === i + 1) || {}; const sg = suggestionFor(we, i);
            const wVal = s.weight ?? sg?.weight ?? (ex.load_type !== 'weighted' && s.reps == null ? '' : '');
            // v1.23.1 (LOG-07 / UX-02): data-rir = the RIR this row holds — '' for a new set (logs the target), 'na' for an
            // older set logged without one (stays unrecorded; never back-filled with the target)
            return `<div class="set ${s.completed_at ? 'done' : ''} ${s._queued ? 'queued' : ''}" data-idx="${i + 1}" data-key="${we.id}:${i + 1}" data-sid="${esc(s.id || '')}" data-at="${s.completed_at || ''}" data-rir="${s.completed_at ? (s.rir ?? 'na') : ''}">
              <div class="n">${i + 1}</div>
              <div class="fld"><input type="number" inputmode="decimal" step="any" data-f="weight" aria-label="Set ${i + 1} weight (${wLabel(ex)})" value="${wVal ?? ''}" class="${s.weight == null && sg?.weight != null ? 'sug' : ''}" placeholder="${ex.load_type === 'weighted' ? 'weight' : '0'}"><span class="dir" data-dir="weight"></span></div>
              <div class="fld"><input type="number" inputmode="numeric" data-f="reps" aria-label="Set ${i + 1} reps" value="${s.reps ?? ''}" placeholder="${sg?.reps != null ? (sg.note?.includes('same reps') ? `${sg.reps}–${sg.reps + 1}` : sg.reps) : ex.rep_min + '–' + ex.rep_max}" data-sug="${sg?.reps ?? ''}"><span class="dir" data-dir="reps"></span></div>
              <button class="check" aria-label="Log set ${i + 1}" aria-pressed="${s.completed_at ? 'true' : 'false'}">✓</button></div>`;
          }).join('')}
        </div>
        ${rangeLine(we)}
        <div class="row mt8"><button class="ghost sm" data-addset>+ set</button><button class="ghost sm" data-rmset>− set</button>
          </div>
        <div class="muted tiny last-wk">${p?.sets.length ? (p.carried ? `last meso wk ${p.wk}: ` : p.back > 1 ? `wk ${p.wk} (last done): ` : 'last wk: ') + p.sets.map(s => `${fmt(s.weight)}×${s.reps ?? '–'}`).join(', ')
            : staleCarry[we.exercise_id] ? `${esc(staleCarry[we.exercise_id].mname)} wk ${staleCarry[we.exercise_id].wk} (${staleCarry[we.exercise_id].sets.map(s => `${fmt(s.weight)}×${s.reps ?? '–'}`).join(', ')}) — not in your last meso, so not used. Pick a fresh weight.`
            : `First time — pick a weight for ${ex.rep_min}–${ex.rep_max} reps${deload ? '' : `, ${effortText(we.target_rir)}`}`}</div>
        ${exFbOn ? `<div data-exrate="${we.id}">${exRateLine(we, exFb[we.id])}</div>` : ''}
        ${lastOfMuscle[ex.muscle_group] === we.id ? `<div data-rate="${esc(ex.muscle_group)}">${rateLine(ex.muscle_group, feedback[ex.muscle_group])}</div>` : ''}
      </div>`;
    }).join('')}
    ${isHybrid(meso) ? '<div id="hybridCardio"></div>' : ''}
    ${!day.completed_at && !preview ? `<button class="block add-ex" id="addEx">${ic('plus')} Add an exercise</button>` : ''}
    <div class="muted small rate-count" id="rateCount" role="status"></div><button class="primary block" id="finish">${day.completed_at ? 'Done' : 'Finish workout'}</button>
    ${!day.completed_at ? '<div class="spacer"></div><button class="ghost block" id="skipDay">Skip this workout</button>' : ''}`;

  // Muscle rated lines (v1.11): the muscle questions open on their own; exercise lines show their status (v1.21.15, below).
  function rateLine(m, f) {
    if (!f || needKeys(m).some(k => f[k] == null)) return '';
    const first = m === 'Cardio' ? `breathing ${RATINGS.breathing.opts[f.breathing].toLowerCase()}, ` : f.pump != null ? `pump ${RATINGS.pump.opts[f.pump].toLowerCase()}, ` : '';
    return `<button class="rated-line" data-open="${esc(m)}"><span>${ic('check')} ${esc(m)} overall · ${first}${RATINGS.workload.opts[f.workload].toLowerCase()}, joints ${RATINGS.joint_pain.opts[f.joint_pain].toLowerCase()}</span><span class="edit">${ic('pencil')}</span></button>`;
  }
  function exRated(we) { return !exFbOn || isCardio(we) || (exFb[we.id]?.workload != null && exFb[we.id]?.joint_pain != null); }
  // v1.21.14 (QA 1.21.13 F02): the rating opens as soon as the last set is ticked, even mid-save. If that set (or any
  // other) is then refused, say so on the exercise itself, not only on the row — the rating is kept either way.
  function markUnsaved(row) {
    const card = row?.closest('.card'); if (!card) return;
    const n = card.querySelectorAll('.set.failed').length; let el = card.querySelector('.ex-unsaved');
    if (!n) return el?.remove();
    if (!el) { el = document.createElement('div'); el.className = 'ex-unsaved small'; el.setAttribute('role', 'status');
      const last = [...card.querySelectorAll('.set')].pop(); last ? last.after(el) : card.appendChild(el); }   // right under the rows
    el.innerHTML = `${ic('alert')} ${n} set${n > 1 ? 's' : ''} didn’t save — <a href="#/settings">see Sync problems</a>`;
  }
  // v1.21.15 (QA 1.21.13 F04): every lift shows where its rating stands, without more pop-ups — rated (and whether
  // it's still waiting to sync), or "Rate this exercise" once its sets are done. Unfinished exercises show nothing.
  function exRateLine(we, f) {
    if (isCardio(we)) return '';
    if (ratingSaving.has(we.id)) return `<div class="rated-line saving" role="status"><span>${ic('check')} Saving rating…</span></div>`;
    if (f?.workload == null || f?.joint_pain == null)
      return rateReady && app.querySelector(`[data-we="${we.id}"] .set`) && exComplete(we) && !preview && !day.completed_at ? `<button class="rated-line todo" data-exopen="${we.id}"><span>${ic('alert')} Rate this exercise</span><span class="edit">${ic('pencil')}</span></button>` : '';
    return `<button class="rated-line" data-exopen="${we.id}"><span>${ic('check')} This exercise · ${RATINGS.workload.opts[f.workload].toLowerCase()}, joints ${RATINGS.joint_pain.opts[f.joint_pain].toLowerCase()}${f._queued ? ' · waiting to sync' : ''}</span><span class="edit">${ic('pencil')}</span></button>`;
  }
  // …and above Finish, how many of this workout's lifts are rated.
  function refreshRateStatus() {
    if (!exFbOn) return;
    const lifts = wes.filter(w => !isCardio(w) && !w.skipped_at);
    wes.filter(w => w.skipped_at).forEach(w => { const slot = app.querySelector(`[data-exrate="${w.id}"]`); if (slot) slot.innerHTML = ''; });
    for (const we of lifts) { const slot = app.querySelector(`[data-exrate="${we.id}"]`); if (slot) slot.innerHTML = exRateLine(we, exFb[we.id]); }
    const el = app.querySelector('#rateCount'); if (!el) return;
    const rated = lifts.filter(w => exFb[w.id]?.workload != null && exFb[w.id]?.joint_pain != null).length;
    // only while the workout is open; never on history
    el.textContent = !lifts.length || preview || day.completed_at ? '' : rated === lifts.length ? `All ${lifts.length} exercises rated` : `${rated} of ${lifts.length} exercises rated`;
    wireRate();
  }
  const wireRate = () => {
    $$('[data-open]').forEach(b => b.onclick = () => openRating(b.dataset.open, !isRated(b.dataset.open) && muscleComplete(b.dataset.open)));
    $$('[data-exopen]').forEach(b => b.onclick = () => { const we = wes.find(w => w.id === b.dataset.exopen);
      if (!exRated(we) && !exComplete(we)) return toast('Finish this exercise’s sets first — the rating opens automatically');
      openExRating(we, !exRated(we)); });
  };
  wireRate();

  // v1.20.7 (owner report: a rating pop-up got stuck): a muscle with no sets on screen is never "complete" — before,
  // an empty list counted as all done, so a save landing after you left the workout asked you to rate every muscle.
  // v1.21.17: skipped exercises don't hold a muscle back; a muscle is only rated if some set of it was actually done.
  const muscleComplete = m => { const sel = `[data-muscle="${CSS.escape(m)}"]`;
    const rows = $$(`.card${sel}:not(.skipped) .set`), trained = $$(`${sel} .set.done`).length > 0;
    return trained && rows.every(r => r.classList.contains('done')); };
  // ...and rating pop-ups only open while THIS workout is the screen you're on.
  // v1.20.11 hotfix: the Workout tab opens the workout in progress at "#/workout" (no id) — that counts too. 1.20.7 only
  // accepted "#/workout/<id>", so opened from the tab, rating pop-ups never appeared (owner report 2026-11-25).
  const onThisWorkout = () => { const [, page, id] = location.hash.split('/');
    return page === 'workout' && (!id || id === String(dayId)) && wes.some(w => app.querySelector(`[data-we="${w.id}"]`)); };
  // Progression indicator per exercise: best estimated strength today vs last time (doc §1.7).
  function exerciseTrend(we) {
    if (deload) return null;   // v1.21.3: lighter on purpose — no ▼ vs last week on the light week
    const card = app.querySelector(`[data-we="${we.id}"]`); if (!card) return null;
    if (isCardio(we)) { // cardio progression = session load (minutes × RPE) vs last time
      const cur = [...card.querySelectorAll('.set.done')].reduce((a, r) => a + L.cardioLoad({ minutes: r.querySelector('[data-f="duration"]').value, rpe: r.querySelector('[data-f="rpe"]').value }), 0);
      const p = prev[we.exercise_id]; const old = p ? p.sets.reduce((a, x) => a + L.cardioLoad({ minutes: x.duration_min, rpe: x.rpe }), 0) : 0;
      if (!cur || !old) return null;
      return { t: L.performanceTrend(cur, old), pct: (cur - old) / old * 100, vs: p.carried ? 'last meso' : 'last week', fresh: !!p.carried };
    }
    const cur = [...card.querySelectorAll('.set.done')].map(r => ({ weight: Number(r.querySelector('[data-f="weight"]').value) || 0,
      reps: Number(r.querySelector('[data-f="reps"]').value), rir: we.target_rir })).filter(x => x.reps);
    const p = prev[we.exercise_id]; if (!cur.length || !p?.sets.length) return null;
    const a = L.bestE1rm(cur, we.exercises, bwD()), b = L.bestE1rm(p.sets.map(x => ({ ...x, rir: x.rir ?? p.rir })), we.exercises, bwD());
    if (a == null || b == null) return null;
    // v1.20.4: a flat estimate usually means you did exactly the plan (one more rep, one rep closer to failure) — say so.
    const ch = L.rawChange(cur, p.sets);
    // v1.21.18 (owner request): heavier on set 1 with fewer reps is not shown as ▼ "fell short".
    const heavier = we.exercises.load_type !== 'assisted' && (ch?.weight || 0) > 0;
    return { t: L.performanceTrend(a, b), pct: (a - b) / b * 100, vs: p.carried ? 'last meso' : 'last week', change: L.changeLabel(ch, unit()), heavier, fresh: !!p.carried };
  }
  // ▲ beat the plan · ▼ fell short · ● on plan (estimate within ±1%): shows what changed instead of "0.0%".
  // v1.21.18: ▼ only when you really fell short — heavier weight with fewer reps reads "● Heavier · +5 lb, −2 reps/set".
  // v1.21.18: … nor in week 1 of a new meso compared with the end of the last one ("● New meso").
  const heavierDip = tr => tr.t < 0 && (tr.heavier || tr.fresh);
  const trendText = tr => heavierDip(tr) ? `${tr.fresh && !tr.heavier ? 'New meso' : 'Heavier'}${tr.change ? ` · ${tr.change}` : ''}` : tr.t === 0 && tr.change != null ? (tr.change ? `On plan · ${tr.change}` : 'Same as last time')
    : `${tr.pct > 0 ? '+' : ''}${tr.pct.toFixed(1)}%`;
  const trendHtml = tr => !tr ? '' : `<span class="pill ${tr.t > 0 ? 'on' : heavierDip(tr) ? 'plan' : tr.t < 0 ? 'bad' : tr.change ? 'plan' : ''}" title="vs ${tr.vs}${(tr.t === 0 && tr.change != null) || heavierDip(tr) ? ` · strength estimate ${tr.pct > 0 ? '+' : ''}${tr.pct.toFixed(1)}%` : ''}">${tr.t > 0 ? '▲' : tr.t < 0 && !heavierDip(tr) ? '▼' : '●'} ${trendText(tr)}</span>`;
  const exComplete = we => { const c = app.querySelector(`[data-we="${we.id}"]`); return !!c && !c.classList.contains('skipped') && [...c.querySelectorAll('.set')].every(r => r.classList.contains('done')); };
  function refreshTrend(we) { const el = app.querySelector(`[data-trend="${we.id}"]`); if (el) el.innerHTML = exComplete(we) ? trendHtml(exerciseTrend(we)) : ''; }
  const isRated = m => !!feedback[m] && needKeys(m).every(k => feedback[m][k] != null);
  const exsOf = m => wes.filter(w => !isCardio(w) && w.exercises.muscle_group === m);

  // v1.21.20 (owner request): the muscle's joint pain is no longer asked — it's the worst joint pain from that muscle's
  // exercises today (the same thing, asked twice). The muscle's workload is still asked (all of today's sets together can
  // be harder than any one exercise) but starts on the hardest exercise answer, so most days it's already right.
  // Exercise ratings that aren't in yet, cardio, and phones without exercise ratings keep the old questions.
  const exAnswers = (m, extra = {}) => exsOf(m).filter(w => !w.skipped_at).map(w => extra[w.id] || exFb[w.id]).filter(x => x && x.workload != null);
  const worst = (xs, k) => xs.length ? Math.max(...xs.map(x => x[k] ?? 0)) : null;
  const deriveJoint = m => m !== 'Cardio' && exFbOn;
  const askKeys = m => rateKeys(m).filter(k => !(deriveJoint(m) && k === 'joint_pain'));
  // v1.22.1 (audit 2026-12-08 F01/F03): the muscle's joint pain is the CURRENT worst of today's rated, non-skipped exercises —
  // what the screen says it is — so it follows a re-rating or a skip in BOTH directions (correcting a mistaken "A lot" to
  // "None" lowers it). Compatibility rule: a value that was NOT derived — the stored muscle value was higher than the worst
  // exercise answer before this change (entered directly: the old question, or before any exercise was rated) — is kept
  // as a floor and only ever raised, never erased by an exercise rating. Only that one column changes: a targeted UPDATE
  // of this day's row for this muscle, never an upsert of a partial row, so pump, workload, soreness, performance and
  // "adjusted" stay exactly as they are. Offline, it waits in the same ordered queue as the rating it follows; a row that
  // no longer exists is kept aside (Sync problems), not recreated.
  async function syncDerivedJoint(m, prevWorst) {
    if (!deriveJoint(m) || !isRated(m)) return;
    const now = worst(exAnswers(m), 'joint_pain'), stored = feedback[m].joint_pain ?? null;
    const derived = stored == null || (prevWorst != null && stored <= prevWorst);
    const j = derived ? now : now == null ? stored : Math.max(stored, now);
    if (j == null || j === stored) return;
    const r = await durableWrite({ kind: 'update', table: 'muscle_feedback', values: { joint_pain: j }, eq: { workout_day_id: dayId, muscle_group: m } });
    if (r === 'failed') return;
    feedback[m] = { ...feedback[m], joint_pain: j, _queued: r === 'queued' };
    const ms = app.querySelector(`[data-rate="${CSS.escape(m)}"]`); if (ms) ms.innerHTML = rateLine(m, feedback[m]);
  }
  const jointLine = (m, v) => `<div class="fb-row derived" data-derived="joint_pain"><label>${RATINGS.joint_pain.label}</label><div class="small"><b class="dj">${v == null ? '—' : esc(RATINGS.joint_pain.opts[v])}</b> <span class="muted tiny">the worst of today's ${esc(m)} exercises</span></div></div>`;
  // Per-exercise rating (v1.10): workload + joint pain for THIS exercise, asked after its last set.
  // One sheet per finished exercise (v1.11). When it was the last exercise for its muscle, the muscle-as-a-whole
  // questions are on the same sheet, so a muscle with one exercise is one pop-up, not two.
  // "All normal" = Pretty good + no joint pain, saved in one tap. Pump stays whatever you picked (or not rated).
  function openExRating(we, required = true, withMuscle = null) {
    const m = we.exercises.muscle_group;
    if (withMuscle == null) withMuscle = required && muscleComplete(m) && !isRated(m) && exsOf(m).every(w => w.id === we.id || exRated(w) || w.skipped_at);   // v1.21.17: a skipped one doesn't hold the fold back
    const f = { ...(exFb[we.id] || {}) }, g = { ...(feedback[m] || {}) }, touched = {};
    const solo = exsOf(m).length === 1;                 // one exercise: the muscle answers follow the exercise's
    const tr = exComplete(we) ? exerciseTrend(we) : null;
    const others = exsOf(m).filter(w => w.id !== we.id);
    openSheet(`<h3>${esc(we.exercises.name)}</h3>
      ${tr ? `<div class="mover rate-trend"><span>vs ${tr.vs}</span>${trendHtml(tr)}</div>` : ''}
      <button type="button" class="allnormal" id="allNormal">✓ All normal <span>pretty good, no joint pain</span></button>
      <div class="rate-h">This exercise</div>
      ${['workload', 'joint_pain'].map(k => `<div class="fb-row"><label>${RATINGS[k].label}</label>${segHtml(k, f[k], 'data-s="e"')}</div>`).join('')}
      ${withMuscle ? `<div class="rate-h">${esc(m)} overall today</div>
        <div class="muted small">All of today's ${esc(m)} work together — sets next week come from this.${others.length ? ` Also today: ${others.map(w => esc(w.exercises.name)).join(', ')}.` : ''}</div>
        ${askKeys(m).map(k => `<div class="fb-row" data-row="${k}"><label>${RATINGS[k].label}${OPTIONAL[k] ? ' <span class="muted tiny">(optional)</span>' : ''}</label>${segHtml(k, g[k], 'data-s="m"')}${k === 'workload' && !solo ? '<div class="muted tiny">Starts on your hardest exercise — change it if all the sets together felt harder.</div>' : ''}</div>`).join('')}
        ${deriveJoint(m) ? jointLine(m, null) : ''}` : ''}
      <div class="spacer"></div><button class="primary block" id="saveExRate">Save</button>
      ${required ? '<button class="ghost block" id="later">Not now</button>' : '<button class="ghost block" id="later">Cancel</button>'}`, panel => {
      const pick = (sec, k, v) => {
        (sec === 'e' ? f : g)[k] = v;
        panel.querySelectorAll(`[data-s="${sec}"][data-k="${k}"]`).forEach(x => x.classList.toggle('on', +x.dataset.v === v));
      };
      const otherAns = () => exAnswers(m).filter(x => x.workout_exercise_id !== we.id);
      const mine = () => f.workload == null ? [] : [{ workload: f.workload, joint_pain: f.joint_pain }];
      const syncMuscle = () => {   // v1.21.20: muscle workload starts on the hardest exercise; joint pain = the worst
        if (!withMuscle) return;
        const all = [...otherAns(), ...mine()];
        if (!touched.workload && all.length) pick('m', 'workload', worst(all, 'workload'));
        if (deriveJoint(m)) { const j = f.joint_pain == null && !otherAns().length ? null : worst([...otherAns(), { joint_pain: f.joint_pain ?? 0 }], 'joint_pain');
          g.joint_pain = j; const el = panel.querySelector('[data-derived="joint_pain"] .dj'); if (el) el.textContent = j == null ? '—' : RATINGS.joint_pain.opts[j]; }
        else if (solo && !touched.joint_pain && f.joint_pain != null) pick('m', 'joint_pain', f.joint_pain);
      };
      panel.querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
        const sec = b.dataset.s, k = b.dataset.k, v = +b.dataset.v; pick(sec, k, v);
        if (sec === 'm') touched[k] = true; else syncMuscle();
      });
      syncMuscle();
      const save = async () => {
        if (f.workload == null || f.joint_pain == null) return toast('Pick workload and joint pain for this exercise', true);
        if (withMuscle && needKeys(m).some(k => g[k] == null)) {
          const miss = needKeys(m).find(k => g[k] == null), row = panel.querySelector(`[data-row="${miss}"]`);
          if (row) { row.classList.add('need'); row.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
          return toast(`Pick ${RATINGS[miss].label.toLowerCase()} for ${m} to finish`, true);
        }
        const exVals = { workout_exercise_id: we.id, workload: f.workload, joint_pain: f.joint_pain, updated_at: new Date().toISOString() };
        ratingSaving.add(we.id); refreshRateStatus();   // v1.21.15: "Saving rating…" until it's stored (it can wait behind set saves)
        const r1 = await durableWrite({ kind: 'upsert', table: 'exercise_feedback', values: exVals, onConflict: 'workout_exercise_id' });
        ratingSaving.delete(we.id);
        if (r1 === 'failed') return refreshRateStatus();
        const prevWorst = worst(exAnswers(m), 'joint_pain');   // before this answer replaces the old one (F01 compatibility rule)
        const row = { ...(exFb[we.id] || {}), ...exVals, _queued: r1 === 'queued' };
        exFb[we.id] = row;
        if (withMuscle) {
          const payload = { workout_day_id: dayId, muscle_group: m }; rateKeys(m).forEach(k => payload[k] = g[k]);
          const r2 = await durableWrite({ kind: 'upsert', table: 'muscle_feedback', values: payload, onConflict: 'workout_day_id,muscle_group' });
          if (r2 === 'failed') return;
          feedback[m] = { ...(feedback[m] || {}), ...payload, _queued: r2 === 'queued' };
          if ((r1 === 'queued' || r2 === 'queued') && !storageAtRisk) toast('No signal — rating saved on your phone, it will sync automatically');
          const ms = app.querySelector(`[data-rate="${CSS.escape(m)}"]`); if (ms) ms.innerHTML = rateLine(m, feedback[m]);
        } else if (deriveJoint(m) && isRated(m)) await syncDerivedJoint(m, prevWorst);   // re-rated after the muscle: follow it (up or down)
        closeSheet();
        refreshRateStatus(); enforceRatings();
      };
      panel.querySelector('#allNormal').onclick = () => {
        pick('e', 'workload', 1); pick('e', 'joint_pain', 0);
        if (withMuscle) { syncMuscle(); if (!deriveJoint(m)) pick('m', 'joint_pain', 0); }
        save();
      };
      const later = panel.querySelector('#later'); if (later) later.onclick = () => { if (required) { notNow.add('ex:' + we.id); if (withMuscle) notNow.add('m:' + m); } closeSheet(); };
      panel.querySelector('#saveExRate').onclick = save;
    }, required);
  }

  // required = locked: can't dismiss or move on until all three are answered. Editing later via ✎ is not locked.
  function openRating(m, required = true) {
    const f = { ...(feedback[m] || {}) };
    if (!feedback[m] && m !== 'Cardio' && exsOf(m).length === 1 && exFb[exsOf(m)[0].id]) {   // one exercise: start from its rating
      const e1 = exFb[exsOf(m)[0].id]; f.workload ??= e1.workload; f.joint_pain ??= e1.joint_pain; }
    // v1.21.20: workload starts on the hardest exercise answer; joint pain is the worst exercise answer (not asked)
    const xs = m === 'Cardio' ? [] : exAnswers(m);
    if (xs.length) f.workload ??= worst(xs, 'workload');
    const dj = deriveJoint(m) && xs.length > 0;
    if (dj) f.joint_pain = worst(xs, 'joint_pain');
    const exs = m === 'Cardio' ? wes.filter(isCardio) : wes.filter(w => !isCardio(w) && w.exercises.muscle_group === m);
    openSheet(`<h3>${esc(m)} overall today</h3>
      <div class="muted small">${required ? 'All of today’s ' + esc(m) + ' work together — sets next week come from this.' : 'Adjust your ratings.'}</div>
      <button type="button" class="allnormal" id="allNormal">✓ All normal <span>pretty good, no joint pain</span></button>
      <div class="card box-tight"><div class="muted tiny">Progression</div>
        ${exs.map(w => { const tr = exComplete(w) ? exerciseTrend(w) : null;
          const ef = exFb[w.id], er = ef?.workload != null ? ` <span class="muted tiny">· ${RATINGS.workload.opts[ef.workload].toLowerCase()}, joints ${RATINGS.joint_pain.opts[ef.joint_pain].toLowerCase()}</span>` : '';
          return `<div class="mover"><span>${esc(w.exercises.name)}${er}</span>${tr ? trendHtml(tr) : `<span class="muted tiny">${exComplete(w) ? 'no history yet' : 'not finished'}</span>`}</div>`; }).join('')}</div>
      ${rateKeys(m).filter(k => !(dj && k === 'joint_pain')).map(k => `<div class="fb-row" data-row="${k}"><label>${RATINGS[k].label}${OPTIONAL[k] ? ' <span class="muted tiny">(optional)</span>' : ''}</label>${segHtml(k, f[k])}</div>`).join('')}
      ${dj ? jointLine(m, f.joint_pain) : ''}
      <div class="spacer"></div><button class="primary block" id="saveRate">Save</button>
      ${required ? '<button class="ghost block" id="later">Not now</button>' : '<button class="ghost block" id="later">Cancel</button>'}`, panel => {
      panel.querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
        f[b.dataset.k] = +b.dataset.v;
        panel.querySelectorAll(`[data-k="${b.dataset.k}"]`).forEach(x => x.classList.toggle('on', x === b));
      });
      const later = panel.querySelector('#later'); if (later) later.onclick = () => { if (required) notNow.add('m:' + m); closeSheet(); };
      panel.querySelector('#allNormal').onclick = () => {
        [['workload', xs.length ? Math.max(1, worst(xs, 'workload')) : 1], ...(dj ? [] : [['joint_pain', 0]])].forEach(([k, v]) => { f[k] = v; panel.querySelectorAll(`[data-k="${k}"]`).forEach(x => x.classList.toggle('on', +x.dataset.v === v)); });
        panel.querySelector('#saveRate').click();
      };
      panel.querySelector('#saveRate').onclick = async () => {
        const miss = needKeys(m).find(k => f[k] == null);
        if (miss) { const r = panel.querySelector(`[data-row="${miss}"]`); if (r) { r.classList.add('need'); r.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
          return toast(`Pick ${RATINGS[miss].label.toLowerCase()} to finish`, true); }
        const payload = { workout_day_id: dayId, muscle_group: m }; rateKeys(m).forEach(k => payload[k] = f[k]);
        const res = await durableWrite({ kind: 'upsert', table: 'muscle_feedback', values: payload, onConflict: 'workout_day_id,muscle_group' });
        if (res === 'failed') return;
        const row = feedback[m] = { ...(feedback[m] || {}), ...payload, _queued: res === 'queued' }; closeSheet();
        if (res === 'queued' && !storageAtRisk) toast('No signal — rating saved on your phone, it will sync automatically');
        const slot = app.querySelector(`[data-rate="${CSS.escape(m)}"]`); if (slot) slot.innerHTML = rateLine(m, row);
        wireRate();
        enforceRatings();
      };
    }, required);
  }
  // Any muscle whose sets are all done but isn't rated gets the locked prompt.
  // "Not now" on a rating pop-up: don't ask again after every set — Finish still asks for anything left unrated.
  const notNow = new Set();
  function enforceRatings() {
    if (!sheet.hidden || !onThisWorkout()) return;
    const we = wes.find(w => exComplete(w) && !exRated(w) && !notNow.has('ex:' + w.id));
    if (we) return openExRating(we, true);
    const m = groups.find(x => muscleComplete(x) && !isRated(x) && !notNow.has('m:' + x));
    if (m) openRating(m, true);
  }

  // Small ▲ / = / ▼ next to weight and reps: this set vs the same set last time (last week, or last meso in week 1).
  // Uses what's typed, or the suggestion if nothing is typed yet. Green = progress, amber = backed off
  // (assisted lifts: less assistance is progress).
  function updateDirs(we, row) {
    const p = prev[we.exercise_id], ex = we.exercises;
    const old = p?.sets.length ? L.prevSetFor(p.sets, +row.dataset.idx) : null;   // R75-02b: by set_index, like baseFor
    const vs = p?.carried ? 'last meso' : 'last week';
    [['weight', ex.load_type === 'assisted'], ['reps', false]].forEach(([f, invert]) => {
      const el = row.querySelector(`[data-dir="${f}"]`), inp = row.querySelector(`[data-f="${f}"]`); if (!el) return;
      const raw = inp.value !== '' ? inp.value : f === 'reps' ? inp.dataset.sug : '';
      const was = old ? (f === 'weight' ? (old.weight ?? (ex.load_type === 'weighted' ? null : 0)) : old.reps) : null;
      if (raw === '' || raw == null || was == null) { el.className = 'dir'; el.textContent = ''; el.removeAttribute('title'); return; }
      const d = Number(raw) - Number(was);
      const dir = Math.abs(d) < 1e-9 ? 'level' : d > 0 ? 'up' : 'down';
      const good = dir === 'level' ? 'level' : (dir === 'up') !== invert ? 'good' : 'back';
      let cls = good, note = '';
      if (deload && dir === 'down') { cls = 'level'; note = ' — light week, lighter on purpose'; }
      // v1.21.18 (owner request): week 1 of a new meso vs the end of the last one — starting lower is the plan, never orange.
      if (p?.carried && cls === 'back') { cls = 'level'; note = ' — new meso, starts lighter on purpose'; }
      // Fewer reps at a heavier weight is what adding weight looks like — never an orange ▼ (v1.21.18, owner request;
      // before, it stayed orange unless load × reps held within 1%). Assisted lifts are excluded: more assistance is easier.
      if (f === 'reps' && dir === 'down' && ex.load_type !== 'assisted' && old?.weight != null) {
        const wNow = Number(row.querySelector('[data-f="weight"]').value || old.weight);
        if (wNow > Number(old.weight)) {
          const perf = (w, r) => w * (1 + r / 30), now = perf(wNow, Number(raw)), then = perf(Number(old.weight), Number(old.reps));
          cls = 'level'; note = ` — heavier weight, so fewer reps is expected${now >= then * 1.005 ? ' (overall performance is up)' : now >= then * 0.99 ? ' (overall performance is the same)' : ''}`;
        }
      }
      el.className = `dir ${cls}`; el.textContent = dir === 'up' ? '▲' : dir === 'down' ? '▼' : '=';
      el.title = `${f === 'weight' ? 'Weight' : 'Reps'} ${dir === 'level' ? 'same as' : dir + ' vs'} ${vs} (${fmt(was)} → ${fmt(raw)})${note}`;
      el.setAttribute('aria-label', el.title);
    });
  }

  // v1.23.1 (owner rule, review R75): RIR is the prescribed effort, never a number you correct — you correct the reps.
  // A new set logs the target; an already-logged row keeps the RIR it holds ('na' = logged without one, stays null).
  function rirFor(row) {
    const we = wes.find(w => w.id === row.closest('[data-we]')?.dataset.we); if (!we || isCardio(we)) return null;
    if (row.dataset.rir === 'na') return null;
    return row.dataset.rir !== '' && row.dataset.rir != null ? Number(row.dataset.rir) : (we.target_rir ?? null);
  }
  // v1.23.1 (UX-01 / UX-17): the ✓ says exactly what it will log, and whether the set is already logged
  function labelCheck(we, row) {
    const b = row.querySelector('.check'); if (!b) return;
    if (isCardio(we)) { const d = row.classList.contains('done'); b.setAttribute('aria-pressed', String(d)); b.setAttribute('aria-label', d ? `Bout ${row.dataset.idx} logged — tap to undo` : `Log bout ${row.dataset.idx}`); return; }
    const w = row.querySelector('[data-f="weight"]')?.value, r = row.querySelector('[data-f="reps"]'), reps = r?.value || r?.dataset.sug || '';
    const rir = rirFor(row), done = row.classList.contains('done');
    b.setAttribute('aria-pressed', String(done));
    b.setAttribute('aria-label', done ? `Set ${row.dataset.idx} logged — tap to undo` : `Log set ${row.dataset.idx}: ${w ? `${w} ${unit()} × ` : ''}${reps || '?'} reps${rir != null ? ` at ${rir} RIR` : ''}`);
  }
  // v1.32.1 (UX-LOG-01): a logged set is announced to screen readers with its numbers, without a visible toast
  const announce = msg => { let el = document.getElementById('logLive');
    if (!el) { el = document.createElement('div'); el.id = 'logLive'; el.className = 'sr-only'; el.setAttribute('aria-live', 'polite'); app.appendChild(el); }
    el.textContent = ''; setTimeout(() => { el.textContent = msg; }, 50); };
  function wireSet(we, row) {
    if (isCardio(we)) return wireCardio(we, row);
    // WL-001 (#115 refinement): remember (in memory, not in the page) the suggestion the row opened with, so a weight change that has no valid
    // estimate can clear it (never leave reps computed for another weight) and going back to that weight restores it
    { const w0 = row.querySelector('[data-f="weight"]'), r0 = row.querySelector('[data-f="reps"]');
      if (w0 && r0) { r0._w0 = w0.value; r0._sug0 = r0.dataset.sug ?? ''; r0._ph0 = r0.placeholder; } }
    labelCheck(we, row);
    row.addEventListener('input', () => labelCheck(we, row));
    updateDirs(we, row);
    const payloadFor = done => {
      const wIn = row.querySelector('[data-f="weight"]'), rIn = row.querySelector('[data-f="reps"]');
      const weight = wIn.value === '' ? null : Number(wIn.value), reps = rIn.value === '' ? null : Number(rIn.value);
      return { workout_exercise_id: we.id, set_index: +row.dataset.idx, weight: weight == null ? (we.exercises.load_type === 'weighted' ? null : 0) : toLb(weight),
        // v1.23.1 (audit LOG-07 / UX-19, owner rule): you aim each set at the target reps-left, so logging a set records
        // that target as its RIR (the button says so) with the reps you actually did — any number, never truncated to the
        // range. An older set logged without RIR stays unrecorded (data-rir "na") — history is never back-filled.
        reps, rir: rirFor(row),
        completed_at: done ? (row.dataset.at || new Date().toISOString()) : null, based_on: row.dataset.sid || null };   // v1.21.2: the server row this edit came from
    };
    const sigOf = p => JSON.stringify({ ...p, based_on: undefined });   // v1.21.2: learning the row id isn't a change
    if (row.classList.contains('done')) row.dataset.saved = sigOf(payloadFor(true)); // what the server already has
    const save = async (markDone, want) => {
      const wIn = row.querySelector('[data-f="weight"]'), rIn = row.querySelector('[data-f="reps"]');
      // v1.32.1 (owner decision 2026-12-22, UX-LOG-01): one ✓ logs one set. A blank reps box logs the suggested reps it
      // shows (the ✓'s label says the exact numbers); typed reps are logged exactly as typed. Replaces v1.23.1's
      // "tap ✓ again". No suggestion, or a weighted lift with no weight → it still asks (below), never invents a number.
      if (markDone && rIn.value === '' && rIn.dataset.sug && !row.classList.contains('done')) { rIn.value = rIn.dataset.sug; labelCheck(we, row); updateDirs(we, row); }
      const weight = wIn.value === '' ? null : Number(wIn.value), reps = rIn.value === '' ? null : Number(rIn.value);
      const done = want != null ? want : markDone ? !row.classList.contains('done') : row.classList.contains('done');
      if (markDone && done && reps == null) { rIn.focus(); return toast('Enter reps first', true); }
      if (markDone && done && weight == null && we.exercises.load_type === 'weighted') return toast('Enter the weight first', true);
      if (!markDone && weight == null && reps == null) return;
      const payload = payloadFor(done);
      const sig = sigOf(payload);
      if (!markDone && want == null && sig === row.dataset.saved) return;   // nothing changed → no request
      if (row.dataset.busy) {                                       // a save is in flight: keep the latest on the phone now, send it once that lands
        row.dataset.again = done ? 'done' : 'open'; queueOnly(payload); row.classList.toggle('done', done);
        refreshRateStatus();
        if (markDone && done) enforceRatings();                     // v1.21.13: a last-set ✓ tapped mid-save still asks for the rating
        return; }
      row.dataset.busy = '1'; row.dataset.key = setKey(payload); row.classList.remove('failed', 'queued'); row.classList.add('saving');
      const res = await saveSet(payload);
      delete row.dataset.busy; row.classList.remove('saving');
      if (res === 'failed') { row.classList.add('failed'); markUnsaved(row);
        // v1.21.12 (QA 1.21.11 P1/P2): an edit made during the refused save is newer and may be valid — send it now
        // rather than leave the flag to fire on some later save.
        if (row.dataset.again) { const w = row.dataset.again === 'done'; delete row.dataset.again; return save(false, w); }
        return; }
      if (res === 'queued') { row.classList.add('queued'); if (markDone && done && !storageAtRisk) toast('No signal — saved on your phone, will sync automatically'); }
      row.dataset.saved = sig; markUnsaved(row);
      if (row.dataset.again) { const w = row.dataset.again === 'done'; delete row.dataset.again; return save(false, w); }
      row.dataset.at = payload.completed_at || ''; wIn.classList.remove('sug');
      row.classList.toggle('done', done);
      if (markDone && done) { haptic(); row._loggedAt = Date.now(); announce(`Logged set ${row.dataset.idx}: ${fmtSet(row)}`); }
      updateDirs(we, row);
      const m = we.exercises.muscle_group;
      refreshTrend(we); refreshRateStatus();
      // Notice every time a finished set is under last week (orange ▼) — not just the first time.
      const behind = markDone && done ? [...row.querySelectorAll('.dir.back')].map(el => el.title).filter(Boolean) : [];
      const setNote = behind.length ? `Set ${row.dataset.idx}: ${behind.join(' · ')}.` : '';
      if (markDone && done && exComplete(we)) { const tr = exerciseTrend(we);
        const exNote = tr ? `${we.exercises.name}: ${tr.t > 0 ? '▲ up' : heavierDip(tr) ? '●' : tr.t < 0 ? '▼ down' : '●'} ${trendText(tr)} vs ${tr.vs}` : '';
        if ((setNote || exNote) && !muscleComplete(m)) toast([setNote, exNote].filter(Boolean).join(' '), false, setNote ? 4000 : 1800);
        else if (setNote) toast(setNote, false, 4000); }
      else if (setNote) toast(`${setNote} One set under last week is fine — rest a little longer and aim to match it next set.`, false, 4000);
      if (done && (markDone || want)) enforceRatings();          // v1.21.13: also after a mid-save ✓ is sent
    };
    // v1.32.1: a second tap right after a ✓ logged the set (a double tap) doesn't undo it; a deliberate later tap still does
    row.querySelector('.check').onclick = () => { if (row.classList.contains('done') && Date.now() - (row._loggedAt || 0) < 700) return; save(true); };
    row.querySelectorAll('.dir').forEach(el => el.onclick = e => { if (!el.title) return; e.preventDefault(); e.stopPropagation(); toast(el.title, false, 3000); });
    row.querySelectorAll('input').forEach(i => { i.oninput = () => { i.classList.remove('sug'); if (i.dataset.f === 'weight') { i.dataset.typed = '1'; retarget(we, row); } updateDirs(we, row); }; i.onchange = () => save(false); });
    row.querySelector('[data-f="weight"]').addEventListener('change', () => {
      const wIn = row.querySelector('[data-f="weight"]'), r = targetFor(we, +row.dataset.idx - 1, wIn.value);
      const last = baseFor(we, +row.dataset.idx - 1), lastW = last?.weight != null ? Number(last.weight) : null;   // already in display units
      // Weight/reps audit (owner 2026-12-31): the automatic ~5 % cap is not a rule against choosing more yourself, so a
      // routine step (40 → 42.5, 200 → 210) gets no warning. Only a likely typo or a genuinely big jump gets a note.
      const wn = L.manualWeightNote(lastW, wIn.value, we.exercises, unit());
      wIn.classList.toggle('odd', wn?.kind === 'high' || wn?.kind === 'low');
      if (wn) toast(wn.text, wn.kind !== 'big', 4000);
      else if (r?.note) toast(r.note, false, 4000);
      // carry the new weight to later open sets that are still on the suggested weight — or empty (v1.21.20, owner
      // report: an exercise with no history had nothing suggested, so nothing carried). A weight you typed yourself on a
      // later set, and a finished set, are never touched. Carried weights stay "suggested", so they keep following.
      let n = row.nextElementSibling;
      for (; n; n = n.nextElementSibling) { const nw = n.querySelector('[data-f="weight"]');
        if (!nw || n.classList.contains('done') || nw.dataset.typed) continue;
        if (nw.classList.contains('sug') || nw.value === '') { nw.value = wIn.value; nw.classList.add('sug'); retarget(we, n); updateDirs(we, n); } }
    });
  }
  // New weight → new reps target ("lo–hi") in the reps box placeholder; the ✓ button fills in lo if left empty.
  function retarget(we, row) {
    const wIn = row.querySelector('[data-f="weight"]'), rIn = row.querySelector('[data-f="reps"]');
    if (row.classList.contains('done') || wIn.value === '') return;
    const r = targetFor(we, +row.dataset.idx - 1, wIn.value);
    if (!r) {
      // WL-001: no estimate for this weight (a light week, or no comparable set last time). Back on the weight the row
      // opened with → its own suggestion again; any other weight → the rep range and no number, so ✓ asks for the
      // reps instead of logging reps that were worked out for a different weight.
      const same = rIn._w0 != null && rIn._w0 !== '' && Math.abs(Number(wIn.value) - Number(rIn._w0)) < 1e-9;
      if (same) { rIn.placeholder = rIn._ph0; if (rIn._sug0) rIn.dataset.sug = rIn._sug0; else delete rIn.dataset.sug; }
      else { const ex = we.exercises; rIn.placeholder = `${ex.rep_min}–${ex.rep_max}`; delete rIn.dataset.sug; }
      labelCheck(we, row); return;
    }
    // Weight/reps audit (owner 2026-12-31): an estimate outside the rep range is never shown as the target or logged by
    // ✓ — the box shows the prescribed range and ✓ asks for the reps you did. Typed reps are never touched.
    rIn.placeholder = r.placeholder;
    if (r.sug != null) rIn.dataset.sug = r.sug; else delete rIn.dataset.sug;
    labelCheck(we, row);
  }
  function wireCardio(we, row) {
    // v1.21.12 (QA 1.21.11 P1): same durable path as lifting sets — a change or ✓ made while a save is in flight goes
    // on the phone at once (queueOnly) and is sent once that save lands, so a reload or closed app can't lose it.
    const save = async (markDone, want) => {
      const dIn = row.querySelector('[data-f="duration"]'), rIn = row.querySelector('[data-f="rpe"]');
      const duration = dIn.value === '' ? null : Number(dIn.value), rpe = rIn.value === '' ? null : Math.max(0, Math.min(10, Math.round(Number(rIn.value))));
      // v1.26.0 (CAR-03): a machine number that's off (e.g. 40 mph) is caught here, before anything is sent
      const cm = cmRead(row.closest('[data-we]').dataset.cm, row);
      row.querySelectorAll('[data-m]').forEach(i => i.dataset.m === cm.error ? i.setAttribute('aria-invalid', 'true') : i.removeAttribute('aria-invalid'));
      if (cm.error) { const bad = row.querySelector(`[data-m="${cm.error}"]`); bad?.closest('details')?.setAttribute('open', ''); return toast(cm.message, true); }
      const done = want != null ? want : markDone ? !row.classList.contains('done') : row.classList.contains('done');
      // v1.21.16: the server only takes 0 < minutes ≤ 600 — say so here instead of sending a save it will refuse
      if (duration != null && !(duration > 0 && duration <= 600)) { dIn.setAttribute('aria-invalid', 'true'); return toast('Minutes must be more than 0 (up to 600)', true); }
      dIn.removeAttribute('aria-invalid');
      if (markDone && done && !duration) return toast('Enter the minutes', true);   // v1.26.0 (CAR-03): RPE is optional
      if (!markDone && want == null && duration == null && rpe == null) return saveMeasures(we, row);
      if (!markDone) saveMeasures(we, row);   // typed numbers are taken now: a redraw after the set's save can't lose them
      const payload = { workout_exercise_id: we.id, set_index: +row.dataset.idx, duration_min: duration, rpe,
        weight: null, reps: null, completed_at: done ? (row.dataset.at || new Date().toISOString()) : null, based_on: row.dataset.sid || null };
      if (row.dataset.busy) { row.dataset.again = done ? 'done' : 'open'; queueOnly(payload); row.classList.toggle('done', done);
        if (markDone && done) enforceRatings(); return; }
      row.dataset.busy = '1'; row.classList.remove('failed', 'queued'); row.classList.add('saving');
      row.dataset.key = setKey(payload);
      const res = await saveSet(payload);
      delete row.dataset.busy; row.classList.remove('saving');
      if (res === 'failed') { row.classList.add('failed'); markUnsaved(row);
        // v1.21.12 (QA 1.21.11 P1/P2): an edit made during the refused save is newer and may be valid — send it now
        // rather than leave the flag to fire on some later save.
        if (row.dataset.again) { const w = row.dataset.again === 'done'; delete row.dataset.again; return save(false, w); }
        return; }
      if (res === 'queued') row.classList.add('queued');
      markUnsaved(row);
      row.dataset.at = payload.completed_at || '';
      if (row.dataset.again) { const w = row.dataset.again === 'done'; delete row.dataset.again; return save(false, w); }
      row.classList.toggle('done', done);
      refreshTrend(we); refreshRateStatus();
      if ((markDone || want) && done) enforceRatings();
      if (markDone || want != null) saveMeasures(we, row);   // the bout's done / not done (skipped if the screen was redrawn)
    };
    row._cmSave = save;
    row.querySelector('.check').onclick = () => save(true);
    row.querySelectorAll('input').forEach(i => i.onchange = () => save(false));
  }
  // v1.26.0 (CAR-03): the typed machine numbers of one bout → stored values (or the field that's off)
  function cmRead(mk, row) {
    const typed = Object.fromEntries([...row.querySelectorAll('[data-m]')].map(i => [i.dataset.m, i.value]));
    return CM.parse(mk, typed, cmUnits);
  }
  // One activity session per cardio exercise per workout, saved whole (all bouts) and replay-safe (client_key), one at
  // a time. Nothing is written until a machine number is typed. Its minutes are never counted: the cardio rows are.
  function saveMeasures(we, row = null) {
    if (preview || (row && !row.isConnected)) return;
    const slot = 'we:' + we.id, rec = cmActs[slot] = cmActs[slot] || { client_key: uuid() };
    // read the card NOW (not when the queue gets to it), so what's sent is what was on screen when it changed
    const card = row?.closest('[data-we]') || app.querySelector(`[data-we="${we.id}"]`); if (!card) return;
    const mk = card.dataset.cm, bouts = [];
    for (const r of card.querySelectorAll('.set')) { const p = cmRead(mk, r); if (p.error) return;
      bouts.push({ minutes: Number(r.querySelector('[data-f="duration"]').value) || 0, done: r.classList.contains('done'), seg: p.seg }); }
    cmChain[slot] = (cmChain[slot] || Promise.resolve()).then(async () => {
      const p = CM.sessionPayload({ clientKey: rec.client_key, machineKey: mk, meso, day, slot, name: we.exercises.name, bouts, units: cmUnits,
        today: today(), now: new Date().toISOString(), existed: !!(rec.id || rec.saved || rec.pending) });
      if (!p) return;
      const res = await durableWrite({ kind: 'rpc', fn: 'save_activity_session', args: { p } });
      if (res === 'failed') return toast('Couldn’t save the machine numbers — check Sync problems', true);
      rec.saved = true;
    }).catch(e => console.error(e));
    return cmChain[slot];
  }
  // A different machine (Zone 2 Cardio, your own cardio): the bouts get that machine's fields; minutes and RPE stay.
  function cmSwitch(we, card, mk) {
    const m = CM.machine(mk); card.dataset.cm = mk; lsSet('wl_cm_' + we.exercise_id, mk);
    card.querySelector('[data-cm-hint]').textContent = `Cardio · ${cmHint(m)}`;
    const head = card.querySelector('.set-head'); head.className = `set-head cm${m.main.length}`; head.innerHTML = cmHead(m);
    const last = cmLastLine(mk), ll = card.querySelector('[data-cm-last]'); ll.innerHTML = last; ll.hidden = !last;
    card.querySelectorAll('.set').forEach(r => {
      const i = +r.dataset.idx - 1; r.querySelectorAll('[data-m]').forEach(x => x.remove());
      r.className = r.className.replace(/\bcm\d\b/, `cm${m.main.length}`);
      r.querySelector('[data-f="duration"]').insertAdjacentHTML('afterend', CM.inputsHtml(mk, m.main, {}, cmUnits, `Bout ${i + 1}`, esc));
      r.querySelector('.cm-more').innerHTML = CM.inputsHtml(mk, m.more, {}, cmUnits, `Bout ${i + 1}`, esc);
      r.querySelector('.set-more summary').textContent = `${m.more.length ? 'RPE, ' + m.more.map(f => CM.FIELDS[f].label(cmUnits)).join(', ') : 'RPE'} (optional)`;
      r.querySelectorAll('[data-m]').forEach(x => x.onchange = () => r._cmSave(false));
    });
    saveMeasures(we);
  }
  $$('[data-we]').forEach(card => {
    const we = wes.find(w => w.id === card.dataset.we);
    card.querySelectorAll('.set').forEach(r => wireSet(we, r));
    const pick = card.querySelector('[data-cm-pick]'); if (pick) pick.onchange = () => cmSwitch(we, card, pick.value);
    card.querySelector('[data-addset]').onclick = () => {
      const setsEl = card.querySelector('.sets'); const last = setsEl.querySelector('.set:last-child');
      const row = last.cloneNode(true); const idx = +last.dataset.idx + 1;
      // v1.23.1 (audit UX-03): a new set is a new row — fresh identity (no server id), labels with its own number, no
      // carried save / RIR / pending state from the row it was copied from
      row.dataset.idx = idx; row.dataset.at = ''; row.dataset.sid = ''; row.dataset.rir = ''; row.dataset.key = we.id + ':' + idx;
      ['saved', 'busy', 'again'].forEach(k => delete row.dataset[k]); row._loggedAt = 0;
      row.classList.remove('done', 'queued', 'failed', 'saving'); row.querySelector('.n').textContent = idx;
      row.querySelectorAll('[aria-label]').forEach(e => e.setAttribute('aria-label', e.getAttribute('aria-label').replace(/\b(Set|Bout|set|bout) \d+/, (m0, w) => `${w} ${idx}`)));
      row.querySelectorAll('.dir').forEach(d => { d.className = 'dir'; d.textContent = ''; d.removeAttribute('title'); d.removeAttribute('aria-label'); });
      row.querySelectorAll('input').forEach(i => { if (i.dataset.f !== 'weight') i.value = ''; i.classList.remove('sug'); });
      const ck = row.querySelector('.check'); if (ck) ck.setAttribute('aria-pressed', 'false');
      row.querySelector('.set-more')?.removeAttribute('open');
      setsEl.appendChild(row); wireSet(we, row);
    };
    card.querySelector('[data-rmset]').onclick = async () => {
      const rows = card.querySelectorAll('.set'); if (rows.length <= 1) return;
      const last = rows[rows.length - 1], key = we.id + ':' + last.dataset.idx;
      // v1.20.9 (audit finding 2): deleteSet waits for any save of this set already on its way (including a sync after
      // reconnecting), then removes the phone copy and deletes on the server; it can't be brought back by a stale copy.
      last.dataset.busy = '1';
      const error = await deleteSet(we.id, +last.dataset.idx);
      delete last.dataset.busy;
      if (error) return toast(isNetErr(error) ? 'No signal — can’t remove a set offline. Try again when you’re connected.' : plainError(error, 'Couldn’t remove that set'), true);
      last.remove();
    };
  });

  if (isHybrid(meso)) conditioningCard($('#hybridCond'), { meso, day, wes, preview, after: $('#hybridCardio') }).catch(e => { console.error(e); const c = $('#hybridCond'); if (c) c.innerHTML = '<div class="card warn small">Couldn’t load the conditioning plan — the lifting below works as normal.</div>'; });
  $('#warmOk') && ($('#warmOk').onclick = () => { try { localStorage.setItem('wl_warmup_seen', '1'); } catch {} $('#warmNote').outerHTML = `<div class="muted small warm-line">${ic('flame')} Warm up first — tap ${ic('info')} on each muscle’s first exercise for ramp-up sets. Warm-ups aren’t logged.</div>`; });
  const trendSheet = we => { const x = insights[we.exercise_id]; if (!x) return;
    openSheet(`<h3>${esc(we.exercises.name)}</h3><div class="row my6">${statusPill(x.status)}<span class="muted small">by meso week · reps × load</span></div>
      <p>${esc(x.status.rec)}</p>${x.status.vs ? `<p class="small">${esc(x.status.vs.text)}</p>` : ''}
      <div class="muted small">Last time: ${(t => t ? `${fmt(W(t.weight))} ${unit()} × ${t.reps}` : '—')(x.sessions[x.sessions.length - 1]?.top)}</div>
      <div class="spacer"></div><button class="block" id="toChart">See the chart ›</button><div class="spacer"></div><button class="primary block" id="closeFlag">Got it</button>`,
      panel => { panel.querySelector('#closeFlag').onclick = closeSheet; panel.querySelector('#toChart').onclick = () => { closeSheet(); go('#/progress/' + we.exercise_id); }; }); };
  $$('[data-flag]').forEach(b => b.onclick = () => trendSheet(wes.find(w => w.id === b.dataset.flag)));
  $$('[data-info]').forEach(b => b.onclick = () => {
    const we = wes.find(w => w.id === b.dataset.info), ex = we.exercises;
    const first = isCardio(we) || firstOfMuscle[ex.muscle_group] === we.id;
    const card = app.querySelector(`[data-we="${we.id}"]`);
    const ww = Number(card?.querySelector('.set [data-f="weight"]')?.value) || null; // today's working weight (shown unit)
    const plan = L.warmupPlan({ ex, workWeight: ww, firstForMuscle: first, unit: unit() });
    const rows = plan.map((x, i) => `<tr><td>${i + 1}</td><td>${x.weight != null ? `${fmt(x.weight)} ${unit()}` : '—'}</td><td>${x.reps ?? '—'}</td><td class="muted">${esc(x.note || '')}</td></tr>`).join('');
    openSheet(`<h3>${esc(ex.name)}</h3>
      <div class="muted small">${isCardio(we) ? 'Cardio' : `${esc(ex.muscle_group)} · ${we.target_sets} sets of ${ex.rep_min}–${ex.rep_max} reps · ${deload ? 'light week' : `${effortText(we.target_rir)} (${we.target_rir} RIR = reps in reserve)`}`}</div>
      ${!isCardio(we) ? (() => { const w = windowFor(we), m = !deload && prev[we.exercise_id]?.sets.length && ex.load_type === 'weighted' ? modeFor(we) : null, h = histNote(we);
        return (m || w || h) ? `<h2>This lift</h2><ul class="tight small">
          ${m ? `<li>Progresses ${m.mode === 'load' ? `by weight — about +${fmt(m.step)} ${unit()} when you're ready` : 'by reps at the same weight'}.</li>` : ''}
          ${w && w.light < w.heavy ? `<li>Weight window ${fmt(w.light)}–${fmt(w.heavy)} ${unit()}: change the weight and the suggested reps adjust to match last week.</li>` : ''}
          ${h ? `<li>${h}</li>` : ''}</ul>` : ''; })() : ''}
      <h2>Warm-up${first ? '' : ' (optional)'}</h2>
      ${plan[0].weight == null && plan.length === 1 ? `<p>${esc(plan[0].note)}</p>` : `<table class="warm"><thead><tr><th>#</th><th>Weight</th><th>Reps</th><th></th></tr></thead><tbody>${rows}</tbody></table>`}
      <p class="muted small">${ww || isCardio(we) || ex.load_type !== 'weighted' ? '' : 'Enter today’s working weight in set 1 to get exact ramp-up weights. '}Rest about a minute between warm-up sets, then start your first working set. Don’t log warm-ups — they don’t count toward your sets or progress.</p>
      <h2>Tips</h2><ul class="tight small">
        ${isCardio(we) ? '<li>Breathing scale: talk in full sentences = easy; a few words = hard.</li>'
          : `<li>Work sets end with about <b>${we.target_rir} rep${we.target_rir === 1 ? '' : 's'} left in the tank</b>${we.target_rir === 0 ? ' (to failure, with good form)' : ''}.</li>
             <li>Full range of motion; control the lowering.</li>
             ${goal === 'athletic' && ex.kind === 'compound' ? '<li>Move each rep as fast as you can; end the set when speed drops.</li>' : ''}
             ${goal === 'strength' && ex.kind === 'compound' ? '<li>Rest 3–5 min between heavy sets.</li>' : '<li>Rest 1.5–3 min between work sets.</li>'}`}
      </ul>${insights[we.exercise_id] && !isCardio(we) ? `<h2>Trend</h2><div class="row">${statusPill(insights[we.exercise_id].status)}<a class="small" href="#/progress/${we.exercise_id}">chart ›</a></div><p class="small">${esc(insights[we.exercise_id].status.rec)}</p>` : ''}
      <a class="small" href="#/learn/warmup">Why warm up this way?</a>
      <div class="spacer"></div><button class="primary block" id="closeInfo">Done</button>`,
      panel => { panel.querySelector('#closeInfo').onclick = closeSheet; panel.querySelector('a').onclick = () => closeSheet(); });
  });
  $$('[data-edit]').forEach(b => b.onclick = () => {
    const m = b.dataset.edit;
    if (!isRated(m) && !muscleComplete(m)) return toast(`Finish ${m}'s sets first — ratings open automatically`);
    openRating(m, !isRated(m));
  });
  // v1.21.18 (owner report): after a pick in Replace / Add, shrink the list and bring the choices fully on screen —
  // they used to sit below the bottom of the sheet, so only "Just today" showed. The picked exercise stays in view in the list.
  const showChoices = (list, item, scope) => {
    list.classList.add('picked'); scope.hidden = false;
    list.scrollTop = Math.max(0, item.offsetTop - (list.clientHeight - item.offsetHeight) / 2);
    scope.scrollIntoView({ block: 'end' });
  };
  // Replace an exercise — just today, or today and every later week of this meso (same day). Doc §5.7.
  // v1.33.0 (owner decision 2026-12-22, UX-EX-01): Remove from today, or from today and every later eligible workout of
  // this day. Logged history is never deleted: today's row goes only if nothing of it is logged or rated, and a later
  // row only if its workout isn't completed, skipped or started and the row has no set (logged or not) and no rating.
  // Both are checked again on the server just before the delete; anything that changed is kept. A day is never left
  // empty (use Skip workout). Undo puts the same rows back (same ids and values). Targets of other exercises don't change.
  const removedNote = () => { if (!lastRemoval || lastRemoval.dayId !== dayId) return; app.querySelector('#rmNote')?.remove();
    const n = document.createElement('div'); n.id = 'rmNote'; n.className = 'card notice ok small'; n.setAttribute('role', 'status');
    n.innerHTML = `<span>${esc(lastRemoval.text)}</span> <button class="ghost sm" id="rmUndo">Undo</button>`;
    const first = app.querySelector('.card[data-we]'); if (first) first.before(n); else app.appendChild(n);
    n.querySelector('#rmUndo').onclick = async e => { e.target.disabled = true;
      // undo_exercise_removal puts the same rows back in one transaction, only where still safe (never into a finished,
      // skipped or hidden workout, never a second copy, never over anything added since); repeating it is harmless
      const r = await sb.rpc('undo_exercise_removal', { p_removal: lastRemoval.id });
      if (r.error) { e.target.disabled = false; return toast(isNetErr(r.error) ? 'No signal — couldn’t undo yet. Try again when you’re connected.' : plainError(r.error, 'Couldn’t undo'), true); }
      const back = r.data?.restored?.length || 0, not = r.data?.not_restored || [], name = lastRemoval.name; lastRemoval = null;
      toast(not.length ? `${name} is back in ${back} workout${back === 1 ? '' : 's'}; ${not.length} not put back (${[...new Set(not.map(x => x.reason))].join(', ')}).` : `${name} is back`, !!not.length && !back, not.length ? 5000 : null);
      renderWorkout(dayId); }; };
  if (lastRemoval && lastRemoval.dayId !== dayId) lastRemoval = null;
  if (!preview) removedNote();
  const dayEmbed = 'workout_days!inner(id, week, day_index, mesocycle_id, completed_at, skipped_at, started_at, superseded_at, workout_exercises(id))';
  async function openRemove(we) {
    const name = we.exercises.name, todayLogged = we.sets.filter(x => x.completed_at).length, rated = !!(exFbOn && exFb[we.id]);
    const todayWhy = todayLogged ? `you’ve logged ${todayLogged} set${todayLogged > 1 ? 's' : ''} of it today` : rated ? 'you’ve rated it today' : wes.length < 2 ? 'it’s the only exercise today (use Skip workout instead)' : null;
    openSheet(`<h3>Remove ${esc(name)}</h3><p class="muted small">Logged sets and past workouts are never deleted.</p><div id="rmBody" aria-live="polite"><p class="muted small">Checking later weeks…</p></div>`, async panel => {
      const r = await sb.from('workout_exercises').select(`*, sets(id), ${exFbOn ? 'exercise_feedback(workout_exercise_id), ' : ''}${dayEmbed}`)
        .eq('exercise_id', we.exercise_id).eq('workout_days.mesocycle_id', meso.id).eq('workout_days.day_index', day.day_index).gt('workout_days.week', day.week);
      const body = panel.querySelector('#rmBody'); if (!body) return;
      if (r.error) { body.innerHTML = `<p class="small warn-text">Couldn’t read later weeks${isNetErr(r.error) ? ' (no signal)' : ''}. Nothing was changed.</p>${todayWhy ? '' : `<button class="primary block" data-rm="today">Remove from today only</button>`}`; }
      const later = (r.data || []).filter(x => x.exercise_id === we.exercise_id && x.workout_days && x.workout_days.mesocycle_id === meso.id && x.workout_days.day_index === day.day_index && x.workout_days.week > day.week);
      const why = x => { const d = x.workout_days; return d.completed_at ? 'done' : d.skipped_at ? 'skipped' : d.superseded_at ? null : d.started_at ? 'started' : x.skipped_at ? 'skipped' : (x.sets || []).length ? 'has sets' : (x.exercise_feedback || []).length ? 'rated' : (d.workout_exercises || []).length < 2 ? 'only exercise that day' : ''; };
      const ok = later.filter(x => why(x) === ''), kept = later.filter(x => why(x)).sort((a, b) => a.workout_days.week - b.workout_days.week);
      const weeks = xs => [...new Set(xs.map(x => x.workout_days.week))].sort((a, b) => a - b).map(w => `Week ${w}`).join(', ');
      if (!r.error) body.innerHTML = `
        ${todayWhy ? `<p class="small">It stays today: ${esc(todayWhy)}.</p>` : `<button class="primary block" data-rm="today">Remove from today</button>`}
        ${ok.length ? `<button class="block mt6" data-rm="${todayWhy ? 'later' : 'both'}">${todayWhy ? `Remove from ${ok.length} later workout${ok.length > 1 ? 's' : ''}` : `Remove from today and ${ok.length} later workout${ok.length > 1 ? 's' : ''}`}</button>
          <p class="small mt6" id="rmWhere">Day ${day.day_index}: ${esc(weeks(ok))}.</p>` : `<p class="muted small">No later workout to change${later.length ? '' : ` (it isn’t in later weeks of Day ${day.day_index})`}.</p>`}
        ${kept.filter(x => why(x)).length ? `<p class="muted small" id="rmKept">Kept: ${kept.filter(x => why(x)).map(x => `Week ${x.workout_days.week} (${why(x)})`).join(', ')}.</p>` : ''}
        <button class="ghost block mt6" data-rm="cancel">Cancel</button>`;
      // v1.33.0 (owner decision 2026-12-22): the check and the delete happen in ONE database transaction, with the rows
      // locked (remove_planned_exercises), so a set saved on another phone can't be lost in between. The app never
      // deletes these rows itself. The same request id is reused when the answer didn't arrive, so a retry can't
      // remove twice. Sets still waiting on this phone (offline queue) keep their row.
      const req = uuid(), REASON = { 'has sets': 'has sets', rated: 'rated', skipped: 'skipped', 'workout done': 'done', 'workout skipped': 'skipped',
        'workout hidden': 'hidden', 'workout started': 'started', 'only exercise that day': 'only exercise that day', 'not found': 'already gone', 'listed twice': 'listed twice' };
      body.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => {
        const what = b.dataset.rm; if (what === 'cancel') return closeSheet();
        const wantToday = what === 'today' || what === 'both', q = qLoad();
        const queued = id => Object.keys(q).some(k => k.startsWith(id + ':'));
        const ids = [...(wantToday ? [we.id] : []), ...(what === 'today' ? [] : ok.map(x => x.id))].filter(id => !queued(id));
        const waiting = (wantToday && queued(we.id) ? 1 : 0) + (what === 'today' ? 0 : ok.filter(x => queued(x.id)).length);
        if (!ids.length) { closeSheet(); return toast(`Nothing was removed: ${name} has sets waiting to sync on this phone.`, true); }
        body.querySelectorAll('button').forEach(x => x.disabled = true);
        const r = await sb.rpc('remove_planned_exercises', { p_ids: ids, p_today: wantToday ? we.id : null, p_request: req });
        if (r.error) { body.querySelectorAll('button').forEach(x => x.disabled = false);
          const msg = /remove_planned_exercises|PGRST202|42883/.test(`${r.error.code} ${r.error.message}`) ? 'Removing isn’t available yet — nothing was changed.'
            : isNetErr(r.error) ? 'No signal — not removed yet. Tap again when you’re connected (it won’t remove twice).' : plainError(r.error, 'Couldn’t remove it — nothing was changed');
          return toast(msg, true); }
        const res = r.data || {}, gone = res.removed || [], kept = (res.refused || []).filter(x => x.reason !== 'listed twice');
        Object.keys(q).filter(k => gone.some(id => k.startsWith(id + ':'))).forEach(k => delete q[k]); qStore(q); syncBadge();
        if (!gone.length) { closeSheet(); return toast(`Nothing was removed: ${name} ${kept.length ? `is protected (${[...new Set(kept.map(x => REASON[x.reason] || x.reason))].join(', ')})` : 'changed meanwhile'}.`, true); }
        const nLater = gone.filter(id => id !== we.id).length, today = gone.includes(we.id);
        const keptTxt = kept.length + waiting ? ` ${kept.length + waiting} kept (${[...new Set([...kept.map(x => REASON[x.reason] || x.reason), ...(waiting ? ['sets waiting to sync'] : [])])].join(', ')}).` : '';
        lastRemoval = { dayId, name, id: res.removal_id, text: `Removed ${name} from ${today ? 'today' : ''}${today && nLater ? ' and ' : ''}${nLater ? `${nLater} later workout${nLater > 1 ? 's' : ''}` : ''}.${keptTxt}` };
        closeSheet(); renderWorkout(dayId);
      });
    });
  }
  $$('[data-remove]').forEach(b => b.onclick = () => openRemove(wes.find(w => w.id === b.dataset.remove)));
  $$('[data-replace]').forEach(b => b.onclick = async () => {
    const we = wes.find(w => w.id === b.dataset.replace), m = we.exercises.muscle_group;
    const [lib, prefs] = await Promise.all([loadExercises(), loadPrefs()]);
    const P2 = L.applyPreferences(lib, { prefs, equipment: profile?.equipment || null, avoidTags: profile?.avoid_tags || [] });
    const ok = L.candidatesFor(m, P2.library, P2.favorites).filter(e => e.id !== we.exercise_id && e.load_type !== 'cardio');
    const logged = we.sets.filter(x => x.completed_at).length;
    let pick = null;
    openSheet(`<h3>Replace ${esc(we.exercises.name)}</h3>
      <p class="muted small">Same muscle (${esc(m)}), favorites first; exercises you've excluded or that don't fit your equipment are hidden.</p>
      <input id="rpSearch" placeholder="Search ${esc(m)} exercises" autocomplete="off">
      <div id="rpList" class="rp-list">${ok.map(e => `<button class="list-btn" data-rp="${e.id}"><div class="grow"><b>${esc(e.name)}</b> <span class="muted tiny">${esc(e.equipment || '')}${P2.favorites.has(e.id) ? ' · ★' : ''}</span></div></button>`).join('') || '<p class="muted">No other exercises for this muscle.</p>'}</div>
      <div id="rpScope" hidden>
        <p class="small">Replace with <b id="rpName"></b>:</p>
        ${logged ? `<p class="small warn-text">${logged} logged set${logged > 1 ? 's' : ''} of ${esc(we.exercises.name)} will be removed from today.</p>` : ''}
        <button class="primary block" data-scope="today">Just today</button>
        <button class="block mt6" data-scope="future">Today and every later week (this day)</button>
        <p class="muted tiny">The new exercise starts fresh: no history means you pick the weight the first time, then it progresses normally.</p></div>
      <div class="sheet-foot"><button class="ghost block danger-text" id="rpRemove">Remove ${esc(we.exercises.name)} instead…</button></div>`,
      panel => {
        const list = panel.querySelector('#rpList');
        panel.querySelector('#rpSearch').oninput = e => { const q = e.target.value.toLowerCase(); list.querySelectorAll('[data-rp]').forEach(x => x.hidden = !x.textContent.toLowerCase().includes(q)); };
        list.querySelectorAll('[data-rp]').forEach(x => x.onclick = () => { pick = ok.find(e => e.id === x.dataset.rp);
          list.querySelectorAll('[data-rp]').forEach(y => y.classList.toggle('on', y === x)); panel.querySelector('#rpName').textContent = pick.name; showChoices(list, x, panel.querySelector('#rpScope')); });
        const rm = panel.querySelector('#rpRemove'); if (rm) rm.onclick = () => { closeSheet(); openRemove(we); };
        panel.querySelectorAll('[data-scope]').forEach(x => x.onclick = async () => {
          if (!pick) return;
          // v1.22.2 (independent audit 2026-12-08, F04): Replace is several separate requests (remove today's logged sets and
          // rating, then switch the exercise). Until it is one database transaction (proposed, needs an approved migration):
          //  1. sets of this exercise still waiting on the phone are sent first — if they can't be, nothing happens
          //     (they were deleted from the phone's queue before, so a failure later could lose them);
          //  2. removing logged sets needs an explicit OK that names how many;
          //  3. no signal → stop before anything is removed;
          //  4. the removed sets and rating are kept in memory and put back if a later step fails, so a half-done Replace
          //     can't leave you with neither the old sets nor the new exercise.
          const mine = () => Object.keys(qLoad()).filter(k => k.startsWith(we.id + ':'));
          if (mine().length) { await flushQueue(); if (mine().length) return toast('Some of this exercise’s sets are still waiting to sync. Replace it once they’ve synced — nothing was changed.', true); }
          if (logged && !confirm(`Replace ${we.exercises.name} with ${pick.name}?\n\nThis removes the ${logged} set${logged > 1 ? 's' : ''} you logged for it today${exFb[we.id] ? ' and its rating' : ''}.`)) return;
          if (navigator.onLine === false) return toast('No signal — Replace needs a connection. Nothing was changed.', true);
          panel.querySelectorAll('[data-scope]').forEach(y => y.disabled = true);
          const fail = (error, undone) => { panel.querySelectorAll('[data-scope]').forEach(y => y.disabled = false);
            toast(`${isNetErr(error) ? 'Lost the connection' : `Couldn’t replace it (${plainError(error).replace(/\.$/, '')})`} — ${undone ? 'nothing was changed' : 'your logged sets were put back'}. Try again.`, true, 6000); };
          let gone = [], goneFb = null;
          if (logged) { const r = await sb.from('sets').delete().eq('workout_exercise_id', we.id).select('*'); if (r.error) return fail(r.error, true); gone = r.data || []; }
          if (exFbOn && exFb[we.id]) { const r = await sb.from('exercise_feedback').delete().eq('workout_exercise_id', we.id).select('*'); if (!r.error) goneFb = (r.data || [])[0] || null; }
          const up = await sb.from('workout_exercises').update({ exercise_id: pick.id, flag: null }).eq('id', we.id).select('id');
          if (up.error || !up.data || (Array.isArray(up.data) && !up.data.length)) {   // put back what was removed (same ids, same values); no row back = it no longer exists
            if (gone.length) await sb.from('sets').upsert(gone.map(r => ({ ...r, based_on: r.id })), { onConflict: 'id' });   // based_on = id: "put the deleted row itself back" passes the delete guard
            if (goneFb) await sb.from('exercise_feedback').upsert(goneFb, { onConflict: 'workout_exercise_id' });
            return fail(up.error || { message: 'that exercise no longer exists' }, !gone.length && !goneFb);
          }
          const q = qLoad(); Object.keys(q).filter(k => k.startsWith(we.id + ':')).forEach(k => delete q[k]); qStore(q); syncBadge();
          let n = 0;
          if (x.dataset.scope === 'future') {
            const lr = await sb.from('workout_exercises').select('id, workout_days!inner(id, week, day_index, mesocycle_id, completed_at)')
              .eq('exercise_id', we.exercise_id).eq('workout_days.mesocycle_id', meso.id).eq('workout_days.day_index', day.day_index).gt('workout_days.week', day.week);
            const later = lr.data || [];
            if (lr.error) { closeSheet(); toast(`${we.exercises.name} → ${pick.name} for today. Later weeks couldn’t be read (${isNetErr(lr.error) ? 'no signal' : plainError(lr.error).replace(/\.$/, '')}) — they still have ${we.exercises.name}.`, true, 7000); return renderWorkout(dayId); }
            const ids = later.filter(w => !w.workout_days.completed_at).map(w => w.id);
            const r = ids.length ? await sb.from('workout_exercises').update({ exercise_id: pick.id }).in('id', ids) : { error: null };
            if (r.error) { closeSheet(); toast(`${we.exercises.name} → ${pick.name} for today. Later weeks couldn’t be changed (${isNetErr(r.error) ? 'no signal' : plainError(r.error).replace(/\.$/, '')}) — they still have ${we.exercises.name}; replace them there.`, true, 7000); return renderWorkout(dayId); }
            n = ids.length;
          }
          closeSheet(); toast(`${we.exercises.name} → ${pick.name}${x.dataset.scope === 'future' ? ` today + ${n} later week${n === 1 ? '' : 's'}` : ' for today'}`, false, 3500);
          renderWorkout(dayId);
        });
      });
  });
  // v1.15.0: add an exercise in the middle of a meso — just today, or today and every later week of this day.
  // Same filters as Replace (excluded, equipment, injured areas). Target effort follows the meso's week.
  const addBtn = $('#addEx'); if (addBtn) addBtn.onclick = async () => {
    const [lib, prefs] = await Promise.all([loadExercises(), loadPrefs()]);
    const P2 = L.applyPreferences(lib, { prefs, equipment: profile?.equipment || null, avoidTags: profile?.avoid_tags || [] });
    const have = new Set(wes.map(w => w.exercise_id));
    const groupsAll = [...L.MUSCLES, 'Cardio'];
    let muscle = wes.find(w => !isCardio(w))?.exercises.muscle_group || 'Chest', pick = null, sets = 3;
    const listFor = m => (m === 'Cardio' ? P2.library.filter(e => e.load_type === 'cardio') : L.candidatesFor(m, P2.library, P2.favorites).filter(e => e.load_type !== 'cardio'))
      .filter(e => !have.has(e.id));
    openSheet(`<h3>Add an exercise</h3>
      <p class="muted small">Hidden: exercises you've excluded, ones that don't fit your equipment, and ones for areas you're going easy on.</p>
      <label for="axMuscle">Muscle</label><select id="axMuscle">${groupsAll.map(m => `<option ${m === muscle ? 'selected' : ''}>${m}</option>`).join('')}</select>
      <input id="axSearch" class="mt6" placeholder="Search" aria-label="Search exercises" autocomplete="off">
      <div id="axList" class="rp-list"></div>
      <div id="axScope" hidden>
        <p class="small">Add <b id="axName"></b>:</p>
        <div class="row inc-row"><label for="axSets">Sets</label><select id="axSets">${[1, 2, 3, 4, 5].map(n => `<option ${n === sets ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
        <button class="primary block" data-ax="today">Just today</button>
        <button class="block mt6" data-ax="future">Today and every later week (this day)</button>
        <p class="muted tiny">It starts fresh: you pick the weight the first time, then it progresses like the rest. Light weeks get 70% of the sets.</p></div>`,
      panel => {
        const list = panel.querySelector('#axList'), search = panel.querySelector('#axSearch');
        const draw = () => { const q = search.value.toLowerCase(), opts = listFor(muscle);
          list.innerHTML = opts.map(e => `<button class="list-btn${pick?.id === e.id ? ' on' : ''}" data-ax-id="${e.id}" ${e.name.toLowerCase().includes(q) ? '' : 'hidden'}><div class="grow"><b>${esc(e.name)}</b> <span class="muted tiny">${esc(e.equipment || '')}${P2.favorites.has(e.id) ? ' · ★' : ''}</span></div></button>`).join('')
            || `<p class="muted">No ${esc(muscle)} exercises left to add.</p>`;
          list.querySelectorAll('[data-ax-id]').forEach(x => x.onclick = () => { pick = opts.find(e => e.id === x.dataset.axId);
            list.querySelectorAll('[data-ax-id]').forEach(y => y.classList.toggle('on', y === x));
            panel.querySelector('#axName').textContent = pick.name; showChoices(list, x, panel.querySelector('#axScope')); }); };
        panel.querySelector('#axMuscle').onchange = e => { muscle = e.target.value; pick = null; panel.querySelector('#axScope').hidden = true; list.classList.remove('picked'); draw(); };
        search.oninput = draw;
        panel.querySelector('#axSets').onchange = e => { sets = Number(e.target.value); };
        draw();
        panel.querySelectorAll('[data-ax]').forEach(x => x.onclick = async () => {
          if (!pick) return; x.disabled = true;
          const kind = pick.kind, goalName = meso.goal;
          // Follow the meso's effort style (v1.16.0): read it back from today's targets — any lift above this week's
          // normal target shows a floor (main lifts ≥1, or Conservative).
          const above = k => wes.filter(z => (z.exercises.kind === 'compound') === (k === 'compound') && z.target_rir != null && z.target_rir > L.targetRir(day.week, meso.weeks, goalName, k, z.exercises.muscle_group).rir).map(z => z.target_rir);
          const mode = above('isolation').length || above('compound').some(r => r >= 2) ? 'conservative' : above('compound').length ? 'main1' : 'standard';
          // v1.31.0 (owner: one saved RIR per week on every screen): an added lift takes the SAVED target of the same kind
          // of lift that day, else that week (plans built before 1.31.0, Hybrid plans); the schedule only when none is saved.
          const flat = (rows, w) => rows.map(z => ({ target_rir: z.target_rir, kind: z.exercises?.kind, load_type: z.exercises?.load_type, muscle_group: z.exercises?.muscle_group, week: w }));
          const byDay = new Map([[day.id, flat(wes, day.week)]]), byWeek = new Map();
          const rirAt = (dId, w) => { const r = L.effortRir(w, meso.weeks, goalName, kind, mode, pick.muscle_group);
            const sib = L.savedRirFor(byDay.get(dId), kind) ?? L.savedRirFor(byWeek.get(w), kind); return { ...r, rir: sib ?? r.rir }; };
          const row = (dId, w, pos) => { const r = rirAt(dId, w); return { workout_day_id: dId, exercise_id: pick.id, position: pos, target_sets: r.deload ? L.deloadSets(sets) : sets, target_rir: r.rir }; };
          const pos = Math.max(0, ...wes.map(w => w.position || 0)) + 1;
          try {
            const look = all.filter(d => d.week >= day.week && d.id !== day.id && !d.superseded_at);
            if (look.length) { const wk = new Map(look.map(d => [d.id, d.week]));
              for (const z of check(await sb.from('workout_exercises').select('workout_day_id, target_rir, exercises(kind, load_type, muscle_group)').in('workout_day_id', look.map(d => d.id)))) {
                const w = wk.get(z.workout_day_id); if (w == null) continue; const f = flat([z], w)[0];
                byDay.set(z.workout_day_id, [...(byDay.get(z.workout_day_id) || []), f]); byWeek.set(w, [...(byWeek.get(w) || []), f]); } }
            byWeek.set(day.week, [...(byWeek.get(day.week) || []), ...byDay.get(day.id)]);
            check(await sb.from('workout_exercises').insert(row(day.id, day.week, pos)));
            let n = 0;
            if (x.dataset.ax === 'future') {
              const later = all.filter(d => d.week > day.week && d.day_index === day.day_index && !d.completed_at && !d.skipped_at);
              if (later.length) {
                const cur = check(await sb.from('workout_exercises').select('workout_day_id, exercise_id, position').in('workout_day_id', later.map(d => d.id)));
                const rows = later.filter(d => !cur.some(c => c.workout_day_id === d.id && c.exercise_id === pick.id))
                  .map(d => row(d.id, d.week, Math.max(0, ...cur.filter(c => c.workout_day_id === d.id).map(c => c.position || 0)) + 1));
                if (rows.length) check(await sb.from('workout_exercises').insert(rows));
                n = rows.length;
              }
            }
            closeSheet(); toast(`Added ${pick.name}${x.dataset.ax === 'future' ? ` today + ${n} later week${n === 1 ? '' : 's'}` : ' for today'}`, false, 3500);
            renderWorkout(dayId);
          } catch (e) { x.disabled = false; toast(navigator.onLine ? 'Couldn’t add it — try again' : 'You’re offline — adding an exercise needs a connection', true); }
        });
      });
  };
  wes.forEach(refreshTrend);
  // v1.20.0 (audit U4): less scrolling while you log.
  //  - An exercise whose sets are all done folds to one line ("✓ 3/3 sets · best 70×11 · Show sets"); its ratings stay visible.
  //  - A "Next set" bar above the tabs shows the next unfinished set (exercise, set, weight × reps) with ✓ Log and Go to.
  // Display only: logging still goes through each set's own ✓ button, so data, rules and the offline queue are unchanged.
  const canLog = !preview && !day.completed_at;
  // v1.23.1 (UX-01 / UX-19): exactly what ✓ Log records — the reps in the box (or the suggestion that fills it) and the RIR
  const fmtSet = r => { const w = r.querySelector('[data-f="weight"]'), n = r.querySelector('[data-f="reps"]');
    const wv = w?.value || w?.placeholder || '', nv = n?.value || n?.dataset.sug || n?.placeholder || '', rir = rirFor(r);
    return `${wv && wv !== '0' ? `${wv} ${unit()} × ` : ''}${nv}${/^\d+(–\d+)?$/.test(nv) ? ' reps' : ''}${rir != null && /^\d+$/.test(nv) ? ` at ${rir} RIR` : ''}`; };
  const foldInfo = card => { const rows = [...card.querySelectorAll('.set')], done = rows.filter(r => r.classList.contains('done'));
    const best = done.reduce((b, r) => { const w = Number(r.querySelector('[data-f="weight"]')?.value) || 0, n = Number(r.querySelector('[data-f="reps"]')?.value) || 0;
      const e = (w || 1) * (1 + n / 30); return !b || e > b.e ? { e, w, n } : b; }, null);
    return { complete: rows.length > 0 && done.length === rows.length, done: done.length, total: rows.length, best }; };
  const setFold = (card, on) => { card.classList.toggle('folded', on); const b = card.querySelector('.fold-line'); if (!b) return;
    const f = foldInfo(card); b.setAttribute('aria-expanded', String(!on));
    b.innerHTML = on ? `${ic('check', 'accent')} ${f.done}/${f.total} sets${f.best ? ` · best ${f.best.w ? `${f.best.w}×` : ''}${f.best.n}` : ''} <span class="fold-show">Show sets</span>` : `<span class="fold-show">Hide sets</span>`;
    b.hidden = !on && !card.dataset.wasFolded; if (on) card.dataset.wasFolded = '1'; };
  const nextRow = () => [...app.querySelectorAll('.card[data-we]:not([data-muscle="Cardio"]):not(.skipped) .set:not(.done)')].find(r => !r.closest('.folded'));
  const bar = document.createElement('div'); bar.id = 'nextBar'; bar.className = 'next-bar'; bar.hidden = true; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Next set');
  bar.innerHTML = '<div class="grow nb-text"><div class="nb-name"></div><div class="nb-what small"></div></div><button type="button" class="ghost sm" id="nbGo">Go to</button><button type="button" class="primary sm" id="nbLog">✓ Log</button>';
  if (canLog) app.appendChild(bar);
  const refreshNext = () => { if (!canLog) return; const r = nextRow(); bar.hidden = !r; document.body.classList.toggle('has-next', !!r); if (!r) return;
    const card = r.closest('.card[data-we]'), name = card.querySelector('h3')?.childNodes[0]?.textContent.trim() || '';
    bar.querySelector('.nb-name').textContent = name; bar.querySelector('.nb-what').textContent = `Next: set ${r.dataset.idx} · ${fmtSet(r)}`; bar._row = r;
    bar.querySelector('#nbLog')?.setAttribute('aria-label', `Log ${name} set ${r.dataset.idx}: ${fmtSet(r)}`); };
  bar.querySelector('#nbGo').onclick = () => { const r = bar._row; if (!r) return; r.scrollIntoView({ block: 'center', behavior: 'smooth' }); r.querySelector('[data-f="weight"]')?.focus({ preventScroll: true }); };
  // the bar shows the exact numbers; its Log is the same one tap as the row's ✓
  bar.querySelector('#nbLog').onclick = () => { const r = bar._row; if (!r) return; r.scrollIntoView({ block: 'center' }); r.querySelector('.check')?.click(); };
  app.querySelectorAll('.card[data-we]:not([data-muscle="Cardio"])').forEach(card => {
    if (foldInfo(card).complete && !preview) setFold(card, true); else { const b = card.querySelector('.fold-line'); if (b) b.hidden = true; }
    card.querySelector('.fold-line')?.addEventListener('click', () => setFold(card, !card.classList.contains('folded')));
  });
  // after a set is logged (or edited), refresh the bar and fold an exercise that just finished
  const watch = new MutationObserver(muts => {
    if (!app.contains(bar) && canLog) return watch.disconnect();
    // fold a finished exercise only once you've moved on — when a set of a *different* exercise is logged — so
    // fixing a set right after finishing never means reopening the card
    for (const m of muts) if (m.type === 'attributes' && m.target.classList?.contains('set')) { const w0 = wes.find(w => w.id === m.target.closest('[data-we]')?.dataset.we); if (w0) labelCheck(w0, m.target); }
    for (const m of muts) if (m.type === 'attributes' && m.target.classList?.contains('set') && m.target.classList.contains('done')) {
      const here = m.target.closest('.card[data-we]');
      // v1.21.20 (owner report): keep the set you just logged where it is on screen. Folding a finished card above it
      // used to slide everything up (Safari has no scroll anchoring), so you had to scroll back to your exercise.
      const t0 = m.target.getBoundingClientRect().top;
      app.querySelectorAll('.card[data-we]:not([data-muscle="Cardio"]):not(.folded)').forEach(c => {
        if (c !== here && !c.dataset.userOpened && foldInfo(c).complete) setFold(c, true); });
      const moved = m.target.getBoundingClientRect().top - t0;
      if (Math.abs(moved) > 1) window.scrollBy(0, moved);
    }
    refreshNext();
  });
  watch.observe(app, { subtree: true, attributes: true, attributeFilter: ['class'] });
  app.addEventListener('input', e => { if (e.target.matches?.('[data-f]')) refreshNext(); });
  app.querySelectorAll('.fold-line').forEach(b => b.addEventListener('click', () => { const c = b.closest('.card'); if (!c.classList.contains('folded')) c.dataset.userOpened = '1'; }));
  refreshNext();
  // 1.35.0: the compact header follows every logged, undone, added, removed or skipped set, and every sync change
  const head = app.querySelector('#wkHead');   // this render's own header: listeners from an earlier visit never touch a newer one
  const refreshHead = () => { const h = head; if (!h?.isConnected) return;
    // writes only what changed: the header sits inside the watched area, so a no-op write would wake the observer again
    const put = (el, k, v) => { if (el[k] !== v) el[k] = v; };
    const rows = [...app.querySelectorAll('.card[data-we]:not([data-muscle="Cardio"]):not(.skipped) .set')];
    const done = rows.filter(r => r.classList.contains('done')).length, total = rows.length;
    const pr = h.querySelector('#wkProg'); put(pr, 'max', Math.max(total, 1)); put(pr, 'value', done); put(pr, 'hidden', !total);
    put(h.querySelector('#wkCount'), 'textContent', total ? `${done} of ${total} lifting set${total === 1 ? '' : 's'}` : 'No lifting sets today');
    const sv = h.querySelector('#wkSave'); let cls = '', html = '';
    if (!preview && (done || day.started_at)) {
      const st = saveState(), n = st.waiting;
      // short enough to sit beside the bar at 320 px; screen readers hear the full meaning, and the sync badge at the
      // bottom keeps its full explanation (a queued set never reads as "Saved")
      [cls, html] = st.state === 'memory' ? ['warn-text', `${ic('alert')} Not saved yet<span class="sr-only"> — this phone can’t keep an offline copy</span>`]
        : st.state === 'saving' ? ['muted', `${ic('refresh')} Saving…`]
        : st.state === 'device' ? ['muted', `${ic('refresh')} ${n} to sync<span class="sr-only"> — kept on this phone</span>`]
        : st.state === 'refused' ? ['warn-text', `${ic('alert')} Not synced<span class="sr-only"> — some changes were refused; see Settings</span>`]
        : ['muted', `${ic('check')} Saved`];
    }
    put(sv, 'className', `wk-save small${cls ? ' ' + cls : ''}`);
    if (sv._html !== html) { sv._html = html; sv.innerHTML = html; } };
  const headWatch = new MutationObserver(() => { if (!head?.isConnected) return headWatch.disconnect(); refreshHead(); });
  headWatch.observe(app, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  const onSync = () => { if (!head?.isConnected) return window.removeEventListener('wl-sync', onSync); refreshHead(); };
  window.addEventListener('wl-sync', onSync);
  refreshHead();
  rateReady = true; refreshRateStatus();
  async function setSkip(we, on) {
    const at = on ? new Date().toISOString() : null;
    const prevWorst = isCardio(we) ? null : worst(exAnswers(we.exercises.muscle_group), 'joint_pain');
    const res = await durableWrite({ kind: 'update', table: 'workout_exercises', values: { skipped_at: at }, eq: { id: we.id } });
    if (res === 'failed') return;
    we.skipped_at = at;
    const card = app.querySelector(`.card[data-we="${we.id}"]`);
    card?.classList.toggle('skipped', on); if (on) card?.classList.remove('folded');
    const line = app.querySelector(`[data-skipline="${we.id}"]`); if (line) { line.hidden = !on; line.querySelector('span').innerHTML = skipText(we, card); }
    const b = app.querySelector(`[data-skip="${we.id}"]`); if (b) b.hidden = on;
    refreshRateStatus(); refreshNext();
    if (!isCardio(we)) await syncDerivedJoint(we.exercises.muscle_group, prevWorst);   // v1.22.1 (F01): a skipped exercise no longer counts
    toast(on ? `Skipped ${we.exercises.name} for today${res === 'queued' ? ' — saved on your phone, it syncs automatically' : ''}` : `${we.exercises.name} is back`);
    if (on) enforceRatings();
  }
  $$('[data-skip]').forEach(b => b.onclick = () => setSkip(wes.find(w => w.id === b.dataset.skip), true));
  $$('[data-unskip]').forEach(b => b.onclick = () => setSkip(wes.find(w => w.id === b.dataset.unskip), false));   // v1.21.15: rating status under each exercise + the count above Finish
  $('#exFbProblem button') && ($('#exFbProblem button').onclick = () => renderWorkout(dayId, mode, lookCtx));   // v1.21.14: re-read the ratings
  if (preview) {   // look, don't touch: nothing can be logged until the day is started
    $$('.card[data-we] input, .card[data-we] button:not([data-info]):not(.lift-flag), #finish, #skipDay, [data-edit]').forEach(el => { el.disabled = true; });
    $$('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
    // MESO-01/02: switch programs on purpose, then open the day to log it
    $('#switchProg') && ($('#switchProg').onclick = async e => {
      const btn = e.currentTarget; btn.disabled = true;
      const r = await sb.rpc('switch_mesocycle', { p_to: meso.id });
      if (r.error) { btn.disabled = false; return toast(isNetErr(r.error) ? 'No signal — nothing changed. Switch when you’re back online.' : plainError(r.error, 'Couldn’t switch'), true); }
      toast(`${meso.name} is now your current program`);
      if (location.hash !== '#/workout/' + dayId) location.hash = '#/workout/' + dayId; else renderWorkout(dayId);
    });
    // v1.21.1: nothing logged on the workout in progress → you may start this day instead (your choice, never forced)
    // v1.21.9 (QA audit F03): the server re-checks at the moment you tap — the workout in progress must still have no
    // logged sets (another phone may have logged one since this page loaded) — and switches both days in one step.
    $('#startInstead') && ($('#startInstead').onclick = async e => {
      const btn = e.currentTarget, live = lookCtx.live; btn.disabled = true;
      const open = () => { if (location.hash !== '#/workout/' + dayId) location.hash = '#/workout/' + dayId; else renderWorkout(dayId); };
      const r = await sb.rpc('switch_active_day', { p_from: live.id, p_to: dayId });
      if (!r.error) return open();
      // The answer may have been lost on the way back (no signal): look at what the server has before saying anything.
      const now = await sb.from('workout_days').select('id, started_at, completed_at').in('id', [live.id, dayId]);
      const row = id => (now.data || []).find(d => d.id === id);
      if (!now.error && row(dayId)?.started_at && !row(live.id)?.started_at) return open();
      const code = (r.error.code || '') + ' ' + (r.error.message || '');
      if (/PGRST202|could not find the function/i.test(code)) toast('Switching days needs a database update — ask the app owner. Nothing was changed.', true, 6000);
      else if (/40001|Sets were logged|no longer in progress/.test(code)) {
        toast(`${dayName(live)} has sets logged now (maybe from another phone), so it stays your workout. Nothing was changed.`, true, 6000);
        return go('#/workout/' + live.id);
      } else if (isNetErr(r.error)) toast('No signal — nothing was changed. Try again when you’re back online.', true, 5000);
      else toast(plainError(r.error), true);
      btn.disabled = false;
    });
    $('#finish') && ($('#finish').hidden = true);
    return;
  }
  if (!day.completed_at) enforceRatings();
  const sk = $('#skipDay'); if (sk) sk.onclick = async () => {
    if (!confirm('Skip this workout? Logged sets are kept.')) return;
    check(await sb.from('workout_days').update({ skipped_at: new Date().toISOString() }).eq('id', dayId)); go('#/meso/' + meso.id);
  };
  $('#finish').onclick = async () => {
    if (day.completed_at) return go('#/meso/' + meso.id);
    const exUn = wes.find(w => exComplete(w) && !exRated(w));
    if (exUn) { toast(`Rate ${exUn.exercises.name} first`); return openExRating(exUn); }
    const unrated = groups.filter(m => muscleComplete(m) && !isRated(m));
    if (unrated.length) { toast(`Rate ${unrated[0]} first`); return openRating(unrated[0]); }
    const open = $$('.card[data-we]:not(.skipped) .set:not(.done)').length;   // v1.21.17: skipped exercises don't count
    if (open && !confirm(`${open} set${open > 1 ? 's are' : ' is'} not checked off. Finish anyway?`)) return;
    // Performance trend per muscle vs. last week (doc §1.7). First let in-flight saves land and push anything
    // saved offline; sets still waiting (no signal) are merged in, so the feedback never misses a logged set.
    for (let i = 0; i < 30 && document.querySelector('.set[data-busy]'); i++) await new Promise(r => setTimeout(r, 100));
    $('#finish').disabled = true;
    await flushQueue();
    // v1.12.3: with no signal, finish from what is on the phone (sets as loaded + every edit since + anything waiting).
    let fresh, offline = false;
    const r = await sb.from('workout_exercises').select('id, exercise_id, target_sets, target_rir, exercises(*), sets(*)').eq('workout_day_id', dayId);   // target_sets: the summary's "of N sets" (v1.20.5)
    if (!r.error) fresh = r.data;
    else if (isNetErr(r.error)) { offline = true; fresh = loadedRaw.map(w => ({ ...w, sets: w.sets.map(x => ({ ...x })) })); }
    else { $('#finish').disabled = false; return check(r); }
    const waiting = [...Object.values(qLoad()), ...(offline ? [...lastSent.values()] : [])];
    fresh.forEach(w => waiting.filter(p => p.workout_exercise_id === w.id).forEach(p => {
      const i = w.sets.findIndex(x => x.set_index === p.set_index); if (i >= 0) w.sets[i] = { ...w.sets[i], ...p }; else w.sets.push({ ...p }); }));
    if (offline || waiting.some(p => fresh.some(w => w.id === p.workout_exercise_id))) toast('No signal — finishing with what’s saved on your phone; it all syncs automatically.');
    fresh.forEach(w => w.sets.forEach(x => { x.weight = W(x.weight); }));
    const bw = bwD(), perfByMuscle = {};
    for (const m of muscles) {
      // v1.18.0 (audit T3): only like-with-like counts (same lift, best sets within 5 reps); otherwise "no comparison".
      const own = fresh.filter(w => w.exercises.muscle_group === m);
      if (!own.some(w => w.sets.some(x => x.completed_at))) continue;   // v1.21.17: every exercise for it skipped → not trained, nothing to save
      const trends = own.filter(w => !wes.find(x => x.id === w.id)?.skipped_at).map(w => {
        const p = prev[w.exercise_id];
        // PRG-01 (owner decision 2026-12-30): judged against today's prescription (sessionOutcome) — doing exactly the
        // plan on an RIR-drop week is "on plan", not a stall. Without a prescription it is last week's comparison, as before.
        const done = w.sets.filter(s => s.completed_at).sort((a, b) => a.set_index - b.set_index);
        const plan = p ? done.map(s => suggestionFor(w, s.set_index - 1)) : null;
        const hold = p ? L.liftSpeed(exFbFor(w.exercise_id), mFbFor(w.exercises.muscle_group)).speed === 'hold' : false;
        const t = p ? L.sessionOutcome({ cur: done.map(s => ({ ...s, rir: s.rir ?? w.target_rir })), prev: p.sets.map(s => ({ ...s, rir: s.rir ?? p.rir })),
          plan, ex: w.exercises, bodyweight: bw, targetRir: w.target_rir, prevTargetRir: p.rir, hold }).performance : null;
        return p?.carried && t === -1 ? null : t;   // v1.21.18: week 1 below the last meso's end is the planned reset — no comparison, so it can't cut sets
      });
      // v1.21.16: the light week is lighter on purpose — never compared with last week (was saved as "below")
      const perf = deload ? null : L.combineTrends(trends);
      perfByMuscle[m] = perf;
      if (await durableWrite({ kind: 'upsert', table: 'muscle_feedback', values: { workout_day_id: dayId, muscle_group: m, performance: perf }, onConflict: 'workout_day_id,muscle_group' }) === 'failed') { $('#finish').disabled = false; return; }
    }
    const done = await durableWrite({ kind: 'update', table: 'workout_days', values: { completed_at: new Date().toISOString() }, eq: { id: dayId } });
    if (done === 'failed') { $('#finish').disabled = false; return; }
    const left = openDays(all).filter(d => d.id !== dayId);
    if (!left.length) await durableWrite({ kind: 'update', table: 'mesocycles', values: { status: 'completed' }, eq: { id: meso.id } });
    // v1.19.0 (audit U5): a short summary — what you did vs the plan, best sets vs last time, ratings, sync, next step.
    const next = [...left].sort((a, b) => a.week - b.week || a.day_index - b.day_index)[0];
    const fill = (ss, r) => ss.map(x => ({ ...x, rir: x.rir ?? r }));
    const pick = (arr, ex) => arr.reduce((b, x) => { const e = L.e1rm(x, ex, bw); return e != null && (!b || e > b.e) ? { x, e } : b; }, null);
    const summary = { at: Date.now(), since: day.started_at || new Date(Date.now() - 4 * 3600e3).toISOString(), dayId, mesoId: meso.id, title: `Week ${day.week} · ${dayName(day)}`, queued: done === 'queued', light: !!deload,
      next: next ? { id: next.id, title: `Week ${next.week} · ${dayName(next)}` } : null, mesoName: meso.name,
      lifts: fresh.filter(w => !isCardio(w)).map(w => {
        const ss = fill(w.sets.filter(x => x.completed_at), w.target_rir), p = prev[w.exercise_id];
        const cur = pick(ss, w.exercises), old = p ? pick(fill(p.sets, p.rir), w.exercises) : null;
        const trend = p && !deload && !wes.find(x => x.id === w.id)?.skipped_at ? L.comparableTrend(ss, fill(p.sets, p.rir), w.exercises, bw) : null;   // v1.21.16: no ▼ on the light week; v1.21.17: nor for a skip
        // v1.20.5: a flat estimate usually means you did exactly the plan — keep what changed so the summary can say so.
        const bySet = a => [...a].sort((x, y) => x.set_index - y.set_index);
        const raw = p ? L.rawChange(bySet(ss), bySet(p.sets)) : null;
        const heavier = trend === -1 && w.exercises.load_type !== 'assisted' && (raw?.weight || 0) > 0;   // v1.21.18: not "below last time"
        const fresh = trend === -1 && !!p?.carried;   // v1.21.18: week 1 of a new meso vs the end of the last one
        const change = trend === 0 || heavier || fresh ? L.changeLabel(raw, unit()) : null;
        const skipped = !!wes.find(x => x.id === w.id)?.skipped_at;
        return { name: w.exercises.name, muscle: w.exercises.muscle_group, done: ss.length, planned: w.target_sets || 0, skipped,
          best: cur ? { w: cur.x.weight, r: cur.x.reps } : null, last: old ? { w: old.x.weight, r: old.x.reps } : null,
          trend, change, heavier, fresh };
      }),
      cardio: fresh.filter(w => isCardio(w)).map(w => ({ name: w.exercises.name, min: w.sets.filter(x => x.completed_at).reduce((a, x) => a + (Number(x.duration_min) || 0), 0) })).filter(c => c.min),
      muscles: muscles.map(m => ({ m, perf: perfByMuscle[m] ?? null })) };
    try { sessionStorage.setItem('wl_summary', JSON.stringify(summary)); } catch {}
    go('#/summary');
  };
}

export function renderRecoveryGate(day, meso, pending) {
  const ans = {};
  app.innerHTML = `<div class="card info"><h3>Before you start</h3>
      <div class="small">How did you recover since you last trained these? This sets next week's volume.</div></div>
    ${pending.map(p => `<div class="card"><b>${esc(p.muscle_group)}</b>
      <div class="muted small">since Week ${p.workout_days.week} · ${esc(dayName(p.workout_days))}</div>
      <div class="fb-row">${segHtml('soreness', null, `data-m="${esc(p.muscle_group)}"`)}</div></div>`).join('')}
    <button class="primary block" id="go">Start workout</button>`;
  $$('[data-k]').forEach(b => b.onclick = () => {
    ans[b.dataset.m] = +b.dataset.v;
    $$(`[data-m="${CSS.escape(b.dataset.m)}"]`).forEach(x => x.classList.toggle('on', x === b));
  });
  $('#go').onclick = async () => {
    const missing = pending.find(p => ans[p.muscle_group] == null);
    if (missing) return toast(`Rate ${missing.muscle_group}`, true);
    $('#go').disabled = true;
    // v1.21.6: each muscle saves on its own (one database call each). If one fails, nothing of it was written; it's asked
    // again next session, and you can still start the workout now.
    const failed = [];
    for (const p of pending) {
      try { await applyAdjustment(p, ans[p.muscle_group], meso); }
      catch (e) { addRecLater(p.id); failed.push({ m: p.muscle_group, e }); }
    }
    if (failed.length) {
      const missing = failed.find(f => f.e?.code === 'RPC_MISSING');
      toast(missing ? missing.e.message : `Couldn’t save recovery for ${failed.map(f => f.m).join(', ')} — nothing was changed. You’ll be asked again next time you open the app.`, true, 6000);
    }
    renderWorkout(day.id);
  };
}

// ---------- cardio ----------
export const ACTIVITIES = ['Run', 'Walk', 'Incline walk', 'Bike', 'Row', 'Elliptical', 'Stairmaster', 'Swim', 'HIIT', 'Hike', 'Sport', 'Other'];
export const RPE_WORDS = ['Rest', 'Very easy', 'Easy', 'Moderate', 'Somewhat hard', 'Hard', 'Hard+', 'Very hard', 'Very hard+', 'Near max', 'Max'];
export async function renderCardio() {
  setHeader('Cardio', '#/explore', 'explore');
  const since = new Date(); since.setDate(since.getDate() - 8 * 7);
  const from = weekStart(since);
  const [served, wsets] = await Promise.all([cardioSince(isoDay(from)), workoutCardioSince(from.toISOString())]);
  // Audit 2026-12-20 CAR-02: a session saved on this phone and not yet synced is shown (and counted) until it lands
  const pend = pendingOps('cardio_sessions', o => o.kind === 'upsert' && o.values?.id && !served.some(c => c.id === o.values.id)).map(o => ({ ...o.values, _queued: true }));
  const list = [...pend, ...served].sort((a, b) => String(b.performed_on).localeCompare(String(a.performed_on)));
  const all = cardioItems(list, wsets);
  const ws = weekStart();
  const weeks = Array.from({ length: 8 }, (_, i) => { const s = new Date(ws); s.setDate(s.getDate() - (7 - i) * 7); return s; });
  const byWeek = weeks.map(s => { const e = new Date(s); e.setDate(e.getDate() + 7);
    const items = all.filter(c => { const d = new Date(c.date + 'T12:00'); return d >= s && d < e; });
    return { s, min: items.reduce((a, c) => a + Number(c.minutes), 0), load: items.reduce((a, c) => a + L.cardioLoad(c), 0) }; });
  const cur = byWeek[7], prior = byWeek.slice(4, 7), avg = prior.reduce((a, w) => a + w.load, 0) / 3;
  const spike = avg > 0 && cur.load > avg * 1.5;
  const maxLoad = Math.max(1, ...byWeek.map(w => w.load));
  let rpe = 5;
  app.innerHTML = `
    <details class="card" id="sprintCard"><summary><b>${ic('zap')} Sprints, HIIT & drills</b> <span class="muted small">sprints, bike or rower intervals, footwork drills, jumps — timed, counted or both</span></summary><div id="sprintMount" class="mt6"></div></details>
    <div class="card"><h3>Log cardio</h3>
      <form id="f">
        <div class="row"><div class="grow"><label>Activity</label><select name="activity">${ACTIVITIES.map(a => `<option>${a}</option>`).join('')}</select></div>
          <div class="w140"><label>Date</label><input type="date" name="date" value="${today()}"></div></div>
        <div class="row"><div class="grow"><label>Minutes</label><input name="minutes" type="number" inputmode="decimal" step="any" required></div>
          <div class="grow"><label>Avg HR (optional)</label><input name="hr" type="number" inputmode="numeric"></div></div>
        <label>Intensity (session RPE): <b id="rpeLbl">5 · ${RPE_WORDS[5]}</b></label>
        <div class="seg c11" role="group" aria-label="Intensity, RPE 0–10">${Array.from({ length: 11 }, (_, i) => `<button type="button" data-rpe="${i}" class="${i === 5 ? 'on' : ''}" aria-pressed="${i === 5}">${i}</button>`).join('')}</div>
        <div class="row"><div class="grow"><label>Distance (optional)</label><input name="dist" type="number" inputmode="decimal" step="0.1" min="0" placeholder="e.g. 1.6"></div>
          <div class="w90"><label>Unit</label><select name="du"><option value="mi">miles</option><option value="km">km</option></select></div></div>
        <label>Notes</label><input name="notes">
        <div class="spacer"></div><button class="primary block">Save cardio</button>
      </form></div>
    <div class="grid2"><div class="card"><div class="muted small">This week</div><div class="big">${fmt(cur.min)}<span class="muted small"> min</span></div><div class="muted small">load ${fmt(cur.load)}</div></div>
      <div class="card"><div class="muted small">3-wk avg load</div><div class="big">${fmt(Math.round(avg))}</div><div class="muted small">load = RPE × minutes</div></div></div>
    ${spike ? '<div class="card warn small">Cardio load is up more than 50% vs your recent weeks. If leg recovery dips, ease off or swap running for cycling (doc §1.9).</div>' : ''}
    <div class="card"><b>Weekly load (8 weeks)</b>
      <svg class="chart" viewBox="0 0 320 120">${byWeek.map((w, i) => { const h = Math.round(w.load / maxLoad * 100);
        return `<rect class="cbar${i === 7 ? ' now' : ''}" x="${i * 40 + 6}" y="${110 - h}" width="28" height="${h}" rx="4"></rect>
          <text x="${i * 40 + 20}" y="119" font-size="9" text-anchor="middle">${w.s.getMonth() + 1}/${w.s.getDate()}</text>`; }).join('')}</svg></div>
    <h2>Recent</h2>
    ${list.length ? `<div class="card"><table><tr><th>Date</th><th>Activity</th><th>Min</th><th>RPE</th><th>Load</th><th></th></tr>
      ${list.slice(0, 30).map(c => `<tr><td>${c.performed_on.slice(5)}</td><td>${esc(c.activity)}${c.distance ? ` <span class="muted tiny">${fmt(c.distance)}${c.distance_unit}</span>` : ''}${c._queued ? ' <span class="pill tiny-pill">waiting to sync</span>' : ''}</td>
        <td>${fmt(c.minutes)}</td><td>${c.rpe}</td><td>${fmt(L.cardioLoad(c))}</td><td>${c._queued ? '' : `<button class="ghost sm danger" data-del="${c.id}" aria-label="Delete this cardio session">${ic('x')}</button>`}</td></tr>`).join('')}</table></div>` : '<p class="muted">No cardio logged yet.</p>'}`;
  $$('[data-rpe]').forEach(b => b.onclick = () => { rpe = +b.dataset.rpe; $$('[data-rpe]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); }); $('#rpeLbl').textContent = `${rpe} · ${RPE_WORDS[rpe]}`; });
  $('#sprintCard')?.addEventListener('toggle', function once() { sprintLogger($('#sprintMount'), { slot: 'sprint', units: unit() === 'kg' ? 'metric' : 'imperial' }).catch(e => { console.error(e); $('#sprintMount').innerHTML = '<div class="muted small">Couldn’t load the sprint log.</div>'; }); this.removeEventListener('toggle', once); });
  // Audit 2026-12-20 CAR-01/02: one save at a time (the button is disabled while saving), through the offline queue,
  // as an upsert by an id made here — a double tap, a retry or an offline replay can never add a second session.
  let saveId = uuid(), saving = false;
  $('#f').onsubmit = async e => {
    e.preventDefault(); if (saving) return;
    const fd = new FormData(e.target), btn = e.target.querySelector('button.primary');
    const minutes = Number(fd.get('minutes')), hr = fd.get('hr') ? Number(fd.get('hr')) : null, dist = fd.get('dist') ? Number(fd.get('dist')) : null;
    if (!(minutes > 0 && minutes <= 600)) return toast('Minutes: more than 0, up to 600', true);   // the database's own limits
    if (hr != null && !(hr >= 30 && hr <= 230)) return toast('Avg heart rate: 30–230, or leave it empty', true);
    if (dist != null && !(dist >= 0)) return toast('Distance can’t be negative', true);
    saving = true; btn.disabled = true; btn.textContent = 'Saving…';
    const res = await durableWrite({ kind: 'upsert', table: 'cardio_sessions', onConflict: 'id', values: { id: saveId, activity: fd.get('activity'), performed_on: fd.get('date') || today(),
      minutes, rpe, avg_hr: hr, distance: dist, distance_unit: dist != null ? fd.get('du') : null, notes: fd.get('notes') || null } });
    saving = false;
    if (res === 'failed') { saveId = uuid(); btn.disabled = false; btn.textContent = 'Save cardio';
      return toast('Couldn’t save this cardio — the server refused it. Your entry is still here; the refused copy is in Settings → Sync problems.', true, 7000); }
    toast(res === 'queued' ? 'Saved on this phone — it syncs automatically' : 'Cardio saved'); renderCardio();
  };
  $$('[data-del]').forEach(b => b.onclick = async () => {
    if (!confirm('Delete this cardio entry?')) return;
    b.disabled = true;
    const { error } = await sb.from('cardio_sessions').delete().eq('id', b.dataset.del);
    if (error) { b.disabled = false; return toast(isNetErr(error) ? 'No signal — nothing was deleted. Try again when you’re back online.' : plainError(error, 'Couldn’t delete'), true); }
    renderCardio();
  });
}

