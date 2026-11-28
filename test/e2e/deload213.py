# v1.21.3 (owner request) — the light (deload) week works like the owner's RP history: the first session of a muscle
# that week ≈ 85% of last week's weight, later sessions ≈ half; reps are cut but never below the lift's rep range
# (before, 0 → 4 RIR took 4 reps off: 5 reps became 1). The range line shows on the light week too, above + set / − set,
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
        ok('light-week card explains the rule', 'about 85%' in await pg.inner_text('body') and 'about half' in await pg.inner_text('body'))
        card=pg.locator('.card[data-we="w1"]')
        txt=(await card.locator('.wt-range').inner_text()).strip() if await card.locator('.wt-range').count() else ''
        m=re.search(r'Light week ([\d.]+)–([\d.]+) lb · about (85%|half)', txt)
        ok('light week shows "Light week X–Y lb"', bool(m), txt)
        pos=await card.evaluate("c => { const r = c.querySelector('.wt-range'), sets = c.querySelector('.sets'), add = c.querySelector('[data-addset]'); return !!r && !!(sets.compareDocumentPosition(r) & 4) && !!(r.compareDocumentPosition(add) & 4) && r.getBoundingClientRect().height < 30 && r.scrollWidth <= r.clientWidth; }")
        ok('under the last set, above + set / − set, one line', pos)
        last=70.0   # mock: last week 70×11, 70×10 (8–15 reps)
        if m:
            lo, hi = float(m.group(1)), float(m.group(2))
            s=float(await card.locator('.set').nth(2).locator('[data-f="weight"]').input_value() or 0)
            ok('suggested weight inside the band', lo <= s <= hi, (lo, s, hi))
            band=(0.45,0.55) if m.group(3)=='half' else (0.80,0.90)
            ok('band matches the stated share of last week', last*band[0]-2.5 <= lo and hi <= last*band[1]+1e-9, (lo, hi, m.group(3)))
        reps=await card.locator('.set').nth(2).locator('[data-f="reps"]').get_attribute('placeholder')
        ok('reps stay in the 8–15 range (never 1–2)', reps is not None and reps.isdigit() and 8 <= int(reps) <= 11, reps)
        ok('no amber "step back" arrows on the light week', await pg.locator('.dir.back').count()==0)
        ok('no trend warning on the light week', 'under 2 weeks ago' not in await card.inner_text())
        if SHOTS:
            await card.scroll_into_view_if_needed(); await card.screenshot(path=os.path.join(SHOTS,'deload.png'))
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
