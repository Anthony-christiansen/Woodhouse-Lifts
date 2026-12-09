# v1.22.1 (independent audit 2026-12-08, F01 + F03): the muscle's joint pain is the CURRENT worst of today's rated,
# non-skipped exercises — in both directions — and it is changed with a targeted UPDATE of that one column.
# Mock: Back = Pull-Up (w2) + Assisted Pull-Up (w4).
#  - [3, 0] → Back 3; re-rate Pull-Up to 0 → Back 0 (failed on 1.21.20: "only up, never down"); Assisted to 2 → Back 2
#  - each correction is an UPDATE of joint_pain only, for this day + muscle (no partial upsert, other columns untouched)
#  - the same value again → no write
#  - skipping a rated exercise takes it out of the worst; Undo puts it back
#  - offline: the correction waits in the queue behind the rating it follows and replays in order
#  - the screen's Back line shows the corrected value
#  - compatibility: a muscle joint pain entered directly (no exercise answer behind it) is a floor — an exercise rating can
#    raise it but never erase it
import os, asyncio, subprocess, sys, json
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8852'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
async def page(br, init=''):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("try { localStorage.setItem('wl_warmup_seen','1'); localStorage.setItem('wl_whatsnew_seen:u1','9.9.9') } catch {};"+init)
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1400); return ctx, pg, errs
async def finish(pg, we):
    while await pg.locator(f'.card[data-we="{we}"] .set:not(.done)').count():
        row=pg.locator(f'.card[data-we="{we}"] .set:not(.done)').first
        await row.locator('[data-f="weight"]').fill('40'); await row.locator('[data-f="reps"]').fill('9'); await row.locator('.check').click(); await pg.wait_for_timeout(350)
async def tap(pg, s, k, v): await pg.locator(f'#sheet [data-s="{s}"][data-k="{k}"][data-v="{v}"]').click(); await pg.wait_for_timeout(80)
BACK="(window.__writes||[]).filter(x => x[0]==='muscle_feedback' && (x[1].muscle_group==='Back' || Object.fromEntries(x[2]||[]).muscle_group==='Back'))"
async def back(pg): return await pg.evaluate(BACK+".map(x => ({ v: x[1], eq: Object.fromEntries(x[2]||[]) }))")
async def rerate(pg, we, jp):
    await pg.locator(f'[data-exrate="{we}"] button').first.click(); await pg.wait_for_timeout(400)
    await tap(pg,'e','joint_pain',jp); await pg.click('#sheet #saveExRate'); await pg.wait_for_timeout(600)
