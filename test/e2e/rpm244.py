# v1.22.4 (owner request 2026-12-09): RPM for bikes, next to RPE ("RPE seems real subjective").
#  - a bike cardio row (Assault Bike) has an RPM column; minutes + RPE + RPM save together; RPM is optional
#  - RPM outside 20–250 is refused before saving
#  - a non-bike cardio row (treadmill) has no RPM column and sends no rpm
#  - the stand-alone Cardio page has an optional RPM field that's saved
import os, asyncio, subprocess, sys, json
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8856'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
async def page(br, init=''):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("try { localStorage.setItem('wl_warmup_seen','1'); localStorage.setItem('wl_whatsnew_seen:u1','9.9.9') } catch {};"+init)
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); return ctx, pg, errs
sets=lambda pg: pg.evaluate("(window.__writes||[]).filter(x => x[0]==='sets' && x[1].workout_exercise_id==='w5').map(x => x[1])")
toast=lambda pg: pg.evaluate("[...document.querySelectorAll('.toast, [role=status], [role=alert]')].map(e => e.textContent).join(' | ')")
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        ctx,pg,errs=await page(br); await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1400)
        await pg.evaluate("document.querySelector('#sheet:not([hidden]) #later')?.click()")
        card=pg.locator('.card[data-we="w5"]')
        ok('Assault Bike row: RPM column', await card.locator('.set-head').inner_text()=='#\nmin\nRPE\nRPM\n' or 'RPM' in await card.locator('.set-head').inner_text())
        row=card.locator('.set').first
        await row.locator('[data-f="duration"]').fill('20'); await row.locator('[data-f="rpe"]').fill('4'); await row.locator('[data-f="rpm"]').fill('400')
        await row.locator('.check').click(); await pg.wait_for_timeout(500)
        ok('RPM 400 refused before saving', not any(s.get('completed_at') for s in await sets(pg)) and 'RPM is 20–250' in await toast(pg), await sets(pg))
        await row.locator('[data-f="rpm"]').fill('85'); await row.locator('.check').click(); await pg.wait_for_timeout(700)
        w=await sets(pg)
        ok('minutes + RPE + RPM saved together', w and w[-1].get('duration_min')==20 and w[-1].get('rpe')==4 and w[-1].get('rpm')==85 and w[-1].get('completed_at'), w[-1:])
        ok('no page errors (bike)', not errs, errs[:2]); await ctx.close()
        # RPM optional
        ctx,pg,errs=await page(br); await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1400)
        await pg.evaluate("document.querySelector('#sheet:not([hidden]) #later')?.click()")
        row=pg.locator('.card[data-we="w5"] .set').first
        await row.locator('[data-f="duration"]').fill('15'); await row.locator('[data-f="rpe"]').fill('3'); await row.locator('.check').click(); await pg.wait_for_timeout(700)
        w=await sets(pg)
        ok('RPM left empty → saved without it (null)', w and w[-1].get('completed_at') and w[-1].get('rpm') is None, w[-1:])
        await ctx.close()
        # not a bike
        ctx,pg,errs=await page(br, "window.__WE_PATCH = w => w && w.id === 'w5' ? { ...w, exercises: { ...w.exercises, name: 'Incline Treadmill Walk' } } : w;"); await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1400)
        await pg.evaluate("document.querySelector('#sheet:not([hidden]) #later')?.click()")
        card=pg.locator('.card[data-we="w5"]')
        ok('treadmill row: no RPM column', await card.locator('[data-f="rpm"]').count()==0 and 'RPM' not in await card.locator('.set-head').inner_text())
        row=card.locator('.set').first
        await row.locator('[data-f="duration"]').fill('20'); await row.locator('[data-f="rpe"]').fill('4'); await row.locator('.check').click(); await pg.wait_for_timeout(700)
        w=await sets(pg)
        ok('treadmill: saved without an rpm key', w and 'rpm' not in w[-1], w[-1:])
        await ctx.close()
        # stand-alone cardio page
        ctx,pg,errs=await page(br); await pg.goto(B+'#/cardio'); await pg.wait_for_timeout(1200)
        f=pg.locator('[name="rpm"]')
        ok('Cardio page: optional RPM field', await f.count()==1)
        if await f.count():
            await pg.fill('[name="minutes"]','30'); await f.fill('90')
            if await pg.locator('[data-rpe]').count(): await pg.locator('[data-rpe]').nth(4).click()
            await pg.locator('#f [type="submit"], #f button.primary').first.click(); await pg.wait_for_timeout(700)
            c=await pg.evaluate("(window.__writes||[]).filter(x => x[0]==='cardio_sessions').map(x => x[1])")
            ok('Cardio page: RPM saved', c and c[-1].get('rpm')==90, c)
        ok('no page errors (cardio page)', not errs, errs[:2]); await ctx.close()
        await br.close()
    srv.terminate()
    for x in R: print(*x)
    f=[x for x in R if x[0]=='FAIL']
    print(f'RPM244 {"PASSED" if not f else "FAILED"} ({len(R)-len(f)}/{len(R)})'); sys.exit(1 if f else 0)
asyncio.run(main())
