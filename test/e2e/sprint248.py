# v1.23.0 (owner request): sprint & HIIT options, each measured by output — never RPE.
#  - Cardio page: a Sprints & HIIT logger with many types (treadmill, open/turf, hill, flying, shuttle, sled, assault bike, rower …)
#  - each type asks for its own numbers: treadmill = mph + seconds; open sprint = yards + time; bike = watts + RPM; rower = split
#  - no RPE or "% effort" anywhere in the logger
#  - saving sends one save_activity_session with a client_key; yards → metres, mph → m/s; rep rows carry the course forward
#  - a rep ≥ 10 % slower than today's best says stop
#  - "Last time" shows the latest session of the same type (best / avg time)
#  - Hybrid leg day: the Accelerations item is this logger, and saving also marks the day's sprint row for the safety checks
import os, asyncio, subprocess, sys, json, re
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8860'))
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
async def kind(pg, k): await pg.select_option('#spKind', k); await pg.wait_for_timeout(300)
async def ph(pg): return await pg.evaluate("[...document.querySelectorAll('.sp-row[data-rep=\"0\"] .sp-f')].filter(l => l.querySelector('input')).map(l => l.querySelector('span').textContent)")
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        ctx,pg,errs=await page(br)
        await pg.click('#sprintCard summary'); await pg.wait_for_timeout(800)
        opts=await pg.evaluate("[...document.querySelectorAll('#spKind option')].map(o => o.value)")
        ok('many sprint / HIIT types', len(opts)>=15 and all(k in opts for k in ['treadmill_sprint','open_sprint','hill_sprint','flying_sprint','shuttle','sled_sprint','assault_bike_sprint','rower_sprint','ski_erg_sprint']), opts)
        # v1.34.0: four groups — running sprints, machine & HIIT, footwork & agility, jumps & landings
        ok('grouped: running sprints, machine & HIIT, footwork, jumps', await pg.evaluate("[...document.querySelectorAll('#spKind optgroup')].map(g => g.label)")==['Running sprints','Machine & HIIT','Footwork & agility','Jumps & landings','Other'])
        txt=(await pg.locator('[data-sprint]').inner_text()).lower()
        ok('no RPE or effort ratings in the logger', not re.search(r'\brpe\b', txt) and '% effort' not in txt and await pg.locator('[data-sprint] [data-f="effort_pct"], [data-sprint] [data-f="session_rpe"]').count()==0, txt[:300])
        await kind(pg,'treadmill_sprint')
        ok('treadmill sprints: mph + seconds held (+ incline)', (await ph(pg))[:2]==['mph','sec'] and 'incline %' in await ph(pg), await ph(pg))
        await kind(pg,'assault_bike_sprint'); f=await ph(pg)
        ok('assault bike sprints: watts + RPM, no speed', 'watts' in f and 'RPM' in f and 'mph' not in f, f)
        await kind(pg,'rower_sprint'); f=await ph(pg)
        ok('rower sprints: 500 m split', '/500m sec' in f, f)
        await kind(pg,'open_sprint'); f=await ph(pg)
        ok('open sprint (turf / field): yards + time', f==['yd','sec'], f)
        ok('says how it is judged (behind the info control)', 'distance and time per rep' in (await pg.locator('[data-how]').text_content()).lower())
        # log 3 reps: 20 yd in 3.00, 3.05, 3.40 (last ≥ 10 % slower → stop)
        await pg.fill('[data-rep="0"] [data-f="distance_m"]','20'); await pg.fill('[data-rep="0"] [data-f="time_s"]','3.00'); await pg.press('[data-rep="0"] [data-f="time_s"]','Tab'); await pg.wait_for_timeout(300)
        await pg.click('[data-addrep]'); await pg.wait_for_timeout(300)
        ok('next rep keeps the same course (20 yd), time left blank', await pg.input_value('[data-rep="1"] [data-f="distance_m"]')=='20' and await pg.input_value('[data-rep="1"] [data-f="time_s"]')=='')
        await pg.fill('[data-rep="1"] [data-f="time_s"]','3.05'); await pg.press('[data-rep="1"] [data-f="time_s"]','Tab'); await pg.wait_for_timeout(300)
        ok('rep speed shown in mph', 'mph' in await pg.locator('[data-rep="0"] [data-out]').inner_text())
        ok('2 % slower: no stop', await pg.locator('[data-stop]').count()==0)
        await pg.click('[data-addrep]'); await pg.wait_for_timeout(200)
        await pg.fill('[data-rep="2"] [data-f="time_s"]','3.40'); await pg.press('[data-rep="2"] [data-f="time_s"]','Tab'); await pg.wait_for_timeout(300)
        ok('12 % slower than best: says stop', await pg.locator('[data-stop]').count()==1 and 'stop here' in (await pg.locator('[data-stop]').inner_text()).lower())
        await pg.click('[data-spsave]'); await pg.wait_for_timeout(700)
        r=await pg.evaluate(RPCS)
        ok('saved as one activity session with a client_key', len(r)==1 and len(r[0]['client_key'])==36, r)
        s=r[0]['session'] if r else {}; g=r[0]['segments'] if r else []
        ok('session: open sprint, athletic, done, 3 reps', s.get('modality')=='open_sprint' and s.get('category')=='athletic' and s.get('status')=='done' and s.get('reps')==3, s)
        ok('reps stored in metres and seconds (20 yd = 18.3 m)', len(g)==3 and all(abs(x['distance_m']-18.3)<0.05 for x in g) and [x['time_s'] for x in g]==[3.0,3.05,3.4], g)
        ok('no RPE saved', s.get('session_rpe') is None and all('effort_pct' not in x for x in g))
        # v1.34.0: after a save the form is ready for ANOTHER drill; Edit reopens exactly the saved one (same client_key)
        await pg.click('[data-spedit]'); await pg.wait_for_timeout(500)
        await pg.fill('[data-rep="2"] [data-f="time_s"]','3.30'); await pg.click('[data-spsave]'); await pg.wait_for_timeout(700)
        r2=await pg.evaluate(RPCS)
        ok('editing and saving again reuses the same client_key (no duplicate)', len(r2)==2 and r2[0]['client_key']==r2[1]['client_key'] and r2[1]['segments'][2]['time_s']==3.3)
        ok('no page errors (cardio)', not errs, errs[:2]); await ctx.close()
        # treadmill: mph → m/s
        ctx,pg,errs=await page(br, "localStorage.setItem('wl_sprint_kind','treadmill_sprint');")
        await pg.click('#sprintCard summary'); await pg.wait_for_timeout(800)
        ok('remembers your last type (treadmill)', await pg.eval_on_selector('#spKind','s => s.value')=='treadmill_sprint')
        await pg.fill('[data-rep="0"] [data-f="speed_mps"]','12'); await pg.fill('[data-rep="0"] [data-f="duration_s"]','15'); await pg.click('[data-spsave]'); await pg.wait_for_timeout(700)
        r=await pg.evaluate(RPCS)
        ok('12 mph × 15 s saved as 5.364 m/s, 15 s', r and abs(r[0]['segments'][0]['speed_mps']-5.364)<0.002 and r[0]['segments'][0]['duration_s']==15, r)
        ok('no page errors (treadmill)', not errs, errs[:2]); await ctx.close()
        # last time
        prev=[{'id':'p1','client_key':'k1','modality':'open_sprint','mode':'drill','equipment':None,'status':'done','completed_at':'2026-12-12T18:00:00Z','copied_from':None,
               'activity_segments':[{'idx':i,'phase':'work','done':True,'distance_m':18.3,'time_s':t} for i,t in enumerate([3.1,3.2,3.15])]}]
        ctx,pg,errs=await page(br, f"localStorage.setItem('wl_sprint_kind','open_sprint'); window.__FIX = {{ activity_sessions: {json.dumps(prev)} }};")
        await pg.click('#sprintCard summary'); await pg.wait_for_timeout(800)
        t=await pg.locator('[data-last]').inner_text()
        ok('"Last time": best and average time, rep count and distance', 'Last time' in t and 'best 3.1s' in t and '3 reps' in t and '20 yd' in t, t)
        ok('no page errors (last time)', not errs, errs[:2]); await ctx.close()
        # hybrid leg day: accelerations item = the logger, and the safety row
        HYB={'goal':'hybrid','hybrid':{'start_week':1,'phase_offset':6,'impact_cleared':True}}
        LEG="window.__DAYS_PATCH = d => d.id === 'd21' ? { ...d, workout_exercises: (d.workout_exercises || []).filter(w => ['Quads','Hamstrings','Glutes','Calves'].includes(w.exercises?.muscle_group)) } : d.day_index === 1 ? { ...d, day_index: 9 } : d;"
        ctx,pg,errs=await page(br, LEG+f"window.__MESO_PATCH = {json.dumps(HYB)}; window.__COND_LOGS = [];", '#/workout/d21'); await pg.wait_for_timeout(600)
        a=pg.locator('#hybridCardio [data-kind="accel"]')
        ok('hybrid: Accelerations uses the sprint logger (no RPE / % effort boxes)', await a.locator('[data-sprint]').count()==1 and await a.locator('[data-hf]').count()==0)
        await a.locator('#spKind').select_option('open_sprint'); await pg.wait_for_timeout(300)
        await a.locator('[data-rep="0"] [data-f="distance_m"]').fill('20'); await a.locator('[data-rep="0"] [data-f="time_s"]').fill('3.1'); await a.locator('[data-spsave]').click(); await pg.wait_for_timeout(900)
        r=await pg.evaluate(RPCS)
        ok('hybrid: saved on this workout, slot accel', r and r[-1]['session']['workout_day_id']=='d21' and r[-1]['session']['slot']=='accel' and r[-1]['session']['mesocycle_id']=='m1', r[-1]['session'] if r else r)
        w=await pg.evaluate("(window.__writes||[]).filter(x => x[0]==='conditioning_logs').map(x => x[1])")
        ok('hybrid: the day’s sprint row is marked (reps + distance) for the next-day check', any(x.get('kind')=='accel' and x.get('reps')==1 and abs((x.get('distance_m') or 0)-18.3)<0.05 for x in w), w)
        ok('hybrid: "Add a sprint / HIIT session" at the bottom', await pg.locator('#hybridCardio [data-extra-sprint]').count()==1)
        ok('no page errors (hybrid)', not errs, errs[:2]); await ctx.close()
        await br.close()
    srv.terminate()
asyncio.run(main())
fails=[r for r in R if r[0]=='FAIL']
for r in R: print(r[0], r[1], '' if r[0]=='PASS' else str(r[2])[:400])
print(f"{len(R)-len(fails)}/{len(R)} passed"); sys.exit(1 if fails else 0)
