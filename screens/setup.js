// Woodhouse Lifts — first-run setup: five plain questions, then the plan builder with the answers filled in
// (1.28.0, readiness plan O2; ONB-01/02). Every answer writes a setting the app already has, so nothing is asked
// twice: experience, session length and the detail level go to the account (and this phone), equipment and sore
// spots to the profile (the same saves Settings uses). Goal and days only fill in the builder. The plan itself still
// comes from the existing builder and engine; this screen calculates nothing.
import * as L from '../logic.js?v=115';
import { esc } from '../format.js?v=115';
import { ic } from '../icons.js?v=115';
import { toast } from '../ui.js?v=115';
import { profile, setProfile, setBuilder } from '../state.js?v=115';
import { sb, session, setSession, isNetErr } from '../net.js?v=115';
import { DETAIL_LEVELS, DETAIL_LABELS, detailOf, markDetail } from '../detail.js?v=115';
import { $, $$, app, go, loadExercises, setHeader } from '../app.js?v=115';
import { EQUIPMENT, areaGrid, toggleArea, myAreas } from './library.js?v=115';
import { freshBuilder, lsGet0, lsSet0 } from './mesos.js?v=115';

// Plain-language labels (draft for the owner's review). Keys are the app's existing goal / experience ids.
export const GOAL_CHOICES = [
  ['hypertrophy', 'Build muscle', 'Get bigger and fitter with moderate weights and moderate reps, working harder as the weeks go on. The most common choice, and a good place to start.'],
  ['strength', 'Get stronger', 'Lift heavier on the main lifts (like squats, presses and deadlifts) in sets of 3–6 reps, with fewer sets. Sets never go all the way to failure.'],
  ['hybrid', 'Build muscle and improve athletic performance', 'Lifting to build muscle, plus short conditioning sessions for a sport: walking, running, sprints and jumps that build up over the weeks. Fewer leg sets, so your legs have energy left for the conditioning.'],
  ['athletic', 'Improve power and speed (experimental)', 'Fast, explosive lifting for sport: the main lifts in sets of 3–5 reps, lifted as quickly as you can with good form and well short of your limit, plus lighter accessory work. Experimental: the app can’t measure speed or jump height, so it can’t tell you whether your power is improving. Pair it with your sport’s own training.'],
];
export const BACKGROUND_CHOICES = [
  ['new', 'New to lifting', 'Less than a year of regular lifting. The plan starts easier: every set stops a couple of reps before you couldn’t do another.'],
  ['some', 'Some experience', 'A year or more of regular lifting.'],
  ['experienced', 'Experienced', 'Years of hard training, and you can judge how many more reps you could do.'],
];
export const DETAIL_FOR = { new: 'guided', some: 'balanced', experienced: 'detailed' };   // only the starting suggestion
export const STEPS = 5;
const MINUTES = [45, 60, 75, 90, 120], DAYS = [2, 3, 4, 5, 6];

let A = null;   // this setup's answers (nothing is saved until "Build my plan", except sore spots: they save on tap as everywhere)
function start() {
  const exp = L.experienceOf(lsGet0('wl_experience'));
  A = { goal: 'hypertrophy', exp, detail: session?.user?.user_metadata?.detail ? detailOf(session) : null,
    equipment: profile?.equipment?.length ? [...profile.equipment] : [...EQUIPMENT],
    days: null, minutes: Number(lsGet0('wl_session_minutes')) || null };   // filled from the experience answer on step 4 unless already set
}
const radio = (group, key, cur, label, blurb) => `<button type="button" role="radio" class="choice ${cur === key ? 'on' : ''}" data-${group}="${key}" aria-checked="${cur === key}">
  <div class="grow"><b>${esc(label)}</b>${blurb ? `<div class="muted small">${esc(blurb)}</div>` : ''}</div>${cur === key ? `<span class="tick" aria-hidden="true">${ic('check')}</span>` : ''}</button>`;
const nav = (n, nextLabel = 'Next') => `<div class="grid2 mt10-only setup-nav">${n > 1 ? `<button type="button" id="back">Back</button>` : `<button type="button" class="ghost" id="skip">Skip, I’ll set it up myself</button>`}
  <button type="button" class="primary" id="next">${nextLabel}</button></div>`;