async def rated(pg):   # Pull-Up: Pushed my limit + A lot of joint pain; Assisted Pull-Up: Pretty good + none; Back saved
    await finish(pg,'w2'); await tap(pg,'e','workload',2); await tap(pg,'e','joint_pain',3); await pg.click('#sheet #saveExRate'); await pg.wait_for_timeout(500)
    await finish(pg,'w4'); await tap(pg,'e','workload',1); await tap(pg,'e','joint_pain',0); await tap(pg,'m','pump',2); await pg.click('#sheet #saveExRate'); await pg.wait_for_timeout(600)
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        ctx,pg,errs=await page(br); await rated(pg)
        b=await back(pg)
        ok('[A lot, None] → Back joint pain A lot (3), full row saved once', len(b)==1 and b[0]['v'].get('joint_pain')==3 and b[0]['v'].get('pump')==2, b)
        await rerate(pg,'w2',0); b=await back(pg)
        ok('re-rate Pull-Up to None → Back joint pain goes DOWN to 0', len(b)==2 and b[-1]['v']=={'joint_pain':0}, b[-1:])
        ok('…as a targeted update of this day + muscle (no partial upsert)', b[-1]['eq']=={'workout_day_id':'d21','muscle_group':'Back'}, b[-1:])
        ok('…and the screen shows it', 'none' in (await pg.inner_text('[data-rate="Back"]')).lower(), await pg.inner_text('[data-rate="Back"]'))
        await rerate(pg,'w4',2); b=await back(pg)
        ok('re-rate Assisted Pull-Up to Moderate → Back 2', b[-1]['v']=={'joint_pain':2}, b[-1:])
        n=len(b); await rerate(pg,'w4',2)
        ok('same value again → no extra write', len(await back(pg))==n)
        await rerate(pg,'w2',1); n=len(await back(pg))
        ok('worst stays Moderate when Pull-Up goes to Low → no write', n==len(b))
        ok('no page errors', not errs, errs[:2]); await ctx.close()
        # skip: a rated exercise skipped no longer counts; Undo brings it back
        ctx,pg,errs=await page(br); await rated(pg)
        await pg.locator('[data-skip="w2"]').click(); await pg.wait_for_timeout(700)
        b=await back(pg)
        ok('skipping Pull-Up (A lot) → Back joint pain = Assisted Pull-Up\'s None', b[-1]['v']=={'joint_pain':0}, b[-1:])
        await pg.locator('[data-unskip="w2"]').click(); await pg.wait_for_timeout(700)
        b=await back(pg)
        ok('Undo → back to A lot', b[-1]['v']=={'joint_pain':3}, b[-1:])
        ok('no page errors (skip)', not errs, errs[:2]); await ctx.close()
        # offline: queued behind the exercise rating, replays in order
        ctx,pg,errs=await page(br); await rated(pg)
        await pg.evaluate("window.__OFFLINE = true; window.__ops = []")
        await rerate(pg,'w2',0)
        q=await pg.evaluate("JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => k.startsWith('wl_pending_ops')) || 'null') || '[]').map(o => [o.kind, o.table, o.values])")
        ok('offline: exercise rating then the Back correction, queued in order', len(q)>=2 and q[-2][1]=='exercise_feedback' and q[-1]==['update','muscle_feedback',{'joint_pain':0}], q)
        await pg.evaluate("window.__OFFLINE = false; window.dispatchEvent(new Event('online'))"); await pg.wait_for_timeout(1500)
        ops=await pg.evaluate("(window.__ops||[]).filter(o => o[0]==='write').map(o => [o[1], o[2]])")
        ok('back online: replayed in the same order', [t for t,_ in ops][-2:]==['exercise_feedback','muscle_feedback'] and ops[-1][1]=={'joint_pain':0}, ops)
        ok('no page errors (offline)', not errs, errs[:2]); await ctx.close()
        # compatibility: Chest was rated directly with joint pain 2 (mock fixture), before its exercise was rated
        ctx,pg,errs=await page(br)
        await finish(pg,'w1')
        if await pg.locator('#sheet #allNormal').count(): await pg.click('#sheet #allNormal'); await pg.wait_for_timeout(600)
        ch=await pg.evaluate("(window.__writes||[]).filter(x => x[0]==='muscle_feedback' && Object.fromEntries(x[2]||[]).muscle_group==='Chest').map(x => x[1])")
        ok('directly entered muscle joint pain (Moderate) is not erased by an exercise rated None', ch==[], ch)
        await rerate(pg,'w1',3)
        ch=await pg.evaluate("(window.__writes||[]).filter(x => x[0]==='muscle_feedback' && Object.fromEntries(x[2]||[]).muscle_group==='Chest').map(x => x[1])")
        ok('…but an exercise rated A lot still raises it', ch and ch[-1]=={'joint_pain':3}, ch)
        ok('no page errors (compat)', not errs, errs[:2]); await ctx.close()
        await br.close()
    srv.terminate()
    for r in R: print(*r)
    f=[r for r in R if r[0]=='FAIL']
    print(f'RATE239 {"PASSED" if not f else "FAILED"} ({len(R)-len(f)}/{len(R)})'); sys.exit(1 if f else 0)
asyncio.run(main())
