# v1.21.20 (owner request 2026-12-07): no answering the same thing twice. The muscle's joint pain is no longer asked —
# it's the worst joint pain from that muscle's exercises today. The muscle's workload is still asked (all the sets together
# can be harder than any one exercise) but starts on the hardest exercise answer. Pump is unchanged.
# Mock: Back = Pull-Up (w2) + Assisted Pull-Up (w4); Quads = Hack Squat (w3) alone.
#  - the last Back pop-up asks no muscle joint pain; it shows the worst of today's Back exercises, live as you tap
#  - Back workload starts on the hardest exercise (Pull-Up "Pushed my limit"), can be changed, and once changed it
#    isn't overwritten by later exercise taps
#  - saved: Back joint pain = worst exercise, workload = what was chosen; each exercise rating saved as given
#  - re-rating an exercise later keeps the muscle's joint pain in step
#  - a muscle with one exercise: one-tap "All normal" still works (workload Pretty good, no joint pain)
#  - the separate "Back overall today" pop-up (exercise rated earlier, muscle put off) also skips joint pain
#  - if exercise ratings can't be used at all (older database), joint pain is asked as before
import os, asyncio, subprocess, sys
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8851'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
async def page(br, init=''):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("try { localStorage.setItem('wl_warmup_seen','1') } catch {};"+init)
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1400); return ctx, pg, errs
async def finish(pg, we):
    while await pg.locator(f'.card[data-we="{we}"] .set:not(.done)').count():
        row=pg.locator(f'.card[data-we="{we}"] .set:not(.done)').first
        await row.locator('[data-f="weight"]').fill('40'); await row.locator('[data-f="reps"]').fill('9'); await row.locator('.check').click(); await pg.wait_for_timeout(350)
async def tap(pg, s, k, v): await pg.locator(f'#sheet [data-s="{s}"][data-k="{k}"][data-v="{v}"]').click(); await pg.wait_for_timeout(80)
async def on(pg, s, k):
    x=await pg.locator(f'#sheet [data-s="{s}"][data-k="{k}"].on').all(); return int(await x[0].get_attribute('data-v')) if x else None