export async function renderSetup(stepArg) {
  const n = Math.min(STEPS, Math.max(1, parseInt(stepArg, 10) || 1));
  if (!A || n === 1 && !stepArg) start();
  setHeader('Set up your plan', '#/', 'home');
  const head = (title) => `<div class="muted small" aria-live="polite">Step ${n} of ${STEPS}</div><h3 class="mt6" id="q" tabindex="-1">${title}</h3>`;
  let body = '';
  if (n === 1) body = `${head('What’s your main goal?')}
    <div role="radiogroup" aria-labelledby="q">${GOAL_CHOICES.map(([k, l, b]) => radio('goal', k, A.goal, l, b)).join('')}</div>
    <div class="muted tiny mt6">You can change it whenever you start a new plan.</div>${nav(1)}`;
  if (n === 2) {
    const d = A.detail || DETAIL_FOR[A.exp] || 'balanced';
    body = `${head('How much lifting have you done?')}
    <div role="radiogroup" aria-labelledby="q">${BACKGROUND_CHOICES.map(([k, l, b]) => radio('exp', k, A.exp, l, b)).join('')}</div>
    <h3 class="mt10-only" id="qd">How much should the app explain?</h3>
    <div class="seg c3" role="radiogroup" aria-labelledby="qd">${DETAIL_LEVELS.map(v => `<button type="button" role="radio" data-sdetail="${v}" aria-checked="${d === v}" class="${d === v ? 'on' : ''}">${DETAIL_LABELS[v].name}</button>`).join('')}</div>
    <div class="muted small mt6">${esc(DETAIL_LABELS[d].blurb)}</div>
    <div class="muted tiny mt6">Only changes how much is shown, never your plan. Change it any time in Settings.</div>${nav(2)}`;
  }
  if (n === 3) body = `${head('What equipment can you use?')}
    <fieldset class="plain"><legend class="small muted">Tick everything you have. Bodyweight moves are always included.</legend>
      <div class="chips">${EQUIPMENT.map(x => `<label class="chip check"><input type="checkbox" name="seq" value="${x}" ${A.equipment.includes(x) ? 'checked' : ''}> ${x}</label>`).join('')}</div></fieldset>
    <div class="muted tiny mt6">Saved to your account; it’s also in Settings.</div>${nav(3)}`;
  if (n === 4) {
    A.days ??= A.exp === 'new' ? 3 : 4; A.minutes ??= A.exp === 'new' ? 45 : 60;   // a gentler start for new lifters
    const lib = await loadExercises();
    body = `${head('Your week')}
    <div class="small" id="lDays"><b>Days a week</b></div>
    <div class="seg c5" role="radiogroup" aria-labelledby="lDays">${DAYS.map(d => `<button type="button" role="radio" data-days="${d}" aria-checked="${A.days === d}" class="${A.days === d ? 'on' : ''}">${d}</button>`).join('')}</div>
    <div class="small mt10-only" id="lMin"><b>About how long per workout</b></div>
    <div class="seg c5" role="radiogroup" aria-labelledby="lMin">${MINUTES.map(m => `<button type="button" role="radio" data-min="${m}" aria-checked="${A.minutes === m}" class="${A.minutes === m ? 'on' : ''}">${m}<span class="tiny"> min</span></button>`).join('')}</div>
    <div class="small mt10-only"><b>Anything to go easy on?</b> <span class="muted">Optional. Tap an area to leave out the exercises that load it most. This is your preference, not medical advice.</span></div>
    ${areaGrid(lib)}${nav(4)}`;
  }
  if (n === 5) {
    const g = GOAL_CHOICES.find(x => x[0] === A.goal), x = BACKGROUND_CHOICES.find(y => y[0] === A.exp), areas = myAreas();
    body = `${head('Ready to build your plan')}
    <ul class="small setup-summary">
      <li><b>${esc(g[1])}</b></li>
      <li>${esc(x[1])} · ${esc(DETAIL_LABELS[A.detail || DETAIL_FOR[A.exp]].name)} view</li>
      <li>${A.days} days a week, about ${A.minutes} min each</li>
      <li>${A.equipment.length === EQUIPMENT.length ? 'All equipment' : esc(A.equipment.join(', ') || 'Bodyweight only')}</li>
      <li>${areas.length ? `Going easy on ${esc(areas.map(a => L.BODY_AREAS[a].name).join(', '))}` : 'No sore spots'}</li></ul>
    <div class="muted small">Next, the app suggests a plan from these answers. You can start it as it is, or customize it first. A plan runs for a few weeks (a “mesocycle”), and the first week is the easiest.</div>
    ${nav(5, 'Build my plan')}`;
  }
  app.innerHTML = `<div class="card setup">${body}</div>`;
  $('#q')?.focus({ preventScroll: true });

  $('#skip') && ($('#skip').onclick = () => { A = null; go('#/new'); });
  $('#back') && ($('#back').onclick = () => go(`#/setup/${n - 1}`));
  $$('[data-goal]').forEach(b => b.onclick = () => { A.goal = b.dataset.goal; renderSetup(n); });
  $$('[data-exp]').forEach(b => b.onclick = () => { A.exp = b.dataset.exp; renderSetup(n); });
  // (not data-detail: <body data-detail> marks the current level, detail.js)
  $$('[data-sdetail]').forEach(b => b.onclick = () => { A.detail = b.dataset.sdetail; renderSetup(n); });
  $$('[data-days]').forEach(b => b.onclick = () => { A.days = +b.dataset.days; renderSetup(n); });
  $$('[data-min]').forEach(b => b.onclick = () => { A.minutes = +b.dataset.min; renderSetup(n); });
  $$('[data-area]').forEach(b => b.onclick = async () => { if (await toggleArea(b.dataset.area, b)) { const y = window.scrollY; await renderSetup(n); window.scrollTo(0, y); } });
  $$('input[name=seq]').forEach(i => i.onchange = () => { A.equipment = $$('input[name=seq]:checked').map(x => x.value); });
  $('#next').onclick = async () => {
    if (n === 2 && !A.exp) { toast('Pick how much lifting you’ve done', true); return; }
    if (n < STEPS) return go(`#/setup/${n + 1}`);
    await finish($('#next'));
  };
}

