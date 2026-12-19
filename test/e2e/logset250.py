# v1.23.1 (audits 2026-12-19 UX-01, UX-02, UX-03, UX-17, UX-19 / LOG-07): logging records what you did.
#  - ✓ on a blank reps box never logs the suggestion silently: the first tap fills it and says what a second tap logs
#  - typed reps are logged with the target RIR ("12 at 2 RIR"); the Next-set bar shows and logs exactly that in one tap
#  - set 1 "reps left" overrides; an older set logged without RIR stays unrecorded when edited ("not recorded")
#  - + set: a new row with its own number in every label, no server id, not pressed
#  - ✓ says whether the set is logged (aria-pressed); the bottom tabs mark the current page (aria-current)
import os, asyncio, subprocess, sys, json
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8862'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
SETS="(window.__writes||[]).filter(x=>x[0]==='sets').map(x=>x[1])"
CLOSE="document.getElementById('sheet').hidden=true"
async def page(br, init=''):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("localStorage.setItem('wl_warmup_seen','1');"+init)
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1500); await pg.evaluate(CLOSE); return ctx, pg, errs
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        ctx,pg,errs=await page(br)
        ok('bottom tab marks the current page', await pg.locator('nav [aria-current="page"]').count()==1)
        row=pg.locator('[data-we="w1"] .set[data-idx="3"]')
        ok('an open set says what ✓ will log', (await row.locator('.check').get_attribute('aria-label')).startswith('Log set 3:') and 'at 2 RIR' in await row.locator('.check').get_attribute('aria-label'), await row.locator('.check').get_attribute('aria-label'))
        ok('a logged set says it is logged', await pg.locator('[data-we="w1"] .set[data-idx="1"] .check').get_attribute('aria-pressed')=='true')
        bar=await pg.locator('#nextBar .nb-what').inner_text()
        ok('Next-set bar shows exactly what Log records, with the RIR', 'set 3' in bar and 'reps at 2 RIR' in bar, bar)
        # UX-01: blank reps + ✓
        await row.locator('.check').click(); await pg.wait_for_timeout(600)
        ok('first ✓ on a blank reps box logs nothing', not [s for s in await pg.evaluate(SETS) if s.get('set_index')==3 and s.get('completed_at')])
        sug=await row.locator('[data-f="reps"]').input_value()
        t=await pg.evaluate("[...document.querySelectorAll('.toast')].map(x=>x.innerText).join('|')")
        ok('…it fills the suggestion and says what a second tap logs', sug!='' and 'Tap ✓ again' in t and f'{sug} reps at 2 RIR' in t, (sug,t))
        await row.locator('[data-f="reps"]').fill('12'); await row.locator('.check').click(); await pg.wait_for_timeout(900)
        w=[s for s in await pg.evaluate(SETS) if s.get('set_index')==3 and s.get('completed_at') and s.get('workout_exercise_id')=='w1']
        ok('typed reps are logged with the target RIR (12 at 2 RIR)', w and w[-1]['reps']==12 and w[-1]['rir']==2, w[-1:] )
        ok('✓ now reads as logged', await row.locator('.check').get_attribute('aria-pressed')=='true')
        for _ in range(3):
            if await pg.locator('#sheet #allNormal').count(): await pg.click('#sheet #allNormal'); await pg.wait_for_timeout(400)
        # Next bar: one tap
        await pg.evaluate("window.__writes = []")
        bt=await pg.locator('#nextBar .nb-what').inner_text(); toasts0=await pg.evaluate("document.querySelectorAll('.toast').length")
        await pg.click('#nbLog'); await pg.wait_for_timeout(900)
        w=[s for s in await pg.evaluate(SETS) if s.get('completed_at')]
        tt=await pg.evaluate("[...document.querySelectorAll('.toast')].map(x=>x.innerText).join('|')")
        ok('the bar’s Log logs in one tap when it shows numbers (else asks for reps)', (w and w[-1].get('reps') and w[-1].get('rir') is not None) if 'RIR' in bt else ('Enter reps' in tt and not w), (bt, w[-1:], tt))
        # UX-03: + set
        card=pg.locator('[data-we="w1"]')
        await card.locator('[data-addset]').click(); await pg.wait_for_timeout(300)
        nr=card.locator('.set[data-idx="4"]')
        labels=await nr.evaluate("r => [...r.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label'))")
        own=[l for l in labels if l.startswith('Set') or l.startswith('Log')]
        ok('+ set: every label uses the new set number', len(own)==3 and all('4' in l for l in own) and not any('set 3' in l.lower() for l in labels), labels)
        ok('+ set: no server id, not logged', await nr.get_attribute('data-sid')=='' and await nr.locator('.check').get_attribute('aria-pressed')=='false' and await nr.get_attribute('data-rir')=='')
        ok('no page errors', not errs, errs[:2]); await ctx.close()
        # UX-02: set 1 override and "not recorded" history
        ctx,pg,errs=await page(br)
        await pg.select_option('[data-we="w1"] [data-rir1]','3'); await pg.wait_for_timeout(800)
        w=[s for s in await pg.evaluate(SETS) if s.get('set_index')==1 and s.get('workout_exercise_id')=='w1']
        ok('set 1 "reps left" overrides the target', w and w[-1]['rir']==3, w[-1:])
        await ctx.close()
        NA="window.__WE_PATCH = w => w.id === 'w1' ? { ...w, sets: w.sets.map(s => ({ ...s, rir: null })) } : w;"
        ctx,pg,errs=await page(br, NA)
        ok('an older set logged without RIR shows "not recorded"', await pg.eval_on_selector('[data-we="w1"] [data-rir1]','s => s.value')=='na')
        r2=pg.locator('[data-we="w1"] .set[data-idx="2"]')
        ok('…and its ✓ doesn’t claim a RIR', 'RIR' not in (await pg.locator('[data-we="w1"] .set[data-idx="1"] .check').get_attribute('aria-label')))
        await r2.locator('[data-f="reps"]').fill('11'); await r2.locator('[data-f="reps"]').dispatch_event('change'); await pg.wait_for_timeout(800)
        w=[s for s in await pg.evaluate(SETS) if s.get('set_index')==2 and s.get('workout_exercise_id')=='w1']
        ok('editing an older set keeps its RIR unrecorded (never back-filled)', w and w[-1]['reps']==11 and w[-1]['rir'] is None, w[-1:])
        ok('no page errors (history)', not errs, errs[:2]); await ctx.close()
        await br.close()
    srv.terminate()
asyncio.run(main())
fails=[r for r in R if r[0]=='FAIL']
for r in R: print(r[0], r[1], '' if r[0]=='PASS' else str(r[2])[:400])
print(f"{len(R)-len(fails)}/{len(R)} passed"); sys.exit(1 if fails else 0)
