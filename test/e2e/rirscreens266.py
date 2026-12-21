# v1.31.0 (owner, before the coordinated #95/#96 release): the overview, the week view and each workout read the SAME
# saved RIR prescription — for an active plan, a paused plan, a Hybrid plan, and a plan whose weeks are a mix of old and
# new targets (weeks a reconciliation left alone, or one that is delayed or stopped partway). An exercise added
# mid-plan takes the saved target of its kind, never a second number for the same week.
import os, re
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8866'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
ROWS="(t,k)=>(window.__rows||[]).filter(r=>r[0]===t&&r[1]===k).map(r=>r[2])"
# 5-week plan; the 1.31 schedule is 3·2·1·0·light. Saved targets deliberately differ from it in weeks 2 and 4
# (weeks 1–2 "old", 3–4 "new": a half-finished reconciliation), so any screen that recomputes would show it.
SAVED={1:3,2:3,3:1,4:1,5:4}
JS_RIR="window.__WE_RIR = w => ({1:3,2:3,3:1,4:1,5:4})[w] ?? 2;"
short=lambda r: 'to failure' if r<=0 else f"{r} rep{'' if r==1 else 's'} short"
async def ctxp(br, init, errs):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("try { localStorage.setItem('wl_warmup_seen','1'); localStorage.setItem('wl_whatsnew_seen:u1','9.9.9') } catch {};"+init)
    pg=await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); return ctx,pg
async def close_sheet(pg): await pg.evaluate("(()=>{const s=document.getElementById('sheet'); if(s){s.hidden=true;s.innerHTML='';}})()")
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox']); errs=[]
        for tag, patch in [('active', "{}"), ('paused', "{ status: 'paused' }"), ('hybrid', "{ goal: 'hybrid', variant: 'hybrid_soccer', hybrid: { start_week: 1 } }")]:
            ctx,pg=await ctxp(br, f"window.__WE_BY_DAY = true; {JS_RIR} window.__MESO_PATCH = {patch};", errs)
            await pg.goto(B+'#/meso/m1'); await pg.wait_for_timeout(1500)
            wk=await pg.locator('.weeks .week').all_inner_texts()
            for w in (1,2,3,4):
                t=[x for x in wk if x.startswith(f'Wk {w}')]
                others=[short(r) for r in {3,2,1,0} if r!=SAVED[w]]
                ok(f'{tag}: overview week {w} shows the saved {SAVED[w]}', bool(t) and short(SAVED[w]) in t[0] and not any(o in t[0] for o in others), t)
            t=[x for x in wk if x.startswith('Wk 5')]; ok(f'{tag}: light week still "light"', bool(t) and 'light' in t[0], t)
            for w in (2,3):
                await pg.goto(B+f'#/stats/workouts/{w}'); await pg.wait_for_timeout(1200)
                hd=' '.join(await pg.locator('b.grow.center').all_inner_texts())
                if tag=='paused':   # the week view belongs to the ACTIVE plan only: a paused plan has none to disagree
                    ok(f'paused: no week view (goes to History)', hd=='' and '#/history' in pg.url, pg.url); continue
                ok(f'{tag}: week view {w} header = saved {SAVED[w]} RIR', f'{SAVED[w]} RIR' in hd and not any(f'{r} RIR' in hd for r in {0,1,2,3} if r!=SAVED[w]), hd)
            for d,w,route in (('d21',2,''),('d31',3,'/view')):   # a later week opens through "Just look at …"
                await pg.goto(B+f'#/workout/{d}{route}'); await pg.wait_for_timeout(1300); await close_sheet(pg)
                metas=[m for m in await pg.locator('.card[data-we] .meta').all_inner_texts() if 'Cardio' not in m]
                ok(f'{tag}: workout {d} shows only the saved {SAVED[w]} for every lift', len(metas)>=3 and all(short(SAVED[w]) in m for m in metas), metas)
            await ctx.close()
        # Hybrid: legs saved at 3, upper body at 2 in the same week — every summary shows that saved range, and each
        # lift in the workout shows its own saved number
        ctx,pg=await ctxp(br, "window.__WE_BY_DAY = true; window.__WE_RIR = (w, r) => w === 5 ? 4 : (r?.exercises?.muscle_group === 'Quads' ? 3 : 2); window.__MESO_PATCH = { goal: 'hybrid', variant: 'hybrid_soccer', hybrid: { start_week: 1 } };", errs)
        await pg.goto(B+'#/meso/m1'); await pg.wait_for_timeout(1500)
        wk=await pg.locator('.weeks .week').all_inner_texts(); t=[x for x in wk if x.startswith('Wk 2')]
        ok('hybrid range: overview week 2 shows the saved 2–3', bool(t) and '2–3 reps short' in t[0], t)
        await pg.goto(B+'#/'); await pg.wait_for_timeout(1500)
        body=await pg.inner_text('body')
        ok('hybrid range: home "This week" shows the saved 2–3', 'This week: stop 2–3 reps short of failure' in body, re.findall(r'This week:[^\n]*', body))
        await pg.goto(B+'#/stats/workouts/2'); await pg.wait_for_timeout(1200)
        hd=' '.join(await pg.locator('b.grow.center').all_inner_texts())
        ok('hybrid range: week view header shows the saved 2–3 RIR', '2–3 RIR' in hd, hd)
        await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1300); await close_sheet(pg)
        metas=[m for m in await pg.locator('.card[data-we] .meta').all_inner_texts() if 'Cardio' not in m]
        ok('hybrid range: legs show 3, upper body 2 — inside the range every summary shows', any(m.startswith('Quads') and '3 reps short' in m for m in metas) and all(('3 reps short' if m.startswith('Quads') else '2 reps short') in m for m in metas), metas)
        await ctx.close()
        # an exercise added mid-plan takes the saved target of its kind (today and every later week), not the schedule's
        for tag, patch in [('active', "{}"), ('hybrid', "{ goal: 'hybrid', variant: 'hybrid_soccer', hybrid: { start_week: 1 } }")]:
            ctx,pg=await ctxp(br, f"window.__WE_BY_DAY = true; {JS_RIR} window.__MESO_PATCH = {patch};", errs)
            await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1300); await close_sheet(pg)
            await pg.click('#addEx'); await pg.wait_for_timeout(500)
            await pg.select_option('#axMuscle','Quads'); await pg.wait_for_timeout(200)
            await pg.locator('[data-ax-id]', has_text='Back Squat').click(); await pg.wait_for_timeout(200)
            await pg.click('[data-ax="future"]'); await pg.wait_for_timeout(900)
            ins=await pg.evaluate(f"({ROWS})('workout_exercises','insert')")
            flat=[r for x in ins for r in (x if isinstance(x,list) else [x])]
            wkOf=lambda r: int(re.match(r'd(\d)', r['workout_day_id']).group(1))
            got={wkOf(r): r['target_rir'] for r in flat}
            ok(f'{tag}: added lift today (week 2) takes the saved 3, not the schedule’s 2', got.get(2)==3, got)
            ok(f'{tag}: added lift in later weeks takes each week’s saved target', all(got.get(w)==SAVED[w] for w in (3,4,5) if w in got) and 3 in got and 4 in got, got)
            await ctx.close()
        ok('no page errors', not errs, errs[:3])
        await br.close()
    srv.terminate()
    for r in R: print(*r)
    f=sum(1 for r in R if r[0]=='FAIL'); print(f'RIR SCREENS TESTS: {len(R)-f}/{len(R)} passed'); sys.exit(1 if f else 0)
asyncio.run(main())
