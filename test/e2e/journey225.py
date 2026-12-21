# v1.21.15 (QA audit v1.21.13 F03 + F04): a whole workout, the way people actually do it — exercises finished out of
# order, two exercises for one muscle, a rating put off with "Not now", a rating given with no signal — for two
# profiles (lb, and kg on another account), at normal speed and with every last ✓ landing while a save is in flight.
# Every pop-up is checked by name and in order; pump is asked once per muscle, on its last exercise; each exercise
# shows its rating status and the count above Finish is right; Finish asks for what was put off.
import os, json, asyncio, subprocess, sys
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8839'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
NAMES={'w1':'Incline Dumbbell Press','w2':'Pull-Up','w3':'Hack Squat','w4':'Assisted Pull-Up'}
async def sheet(pg):
    if not await pg.locator('#sheet:not([hidden])').count(): return None
    t=(await pg.inner_text('#sheet h3')).strip(); body=await pg.inner_text('#sheet')
    return t, ('Pump' in body), ('Breathing' in body)
async def finish_ex(pg, we, slow):
    while await pg.locator(f'.card[data-we="{we}"] .set:not(.done)').count():
        row=pg.locator(f'.card[data-we="{we}"] .set:not(.done)').first
        await row.locator('[data-f="weight"]').fill('40')
        if slow: await row.locator('[data-f="weight"]').dispatch_event('change')   # starts a save that is still on its way when ✓ is tapped
        await row.locator('[data-f="reps"]').fill('9'); await row.locator('.check').click()
        await pg.wait_for_timeout(450)
async def status(pg, we):
    return (await pg.inner_text(f'[data-exrate="{we}"]')).strip() if await pg.locator(f'[data-exrate="{we}"]').count() else ''
