# v1.22.7 (owner request): cardio after lifting; distance in miles to the tenth.
#  - a cardio exercise saved FIRST in the workout still shows after every lift (lifts keep their order)
#  - Hybrid Athlete: only the warm-up is above the lifts; sprints / jumps, then easy cardio / walk-jog, are in the
#    card below the last lift (v1.22.8, owner choice); the top card says where they went
#  - walk-jog distance typed as 1.6 (miles) is stored as 2575 m; an existing 2575 m shows as 1.6; sprints in yards
#  - the Cardio page distance steps by 0.1 and offers miles / km
import os, asyncio, subprocess, sys, json
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8859'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
HYB={'goal':'hybrid','hybrid':{'start_week':1,'phase_offset':6,'impact_cleared':True}}
CARDIO_FIRST="window.__WE_PATCH = w => w.exercises?.load_type === 'cardio' ? { ...w, position: 0 } : w;"
LEG="window.__DAYS_PATCH = d => d.id === 'd21' ? { ...d, workout_exercises: (d.workout_exercises || []).filter(w => ['Quads','Hamstrings','Glutes','Calves'].includes(w.exercises?.muscle_group)) } : d.day_index === 1 ? { ...d, day_index: 9 } : d;"
W="(window.__writes||[]).filter(x => x[0]==='conditioning_logs').map(x => x[1])"
async def page(br, init, url='#/workout/d21'):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("try { localStorage.setItem('wl_warmup_seen','1'); localStorage.setItem('wl_whatsnew_seen:u1','9.9.9') } catch {};"+init)
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(B+url); await pg.wait_for_timeout(1800); return ctx, pg, errs
ORDER="[...document.querySelectorAll('[data-we], #hybridCond, #hybridCardio')].map(e => e.id || (e.dataset.muscle === 'Cardio' ? 'CARDIO' : 'lift'))"
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        # 1. normal meso, cardio saved first → shown last
        ctx,pg,errs=await page(br, CARDIO_FIRST)
        o=await pg.evaluate(ORDER)
        ok('cardio saved first in the workout is shown after every lift', o and o[-1]=='CARDIO' and o.count('CARDIO')==1 and all(x=='lift' for x in o[:-1]), o)
        ok('no Hybrid cards on a normal meso', await pg.locator('#hybridCond, #hybridCardio').count()==0)
        ok('no page errors (normal)', not errs, errs[:2]); await ctx.close()
        # 2. Hybrid upper day: easy aerobic below the lifts
        ctx,pg,errs=await page(br, CARDIO_FIRST+f"window.__MESO_PATCH = {json.dumps(HYB)};")
        o=await pg.evaluate(ORDER)
        ok('hybrid: conditioning card on top, cardio exercise and "after lifting" card at the bottom', o[0]=='hybridCond' and o[-1]=='hybridCardio' and o[-2]=='CARDIO', o)
        ok('hybrid upper day: easy aerobic is in the bottom card', await pg.locator('#hybridCardio [data-kind="aerobic"]').count()==1 and await pg.locator('#hybridCond [data-kind="aerobic"]').count()==0)
        t=(await pg.locator('#hybridCond').inner_text()).lower()
        ok('top card says cardio is at the bottom', 'at the bottom' in t and 'after your lifts' in t, t[:300])
        box=pg.locator('#hybridCardio [data-kind="aerobic"]')
        await box.locator('[data-hf="minutes"]').fill('30'); await box.locator('[data-hsave]').click(); await pg.wait_for_timeout(700)
        w=await pg.evaluate(W)
        ok('logging from the bottom card saves', len(w)==1 and w[0]['kind']=='aerobic' and w[0]['minutes']==30, w)
        ok('no page errors (hybrid upper)', not errs, errs[:2]); await ctx.close()
        # 3. Hybrid leg day (cleared, phase 7): warm-up + accelerations on top, walk-jog at the bottom; miles / yards
        logs=[{'id':'c9','mesocycle_id':'m1','workout_day_id':'d21','kind':'walk_jog','minutes':15,'distance_m':2575,'performed_on':'2026-12-19','created_at':'2026-12-19T18:00:00Z'}]
        ctx,pg,errs=await page(br, LEG+f"window.__MESO_PATCH = {json.dumps(HYB)}; window.__COND_LOGS = {json.dumps(logs)};")
        ok('leg day: only the warm-up stays above the lifts', await pg.locator('#hybridCond [data-kind]').count()==1 and await pg.locator('#hybridCond [data-kind="warmup"]').count()==1)
        ok('leg day: accelerations are at the bottom, before the walk-jog', await pg.evaluate("[...document.querySelectorAll('#hybridCardio [data-kind]')].map(e => e.dataset.kind)")==['accel','walk_jog'])
        ok('leg day: walk-jog is in the bottom card', await pg.locator('#hybridCardio [data-kind="walk_jog"]').count()==1 and await pg.locator('#hybridCond [data-kind="walk_jog"]').count()==0)
        d=pg.locator('#hybridCardio [data-kind="walk_jog"] [data-hf="distance_m"]')
        ok('walk-jog distance asks for miles, in tenths', await d.get_attribute('placeholder')=='miles' and await d.get_attribute('step')=='0.1')
        ok('stored 2575 m shows as 1.6 miles', await d.input_value()=='1.6', await d.input_value())
        ok('accelerations read and ask in yards', 'yd' in await pg.locator('#hybridCardio [data-kind="accel"]').inner_text() and await pg.locator('#hybridCardio [data-kind="accel"] [data-hf="distance_m"]').get_attribute('placeholder')=='yd each')
        await d.fill('2.3'); await pg.locator('#hybridCardio [data-kind="walk_jog"] [data-hsave]').click(); await pg.wait_for_timeout(700)
        w=await pg.evaluate(W)
        ok('2.3 miles saved as 3701.5 m', len(w)==1 and abs(w[0]['distance_m']-3701.5)<0.2, w)
        a=pg.locator('#hybridCardio [data-kind="accel"]')
        await a.locator('[data-hf="reps"]').fill('5'); await a.locator('[data-hf="distance_m"]').fill('20'); await a.locator('[data-hsave]').click(); await pg.wait_for_timeout(700)
        w=await pg.evaluate(W)
        ok('5 × 20 yd saved as 18.3 m each', len(w)==2 and w[-1]['kind']=='accel' and abs(w[-1]['distance_m']-18.3)<0.05 and w[-1]['reps']==5, w)
        ok('no page errors (hybrid legs)', not errs, errs[:2]); await ctx.close()
        # 4. Cardio page: miles in tenths
        ctx,pg,errs=await page(br, '', '#/cardio')
        ok('Cardio page: distance steps by 0.1', await pg.locator('[name="dist"]').get_attribute('step')=='0.1')
        ok('Cardio page: miles first, no metres', (await pg.locator('[name="du"] option').all_inner_texts())==['miles','km'])
        ok('no page errors (cardio)', not errs, errs[:2]); await ctx.close()
        await br.close()
    srv.terminate()
asyncio.run(main())
fails=[r for r in R if r[0]=='FAIL']
for r in R: print(r[0], r[1], '' if r[0]=='PASS' else str(r[2])[:400])
print(f"{len(R)-len(fails)}/{len(R)} passed"); sys.exit(1 if fails else 0)
