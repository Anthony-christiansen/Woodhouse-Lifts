# v1.21.17 (owner request 2026-12-02): skip an exercise for today.
#  - every exercise in a workout in progress has Skip; skipped → folds to "Skipped today" (or "after N of M sets") + Undo
#  - the skip is saved (workout_exercises.skipped_at) — and still shown after a reload, even if it was made with no signal
#  - a skipped exercise asks no rating, isn't in the "N of M rated" count or the Next-set bar, and Finish doesn't call
#    its empty sets "not checked off"; it isn't compared for performance; the summary says "skipped"
#  - a muscle whose only exercise is skipped (nothing done) isn't rated; one with another exercise done still is
#  - Skip the rest keeps the sets already done; Undo brings the exercise back as it was
#  - finished workouts and "just looking" show no Skip
import os, json, asyncio, subprocess, sys
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8842'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
async def page(br, init=''):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("window.__FB = []; try { localStorage.setItem('wl_warmup_seen','1') } catch {}; " + init)
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1400)
    return ctx, pg, errs
async def sheet(pg):
    return (await pg.inner_text('#sheet h3')).strip() if await pg.locator('#sheet:not([hidden])').count() else None
async def finish_ex(pg, we):
    while await pg.locator(f'.card[data-we="{we}"] .set:not(.done)').count():
        r=pg.locator(f'.card[data-we="{we}"] .set:not(.done)').first
        await r.locator('[data-f="weight"]').fill('40'); await r.locator('[data-f="reps"]').fill('9'); await r.locator('.check').click(); await pg.wait_for_timeout(400)