// "Build my plan": save the answers that are settings, then show the suggested plan, ready to start (O3).
async function finish(btn) {
  btn.disabled = true; btn.textContent = 'Saving…';
  const detail = A.detail || DETAIL_FOR[A.exp] || 'balanced';
  const equipment = A.equipment.length === EQUIPMENT.length ? null : A.equipment;   // null = everything (as Settings saves it)
  try {
    if (JSON.stringify(equipment) !== JSON.stringify(profile?.equipment ?? null)) {
      const r = await sb.from('profiles').update({ equipment }).eq('id', session.user.id).select().single();
      if (r.error) throw r.error;
      setProfile({ ...profile, ...r.data });
    }
    // one save to the account (merged into its metadata, so the name and anything else stored there is kept)
    const { data, error } = await sb.auth.updateUser({ data: { experience: A.exp, session_minutes: A.minutes, detail } });
    if (error) throw error;
    const meta = { ...(session.user.user_metadata || {}), experience: A.exp, session_minutes: A.minutes, detail };
    setSession({ ...session, user: data?.user || { ...session.user, user_metadata: meta } });
  } catch (e) {
    btn.disabled = false; btn.textContent = 'Build my plan';
    toast(isNetErr(e) ? 'Not saved — check your signal and try again' : 'Not saved — please try again', true);
    return;
  }
  lsSet0('wl_experience', A.exp); lsSet0('wl_session_minutes', String(A.minutes)); markDetail(detail);
  const b = freshBuilder();   // starting effort from experience, unless you chose an effort mode yourself (as the builder does)
  setBuilder({ ...b, goal: L.goalOf(A.goal), days: A.days, daysTouched: true, minutes: A.minutes, exp: A.exp,
    effort: lsGet0('wl_effort_mode') ? b.effort : L.EXPERIENCE[A.exp].effort, injOpen: myAreas().length > 0,
    quick: true, goalLabel: GOAL_CHOICES.find(g => g[0] === A.goal)?.[1] });   // O3: show the suggested plan in plain words, ready to start (Customize opens the editor)
  A = null;
  go('#/new');
}
