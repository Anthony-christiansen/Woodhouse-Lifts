# v1.31.0 (owner: #95/#96 must not show conflicting RIR). The meso overview, the home card and the week view show
# each week's SAVED targets, the numbers the workout screen logs at, not the schedule formula. Mock meso: 5 weeks;
# the 1.31 schedule says week 1 = 3 RIR, but every saved target in the mock is 2 (an existing meso), so all screens must say 2.
import os, re, asyncio, subprocess, sys
from playwright.async_api import async_playwright
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
PORT=int(os.environ.get('PORT','8864'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
async def ctxp(br, init, errs):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("try { localStorage.setItem('wl_warmup_seen','1'); localStorage.setItem('wl_whatsnew_seen:u1','9.9.9') } catch {};"+init)
    pg=await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); return ctx, pg
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox']); errs=[]
        ctx,pg=await ctxp(br, 'window.__WE_BY_DAY = true;', errs)
        await pg.goto(B+'#/meso/m1'); await pg.wait_for_timeout(1500)
        wk=await pg.locator('.weeks .week').all_inner_texts()
        ok('overview has the weeks', len(wk) >= 4, wk)
        w1=[t for t in wk if t.startswith('Wk 1')]
        ok('overview week 1 shows the saved 2 (not the schedule’s 3)', bool(w1) and '2 reps short' in w1[0] and '3 reps short' not in w1[0], w1)
        last=[t for t in wk if t.startswith('Wk 5')]
        ok('deload week still "light"', bool(last) and 'light' in last[0], last)
        await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1300)
        lab=await pg.locator('.card[data-we] .set .check').nth(2).get_attribute('aria-label') if await pg.locator('.card[data-we] .set .check').count() > 2 else ''
        ok('workout logs at the same 2 RIR', 'at 2 RIR' in (lab or ''), lab)
        await ctx.close()
        # home: the same meso stretched to 8 weeks, where the 1.31 schedule says 3 for the current week (2) — saved is 2
        ctx,pg=await ctxp(br, "window.__WE_BY_DAY = true; window.__MESO_PATCH = { weeks: 8 };", errs)
        await pg.goto(B+'#/'); await pg.wait_for_timeout(1500)
        body=await pg.inner_text('body')
        m=re.search(r'This week: ([^\n]+)', body)
        ok('home "This week" uses the saved 2 (schedule would say 3)', bool(m) and 'stop 2 reps short' in m.group(1), m.group(1) if m else body[:300])
        await pg.goto(B+'#/stats/workouts/2'); await pg.wait_for_timeout(1300)
        hd=await pg.locator('.wk-nav b').first.inner_text() if await pg.locator('.wk-nav b').count() else ''
        ok('week view header uses the saved 2', '2 RIR' in hd and '3 RIR' not in hd, hd)
        await ctx.close()
        # no saved rows readable (or none returned for these days): falls back to the schedule, no error
        ctx,pg=await ctxp(br, '', errs)
        await pg.goto(B+'#/meso/m1'); await pg.wait_for_timeout(1500)
        wk=await pg.locator('.weeks .week').all_inner_texts(); w1=[t for t in wk if t.startswith('Wk 1')]
        ok('no saved targets: schedule fallback (3 reps short in week 1)', bool(w1) and '3 reps short' in w1[0], w1)
        await ctx.close()
        ok('no page errors', not errs, errs[:3])
        await br.close()
    srv.terminate()
    for s,n,x in R: print(s, n, '' if s=='PASS' else x)
    f=[r for r in R if r[0]=='FAIL']; print(f"RIR DISPLAY: {len(R)-len(f)}/{len(R)} passed"); sys.exit(1 if f else 0)
asyncio.run(main())
