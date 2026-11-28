# v1.21.10 (owner request): when last week's day was skipped, suggestions come from the last time that day was done.
#   - week 2 (last week = week 1, done): "last wk: …" as before, suggestions filled in;
#   - week 3 with week 2 skipped: suggestions still filled in, from week 1, and the line says "wk 1 (last done): …".
# (The choice of source week is unit-tested in logic.test.mjs — previousSessions.)
import os
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8833'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
SHOTS=os.environ.get('SHOTS')
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        errs=[]
        async def page(init):
            ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True,device_scale_factor=2)
            await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
            pg=await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); await pg.add_init_script(init); return ctx, pg
        # week 2: last week was done → unchanged behaviour
        ctx,pg=await page("window.__FB = [];")
        await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1200)
        t=await pg.inner_text('.card[data-we="w1"] .last-wk')
        ok('week 2: "last wk:" as before', t.startswith('last wk:'), t)
        ok('week 2: suggestion filled in', (await pg.locator('.card[data-we="w1"] .set').nth(2).locator('[data-f="weight"]').input_value()) != '')
        await ctx.close()
        # week 3, with week 2's day skipped: falls back to week 1
        ctx,pg=await page("window.__FB = []; window.__DAYS_PATCH = d => d.week === 2 ? { ...d, skipped_at: '2026-11-20T10:00:00Z', started_at: null } : d;")
        await pg.goto(B+'#/workout/d31'); await pg.wait_for_timeout(1300)
        t=await pg.inner_text('.card[data-we="w1"] .last-wk') if await pg.locator('.card[data-we="w1"] .last-wk').count() else ''
        ok('week 3 after a skipped week 2: "wk 1 (last done):"', t.startswith('wk 1 (last done):'), t)
        w=await pg.locator('.card[data-we="w1"] .set').nth(0).locator('[data-f="weight"]').input_value() if await pg.locator('.card[data-we="w1"] .set').count() else ''
        ok('week 3: suggestion filled in (not "pick a weight")', w != '' and 'First time' not in t, (w, t))
        if SHOTS: await pg.locator('.card[data-we="w1"]').screenshot(path=os.path.join(SHOTS,'skip-fallback.png'))
        await ctx.close()
        ok('no page errors', not errs, errs[:2])
        await br.close()
    srv.terminate()
    fails=[x for x in R if x[0]=='FAIL']
    for x in R: print(*x)
    print(f'SKIPFB219 {"PASSED" if not fails else "FAILED"} ({len(R)-len(fails)}/{len(R)})')
    sys.exit(1 if fails else 0)
asyncio.run(main())
