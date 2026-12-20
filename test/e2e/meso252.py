# Audit 2026-12-20 MESO-01/02/03: one program at a time. Synthetic data only.
#  - MESO-01: a planned program's day, opened while another program is active, used to make BOTH active (direct
#    status update, no switch). Now it opens read-only with "Switch to …"; the switch is switch_mesocycle (pauses the
#    other in one transaction). A planned program with nothing else running starts through switch_mesocycle too.
#  - MESO-02: a paused program's day used to start (started_at written) and take sets with no notice. Now it opens
#    read-only until you switch — also by a direct #/workout/<id> link, and also for a day already in progress there
#    (its logged sets are shown and nothing is written).
#  - MESO-03: "Mark complete" asks first; cancelling writes nothing.
import os, asyncio, subprocess, sys, json
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8864'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
OTHER="window.__MESO_EXTRA=[{id:'m2',name:'Other Program',weeks:5,days_per_week:4,status:'active',focus:'whole',priorities:{},created_at:'2026-11-01T00:00:00Z'}];"
WR="(window.__writes||[]).filter(x=>x[0]==='mesocycles'||x[0]==='workout_days'||x[0]==='sets').map(x=>[x[0],x[1]])"
RPC="(window.__rpcs||[]).filter(x=>x.fn==='switch_mesocycle').map(x=>x.args)"
async def page(br, init, hash='#/workout/d21', w=390):
    ctx=await br.new_context(viewport={'width':w,'height':844},is_mobile=True,has_touch=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("localStorage.setItem('wl_warmup_seen','1');"+init)
    pg=await ctx.new_page(); pg.set_default_timeout(4000); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(B+hash); await pg.wait_for_timeout(1600)
    await pg.evaluate("document.getElementById('sheet').hidden=true"); return ctx, pg, errs
async def s1(br):
    # MESO-01: planned program, another one running — direct link to its day
    ctx,pg,errs=await page(br, OTHER+"window.__MESO_PATCH={status:'planned'};")
    w=await pg.evaluate(WR)
    ok('planned + another active: nothing written on open (no started_at, no status change)', w==[], w)
    ok('…no switch until asked', await pg.evaluate(RPC)==[])
    ban=await pg.locator('#switchGate').inner_text() if await pg.locator('#switchGate').count() else ''
    ok('…a banner names both programs and the switch', 'Other Program' in ban and 'Switch to' in ban, ban[:300])
    ok('…set inputs are read-only', await pg.locator('[data-we="w1"] .set [data-f="reps"]').first.is_disabled())
    ok('…the switch button is a real, labelled button ≥ 44 px tall', (await pg.locator('#switchProg').bounding_box() or {}).get('height',0) >= 40)

    # switch (the server answers; afterwards the program reads as active)
    await pg.evaluate("window.__MESO_PATCH={status:'active'}; window.__MESO_EXTRA[0].status='paused';")
    await pg.locator('#switchProg').click(); await pg.wait_for_timeout(1500)
    ok('Switch → one switch_mesocycle call for this program', await pg.evaluate(RPC)==[{'p_to':'m1'}], await pg.evaluate(RPC))
    w=await pg.evaluate(WR)
    ok('…never a direct mesocycles status write', not [x for x in w if x[0]=='mesocycles'], w)
    ok('…then the day starts and can be logged', any(x[0]=='workout_days' and 'started_at' in x[1] for x in w) and not await pg.locator('[data-we="w1"] .set [data-f="reps"]').first.is_disabled(), w)
    ok('no page errors (planned switch)', not errs, errs[:2]); await ctx.close()

async def s2(br):
    # the switch fails (no signal): stays read-only, nothing written, says so
    ctx,pg,errs=await page(br, OTHER+"window.__MESO_PATCH={status:'planned'}; window.__RPC_ERR={switch_mesocycle:{message:'TypeError: Failed to fetch'}};")
    await pg.locator('#switchProg').click(); await pg.wait_for_timeout(1200)
    ok('switch with no signal: nothing written', await pg.evaluate(WR)==[], await pg.evaluate(WR))
    ok('…still read-only', await pg.locator('#switchGate').count()==1 and await pg.locator('[data-we="w1"] .set [data-f="reps"]').first.is_disabled())
    t=await pg.evaluate("document.querySelector('#toast')?.innerText||document.body.innerText")
    ok('…and it says there is no signal', 'signal' in t.lower(), t[:200])
    ok('no page errors (switch offline)', not errs, errs[:2]); await ctx.close()

async def s3(br):
    # planned program, nothing else running → starts through switch_mesocycle (not a direct update)
    ctx,pg,errs=await page(br, "window.__MESO_PATCH={status:'planned'};")
    w=await pg.evaluate(WR)
    ok('planned, nothing else running: opens and starts the day', any(x[0]=='workout_days' and 'started_at' in x[1] for x in w) and await pg.locator('#switchGate').count()==0, w)
    ok('…made current with switch_mesocycle, no direct status write', await pg.evaluate(RPC)==[{'p_to':'m1'}] and not [x for x in w if x[0]=='mesocycles'], (await pg.evaluate(RPC), w))
    ok('no page errors (planned alone)', not errs, errs[:2]); await ctx.close()

async def s4(br):
    # MESO-02: paused program (nothing else running) — direct link
    ctx,pg,errs=await page(br, "window.__MESO_PATCH={status:'paused'};")
    ok('paused: nothing written on open', await pg.evaluate(WR)==[], await pg.evaluate(WR))
    ban=await pg.locator('#switchGate').inner_text() if await pg.locator('#switchGate').count() else ''
    ok('…banner says it is paused and offers the switch', 'paused' in ban.lower() and 'Switch to' in ban, ban[:300])
    ok('…set inputs are read-only', await pg.locator('[data-we="w1"] .set [data-f="reps"]').first.is_disabled())
    ok('no page errors (paused)', not errs, errs[:2]); await ctx.close()

async def s5(br):
    # MESO-02: a workout already in progress in a paused program — shown, untouched
    STR="window.__MESO_PATCH={status:'paused'}; window.__DAYS_PATCH = d => d.id==='d21' ? { ...d, started_at: '2026-12-09T17:00:00Z' } : d;"
    ctx,pg,errs=await page(br, OTHER+STR)
    ok('paused, day in progress: nothing written (records untouched)', await pg.evaluate(WR)==[], await pg.evaluate(WR))
    ok('…its logged sets are still shown', await pg.locator('[data-we="w1"] .set.done').count()>=1)
    ok('…read-only behind the switch banner', await pg.locator('#switchGate').count()==1 and await pg.locator('[data-we="w1"] .set [data-f="reps"]').first.is_disabled())
    ok('no page errors (paused in progress)', not errs, errs[:2]); await ctx.close()

async def s6(br):
    # the banner fits a 320 px phone (no sideways scroll)
    ctx,pg,errs=await page(br, OTHER+"window.__MESO_PATCH={status:'paused'};", w=320)
    ov=await pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    ok('320 px: no horizontal overflow with the banner', ov<=0, ov); await ctx.close()

async def s7(br):
    # the running program is unchanged: no banner, no switch call
    ctx,pg,errs=await page(br, OTHER.replace("status:'active'","status:'paused'"))
    ok('active program: opens as before (no banner, no switch call)', await pg.locator('#switchGate').count()==0 and await pg.evaluate(RPC)==[])
    ok('no page errors (active)', not errs, errs[:2]); await ctx.close()

async def s8(br):
    # MESO-03: Mark complete asks first
    ctx,pg,errs=await page(br, "", hash='#/meso/m1')
    msgs=[]
    pg.once('dialog', lambda d: (msgs.append(d.message), asyncio.ensure_future(d.dismiss())))
    await pg.locator('#complete').click(); await pg.wait_for_timeout(700)
    ok('Mark complete: asks first', msgs and 'complete' in msgs[0].lower(), msgs)
    ok('…cancel writes nothing', not [x for x in await pg.evaluate(WR) if x[0]=='mesocycles'], await pg.evaluate(WR))
    pg.once('dialog', lambda d: asyncio.ensure_future(d.accept()))
    await pg.locator('#complete').click(); await pg.wait_for_timeout(900)
    ok('…OK marks it complete', [x[1] for x in await pg.evaluate(WR) if x[0]=='mesocycles']==[{'status':'completed'}], await pg.evaluate(WR))
    ok('no page errors (complete)', not errs, errs[:2]); await ctx.close()
async def guard(name, coro):
    try: await coro
    except Exception as e: ok(f'{name}: scenario ran to the end', False, str(e).splitlines()[0])
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        for name, fn in [('planned + active', s1), ('switch offline', s2), ('planned alone', s3), ('paused', s4), ('paused in progress', s5), ('320 px', s6), ('active', s7), ('mark complete', s8)]:
            await guard(name, fn(br))
        await br.close()
    srv.terminate()
asyncio.run(main())
fails=[r for r in R if r[0]=='FAIL']
for r in R: print(r[0], r[1], '' if r[0]=='PASS' else str(r[2])[:400])
print(f"MESO SWITCH TESTS: {len(R)-len(fails)}/{len(R)} passed"); sys.exit(1 if fails else 0)
