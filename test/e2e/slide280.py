# PRG-04 (owner decision 2026-12-30): a lift whose estimated strength (reps in reserve credited) fell two weeks running
# holds its weight, instead of adding the week's load step again; the prescribed RIR is unchanged and nothing logged is
# touched. Week 4 (target 0) of a 5-week meso, Incline Dumbbell Press. Earlier weeks (same day):
#   week 1: 100 × 12 @ 3 (estimate 150) · week 2: 102.5 × 10 @ 2 (143.5) · week 3: 105 × 9 @ 1 (140)
# Before this change week 4 suggested 107.5 lb (+2.5 lb, the RIR drop taken as load) although the estimate kept falling.
import os, json
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8837'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
def hist(rows):
    out = []
    for wk, (w, reps) in enumerate(rows, start=1):
        rir = [3, 2, 1][wk - 1]
        out.append({'id': f'h{wk}', 'exercise_id': 'e1', 'target_rir': rir, 'workout_day_id': f'd{wk}1',
                    'sets': [{'set_index': i, 'weight': w, 'reps': reps, 'rir': rir, 'duration_min': None, 'rpe': None, 'completed_at': f'2026-11-{wk * 7:02d}T18:00:00Z'} for i in (1, 2, 3)],
                    'workout_days': {'id': f'd{wk}1', 'week': wk, 'day_index': 1, 'skipped_at': None, 'mesocycle_id': 'm1', 'completed_at': f'2026-11-{wk * 7:02d}T18:00:00Z'}})
    return out
GOOD = "window.__FB = [{ muscle_group: 'Chest', soreness: 1, workload: 1, joint_pain: 0, pump: 2, performance: 0, workout_days: { week: 3, day_index: 1 } }];" \
       "window.__FIX = { exercise_feedback: [{ workout_exercise_id: 'h3', workload: 1, joint_pain: 0 }] };"
async def run(br, rows):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.add_init_script(GOOD + f"window.__HIST = {json.dumps(hist(rows))}; window.__WE_RIR = wk => [3, 2, 1, 0, 4][wk - 1] ?? 2;"
                             "try { localStorage.setItem('wl_warmup_seen','1') } catch {}")
    await pg.goto(B+'#/workout/d41'); await pg.wait_for_timeout(1400)
    look = pg.get_by_text('Just look at Week 4')
    if await look.count(): await look.first.click(); await pg.wait_for_timeout(1000)
    if await pg.get_by_text('Before you start').count(): await pg.click('#go'); await pg.wait_for_timeout(800)
    card = pg.locator('.card[data-we="w1"]').first
    wts = await card.locator('input[data-f="weight"]').evaluate_all('els => els.map(e => e.value)')
    reps = await card.locator('input[data-f="reps"]').evaluate_all('els => els.map(e => e.dataset.sug)')
    txt = await card.inner_text()
    writes = await pg.evaluate("(window.__writes || []).filter(([t]) => t === 'sets').length")
    await ctx.close()
    return wts, reps, txt, writes, errs
async def main():
    try:
        async with async_playwright() as p:
            br=await p.chromium.launch(args=['--no-sandbox'])
            wts, reps, txt, writes, errs = await run(br, [(100, 12), (102.5, 10), (105, 9)])
            # (the mock's day already has sets 1–2 logged; set 3 is the open one that shows the suggestion)
            ok('two weeks of falling estimates: the weight holds at 105 (was 107.5)', wts[2:3] == ['105'], wts)
            ok('…reps from the effort model at 105 and today\'s target (10)', reps[2:3] == ['10'], reps)
            ok('…the note says why, and that the planned effort is unchanged', 'dropped 2 weeks running' in txt and 'planned effort is unchanged' in txt, txt[:400])
            ok('…today\'s target RIR is still the schedule (0)', '0 RIR' in txt or 'to failure' in txt.lower() or 'RIR 0' in txt, txt[:300])
            ok('…opening the workout saves no set', writes == 0, writes)
            ok('…no page errors', not errs, errs[:2])
            # 100 × 12 @ 3 = 150 · 102.5 × 12 @ 2 = 150.3 · 105 × 12 @ 1 = 150.5: the effort credited, no decline
            wts, reps, txt, writes, errs = await run(br, [(100, 12), (102.5, 12), (105, 12)])
            ok('estimates holding up: the load step is taken as before (107.5)', wts[2:3] == ['107.5'], wts)
            ok('…no decline note', 'weeks running' not in txt, txt[:300])
            ok('…no page errors (2)', not errs, errs[:2])
            await br.close()
    finally:
        srv.terminate()
    for s, n, x in R: print(s, n, '' if s == 'PASS' else x)
    print(f"\n{sum(1 for r in R if r[0]=='PASS')}/{len(R)} passed"); sys.exit(0 if all(r[0]=='PASS' for r in R) else 1)
asyncio.run(main())
