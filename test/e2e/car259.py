# v1.28.0 (CAR-03, owner decision 2026-12-20): cardio logs the machine's own numbers; RPE is optional, not removed.
#  - a workout's cardio exercise (Assault Bike): average RPM on each bout; watts / calories / level optional; no mph;
#    RPE optional under the bout; minutes alone log a bout (minutes stay on the cardio row: totals unchanged)
#  - the numbers are saved once per exercise (save_activity_session, slot 'we:<id>', steady cardio), checked first
#  - saved numbers and earlier RPE show again; "Last time" shows the latest earlier session on that machine
#  - Hybrid easy aerobic: pick the machine; treadmill = minutes + mph + incline; switching to the assault bike gives
#    RPM (never mph); minutes still go on the conditioning row (what the week counts); RPE optional
#  - a number that's off (40 mph, 5 RPM) is refused before anything is sent
#  - 320 px: no sideways scroll; no page errors
import os, asyncio, subprocess, sys, json
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8859'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
HYB={'variant':'hybrid_soccer','forked_from':'m0','fork_cutoff':'2026-12-09T18:00:00Z','hybrid':{'start_week':1,'phase_offset':0,'impact_cleared':False,'volume_mode':'percent'}}
ORIG=[{'id':'m0','name':'Whole Body Meso A','weeks':5,'days_per_week':4,'status':'paused','focus':'whole','priorities':{}}]
async def ctxp(br, init='', errs=None, w=390):
    ctx=await br.new_context(viewport={'width':w,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("try { localStorage.setItem('wl_warmup_seen','1'); localStorage.setItem('wl_whatsnew_seen:u1','9.9.9') } catch {}; window.__WE_BY_DAY = true;"+init)
    pg=await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)) if errs is not None else None); return ctx, pg
rpcs = lambda pg: pg.evaluate("(window.__rpcs||[]).filter(r => r.fn === 'save_activity_session').map(r => r.args.p)")
writes = lambda pg, t: pg.evaluate(f"(window.__writes||[]).filter(w => w[0] === '{t}').map(w => w[1])")
toast = lambda pg: pg.evaluate("[...document.querySelectorAll('.toast, #toast')].map(t => t.textContent).join(' ')")
async def later(pg):   # the end-of-exercise rating sheet: "Later" (rating isn't what this test is about)
    await pg.wait_for_timeout(300)
    if await pg.locator('#sheet:not([hidden]) #later').count(): await pg.locator('#sheet #later').click(); await pg.wait_for_timeout(300)
