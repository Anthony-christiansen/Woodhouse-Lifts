# v1.32.0 (owner decision 2026-12-21): recommended weights in pounds are multiples of 2.5 lb; weights you typed stay
# exactly as typed. Synthetic data (the mock's Incline press, last week logged by hand at 71 lb × 11 and × 10).
#  - the sets already logged still read 71 (history is never rounded);
#  - the engine holds (same RIR), so the next set suggests exactly 71: a hold stays a true hold, never 70 or 72.5
#    (owner decision 2026-12-21, #92 review);
#  - "Range today" is on the grid and never past +5 %;
#  - you can still type 71 (or any weight) and it is saved as typed;
#  - with last week at 70 (already on the grid) the suggestion is the same as before this change;
#  - Settings → Smallest weight jumps offers no 1 lb jump; a saved 1 lb shows (and works) as 2.5 lb, and the saved
#    setting is not rewritten until you press Save.
# (kg is covered by test/lbgrid.test.mjs: kg suggestions are unchanged.)
import os, asyncio, subprocess, sys, re
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8897'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
on=lambda w: abs(w/2.5-round(w/2.5))<1e-9
async def open_day(br, mock):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=mock))
    await ctx.add_init_script("try { localStorage.setItem('wl_warmup_seen','1') } catch {}")
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1300)
    return ctx, pg, errs
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox']); allerrs=[]
        # 1. last week typed off the grid (71 lb)
        mock71=MOCK.replace("weight: 70, reps: 11, rir: 2","weight: 71, reps: 11, rir: 2").replace("weight: 70, reps: 10, rir: 2","weight: 71, reps: 10, rir: 2")
        assert mock71.count('weight: 71')==2, 'fixture'
        ctx,pg,errs=await open_day(br, mock71); allerrs+=errs
        card=pg.locator('.card[data-we="w1"]'); rows=card.locator('.set')
        vals=[await rows.nth(i).locator('[data-f="weight"]').input_value() for i in range(3)]
        cls=await rows.nth(2).locator('[data-f="weight"]').get_attribute('class') or ''
        ok('logged sets still read 71 (never rounded)', vals[0]=='71' and vals[1]=='71', vals)
        sug=float(vals[2]) if vals[2] else None
        ok('the next set is a suggestion', 'sug' in cls.split(), cls)
        ok('a hold stays a true hold: exactly 71 (not 70)', sug==71, vals[2])
        rng=card.locator('[data-range="w1"]')
        if await rng.count():
            t=await rng.inner_text(); m=re.search(r'([\d.]+)–([\d.]+)',t)
            ok('"Range today" on the grid and within +5 %', m and on(float(m.group(1))) and on(float(m.group(2))) and float(m.group(2))<=71*1.05+1e-9, t)
        else: ok('"Range today" shown', False)
        # typing any weight is still allowed and kept as typed
        w=rows.nth(2).locator('[data-f="weight"]'); await w.fill('71'); await rows.nth(2).locator('[data-f="reps"]').fill('10')
        await rows.nth(2).locator('.check').click(); await pg.wait_for_timeout(700)
        ok('typed 71 is kept as typed', await w.input_value()=='71' and 'done' in (await rows.nth(2).get_attribute('class') or ''), await w.input_value())
        sent=await pg.evaluate("JSON.stringify((window.__writes||[]).filter(x => x[0] === 'sets').map(x => x[1].weight))")
        ok('…and saved as 71', sent.endswith('71]'), sent)
        await ctx.close()
        # 2. last week on the grid (70): the same suggestion as before this change
        ctx,pg,errs=await open_day(br, MOCK); allerrs+=errs
        v=await pg.locator('.card[data-we="w1"] .set').nth(2).locator('[data-f="weight"]').input_value()
        ok('on-grid history: suggestion unchanged (70)', v=='70', v)
        await ctx.close()
        # 3. Settings: no 1 lb jump; a saved 1 lb reads as 2.5 lb, and the saved setting is left alone
        ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
        await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
        await ctx.add_init_script("""try { localStorage.setItem('wl_warmup_seen','1'); if (!sessionStorage.getItem('seeded')) { localStorage.setItem('wl_increments', JSON.stringify({ lb: { Machine: 1, Cable: 1, Barbell: 5 } })); sessionStorage.setItem('seeded','1') } } catch {}""")
        pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(B+'#/settings'); await pg.wait_for_timeout(1300); allerrs+=errs
        opts={k: await pg.locator(f'#inc-{k} option').all_inner_texts() for k in ['Machine','Cable','Barbell','Dumbbell']}
        ok('lb: no 1 lb option anywhere', all('1' not in o and o==['2.5','5','10'] for o in opts.values()), opts)
        sel={k: await pg.locator(f'#inc-{k}').input_value() for k in ['Machine','Cable','Barbell','Dumbbell']}
        ok('a saved 1 lb shows as 2.5 lb; other saved jumps unchanged', sel=={'Machine':'2.5','Cable':'2.5','Barbell':'5','Dumbbell':'5'}, sel)
        stored=await pg.evaluate("localStorage.getItem('wl_increments')")
        ok('the saved setting is not rewritten on its own', stored=='{"lb":{"Machine":1,"Cable":1,"Barbell":5}}', stored)
        await ctx.close()
        ok('no page errors', not allerrs, allerrs[:3])
        await br.close()
    for r in R: print(*r)
    f=[r for r in R if r[0]!='PASS']; print(f'LB GRID E2E: {"FAILED" if f else "PASSED"} ({len(R)-len(f)}/{len(R)})')
    srv.terminate()
    sys.exit(1 if f else 0)
asyncio.run(main())
