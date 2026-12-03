# v1.21.16 — owner report 2026-12-01: on the light (deload) week the post-workout summary flagged every lift ▼ "An off
# day happens" (102.5×6 vs last time 205×6). Light-week weights are lighter on purpose, so the summary must not compare
# them with last week: no ▼/▲/●, no "off day", a plain "Light week" note, and no "below last time" for the muscles.
# Also: a long note no longer squeezes the lift name or runs over "1/1 sets" (layout at 390 px and 320 px).
import os, json, asyncio, subprocess, sys
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8840'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
async def newpage(br, w=390, init=''):
    ctx=await br.new_context(viewport={'width':w,'height':844},is_mobile=True,has_touch=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("window.__FB = []; try { localStorage.setItem('wl_warmup_seen','1') } catch {}; " + init)
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    return pg, errs
async def overlaps(pg):
    # any two text boxes inside one summary row that overlap each other
    return await pg.evaluate("""() => { const bad = [];
      for (const row of document.querySelectorAll('.sum-row')) {
        const els = [...row.querySelectorAll('b, .muted.tiny, .sum-note, .sum-best > .small, .trend')].filter(e => e.getClientRects().length);
        const boxes = els.flatMap(e => [...e.getClientRects()].map(r => ({ e: e.textContent.trim().slice(0, 30), r })));
        for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) { const a = boxes[i].r, b = boxes[j].r;
          if (boxes[i].e === boxes[j].e) continue;
          if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) bad.push([boxes[i].e, boxes[j].e]); } }
      return bad; }""")
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        # 1) real flow: the workout is the meso's last (light) week; sets at about half last time's weight
        pg, errs = await newpage(br, init="window.__DONE_THROUGH = 4; window.__DAYS_PATCH = d => d.id === 'd21' ? { ...d, week: 5, started_at: null, completed_at: null } : d")
        await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1300)
        card=pg.locator('.card[data-we="w1"]'); n=await card.locator('.set').count()
        for i in range(n):
            row=card.locator('.set').nth(i)
            await row.locator('[data-f="weight"]').fill('35'); await row.locator('[data-f="reps"]').fill('6')
            if await row.evaluate("e => e.classList.contains('done')"): await row.locator('[data-f="reps"]').dispatch_event('change')
            else: await row.locator('.check').click()
            await pg.wait_for_timeout(350)
        for _ in range(4):
            if await pg.locator('#sheet #allNormal').count(): await pg.click('#sheet #allNormal'); await pg.wait_for_timeout(400)
        await pg.evaluate("window.__OFFLINE = true")
        for _ in range(4):
            await pg.click('#finish'); await pg.wait_for_timeout(900)
            if '#/summary' in pg.url: break
            if await pg.locator('#sheet #allNormal').count(): await pg.click('#sheet #allNormal'); await pg.wait_for_timeout(400)
        ok('Finish opens the summary', '#/summary' in pg.url, pg.url)
        t=await pg.inner_text('main')
        ok('light week: no ▼ "below last time" marks', await pg.locator('.trend.down').count() == 0, await pg.locator('.trend.down').count())
        ok('light week: no "An off day happens"', 'off day' not in t, t[:400])
        ok('light week: each lift says it is the light week', await pg.locator('.sum-note.light').count() >= 1 and 'Light week' in t, t[:400])
        ok('light week: last time is still shown, for reference', 'last time' in t)
        ok('light week: no muscle reads "below last time"', 'below last time' not in t[t.find('Performance'):], t[t.find('Performance'):][:160])
        ok('light week: no ▲/● marks either (nothing is compared)', await pg.locator('.trend.up, .trend.plan').count() == 0)
        ok('light week: the "on plan or better" tile is replaced', 'on plan or better' not in t, t[:300])
        ok('no page errors (flow)', not errs, errs[:2]); await pg.context.close()
        # 2) a normal week still compares (unchanged): a stored summary with a ▼ lift
        S={'at':0,'since':None,'dayId':'d21','mesoId':'m1','title':'Week 3 · Legs','mesoName':'Meso','queued':False,'next':None,
           'lifts':[{'name':'Standing Knee Drive','muscle':'Quads','done':1,'planned':1,'best':{'w':102.5,'r':6},'last':{'w':205,'r':6},'trend':-1,'change':None},
                    {'name':'Seated Leg Curl','muscle':'Hamstrings','done':1,'planned':1,'best':{'w':150,'r':15},'last':{'w':150,'r':14},'trend':1,'change':None}],
           'cardio':[],'muscles':[{'m':'Quads','perf':-1}]}
        for w in (390, 320):
            pg, errs = await newpage(br, w)
            await pg.goto(B+'#/'); await pg.wait_for_timeout(600)
            await pg.evaluate("s => sessionStorage.setItem('wl_summary', s)", json.dumps(S)); await pg.goto(B+'#/summary'); await pg.wait_for_timeout(700)
            t=await pg.inner_text('main')
            if w == 390:
                ok('normal week: a lift below last time still gets ▼ and the note', await pg.locator('.trend.down').count() == 1 and 'off day' in t)
                ok('normal week: Beat the plan still shown', 'Beat the plan' in t)
            bad=await overlaps(pg)
            ok(f'{w} px: nothing in a lift row overlaps', not bad, bad[:3])
            nm=await pg.locator('.sum-row b').first.bounding_box(); ok(f'{w} px: a lift name gets at least a third of the row', nm and nm['width'] >= (w - 40) / 3 - 2, nm)
            ok(f'no page errors ({w} px)', not errs, errs[:2]); await pg.context.close()
        # 3) a stored light-week summary at 320 px: no marks, no overlaps
        L=dict(S, light=True, lifts=[dict(l, trend=None, change=None) for l in S['lifts']], muscles=[{'m':'Quads','perf':None}])
        pg, errs = await newpage(br, 320)
        await pg.goto(B+'#/'); await pg.wait_for_timeout(600)
        await pg.evaluate("s => sessionStorage.setItem('wl_summary', s)", json.dumps(L)); await pg.goto(B+'#/summary'); await pg.wait_for_timeout(700)
        t=await pg.inner_text('main')
        ok('stored light summary: no ▼ and no off-day note', await pg.locator('.trend.down').count() == 0 and 'off day' not in t)
        ok('stored light summary: performance line explains it', 'light week' in t[t.find('Performance'):].lower(), t[t.find('Performance'):][:160])
        bad=await overlaps(pg); ok('stored light summary (320 px): nothing overlaps', not bad, bad[:3])
        ok('no page errors (light 320 px)', not errs, errs[:2]); await pg.context.close()
        await br.close()
    srv.terminate()
    for r in R: print(*r)
    fails=[r for r in R if r[0]=='FAIL']
    print(f'LIGHT226 {"PASSED" if not fails else "FAILED"} ({len(R)-len(fails)}/{len(R)})'); sys.exit(1 if fails else 0)
asyncio.run(main())