wide = lambda pg: pg.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1")
PAST=[{'id':'a0','slot':'we:wx','modality':'assault_bike','mode':'steady','category':'cardio','status':'done','completed_at':'2026-12-13T10:00:00Z','workout_day_id':'d11','copied_from':None,
       'activity_segments':[{'idx':0,'done':True,'duration_s':900,'rpm':58,'watts':120}]}]
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox']); errs=[]
        # 1. workout cardio card: Assault Bike
        ctx,pg=await ctxp(br, f"window.__FIX = {{ activity_sessions: {json.dumps(PAST)} }};", errs); await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1500)
        card=pg.locator('.card[data-we="w5"]'); row=card.locator('.set').first
        head=await card.locator('.set-head').inner_text()
        ok('bike bout: minutes + average RPM', 'min' in head and 'avg RPM' in head, head)
        ok('bike: no mph anywhere on the card', 'mph' not in (await card.inner_html()), head)
        ok('RPE kept, optional, under the bout', await row.locator('[data-f="rpe"]').count()==1 and not await row.locator('[data-f="rpe"]').is_visible()
           and '(optional)' in await row.locator('.set-more summary').inner_text())
        ok('watts, calories, level optional', [await row.locator(f'[data-m="{f}"]').count() for f in ('watts','calories','level')]==[1,1,1])
        last=await card.locator('[data-cm-last]').inner_text()
        ok('"Last time" from the earlier session on this machine', '15 min' in last and '58 avg RPM' in last, last)
        await row.locator('[data-f="duration"]').fill('20'); await row.locator('[data-m="rpm"]').fill('5'); await row.locator('[data-m="rpm"]').dispatch_event('change'); await pg.wait_for_timeout(300)
        await row.locator('.check').click(); await pg.wait_for_timeout(600)
        ok('5 RPM refused with a clear message: bout not logged, no numbers sent', 'RPM' in await toast(pg) and not await rpcs(pg) and not any(x.get('completed_at') for x in await writes(pg,'sets')), [await toast(pg), await rpcs(pg), await writes(pg,'sets')])
        ok('the field that is off is marked', await row.locator('[data-m="rpm"]').get_attribute('aria-invalid')=='true')
        await row.locator('[data-m="rpm"]').fill('62'); await row.locator('.check').click(); await pg.wait_for_timeout(900)
        await later(pg)
        s=await writes(pg,'sets')
        ok('minutes alone log the bout (no RPE needed)', any(x.get('duration_min')==20 and x.get('rpe') is None and x.get('completed_at') for x in s), s)
        ok('bout ticked', await row.evaluate("r => r.classList.contains('done')"))
        a=await rpcs(pg)
        ok('numbers saved as steady cardio for this exercise', bool(a) and a[-1]['session']['slot']=='we:w5' and a[-1]['session']['modality']=='assault_bike'
           and a[-1]['session']['mode']=='steady' and a[-1]['session']['category']=='cardio' and a[-1]['session']['status']=='done', a[-1:] )
        ok('bout 1: 20 min, 62 RPM', bool(a) and a[-1]['segments'][0]['rpm']==62 and a[-1]['segments'][0]['duration_s']==1200, a[-1:])
        ok('one client key for the exercise (replay-safe)', len({x['client_key'] for x in a})==1)
        await row.locator('.set-more summary').click(); await row.locator('[data-m="watts"]').fill('140'); await row.locator('[data-m="watts"]').dispatch_event('change'); await pg.wait_for_timeout(700)
        a=await rpcs(pg)
        ok('optional watts saved with the bout', a[-1]['segments'][0].get('watts')==140 and a[-1]['segments'][0].get('rpm')==62, a[-1:])
        await row.locator('[data-f="rpe"]').fill('6'); await row.locator('[data-f="rpe"]').dispatch_event('change'); await pg.wait_for_timeout(600)
        s=await writes(pg,'sets')
        ok('RPE still saves on the cardio row when given', s[-1].get('rpe')==6 and s[-1].get('duration_min')==20, s[-1:])
        await ctx.close()
        # 2. saved numbers and earlier RPE show again
        SAVED=PAST+[{'id':'a1','client_key':'k-w5','slot':'we:w5','modality':'assault_bike','mode':'steady','category':'cardio','status':'done','workout_day_id':'d21','completed_at':'2026-12-20T10:00:00Z',
                     'activity_segments':[{'idx':0,'done':True,'duration_s':1200,'rpm':64,'calories':150}]}]
        ctx,pg=await ctxp(br, f"window.__FIX = {{ activity_sessions: {json.dumps(SAVED)}, }}; window.__WE_PATCH = w => w.id === 'w5' ? {{ ...w, sets: [{{ id: 's9', workout_exercise_id: 'w5', set_index: 1, duration_min: 20, rpe: 7, completed_at: '2026-12-20T10:00:00Z' }}] }} : w;", errs)
        await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1500); await later(pg)
        row=pg.locator('.card[data-we="w5"] .set').first
        ok('saved RPM shown', await row.locator('[data-m="rpm"]').input_value()=='64')
        ok('saved calories shown (optional section open)', await row.locator('[data-m="calories"]').input_value()=='150' and await row.locator('[data-m="calories"]').is_visible())
        ok('earlier RPE history shown', await row.locator('[data-f="rpe"]').input_value()=='7' and await row.locator('[data-f="rpe"]').is_visible())
        ok('"Last time" is the earlier day, not today', '58 avg RPM' in await pg.locator('.card[data-we="w5"] [data-cm-last]').inner_text())
        await row.locator('[data-m="rpm"]').fill('66'); await row.locator('[data-m="rpm"]').dispatch_event('change'); await pg.wait_for_timeout(700)
        a=await rpcs(pg)
        ok('editing keeps the saved session (same client key)', bool(a) and a[-1]['client_key']=='k-w5' and a[-1]['segments'][0]['rpm']==66, a[-1:])
        await ctx.close()
        # 3. Hybrid easy aerobic: treadmill, then assault bike
        init=f"window.__MESO_PATCH = {json.dumps(HYB)}; window.__MESO_EXTRA = {json.dumps(ORIG)};"
        ctx,pg=await ctxp(br, init, errs); await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1800)
        box=pg.locator('#hybridCond, #hybridCardio').locator('[data-kind="aerobic"]')
        ok('Hybrid: easy aerobic shown', await box.count()==1)
        sel=box.locator('[data-cm-aer]')
        ok('machine picker, treadmill by default', await sel.count()==1 and await sel.input_value()=='treadmill')
        ok('treadmill: mph + incline fields', await box.locator('[data-m="speed"]').get_attribute('placeholder')=='mph' and await box.locator('[data-m="incline"]').count()==1)
        ok('Hybrid RPE kept, optional (folded)', await box.locator('[data-hf="session_rpe"]').count()==1 and not await box.locator('[data-hf="session_rpe"]').is_visible())
        await box.locator('[data-hf="minutes"]').fill('25'); await box.locator('[data-m="speed"]').fill('40'); await box.locator('[data-hsave]').click(); await pg.wait_for_timeout(600)
        ok('40 mph refused, nothing saved', not await writes(pg,'conditioning_logs') and not await rpcs(pg) and 'speed' in await toast(pg), await toast(pg))
        await box.locator('[data-m="speed"]').fill('3.5'); await box.locator('[data-m="incline"]').fill('6'); await box.locator('[data-hsave]').click(); await pg.wait_for_timeout(900)
        w=await writes(pg,'conditioning_logs')
        ok('minutes on the conditioning row (the week counts them), RPE left empty', len(w)==1 and w[0]['minutes']==25 and w[0]['session_rpe'] is None and w[0]['activity']=='Treadmill', w)
        a=await rpcs(pg)
        ok('treadmill numbers saved (aerobic slot)', bool(a) and a[-1]['session']['slot']=='aerobic' and a[-1]['session']['modality']=='treadmill'
           and abs(a[-1]['segments'][0]['speed_mps']-1.565)<0.001 and a[-1]['segments'][0]['incline_pct']==6 and a[-1]['segments'][0]['duration_s']==1500, a[-1:])
        box=pg.locator('#hybridCond, #hybridCardio').locator('[data-kind="aerobic"]')
        await box.locator('[data-cm-aer]').select_option('assault_bike'); await pg.wait_for_timeout(200)
        ok('assault bike: RPM field, no mph', await box.locator('[data-m="rpm"]').count()==1 and await box.locator('[data-m="speed"]').count()==0)
        await box.locator('[data-hf="minutes"]').fill('20'); await box.locator('[data-m="rpm"]').fill('60'); await box.locator('[data-hsave]').click(); await pg.wait_for_timeout(900)
        w=await writes(pg,'conditioning_logs'); a=await rpcs(pg)
        ok('bike: minutes + machine name on the row', w[-1]['minutes']==20 and w[-1]['activity']=='Assault / air bike', w[-1:])
        ok('bike: RPM saved, no speed', a[-1]['session']['modality']=='assault_bike' and a[-1]['segments'][0]['rpm']==60 and a[-1]['segments'][0].get('speed_mps') is None, a[-1:])
        box=pg.locator('#hybridCond, #hybridCardio').locator('[data-kind="aerobic"]')
        await box.locator('[data-cm-aer]').select_option('other'); await pg.wait_for_timeout(200)
        ok('Other: say what you did', await box.locator('[data-hf="activity"]').is_visible())
        await ctx.close()
        # 4. 320 px
        ctx,pg=await ctxp(br, '', errs, w=320); await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1500)
        await pg.locator('.card[data-we="w5"] .set-more summary').first.click(); await pg.wait_for_timeout(200)
        ok('320 px: no sideways scroll (cardio card, optional open)', not await wide(pg))
        await ctx.close()
        ctx,pg=await ctxp(br, init, errs, w=320); await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1800)
        ok('320 px: no sideways scroll (Hybrid aerobic)', not await wide(pg))
        await ctx.close()
        ok('no page errors', not errs, errs[:3])
        await br.close()
    srv.terminate()
    for r in R: print(*r)
    f=[r for r in R if r[0]=='FAIL']
    print(f'CAR259 {"PASSED" if not f else "FAILED"} ({len(R)-len(f)}/{len(R)})'); sys.exit(1 if f else 0)
asyncio.run(main())
