# PRG-02 + PRG-05 (owner decisions 2026-12-30): today's hold / slow / extra rep uses the most recent ANSWERED rating for
# that exercise and that muscle, from any finished day of this meso — not only the same day last week. The weight and
# rep baseline still comes from the same day last week. Missing feedback never earns the extra rep.
# Workout d21 (week 2, day 1). Last week's same day (d11): the press w1 at 70 × 11 and 70 × 10, target RIR 2 → 2.
# A more recent session of the same lift (w1b on week 1, day 3, finished two days later) carries a newer rating.
# Before this change every case below suggested from the same-day rating only (cases 1–3 gave 12 / 11; case 4 held).
import os
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
import asyncio, subprocess, sys, json
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8901'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
SAME_DAY = {'id': 'd11', 'week': 1, 'completed_at': '2026-11-10T18:00:00Z', 'mesocycle_id': 'm1'}
NEWER_DAY = {'id': 'd13', 'week': 1, 'completed_at': '2026-11-12T18:00:00Z', 'mesocycle_id': 'm1'}
FRESH_WE = [{'id': 'w1', 'exercise_id': 'e1', 'workout_days': SAME_DAY}, {'id': 'w1b', 'exercise_id': 'e1', 'workout_days': NEWER_DAY}]
GOOD_M = {'workload': 1, 'joint_pain': 0, 'soreness': 1, 'performance': 0, 'pump': 2}
def setup(same_ex, newer_ex, same_m, newer_m):
    ef = ([{'workout_exercise_id': 'w1', **same_ex}] if same_ex else []) + ([{'workout_exercise_id': 'w1b', **newer_ex}] if newer_ex else [])
    fb = [{'muscle_group': 'Chest', 'workout_days': {'week': 1, 'day_index': 1}, **same_m}] if same_m else []
    fresh_mf = ([{'muscle_group': 'Chest', 'workout_days': SAME_DAY, **same_m}] if same_m else []) + ([{'muscle_group': 'Chest', 'workout_days': NEWER_DAY, **newer_m}] if newer_m else [])
    return (f"window.__FB = {json.dumps(fb)}; window.__FIX = {{ exercise_feedback: {json.dumps(ef)} }};"
            f"window.__FRESH_WE = {json.dumps(FRESH_WE)}; window.__FRESH_MF = {json.dumps(fresh_mf)};")
CASES = [
    # label, same-day exercise rating, newer exercise rating, same-day muscle, newer muscle, want reps, note
    ('1. newer joint pain on this lift (another day) holds today', {'workload': 1, 'joint_pain': 0}, {'workload': 1, 'joint_pain': 2}, GOOD_M, None, ['11', '10'], 'joint pain'),
    ('2. newer "Too much" for the muscle holds today', {'workload': 1, 'joint_pain': 0}, None, GOOD_M, {'workload': 3, 'joint_pain': 0, 'soreness': 1, 'performance': 0}, ['11', '10'], 'Too much'),
    ('3. today\'s check-in answer "still beat up" (on the newer session) holds today', {'workload': 1, 'joint_pain': 0}, {'workload': 1, 'joint_pain': 0}, GOOD_M, {'workload': 1, 'joint_pain': 0, 'soreness': 3, 'performance': 0}, ['11', '10'], 'beat up'),
    ('4. a newer pain-free rating resolves the older joint pain', {'workload': 1, 'joint_pain': 2}, {'workload': 1, 'joint_pain': 0}, GOOD_M, GOOD_M, ['12', '11'], 'one more than last time at the same effort'),
    ('5. an unanswered newer rating does not replace the older answered pain', {'workload': 1, 'joint_pain': 2}, {'workload': None, 'joint_pain': None}, GOOD_M, None, ['11', '10'], 'joint pain'),
    ('6. nothing newer: the same-day ratings decide, as before', {'workload': 1, 'joint_pain': 0}, None, GOOD_M, None, ['12', '11'], 'one more than last time at the same effort'),
    ('7. PRG-05: the lift is rated but the muscle never was: no extra rep', {'workload': 1, 'joint_pain': 0}, None, None, None, ['11', '10'], 'recovery wasn’t recorded'),
]
async def run(br, label, same_ex, newer_ex, same_m, newer_m, want, note):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.add_init_script(setup(same_ex, newer_ex, same_m, newer_m))
    await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1400)
    if await pg.get_by_text('Before you start').count(): await pg.click('#go'); await pg.wait_for_timeout(800)
    card = pg.locator('.card[data-we="w1"]').first
    sug = await card.locator('input[data-f="reps"]').evaluate_all('els => els.map(e => e.dataset.sug)')
    wts = await card.locator('input[data-f="weight"]').evaluate_all('els => els.map(e => e.value)')
    ok(f'{label}: suggested reps {want}', sug[:2] == want, sug)
    ok(f'{label}: weight unchanged at 70 (the baseline is still the same day last week)', wts[:2] == ['70', '70'], wts)
    txt = await card.inner_text()
    ok(f'{label}: the note says why ({note})', note in txt, '' if note in txt else txt[:300])
    writes = await pg.evaluate("(window.__writes || []).filter(([t]) => t === 'sets').length")
    ok(f'{label}: opening the workout saves no set', writes == 0, writes)
    ok(f'{label}: no page errors', not errs, errs[:2])
    await ctx.close()
async def main():
    try:
        async with async_playwright() as p:
            br=await p.chromium.launch(args=['--no-sandbox'])
            for c in CASES: await run(br, *c)
            # a failed read of the newer ratings falls back to the same-day ratings and never blocks the workout
            ctx=await br.new_context(viewport={'width':390,'height':844})
            await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
            pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.add_init_script(setup({'workload': 1, 'joint_pain': 0}, {'workload': 1, 'joint_pain': 2}, GOOD_M, None) + "window.__FRESH_ERR = true;")
            await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1400)
            card = pg.locator('.card[data-we="w1"]').first
            sug = await card.locator('input[data-f="reps"]').evaluate_all('els => els.map(e => e.dataset.sug)') if await card.count() else []
            ok('read failure: the workout still opens, from the same-day ratings (12 / 11)', sug[:2] == ['12', '11'], sug)
            ok('read failure: no page errors', not errs, errs[:2])
            await ctx.close()
            await br.close()
    finally:
        srv.terminate()
    fails=[x for x in R if x[0]=='FAIL']
    for x in R: print(*x)
    print(f'FRESH275 {"PASSED" if not fails else "FAILED"} ({len(R)-len(fails)}/{len(R)})')
    sys.exit(1 if fails else 0)
asyncio.run(main())
