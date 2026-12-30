# Owner decision 2026-12-30 (follow-up to PRG-04/06): a decline is not a plateau. The recovery gate before a workout
# decides next week's sets from the muscle's run of sessions. A week whose performance FELL never counts toward the
# plateau that adds sets, even with good recovery. Browser checks of what the app sends to apply_feedback_adjustment:
#   down, then flat  (good recovery) → no set added (the old code added one: the drop counted as a plateau week)
#   flat, then flat  (good recovery) → +1 set (a genuine plateau still earns volume)
#   down, then down  (good recovery) → no set added
# The prescribed RIR is never sent. Synthetic data only.
import os, json
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8874'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
def fix(prev_perf, cur_perf):
    return """window.__FILTER_DAYS = true;
const __row = { id: 'mf1', muscle_group: 'Chest', soreness: null, workload: 1, joint_pain: 0, pump: 2, performance: %s, adjusted: false,
  workout_day_id: 'd11', workout_days: { id: 'd11', week: 1, day_index: 1, label: 'Full Body A', mesocycle_id: 'm1', completed_at: '2026-11-10T18:00:00Z' } };
// the muscle's earlier session: the week before (an earlier meso week numbered 0 here, completed a week earlier)
window.__FB_HIST = [{ id: 'mf0', performance: %s, workout_days: { week: 0, completed_at: '2026-11-03T18:00:00Z', mesocycle_id: 'm1' } },
  { id: 'mf1', performance: %s, workout_days: { week: 1, completed_at: '2026-11-10T18:00:00Z', mesocycle_id: 'm1' } }];
// this muscle's planned lifts: the week before, the source week (d11) and next week (d21), 3 sets each (nothing just added)
window.__BOTH_WEEKS = [['d01', 0], ['d11', 1], ['d21', 2]].map(([d, w]) => ({ id: 'we' + w, workout_day_id: d, exercise_id: 'e1', target_sets: 3, target_rir: 2, position: 1,
  exercises: { muscle_group: 'Chest' }, workout_days: { week: w, mesocycle_id: 'm1' } }));
Object.defineProperty(window, '__FB', { configurable: true, get() {
  const rpcOk = (window.__rpcs || []).some(r => r.fn === 'apply_feedback_adjustment');
  return rpcOk ? [] : [__row]; } });""" % (cur_perf, prev_perf, cur_perf)
async def run(p, prev_perf, cur_perf, label, want_added):
    ctx=await p.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.add_init_script(fix(prev_perf, cur_perf))
    await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1200)
    gate = await pg.get_by_text('Before you start').count() > 0
    ok(f'{label}: recovery question shown', gate)
    if gate:
        await pg.locator('[data-k="soreness"][data-m="Chest"]').nth(1).click()   # recovered well (1)
        await pg.click('#go'); await pg.wait_for_timeout(1500)
        rpc = await pg.evaluate("(window.__rpcs || []).filter(r => r.fn === 'apply_feedback_adjustment').map(r => r.args)")
        ok(f'{label}: one adjustment call', len(rpc) == 1, rpc)
        if rpc:
            ch = rpc[0].get('p_changes') or []
            added = [c for c in ch if 'target_sets' in c]
            ok(f'{label}: {"+1 set sent" if want_added else "no set change sent"}', bool(added) == want_added, json.dumps(ch)[:300])
            ok(f'{label}: the prescribed RIR is never sent', all('target_rir' not in c for c in ch), ch)
    ok(f'{label}: no page errors', not errs, errs[:2])
    await ctx.close()
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        await run(br, -1, 0, 'down then flat', False)
        await run(br, 0, 0, 'flat then flat (genuine plateau)', True)
        await run(br, -1, -1, 'down then down', False)
        await br.close()
    srv.terminate()
    fails=[x for x in R if x[0]=='FAIL']
    for x in R: print(*x)
    print(f'DECLINE282 {"PASSED" if not fails else "FAILED"} ({len(R)-len(fails)}/{len(R)})')
    sys.exit(1 if fails else 0)
asyncio.run(main())
