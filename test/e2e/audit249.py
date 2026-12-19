# v1.23.1 (audit 2026-12-19 P0): sprint logger completeness + Hybrid gates see every sprint session.
#  UX-10 / APP-02: field names stay visible after typing; a half-entered rep blocks saving with a message; a double tap
#                  sends one request; a save waiting offline shows (and is edited) as the session, same client_key
#  HYB-01: a sprint logged on the Cardio page counts for the next-day question, and the answer goes to that session;
#          logging is never blocked by the plan (all types offered + advice when impact isn't cleared)
import os, asyncio, subprocess, sys, json
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8861'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
RPCS="(window.__rpcs||[]).filter(r => r.fn==='save_activity_session').map(r => r.args.p)"
async def page(br, init='', url='#/cardio'):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("try { localStorage.setItem('wl_warmup_seen','1'); localStorage.setItem('wl_whatsnew_seen:u1','9.9.9') } catch {};"+init)
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(B+url); await pg.wait_for_timeout(1600); return ctx, pg, errs
HYB={'goal':'hybrid','hybrid':{'start_week':1,'phase_offset':6,'impact_cleared':True}}
LEG="window.__DAYS_PATCH = d => d.id === 'd21' ? { ...d, workout_exercises: (d.workout_exercises || []).filter(w => ['Quads','Hamstrings','Glutes','Calves'].includes(w.exercises?.muscle_group)) } : d.day_index === 1 ? { ...d, day_index: 9 } : d;"
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        # UX-10 / APP-02
        ctx,pg,errs=await page(br, "localStorage.setItem('wl_sprint_kind','open_sprint');")
        await pg.click('#sprintCard summary'); await pg.wait_for_timeout(800)
        await pg.fill('[data-rep="0"] [data-f="distance_m"]','20'); await pg.fill('[data-rep="0"] [data-f="time_s"]','3.0')
        ok('field names stay visible after typing (labels, not placeholders)', await pg.locator('[data-rep="0"] .sp-f span').first.inner_text()=='yd' and await pg.locator('[data-rep="0"] [data-f="time_s"]').get_attribute('placeholder') is None)
        await pg.click('[data-addrep]'); await pg.wait_for_timeout(200)
        t=await pg.locator('[data-rep="1"] [data-out]').inner_text()
        ok('a started rep says what it still needs', 'needs time' in t, t)
        await pg.click('[data-spsave]'); await pg.wait_for_timeout(500)
        ok('half-entered rep blocks saving', len(await pg.evaluate(RPCS))==0)
        await pg.click('[data-rmrep]'); await pg.wait_for_timeout(200)
        await pg.evaluate("document.querySelector('[data-spsave]').click(); document.querySelector('[data-spsave]').click();"); await pg.wait_for_timeout(800)
        ok('double tap sends one request', len(await pg.evaluate(RPCS))==1, await pg.evaluate(RPCS))
        ok('no page errors (logger)', not errs, errs[:2]); await ctx.close()
        # offline: pending save shows on the workout and keeps its client_key
        pend=[{'id':'op1','kind':'rpc','fn':'save_activity_session','args':{'p':{'client_key':'00000000-0000-0000-0000-000000000000','session':{'workout_day_id':'d21','slot':'accel','modality':'open_sprint','category':'athletic'},'segments':[{'idx':0,'phase':'work','done':True,'distance_m':18.3,'time_s':3.2}]}}}]
        ctx,pg,errs=await page(br, LEG+f"window.__MESO_PATCH = {json.dumps(HYB)}; window.__COND_LOGS = []; window.__RPC_ERR = {{ save_activity_session: {{ message: 'Failed to fetch' }} }}; localStorage.setItem('wl_pending_ops_v1:u1', {json.dumps(json.dumps(pend))});", '#/workout/d21'); await pg.wait_for_timeout(600)
        a=pg.locator('#hybridCardio [data-kind="accel"]')
        ok('a save waiting offline shows on the workout', await a.locator('[data-pending]').count()==1 and await a.locator('[data-rep="0"] [data-f="time_s"]').input_value()=='3.2')
        await a.locator('[data-rep="0"] [data-f="time_s"]').fill('3.1'); await a.locator('[data-spsave]').click(); await pg.wait_for_timeout(900)
        q=await pg.evaluate("JSON.parse(localStorage.getItem('wl_pending_ops_v1:u1') || '[]').filter(o => o.fn === 'save_activity_session').map(o => o.args.p.client_key)")
        ok('editing it reuses the same client_key (no duplicate session)', len(q)>=1 and set(q)=={'00000000-0000-0000-0000-000000000000'}, q)
        ok('no page errors (pending)', not errs, errs[:2]); await ctx.close()
        # HYB-01: a Cardio-page sprint counts for the next-day check, answered on that session
        acts=[{'id':'as9','workout_day_id':None,'modality':'treadmill_sprint','category':'athletic','status':'done','performed_on':'2026-12-18','completed_at':'2026-12-18T18:00:00Z','next_day':None,'copied_from':None,'activity_segments':[]}]
        ctx,pg,errs=await page(br, LEG+f"window.__MESO_PATCH = {json.dumps(HYB)}; window.__COND_LOGS = []; window.__FIX = {{ activity_sessions: {json.dumps(acts)} }};", '#/workout/d21'); await pg.wait_for_timeout(600)
        t=await pg.locator('#ndAsk').inner_text() if await pg.locator('#ndAsk').count() else ''
        ok('a sprint logged on the Cardio page gets the next-day question', 'sprints' in t, t)
        await pg.locator('#ndAsk [data-nd="2"]').click(); await pg.wait_for_timeout(700)
        w=await pg.evaluate("(window.__writes||[]).filter(x => x[0]==='activity_sessions').map(x => ({ v: x[1], eq: Object.fromEntries(x[2]||[]) }))")
        ok('"Worse" is saved on that sprint session', any(x['v'].get('next_day')==2 and x['eq'].get('id')=='as9' for x in w), w)
        ok('no page errors (next-day)', not errs, errs[:2]); await ctx.close()
        # logging never blocked: impact not cleared → all types + advice
        hy={**HYB,'hybrid':{**HYB['hybrid'],'impact_cleared':False}}
        ctx,pg,errs=await page(br, f"window.__MESO_PATCH = {json.dumps(hy)}; window.__COND_LOGS = [];", '#/workout/d21'); await pg.wait_for_timeout(600)
        await pg.click('#hybridCardio [data-extra-sprint] summary'); await pg.wait_for_timeout(900)
        opts=await pg.evaluate("[...document.querySelectorAll('#hybridCardio [data-extra-sprint] #spKind option')].map(o => o.value)")
        ok('impact not cleared: running sprints can still be logged', 'open_sprint' in opts and 'treadmill_sprint' in opts, opts)
        ok('…with the plan’s advice shown', 'clearance' in (await pg.locator('#hybridCardio [data-advice]').inner_text()).lower())
        ok('no page errors (advice)', not errs, errs[:2]); await ctx.close()
        await br.close()
    srv.terminate()
asyncio.run(main())
fails=[r for r in R if r[0]=='FAIL']
for r in R: print(r[0], r[1], '' if r[0]=='PASS' else str(r[2])[:400])
print(f"{len(R)-len(fails)}/{len(R)} passed"); sys.exit(1 if fails else 0)
