# v1.21.13: the rating question appears right after an exercise's last set even when that ✓ was tapped while the
# previous save was still on its way (typing the weight, then reps, then ✓ quickly on a slow signal). Owner report
# 2026-11-30: a user got two exercises' questions only later, on an unrelated ✓.
import os, json, asyncio, subprocess, sys
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8837'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
async def page(br):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("window.__FB = []; try { localStorage.setItem('wl_warmup_seen','1') } catch {}")
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1200)
    return ctx, pg, errs
async def log(pg, we, idx, w, r, quick):
    row=pg.locator(f'.card[data-we="{we}"] .set').nth(idx)
    await row.locator('[data-f="weight"]').fill(str(w))
    if quick: await row.locator('[data-f="weight"]').dispatch_event('change')   # leaving the weight box starts a save
    await row.locator('[data-f="reps"]').fill(str(r)); await row.locator('.check').click()
async def sheet_title(pg):
    return (await pg.inner_text('#sheet h3')) if await pg.locator('#sheet:not([hidden])').count() else ''
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        for slow, label in [(0, 'normal signal'), (1500, 'slow signal, ✓ while the weight is still saving')]:
            ctx, pg, errs = await page(br)
            name=(await pg.inner_text('.card[data-we="w2"] h3')).split('\n')[0]
            rows=await pg.locator('.card[data-we="w2"] .set').count()
            await pg.evaluate(f"window.__DELAY = t => t === 'sets' ? {slow} : 0")
            for i in range(rows):
                await log(pg, 'w2', i, 40, 9, True)
                if i < rows - 1: await pg.wait_for_timeout(slow + 400)
            await pg.wait_for_timeout(300)
            t=await sheet_title(pg)
            ok(f'{label}: the rating question opens right after the last set', name.split(' ')[0] in t, (name, t))
            await pg.wait_for_timeout(slow * 2 + 600)
            t2=await sheet_title(pg)
            ok(f'{label}: …and is still open once the saves land', name.split(' ')[0] in t2, (name, t2))
            done=await pg.locator('.card[data-we="w2"] .set.done').count()
            ok(f'{label}: every set ends done', done == rows, (done, rows))
            ok(f'{label}: no page errors', not errs, errs[:2]); await ctx.close()
        await br.close()
    srv.terminate()
    for r in R: print(*r)
    fails=[r for r in R if r[0]=='FAIL']
    print(f'RATE223 {"PASSED" if not fails else "FAILED"} ({len(R)-len(fails)}/{len(R)})'); sys.exit(1 if fails else 0)
asyncio.run(main())