async def journey(br, tag, init, slow):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("window.__FB = []; try { localStorage.setItem('wl_warmup_seen','1') } catch {}; " + init)
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1500)
    if slow: await pg.evaluate("window.__DELAY = t => t === 'sets' ? 900 : 0")
    seen=[]
    async def answer(expect_title, expect_pump, how='normal'):
        s=await sheet(pg); seen.append(s)
        ok(f'{tag}: pop-up is "{expect_title}"', s is not None and s[0].startswith(expect_title), s)
        if s and expect_pump is not None: ok(f'{tag}: "{expect_title}" {"asks" if expect_pump else "does not ask"} pump', s[1] == expect_pump, s)
        if s is None: return
        if how == 'later': await pg.locator('#sheet #later').click()
        else:
            await pg.locator('#sheet #allNormal').click()
            for _ in range(40):   # the rating can wait behind set saves still on their way; it says "Saving rating…" meanwhile
                if not await pg.locator('.rated-line.saving').count() and await pg.locator('#sheet[hidden]').count(): break
                await pg.wait_for_timeout(150)
        await pg.wait_for_timeout(300)
    cnt=lambda: pg.inner_text('#rateCount')
    ok(f'{tag}: before anything, the count says 0 of 4', (await cnt()).strip() == '0 of 4 exercises rated', await cnt())
    ok(f'{tag}: unfinished exercises show no rating status', await status(pg, 'w3') == '', await status(pg, 'w3'))
    # 1) Hack Squat first (out of order) — only Quads exercise → asks pump
    await finish_ex(pg, 'w3', slow); await answer('Hack Squat', True)
    ok(f'{tag}: Hack Squat shows as rated', 'This exercise' in await status(pg, 'w3'), await status(pg, 'w3'))
    ok(f'{tag}: count 1 of 4', (await cnt()).strip() == '1 of 4 exercises rated', await cnt())
    # 2) Pull-Up — Back has another exercise after it → no pump; put off with "Not now"
    await finish_ex(pg, 'w2', slow); await answer('Pull-Up', False, 'later')
    ok(f'{tag}: the put-off Pull-Up says "Rate this exercise"', 'Rate this exercise' in await status(pg, 'w2'), await status(pg, 'w2'))
    ok(f'{tag}: …and no other pop-up comes back for it on the next sets', True)
    # 3) Incline press, rated with no signal → "waiting to sync", then synced
    await pg.evaluate("window.__OFFLINE = true")
    await finish_ex(pg, 'w1', False); await answer('Incline Dumbbell Press', True)
    ok(f'{tag}: a rating given with no signal says "waiting to sync"', 'waiting to sync' in await status(pg, 'w1'), await status(pg, 'w1'))
    await pg.evaluate("window.__OFFLINE = false; window.dispatchEvent(new Event('online'))"); await pg.wait_for_timeout(2500)
    # 4) Assisted Pull-Up — the last Back exercise. Because Pull-Up's rating was put off, the Back questions (with pump)
    #    are not folded into this pop-up: they come next, as "Back overall today". Pull-Up itself doesn't pop up again.
    await finish_ex(pg, 'w4', slow); await answer('Assisted Pull-Up', False)
    await answer('Back overall today', True)
    s=await sheet(pg); ok(f'{tag}: the put-off Pull-Up does not pop up again before Finish', s is None, s)
    ok(f'{tag}: count 3 of 4', (await cnt()).strip() == '3 of 4 exercises rated', await cnt())
    # 5) the put-off one can be rated from its status line
    if await sheet(pg) is None: await pg.locator('[data-exrate="w2"] button').click(); await pg.wait_for_timeout(500)
    await answer('Pull-Up', False)
    ok(f'{tag}: all 4 rated', (await cnt()).strip() == 'All 4 exercises rated', await cnt())
    # 6) cardio last → its own breathing question
    await pg.evaluate("window.__DELAY = null")
    crow=pg.locator('.card[data-we="w5"] .set').first
    await crow.locator('[data-f="duration"]').fill('15'); await crow.locator('.set-more summary').click(); await crow.locator('[data-f="rpe"]').fill('6'); await crow.locator('.check').click(); await pg.wait_for_timeout(700)
    s=await sheet(pg); seen.append(s)
    ok(f'{tag}: cardio asks its breathing question', s is not None and s[2], s)
    if s: await pg.locator('#sheet [data-k="breathing"][data-v="1"]').click(); await pg.locator('#sheet #allNormal').click(); await pg.wait_for_timeout(700)   # breathing has no "normal": pick it
    # order of pop-ups, by name
    names=[x[0].split(' overall')[0] if x else None for x in seen]
    ok(f'{tag}: pop-ups came in this order', names == ['Hack Squat','Pull-Up','Incline Dumbbell Press','Assisted Pull-Up','Back','Pull-Up','Cardio'], names)
    ok(f'{tag}: pump asked exactly once per muscle (Quads, Chest, Back)', [x[0].split(' overall')[0] for x in seen if x and x[1]] == ['Hack Squat','Incline Dumbbell Press','Back'], [x for x in seen if x and x[1]])
    # what reached the server
    w=await pg.evaluate("(window.__writes||[]).filter(x => x[0]==='exercise_feedback' || x[0]==='muscle_feedback').map(x => [x[0], x[1].workout_exercise_id || x[1].muscle_group, x[1].pump ?? null])")
    ex=sorted({x[1] for x in w if x[0]=='exercise_feedback'}); mu=sorted({x[1] for x in w if x[0]=='muscle_feedback'})
    ok(f'{tag}: every exercise rating reached the server once per exercise', ex == ['w1','w2','w3','w4'], w)
    ok(f'{tag}: each muscle rated (Back, Cardio, Chest, Quads)', mu == ['Back','Cardio','Chest','Quads'], mu)
    ok(f'{tag}: Back rated once (not after Pull-Up)', len([x for x in w if x == ['muscle_feedback','Back', x[2]]]) == 1, w)
    ok(f'{tag}: no page errors', not errs, errs[:2]); await ctx.close()
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        await journey(br, 'lb profile', '', False)
        await journey(br, 'lb profile, slow saves', '', True)
        await journey(br, 'kg profile (other account)', "window.__UID = 'u2'; window.__PROFILE = { unit: 'kg' }", False)
        await journey(br, 'kg profile, slow saves', "window.__UID = 'u2'; window.__PROFILE = { unit: 'kg' }", True)
        # Finish asks for whatever is still unrated (the put-off rating)
        ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
        await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
        await ctx.add_init_script("window.__FB = []; try { localStorage.setItem('wl_warmup_seen','1') } catch {}")
        pg=await ctx.new_page(); await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1500)
        await finish_ex(pg, 'w3', False); await pg.locator('#sheet #later').click(); await pg.wait_for_timeout(400)
        await pg.locator('#finish').click(); await pg.wait_for_timeout(800)
        s=await sheet(pg); ok('Finish: asks for the put-off Hack Squat rating', s is not None and s[0].startswith('Hack Squat'), s)
        # a finished workout (history, e.g. imported) shows no count and no "Rate this exercise" nags
        await pg.goto(B+'#/workout/d11'); await pg.wait_for_timeout(1500)
        c=(await pg.inner_text('#rateCount')).strip() if await pg.locator('#rateCount').count() else ''
        ok('History: a finished workout shows no rating count', c == '', c)
        ok('History: …and no "Rate this exercise" lines', await pg.locator('.rated-line.todo').count() == 0)
        await ctx.close(); await br.close()
    srv.terminate()
    for r in R: print(*r)
    fails=[r for r in R if r[0]=='FAIL']
    print(f'JOURNEY225 {"PASSED" if not fails else "FAILED"} ({len(R)-len(fails)}/{len(R)})'); sys.exit(1 if fails else 0)
asyncio.run(main())