async def derived(pg): return (await pg.inner_text('#sheet [data-derived="joint_pain"] .dj')).strip() if await pg.locator('#sheet [data-derived="joint_pain"]').count() else None
async def writes(pg, table, key):
    return await pg.evaluate(f"(window.__writes||[]).filter(x => x[0]==='{table}').filter(x => (x[1].muscle_group||x[1].workout_exercise_id||Object.fromEntries(x[2]||[]).muscle_group)==='{key}').map(x => x[1])")
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        ctx,pg,errs=await page(br)
        # Pull-Up: Pushed my limit, Low joint pain
        await finish(pg,'w2'); ok('Pull-Up pop-up', (await pg.inner_text('#sheet h3')).startswith('Pull-Up'))
        await tap(pg,'e','workload',2); await tap(pg,'e','joint_pain',1); await pg.click('#sheet #saveExRate'); await pg.wait_for_timeout(500)
        # Assisted Pull-Up: last Back exercise → muscle section
        await finish(pg,'w4'); body=await pg.inner_text('#sheet')
        ok('last Back pop-up has the Back section', 'Back overall today' in body, body[:200])
        ok('no Back joint-pain question to answer', await pg.locator('#sheet [data-s="m"][data-k="joint_pain"]').count()==0)
        ok('Back pump still asked', await pg.locator('#sheet [data-s="m"][data-k="pump"]').count()==4)
        ok('Back workload starts on the hardest exercise (Pushed my limit)', await on(pg,'m','workload')==2, await on(pg,'m','workload'))
        ok('joint pain shown = worst so far (Low)', await derived(pg)=='Low', await derived(pg))
        await tap(pg,'e','workload',1); await tap(pg,'e','joint_pain',3)
        ok('live: this exercise "A lot" → Back joint pain "A lot"', await derived(pg)=='A lot', await derived(pg))
        ok('workload still the hardest (Pushed my limit)', await on(pg,'m','workload')==2)
        await tap(pg,'e','joint_pain',0)
        ok('back to None here → worst is Pull-Up\'s Low', await derived(pg)=='Low', await derived(pg))
        await tap(pg,'m','workload',3); await tap(pg,'e','workload',0)
        ok('a workload you chose for Back is not overwritten', await on(pg,'m','workload')==3, await on(pg,'m','workload'))
        await tap(pg,'m','pump',2); await pg.click('#sheet #saveExRate'); await pg.wait_for_timeout(600)
        b=(await writes(pg,'muscle_feedback','Back'))
        ok('saved Back: joint pain = worst exercise (1), workload = chosen (3), pump 2', b and b[-1].get('joint_pain')==1 and b[-1].get('workload')==3 and b[-1].get('pump')==2, b)
        e4=await writes(pg,'exercise_feedback','w4')
        ok('saved Assisted Pull-Up as given (Easy, none)', e4 and e4[-1]['workload']==0 and e4[-1]['joint_pain']==0, e4)
        # re-rate Pull-Up with Moderate joint pain → Back follows
        await pg.locator('[data-exrate="w2"] button').first.click(); await pg.wait_for_timeout(400)
        await tap(pg,'e','joint_pain',2); await pg.click('#sheet #saveExRate'); await pg.wait_for_timeout(600)
        b=(await writes(pg,'muscle_feedback','Back'))
        ok('re-rating Pull-Up (Moderate) updates Back joint pain to Moderate', b and b[-1].get('joint_pain')==2, b[-1:] if b else b)
        # Quads, one exercise: All normal
        await finish(pg,'w3'); await pg.click('#sheet #allNormal'); await pg.wait_for_timeout(600)
        q=(await writes(pg,'muscle_feedback','Quads'))
        ok('one exercise, All normal → Quads workload Pretty good, no joint pain', q and q[-1].get('workload')==1 and q[-1].get('joint_pain')==0, q)
        ok('no page errors', not errs, errs[:2]); await ctx.close()
        # separate "Back overall today" sheet: rate both exercises, but put the muscle off, then open it
        ctx,pg,errs=await page(br)
        await finish(pg,'w2'); await tap(pg,'e','workload',1); await tap(pg,'e','joint_pain',2); await pg.click('#sheet #saveExRate'); await pg.wait_for_timeout(500)
        await finish(pg,'w4'); await pg.click('#sheet #later'); await pg.wait_for_timeout(400)
        await pg.locator('[data-exrate="w4"] button').first.click(); await pg.wait_for_timeout(400)
        await tap(pg,'e','workload',2); await tap(pg,'e','joint_pain',0); await pg.click('#sheet #saveExRate'); await pg.wait_for_timeout(500)
        if not await pg.locator('#sheet:not([hidden])').count():
            await pg.locator('[data-rate="Back"] button').first.click(); await pg.wait_for_timeout(400)
        t=(await pg.inner_text('#sheet h3')) if await pg.locator('#sheet:not([hidden])').count() else ''
        ok('"Back overall today" pop-up', t.startswith('Back overall'), t)
        ok('…asks no joint pain', await pg.locator('#sheet [data-k="joint_pain"]').count()==0)
        ok('…shows the worst (Moderate)', await derived(pg)=='Moderate', await derived(pg))
        ok('…workload starts on the hardest (Pushed my limit)', await pg.locator('#sheet [data-k="workload"].on').get_attribute('data-v')=='2' if await pg.locator('#sheet [data-k="workload"].on').count() else False)
        await pg.click('#sheet #saveRate'); await pg.wait_for_timeout(500)
        b=(await writes(pg,'muscle_feedback','Back'))
        ok('…saves Back joint pain Moderate, workload Pushed', b and b[-1].get('joint_pain')==2 and b[-1].get('workload')==2, b)
        ok('no page errors (2)', not errs, errs[:2]); await ctx.close()
        # exercise ratings unavailable → joint pain asked for the muscle as before
        ctx,pg,errs=await page(br, "window.__READ_ERR = t => t === 'exercise_feedback' ? { code: '42P01', message: 'relation \"public.exercise_feedback\" does not exist' } : null;")
        await finish(pg,'w3'); await pg.wait_for_timeout(300)
        ok('ratings unavailable: muscle joint pain is asked', await pg.locator('#sheet [data-k="joint_pain"]').count()>=4)
        ok('no page errors (3)', not errs, errs[:2]); await ctx.close()
        await br.close()
    srv.terminate()
    for r in R: print(*r)
    f=[r for r in R if r[0]=='FAIL']
    print(f'RATE237 {"PASSED" if not f else "FAILED"} ({len(R)-len(f)}/{len(R)})'); sys.exit(1 if f else 0)
asyncio.run(main())
