# v1.32.0 (owner decision 2026-12-21): "Pushed my limit" means progress conservatively, not stop progressing.
# The workout screen, same target RIR as last week (2 → 2), last week's sets 70 × 11 and 70 × 10 (the mock's press):
#  - "Pushed my limit" and "Pretty good": one more rep per set at the same weight (12 and 11), each set on its own,
#    with a note that says why. Before 1.32.0 "Pushed" (and "Pretty good") suggested 11 and 10 again.
#  - "Too much" and joint pain still hold (11 and 10). No rating: last time's set (11 and 10).
# The suggestion is only a starting value: nothing is saved by opening the workout.
import os
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
import asyncio, subprocess, sys, json
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8900'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
def fix(ex_fb, mus_fb):
    # last week's Chest rating, already answered in full (so today's screen doesn't ask the recovery question first)
    mf = [{ 'muscle_group': 'Chest', 'workout_days': { 'week': 1, 'day_index': 1 }, **mus_fb }] if mus_fb else []
    ef = [{ 'workout_exercise_id': 'w1', **ex_fb }] if ex_fb else []
    return f"window.__FB = {json.dumps(mf)}; window.__FIX = {{ exercise_feedback: {json.dumps(ef)} }};"
CASES = [
    ('pushed my limit', {'workload': 2, 'joint_pain': 0}, {'workload': 2, 'joint_pain': 0, 'soreness': 1, 'performance': 0, 'pump': 2}, ['12', '11'], 'one more than last time at the same effort'),
    ('pretty good', {'workload': 1, 'joint_pain': 0}, {'workload': 1, 'joint_pain': 0, 'soreness': 1, 'performance': 0, 'pump': 2}, ['12', '11'], 'one more than last time at the same effort'),
    ('too much', {'workload': 3, 'joint_pain': 0}, {'workload': 2, 'joint_pain': 0, 'soreness': 1, 'performance': 0, 'pump': 2}, ['11', '10'], 'Too much'),
    ('pushed + joint pain', {'workload': 2, 'joint_pain': 2}, {'workload': 2, 'joint_pain': 0, 'soreness': 1, 'performance': 0, 'pump': 2}, ['11', '10'], 'joint pain'),
    ('pushed + performance down', {'workload': 2, 'joint_pain': 0}, {'workload': 2, 'joint_pain': 0, 'soreness': 1, 'performance': -1, 'pump': 2}, ['11', '10'], 'performance dropped'),
    ('no rating', None, None, ['11', '10'], None),
]
async def run(br, label, ex_fb, mus_fb, want, note):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.add_init_script(fix(ex_fb, mus_fb))
    await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1400)
    if await pg.get_by_text('Before you start').count():   # the recovery question for a muscle not rated yet
        ok(f'{label}: no recovery question (the muscle was rated)', mus_fb is None)
        await pg.click('#go'); await pg.wait_for_timeout(800)
    card = pg.locator('.card[data-we="w1"]').first
    if not await card.count(): card = pg.locator('.card[data-we]').first
    sug = await card.locator('input[data-f="reps"]').evaluate_all('els => els.map(e => e.dataset.sug)')
    wts = await card.locator('input[data-f="weight"]').evaluate_all('els => els.map(e => e.value)')
    ok(f'{label}: suggested reps per set {want}', sug[:2] == want, sug)
    ok(f'{label}: same weight (70) on both sets', wts[:2] == ['70', '70'], wts)
    txt = await card.inner_text()
    if note: ok(f'{label}: the note says why', note in txt, '' if note in txt else txt[:300])
    else: ok(f'{label}: no hold or extra-rep note', 'one more than last time' not in txt and 'Holding' not in txt)
    writes = await pg.evaluate("(window.__writes || []).filter(([t]) => t === 'sets').length")
    ok(f'{label}: opening the workout saves no set', writes == 0, writes)
    ok(f'{label}: no page errors', not errs, errs[:2])
    await ctx.close()
async def main():
    try:
        async with async_playwright() as p:
            br=await p.chromium.launch(args=['--no-sandbox'])
            for c in CASES: await run(br, *c)
            await br.close()
    finally:
        srv.terminate()   # never leave the server running (it would serve this checkout to a later test on the port)
    fails=[x for x in R if x[0]=='FAIL']
    for x in R: print(*x)
    print(f'PUSHED267 {"PASSED" if not fails else "FAILED"} ({len(R)-len(fails)}/{len(R)})')
    sys.exit(1 if fails else 0)
asyncio.run(main())
