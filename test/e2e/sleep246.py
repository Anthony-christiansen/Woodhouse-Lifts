# v1.22.6 (audit 2026-12-15 WL-01): "Slept poorly" is a readiness answer, not a logged activity.
#  - ticking it with nothing logged saves ONLY poor_sleep (no minutes/reps/RPE) and no item shows "logged"
#  - with an activity already logged, it changes only poor_sleep on that row (targeted update)
#  - unticking clears the flag; sprints/jumps come back
#  - a row holding only "slept poorly" is never treated as an impact session (no "how did you feel the day after?")
#  - "Log" with nothing entered is refused (no empty "logged" rows)
#  - offline: the flag waits in the queue and replays
import os, asyncio, subprocess, sys, json
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8858'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
HYB={'goal':'hybrid','hybrid':{'start_week':1,'phase_offset':4,'impact_cleared':True}}
LEG="window.__DAYS_PATCH = d => d.id === 'd21' ? { ...d, workout_exercises: (d.workout_exercises || []).filter(w => ['Quads','Hamstrings','Glutes','Calves'].includes(w.exercises?.muscle_group)) } : d.day_index === 1 ? { ...d, day_index: 9 } : d;"
async def page(br, logs=None, extra=''):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    init="try { localStorage.setItem('wl_warmup_seen','1'); localStorage.setItem('wl_whatsnew_seen:u1','9.9.9') } catch {};"+LEG+f"window.__MESO_PATCH = {json.dumps(HYB)};"
    if logs is not None: init+=f"window.__COND_LOGS = {json.dumps(logs)};"
    await ctx.add_init_script(init+extra)
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e) + ' ' + (e.stack or '')[:300]))
    await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1800); return ctx, pg, errs
W="(window.__writes||[]).filter(x => x[0]==='conditioning_logs').map(x => ({ v: x[1], eq: Object.fromEntries(x[2]||[]) }))"
ACT=['minutes','distance_m','reps','contacts','session_rpe','intensity_pct']
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        # 1. nothing logged → tick
        ctx,pg,errs=await page(br, [])
        ok('cleared leg day shows sprints or jumps', await pg.locator('#hybridCardio [data-kind="accel"], #hybridCardio [data-kind="plyo"]').count()>=1)
        await pg.locator('#hybSleep').click(); await pg.wait_for_timeout(700)
        w=await pg.evaluate(W)
        ok('tick saves only the readiness flag (no activity values)', len(w)==1 and w[0]['v'].get('poor_sleep') is True and not any(w[0]['v'].get(f) is not None for f in ACT), w)
        await ctx.close()
        # 2. that stored row: no "logged" badge anywhere, no sprints/jumps today
        flag=[{'id':'c1','mesocycle_id':'m1','workout_day_id':'d21','kind':'warmup','poor_sleep':True,'performed_on':'2026-12-15','created_at':'2026-12-15T18:00:00Z'}]
        ctx,pg,errs=await page(br, flag)
        ok('a "slept poorly" row alone shows no "logged" badge', await pg.locator('#hybridCond .tiny-pill').count()==0 and await pg.locator('#hybridCond .hyb-item.done').count()==0, await pg.inner_text('#hybridCond'))
        ok('…and sprints and jumps are off today', await pg.locator('#hybridCardio [data-kind="accel"], #hybridCardio [data-kind="plyo"]').count()==0)
        ok('…and the box stays ticked', await pg.locator('#hybSleep').is_checked())
        await pg.locator('#hybSleep').click(); await pg.wait_for_timeout(700)
        w=await pg.evaluate(W)
        ok('untick: one targeted update clearing only the flag', len(w)==1 and w[0]['eq']=={'id':'c1'} and set(w[0]['v'])=={'poor_sleep','updated_at'} and w[0]['v']['poor_sleep'] is False, w)
        await ctx.close()
        # 3. an activity already logged on that row → tick changes only poor_sleep
        act=[{'id':'c2','mesocycle_id':'m1','workout_day_id':'d21','kind':'warmup','minutes':9,'poor_sleep':False,'performed_on':'2026-12-15','created_at':'2026-12-15T18:00:00Z'}]
        ctx,pg,errs=await page(br, act)
        ok('a real warm-up log shows "logged"', await pg.locator('#hybridCond [data-kind="warmup"] .tiny-pill').count()==1)
        await pg.locator('#hybSleep').click(); await pg.wait_for_timeout(700)
        w=await pg.evaluate(W)
        ok('tick on a logged row: update of poor_sleep only (minutes untouched)', len(w)==1 and w[0]['eq']=={'id':'c2'} and 'minutes' not in w[0]['v'], w)
        await ctx.close()
        # 4. an earlier "slept poorly"-only row on an impact kind is not an impact session
        old=[{'id':'c3','mesocycle_id':'m1','workout_day_id':'d11','kind':'walk_jog','poor_sleep':True,'next_day':None,'performed_on':'2026-12-14','created_at':'2026-12-14T18:00:00Z'}]
        ctx,pg,errs=await page(br, old)
        ok('no "how did you feel the day after?" for a readiness-only row', await pg.locator('#ndAsk').count()==0)
        # 5. Log with nothing entered
        await pg.evaluate("window.__writes = []")
        await pg.locator('#hybridCond [data-kind="warmup"] [data-hsave]').click(); await pg.wait_for_timeout(500)
        ok('"Log" with nothing entered is refused', await pg.evaluate(W)==[])
        await ctx.close()
        # 6. offline
        ctx,pg,errs=await page(br, [])
        await pg.evaluate("window.__OFFLINE = true; window.__ops = []")
        await pg.locator('#hybSleep').click(); await pg.wait_for_timeout(700)
        q=await pg.evaluate("JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => k.startsWith('wl_pending_ops')) || 'null') || '[]').map(o => [o.kind, o.table, o.values])")
        ok('offline: the flag waits in the queue (no activity values)', q and q[-1][1]=='conditioning_logs' and q[-1][2].get('poor_sleep') is True and not any(q[-1][2].get(f) is not None for f in ACT), q)
        await pg.evaluate("window.__OFFLINE = false; window.dispatchEvent(new Event('online'))"); await pg.wait_for_timeout(1500)
        ok('back online: replayed', any(o[0]=='write' and o[1]=='conditioning_logs' for o in await pg.evaluate("window.__ops || []")))
        ok('no page errors', not errs, errs[:2]); await ctx.close()
        await br.close()
    srv.terminate()
    for x in R: print(*x)
    f=[x for x in R if x[0]=='FAIL']
    print(f'SLEEP246 {"PASSED" if not f else "FAILED"} ({len(R)-len(f)}/{len(R)})'); sys.exit(1 if f else 0)
asyncio.run(main())
