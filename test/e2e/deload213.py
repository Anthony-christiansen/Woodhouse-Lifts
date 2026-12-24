# v1.21.4 (owner's rule) — light (deload) week by day: the first day this week that trains a muscle gets 80% of last
# week's weight and half the reps; later days with that muscle get half the weight and the same reps. The range line shows on the light week too, above + set / − set,
# and nothing on the light week is shown as a step back (no amber ▼, no trend warning).
import os, re
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8829'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
SHOTS=os.environ.get('SHOTS')
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        errs=[]
        ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=2)
        await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
        pg=await ctx.new_page(); await pg.add_init_script('window.__FB = []'); pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(B+'#/workout/d51'); await pg.wait_for_timeout(1200)
        if await pg.get_by_text('Just look at').count(): await pg.get_by_text('Just look at').click(); await pg.wait_for_timeout(1200)
        ok('light-week card explains the rule', '80% of last week' in await pg.inner_text('#deloadNote'))
        # 1.36.0: the later-days rule moved into the "Warm-up & guide" sheet (same words)
        await pg.evaluate("document.getElementById('sheet').hidden=true")
        ok('first workout on a light week: the guide is reachable beside the warm-up card', await pg.locator('#warmNote').count()==1 and await pg.locator('#guideBtn').count()==1)
        await pg.click('#guideBtn'); await pg.wait_for_timeout(200)
        ok('…and the guide has the later-days rule', 'Later days that repeat these muscles: half the weight, same reps.' in await pg.locator('#sheet').text_content())
        await pg.click('#closeGuide')
        card=pg.locator('.card[data-we="w1"]')
        txt=(await card.locator('.wt-range').inner_text()).strip() if await card.locator('.wt-range').count() else ''
        m=re.search(r'Light week ([\d.]+)–([\d.]+) lb · (80%, half the reps|50%, same reps)', txt)
        ok('light week shows "Light week X–Y lb"', bool(m), txt)
        pos=await card.evaluate("c => { const r = c.querySelector('.wt-range'), sets = c.querySelector('.sets'), add = c.querySelector('[data-addset]'); return !!r && !!(sets.compareDocumentPosition(r) & 4) && !!(r.compareDocumentPosition(add) & 4) && r.getBoundingClientRect().height < 30 && r.scrollWidth <= r.clientWidth; }")
        ok('under the last set, above + set / − set, one line', pos)
        last=70.0   # mock: last week 70×11, 70×10 (8–15 reps)
        if m:
            lo, hi = float(m.group(1)), float(m.group(2))
            s=float(await card.locator('.set').nth(2).locator('[data-f="weight"]').input_value() or 0)
            ok('suggested weight inside the band', lo <= s <= hi, (lo, s, hi))
            first = m.group(3).startswith('80%')
            ok('day 1 is the first day for Chest → the 80% rule', first, m.group(3))
            ok('top of the band is 80% of last week, rounded down', hi <= last*0.8+1e-9 and hi > last*0.8-2.5, (lo, hi))
        reps=await card.locator('.set').nth(2).locator('[data-f="reps"]').get_attribute('placeholder')
        ok('first day: half of last week\'s 10 reps = 5', reps == '5', reps)
        ok('no amber "step back" arrows on the light week', await pg.locator('.dir.back').count()==0)
        ok('no trend warning on the light week', 'under 2 weeks ago' not in await card.inner_text())
        if SHOTS:
            await card.scroll_into_view_if_needed(); await card.screenshot(path=os.path.join(SHOTS,'deload.png'))
        # day 2 of the light week: Chest was on day 1 → half the weight, same reps (mock: day 2 also has the press)
        await pg.goto(B+'#/workout/d52'); await pg.wait_for_timeout(1200)
        if await pg.get_by_text('Just look at').count(): await pg.get_by_text('Just look at').click(); await pg.wait_for_timeout(1200)
        c2=pg.locator('.card[data-we="w1"]')
        t3=(await c2.locator('.wt-range').inner_text()).strip() if await c2.locator('.wt-range').count() else ''
        m3=re.search(r'Light week ([\d.]+)–([\d.]+) lb · 50%, same reps', t3)
        ok('later day for Chest: "50%, same reps"', bool(m3), t3)
        if m3: ok('top of the band is half of last week', float(m3.group(2)) == 35.0, m3.group(2))
        r3=await c2.locator('.set').nth(2).locator('[data-f="reps"]').get_attribute('placeholder') if await c2.count() else None
        ok('later day: same reps as last week (10)', r3 == '10', r3)
        if SHOTS and await c2.count():
            await c2.scroll_into_view_if_needed(); await c2.screenshot(path=os.path.join(SHOTS,'deload-day2.png'))
        # a normal week is unchanged
        await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1200)
        t2=await pg.locator('.card[data-we="w1"] .wt-range').inner_text() if await pg.locator('.card[data-we="w1"] .wt-range').count() else ''
        ok('normal week still "Range today …"', 'Range today' in t2, t2)
        ok('no page errors', not errs, errs[:3])
        await br.close()
    srv.terminate()
    fails=[x for x in R if x[0]=='FAIL']
    for x in R: print(*x)
    print(f'DELOAD213 {"PASSED" if not fails else "FAILED"} ({len(R)-len(fails)}/{len(R)})')
    sys.exit(1 if fails else 0)
asyncio.run(main())