writes=lambda pg, t: pg.evaluate(f"(window.__writes||[]).filter(w => w[0]==='{t}').map(w => w[1])")
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        ctx, pg, errs = await page(br)
        ok('every exercise has Skip (4 lifts + cardio)', await pg.locator('[data-skip]').count() == 5, await pg.locator('[data-skip]').count())
        # skip Hack Squat (Quads' only exercise) before doing anything
        await pg.locator('[data-skip="w3"]').click(); await pg.wait_for_timeout(500)
        card=pg.locator('.card[data-we="w3"]')
        ok('skipped: the card folds to "Skipped today" with Undo', await card.evaluate("c => c.classList.contains('skipped')") and 'Skipped today' in await card.inner_text() and await card.locator('[data-unskip]').is_visible())
        ok('skipped: its sets are hidden', not await card.locator('.sets').is_visible())
        w=await writes(pg, 'workout_exercises')
        ok('skipped: saved as skipped_at on that exercise', any(x.get('skipped_at') for x in w), w)
        ok('skipped: the count leaves it out (0 of 3)', (await pg.inner_text('#rateCount')).strip() == '0 of 3 exercises rated', await pg.inner_text('#rateCount'))
        nb=(await pg.inner_text('#nextBar .nb-name')) if await pg.locator('#nextBar:not([hidden])').count() else ''
        ok('skipped: the Next-set bar skips it', 'Hack Squat' not in nb, nb)
        # Pull-Up: do 1 set, then "Skip the rest"
        r=pg.locator('.card[data-we="w2"] .set').first
        await r.locator('[data-f="weight"]').fill('40'); await r.locator('[data-f="reps"]').fill('9'); await r.locator('.check').click(); await pg.wait_for_timeout(500)
        await pg.locator('[data-skip="w2"]').click(); await pg.wait_for_timeout(500)
        t=await pg.inner_text('.card[data-we="w2"]')
        ok('skip the rest: says how many were done', 'Skipped today after 1 of 3 sets' in t, t[:120])
        s=await sheet(pg); ok('skip the rest: no rating pop-up for it', s is None or not s.startswith('Pull-Up'), s)
        # Incline press (Chest) and Assisted Pull-Up (Back) done normally → their ratings; Back still rated (Assisted done)
        await finish_ex(pg, 'w1'); s=await sheet(pg); ok('a normal exercise still asks', s and s.startswith('Incline'), s)
        await pg.locator('#sheet #allNormal').click(); await pg.wait_for_timeout(600)
        await finish_ex(pg, 'w4'); s=await sheet(pg); ok('Assisted Pull-Up asks (Back trained), with Back folded in', s and s.startswith('Assisted'), s)
        if s: await pg.locator('#sheet #allNormal').click(); await pg.wait_for_timeout(600)
        s=await sheet(pg); ok('Quads (only exercise skipped) is never asked', s is None or 'Quads' not in s, s)
        ok('count: All 2 rated', (await pg.inner_text('#rateCount')).strip() == 'All 2 exercises rated', await pg.inner_text('#rateCount'))
        # undo + re-skip Hack Squat
        await pg.locator('[data-unskip="w3"]').click(); await pg.wait_for_timeout(500)
        ok('undo: Hack Squat is back with its sets', not await pg.locator('.card[data-we="w3"]').evaluate("c => c.classList.contains('skipped')") and await pg.locator('.card[data-we="w3"] .sets').is_visible())
        ok('undo: saved as not skipped', (await writes(pg, 'workout_exercises'))[-1].get('skipped_at') is None)
        ok('undo: count back to 2 of 3', (await pg.inner_text('#rateCount')).strip() == '2 of 3 exercises rated', await pg.inner_text('#rateCount'))
        await pg.locator('[data-skip="w3"]').click(); await pg.wait_for_timeout(500)
        # cardio: skip it too, then Finish
        await pg.locator('[data-skip="w5"]').click(); await pg.wait_for_timeout(500)
        dialogs=[]; pg.remove_listener('dialog', None) if False else None
        pg.on('dialog', lambda d: dialogs.append(d.message))
        await pg.evaluate("window.__OFFLINE = true")
        for _ in range(4):
            await pg.click('#finish'); await pg.wait_for_timeout(900)
            if '#/summary' in pg.url: break
            if await pg.locator('#sheet #allNormal').count(): await pg.locator('#sheet [data-k=\"breathing\"][data-v=\"1\"]').click() if await pg.locator('#sheet [data-k=\"breathing\"]').count() else None; await pg.click('#sheet #allNormal'); await pg.wait_for_timeout(500)
        ok('Finish: skipped exercises aren’t "not checked off"', not any('not checked off' in d for d in dialogs), dialogs)
        ok('Finish opens the summary', '#/summary' in pg.url, pg.url)
        t=await pg.inner_text('main')
        ok('summary: Hack Squat says skipped', 'Hack Squat' in t and 'skipped' in t, t[:500])
        ok('summary: Pull-Up says skipped after 1/3 sets', 'skipped after 1/3 sets' in t, t[:500])
        mf=await writes(pg, 'muscle_feedback')
        ok('no performance saved for Quads (not trained)', not any(x.get('muscle_group') == 'Quads' for x in mf), [x.get('muscle_group') for x in mf])
        ok('no page errors', not errs, errs[:2]); await ctx.close()

        # a skip made with no signal survives a reload
        # (writes keep failing through the reload: the mock doesn't store saves, so the screen must come from the phone copy)
        ctx, pg, errs = await page(br, "window.__FAIL_NET = sessionStorage.getItem('failnet') === '1'")
        await pg.evaluate("sessionStorage.setItem('failnet','1'); window.__FAIL_NET = true"); await pg.locator('[data-skip="w3"]').click(); await pg.wait_for_timeout(500)
        await pg.reload(); await pg.wait_for_timeout(1500)
        ok('offline skip: still skipped after a reload', await pg.locator('.card[data-we="w3"]').evaluate("c => c.classList.contains('skipped')"))
        await pg.evaluate("sessionStorage.removeItem('failnet'); window.__FAIL_NET = false; window.__writes = []; window.dispatchEvent(new Event('online'))"); await pg.wait_for_timeout(2000)
        ok('offline skip: syncs once back online', any(x.get('skipped_at') for x in await writes(pg, 'workout_exercises')), await writes(pg, 'workout_exercises'))
        ok('no page errors (offline)', not errs, errs[:2]); await ctx.close()
        # a skipped exercise loaded from the server shows skipped
        ctx, pg, errs = await page(br, "window.__FIX = { }; window.__WE_PATCH = w => w.id === 'w4' ? { ...w, skipped_at: '2026-12-02T18:00:00Z' } : w")
        ok('a skip saved earlier shows on load', await pg.locator('.card[data-we="w4"]').evaluate("c => c.classList.contains('skipped')"))
        await ctx.close()
        # finished workout / just looking: no Skip
        ctx, pg, errs = await page(br)
        await pg.goto(B+'#/workout/d11'); await pg.wait_for_timeout(1300)
        ok('finished workout: no Skip', await pg.locator('[data-skip]').count() == 0)
        await ctx.close()
        await br.close()
    srv.terminate()
    for r in R: print(*r)
    fails=[r for r in R if r[0]=='FAIL']
    print(f'SKIP228 {"PASSED" if not fails else "FAILED"} ({len(R)-len(fails)}/{len(R)})'); sys.exit(1 if fails else 0)
asyncio.run(main())
