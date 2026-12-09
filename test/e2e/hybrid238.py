# v1.22.0 (owner request 2026-12-09): a Hybrid Athlete version of a meso.
#  - meso page: "Make a Hybrid Athlete version…" → preview first (dry run only, nothing written)
#  - preview: what's copied, same exercises/order, per-muscle table, guide-mode toggle, clearance text
#  - create: one fork call; every planned lift keeps ≥1 set, RIR ≥2, no set above the source
#  - an existing hybrid version is opened, not duplicated
#  - paused meso → "Switch to this program" → switch_mesocycle
#  - hybrid meso page: lineage, no second fork button, impact clearance needs a confirm
#  - hybrid workout: conditioning card, logging, next-day symptoms, "worse" pauses impact
#  - a normal meso's workout has no conditioning card
#  - Hybrid Athlete is a goal (mode): pick it when building a meso by hand → saved as goal 'hybrid', legs/core 3 RIR,
#    upper ≥2; that meso gets the conditioning card and the mode card, with no fork lineage
#  - feedback drivers: the same rating that adds sets in a hypertrophy meso holds them in Hybrid Athlete mode, and says why
#  - no page errors
import os, asyncio, subprocess, sys, json, re
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8848'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
HYB={'variant':'hybrid_soccer','forked_from':'m0','fork_cutoff':'2026-12-09T18:00:00Z','hybrid':{'start_week':1,'phase_offset':0,'impact_cleared':False,'volume_mode':'percent'}}
LEG={'Quads','Hamstrings','Glutes','Calves','Abs'}
MUSCLE=dict(re.findall(r"ex\('(\w+)','[^']*','(\w+)'", MOCK))
FB=open(HERE+'/feedback216.py').read().split('FIX = """')[1].split('"""')[0]
ORIG=[{'id':'m0','name':'Whole Body Meso A','weeks':5,'days_per_week':4,'status':'paused','focus':'whole','priorities':{}}]
async def ctxp(br, init='', errs=None):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("try { localStorage.setItem('wl_warmup_seen','1'); localStorage.setItem('wl_whatsnew_seen:u1','9.9.9') } catch {}; window.__WE_BY_DAY = true;"+init)
    pg=await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)) if errs is not None else None); return ctx, pg
rpcs = lambda pg, fn: pg.evaluate(f"(window.__rpcs||[]).filter(r => r.fn === '{fn}').map(r => r.args)")
writes = lambda pg, t: pg.evaluate(f"(window.__writes||[]).filter(w => w[0] === '{t}').map(w => w[1])")
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox']); errs=[]
        # 1. normal meso → preview → create
        ctx,pg=await ctxp(br, errs=errs); await pg.goto(B+'#/meso/m1'); await pg.wait_for_timeout(1500)
        btn=pg.locator('#forkHyb')
        ok('normal meso: "Make a Hybrid Athlete version…" shown', await btn.count()==1)
        ok('normal meso: no hybrid card', 'Hybrid Athlete ·' not in await pg.locator('main, body').first.inner_text())
        await btn.click(); await pg.wait_for_timeout(800)
        sh=pg.locator('#sheet:not([hidden])'); t=await sh.inner_text() if await sh.count() else ''
        ok('preview opens', 'Hybrid Athlete version of Whole Body Meso A' in t, t[:200])
        ok('preview: copied counts from the dry run', '20 workouts' in t and '31 logged sets' in t, t[:600])
        ok('preview: same exercises, same order', 'Same exercises, same order, same days' in t)
        ok('preview: per-muscle table', await sh.locator('.hyb-table tbody tr').count()>=2)
        ok('preview: clearance wording (the app is not medical clearance)', re.search(r'clear', t, re.I) is not None)
        d=await rpcs(pg,'fork_mesocycle')
        ok('preview = one dry run only', len(d)==1 and d[0]['p'].get('dry_run') is True, d)
        ok('preview writes nothing', not await pg.evaluate("(window.__writes||[]).length"))
        before=await sh.locator('.hyb-table').inner_text()
        await sh.locator('[data-mode="guide"]').click(); await pg.wait_for_timeout(300)
        ok('guide-mode toggle redraws', await pg.locator('#sheet:not([hidden]) [data-mode="guide"].on').count()==1)
        await pg.locator('#sheet:not([hidden]) [data-mode="retain"]').click(); await pg.wait_for_timeout(300)
        ok('back to "Keep the most muscle": same table as before', await pg.locator('#sheet:not([hidden]) .hyb-table').inner_text()==before)
        await pg.locator('#sheet:not([hidden]) #fkGo').click(); await pg.wait_for_timeout(1200)
        d=await rpcs(pg,'fork_mesocycle'); c=d[-1]['p'] if len(d)==2 else {}
        ok('create: second fork call, not a dry run', len(d)==2 and not c.get('dry_run'), d[-1:] )
        ok('create: same key as the preview (idempotent)', c.get('key')==d[0]['p']['key'])
        ok('create: uses the preview cutoff', c.get('cutoff')=='2026-12-09T18:00:00Z')
        plan=c.get('plan') or []
        ok('create: a plan for the unstarted lifts', len(plan)>0, len(plan))
        ok('create: every lift keeps ≥1 set', all(r['target_sets']>=1 for r in plan), plan[:3])
        ok('create: RIR never below 2', all(r['target_rir']>=2 for r in plan), plan[:3])
        ok('create: named "<meso> — Hybrid Athlete"', c.get('name')=='Whole Body Meso A — Hybrid Athlete', c.get('name'))
        ok('create: "Keep the most muscle" is the default', (c.get('hybrid') or {}).get('volume_mode')=='retain', c.get('hybrid'))
        ok('create: hybrid settings start at phase 1, impact off', (c.get('hybrid') or {}).get('phase_offset')==0 and (c.get('hybrid') or {}).get('impact_cleared') is False, c.get('hybrid'))
        ok('create: goes to the new meso', pg.url.endswith('#/meso/m9'), pg.url)
        await ctx.close()
        # 2. a hybrid version already exists → open it, no second create
        ctx,pg=await ctxp(br, "window.__FORK_DRY = { id: 'm9', existing: true };", errs); await pg.goto(B+'#/meso/m1'); await pg.wait_for_timeout(1500)
        await pg.locator('#forkHyb').click(); await pg.wait_for_timeout(1000)
        ok('existing hybrid: opened, not created again', pg.url.endswith('#/meso/m9') and len(await rpcs(pg,'fork_mesocycle'))==1)
        await ctx.close()
        # 3. database without the update → plain message, nothing written
        ctx,pg=await ctxp(br, "window.__RPC_ERR = { fork_mesocycle: { message: 'Could not find the function public.fork_mesocycle' } };", errs); await pg.goto(B+'#/meso/m1'); await pg.wait_for_timeout(1500)
        await pg.locator('#forkHyb').click(); await pg.wait_for_timeout(800)
        ok('no database update yet: friendly message', 'database update' in await pg.locator('body').inner_text())
        ok('…and no preview sheet', await pg.locator('#sheet:not([hidden]) #fkGo').count()==0)
        await ctx.close()
        # 4. paused meso → switch
        ctx,pg=await ctxp(br, "window.__MESO_PATCH = { status: 'paused' };", errs); await pg.goto(B+'#/meso/m1'); await pg.wait_for_timeout(1500)
        ok('paused meso: "Switch to this program"', await pg.locator('#swTo').count()==1)
        await pg.locator('#swTo').click(); await pg.wait_for_timeout(800)
        s=await rpcs(pg,'switch_mesocycle')
        ok('switch calls switch_mesocycle for this meso', s==[{'p_to':'m1'}], s)
        await pg.goto(B+'#/mesos'); await pg.wait_for_timeout(1200)
        ok('meso list has a Paused group', 'paused' in (await pg.locator('h2').all_inner_texts().__await__() if False else ' '.join(await pg.locator('h2').all_inner_texts())).lower())
        await ctx.close()
        # 5. hybrid meso page
        init=f"window.__MESO_PATCH = {json.dumps(HYB)}; window.__MESO_EXTRA = {json.dumps(ORIG)};"
        ctx,pg=await ctxp(br, init, errs); await pg.goto(B+'#/meso/m1'); await pg.wait_for_timeout(1500)
        t=await pg.locator('body').inner_text()
        ok('hybrid meso: lineage to the original', 'Hybrid Athlete' in t and await pg.locator('a[href="#/meso/m0"]').count()>=1, t[:300])
        ok('hybrid meso: no second fork button', await pg.locator('#forkHyb').count()==0)
        pg.once('dialog', lambda dg: asyncio.ensure_future(dg.dismiss()))
        await pg.locator('#hybClear').click(); await pg.wait_for_timeout(400)
        ok('clearance: cancelling the confirm leaves it off', not await pg.locator('#hybClear').is_checked() and not await writes(pg,'mesocycles'))
        pg.once('dialog', lambda dg: asyncio.ensure_future(dg.accept()))
        await pg.locator('#hybClear').check(); await pg.wait_for_timeout(600)
        w=await writes(pg,'mesocycles')
        ok('clearance: confirmed → saved on the meso', len(w)==1 and w[0]['hybrid']['impact_cleared'] is True and w[0]['hybrid']['start_week']==1, w)
        await ctx.close()
        # 6. hybrid workout: conditioning card + logging
        ctx,pg=await ctxp(br, init, errs); await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1800)
        card=pg.locator('#hybridCond [data-cond]')
        ok('hybrid workout: conditioning card', await card.count()==1)
        t=await card.inner_text() if await card.count() else ''
        ok('phase shown', re.search(r'phase \d', t) is not None, t[:200])
        ok('impact not cleared: no accelerations or jumps', await card.locator('[data-kind="accel"], [data-kind="plyo"]').count()==0)
        ok('lifting still there below', await pg.locator('.ex, [data-we]').count()>0)
        # v1.22.4: easy aerobic is AFTER lifting — its own card below the last exercise
        after=pg.locator('#hybridCondAfter [data-cond-after]')
        order=await pg.evaluate("(() => { const a = document.querySelector('#hybridCondAfter [data-cond-after]'), we = [...document.querySelectorAll('.card[data-we]')].pop(); return !!a && !!we && !!(we.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING); })()")
        ok('upper day: easy aerobic is in an "after lifting" card below the last exercise', await after.count()==1 and order and await after.locator('[data-kind="aerobic"]').count()==1, order)
        ok('…and the top card says so instead of listing it', 'after your last exercise' in t, t[:300])
        k='aerobic'
        box=after.locator(f'[data-kind="{k}"]')
        ok('aerobic has an optional RPM field for bikes', await box.locator('[data-hf="rpm"]').count()==1)
        await box.locator('[data-hf="rpm"]').fill('85')
        await box.locator('[data-hf="minutes"]').fill('25')
        if await box.locator('[data-hf="session_rpe"]').count(): await box.locator('[data-hf="session_rpe"]').fill('4')
        await box.locator('[data-hsave]').click(); await pg.wait_for_timeout(800)
        w=await writes(pg,'conditioning_logs')
        ok('logging saves one conditioning row (with RPM 85)', len(w)==1 and w[0]['minutes']==25 and w[0]['kind']==k and w[0]['workout_day_id']=='d21' and w[0].get('rpm')==85, w)
        box=pg.locator('#hybridCondAfter [data-kind="aerobic"]')
        await box.locator('[data-hf="rpm"]').fill('400'); await box.locator('[data-hsave]').click(); await pg.wait_for_timeout(400)
        ok('RPM 400 is refused before saving', len(await writes(pg,'conditioning_logs'))==1)
        await box.locator('[data-hf="rpm"]').fill('')
        if await box.locator('[data-hf="session_rpe"]').count():
            await box.locator('[data-hf="session_rpe"]').fill('14'); await box.locator('[data-hsave]').click(); await pg.wait_for_timeout(500)
            ok('RPE over 10 is refused before saving', len(await writes(pg,'conditioning_logs'))==1)
        await ctx.close()
        # 7. next-day symptoms
        logs=[{'id':'c1','mesocycle_id':'m1','workout_day_id':'d11','kind':'walk_jog','next_day':None,'performed_on':'2026-12-07','created_at':'2026-12-07T18:00:00Z'}]
        ctx,pg=await ctxp(br, init+f"window.__COND_LOGS = {json.dumps(logs)};", errs); await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1800)
        ok('asks how you felt the day after', await pg.locator('#ndAsk').count()==1)
        await pg.locator('#ndAsk [data-nd="2"]').click(); await pg.wait_for_timeout(800)
        w=await writes(pg,'conditioning_logs')
        ok('"Worse" saves next_day = 2 on that session', any(x.get('next_day')==2 for x in w), w)
        await ctx.close()
        # 8. cleared, later phase, but worse recently → impact paused
        from datetime import date, timedelta
        hy={**HYB,'hybrid':{**HYB['hybrid'],'impact_cleared':True,'phase_offset':6}}
        logs=[{'id':'c1','mesocycle_id':'m1','workout_day_id':'d11','kind':'accel','next_day':2,'performed_on':(date.today()-timedelta(days=1)).isoformat(),'created_at':'2026-12-08T18:00:00Z'}]
        ctx,pg=await ctxp(br, f"window.__MESO_PATCH = {json.dumps(hy)}; window.__MESO_EXTRA = {json.dumps(ORIG)}; window.__COND_LOGS = {json.dumps(logs)};", errs); await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1800)
        t=await pg.locator('#hybridCond').inner_text()
        ok('worse after impact: "Impact paused"', 'Impact paused' in t, t[:300])
        ok('…and no accelerations or jumps today', await pg.locator('#hybridCond [data-kind="accel"], #hybridCond [data-kind="plyo"]').count()==0)
        await ctx.close()
        # same but fine → impact work appears
        logs[0]['next_day']=0
        # d21 is this week's only leg day (the mock ignores the week filter, so other weeks' Day 1 rows are moved out of the way)
        LEG="window.__DAYS_PATCH = d => d.id === 'd21' ? { ...d, workout_exercises: (d.workout_exercises || []).filter(w => ['Quads','Hamstrings','Glutes','Calves'].includes(w.exercises?.muscle_group)) } : d.day_index === 1 ? { ...d, day_index: 9 } : d;"
        ctx,pg=await ctxp(br, LEG+f"window.__MESO_PATCH = {json.dumps(hy)}; window.__MESO_EXTRA = {json.dumps(ORIG)}; window.__COND_LOGS = {json.dumps(logs)};", errs); await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1800)
        ok('leg day: warm-up and sprints before lifting, walk-jog after', await pg.locator('#hybridCond [data-kind="warmup"]').count()==1 and await pg.locator('#hybridCondAfter [data-kind="walk_jog"]').count()==1 and await pg.locator('#hybridCond [data-kind="walk_jog"]').count()==0)
        box=pg.locator('#hybridCondAfter [data-kind="walk_jog"]')
        if await box.count():
            ph=await box.locator('[data-hf="distance_m"]').get_attribute('placeholder'); st=await box.locator('[data-hf="distance_m"]').get_attribute('step')
            ok('walk-jog distance in miles, to the tenth (pound user)', ph=='miles' and st=='0.1', (ph, st))
            await box.locator('[data-hf="minutes"]').fill('15'); await box.locator('[data-hf="distance_m"]').fill('1.6'); await box.locator('[data-hsave]').click(); await pg.wait_for_timeout(700)
            w=[x for x in await writes(pg,'conditioning_logs') if x.get('kind')=='walk_jog']
            ok('1.6 miles is stored as metres (2575)', w and abs(w[-1]['distance_m']-2575.0)<0.06, w[-1:])
        await ctx.close()
        logs2=logs+[{'id':'c9','mesocycle_id':'m1','workout_day_id':'d21','kind':'walk_jog','minutes':15,'distance_m':2575,'performed_on':'2026-12-09','created_at':'2026-12-09T18:00:00Z'}]
        ctx,pg=await ctxp(br, LEG+f"window.__MESO_PATCH = {json.dumps(hy)}; window.__MESO_EXTRA = {json.dumps(ORIG)}; window.__COND_LOGS = {json.dumps(logs2)};", errs); await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1800)
        if True:
            ok('2575 m logged → shown as 1.6 miles', await pg.locator('#hybridCondAfter [data-kind="walk_jog"] [data-hf="distance_m"]').input_value()=='1.6')
        else: ok('walk-jog item present on a cleared first leg day', False)
        ac=pg.locator('#hybridCond [data-kind="accel"]')
        if await ac.count():
            t=await ac.inner_text()
            ok('sprint tips in yards, not metres', ' yd' in t and ' m ' not in t, t[:160])
            ok('sprint distance field in yards', await ac.locator('[data-hf="distance_m"]').get_attribute('placeholder')=='yd each')
        ok('cleared, feeling fine, leg day (phase 7+): accelerations offered', await pg.locator('#hybridCond [data-kind="accel"], #hybridCond [data-kind="plyo"]').count()>=1, (await pg.locator('#hybridCond').inner_text())[:300])
        await ctx.close()
        # 9. normal meso workout: no card
        ctx,pg=await ctxp(br, '', errs); await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1500)
        ok('normal meso workout: no conditioning card', await pg.locator('#hybridCond').count()==0)
        await ctx.close()
        # 10. build a meso by hand in Hybrid Athlete mode
        ctx,pg=await ctxp(br, '', errs); await pg.goto(B+'#/new'); await pg.wait_for_timeout(1000)
        hb=pg.locator('[data-goal="hybrid"]')
        ok('builder: Hybrid Athlete is one of the modes', await hb.count()==1 and await pg.locator('[data-goal]').count()==4)
        await hb.click(); await pg.wait_for_timeout(200)
        t=await pg.inner_text('main')
        ok('builder: the mode explains itself', 'Build and keep muscle' in t and await pg.locator('a[href="#/learn/hybrid"]').count()==1, t[:300])
        await pg.fill('#name','Sport block'); await pg.click('#next'); await pg.wait_for_timeout(800)
        if await pg.locator('#propNo').count(): await pg.click('#propNo'); await pg.wait_for_timeout(300)
        if await pg.locator('#fillLeft').count(): await pg.click('#fillLeft'); await pg.wait_for_timeout(300)
        await pg.evaluate("[...document.querySelectorAll('[data-se]')].forEach(s=>{ if(!s.value && s.options.length>1){ s.value=s.options[1].value; s.dispatchEvent(new Event('change')); } })")
        await pg.evaluate("[...document.querySelectorAll('[data-rm]')].reverse().forEach(b=>{ const s=document.querySelector(`[data-se=\"${b.dataset.rm}\"]`); if(s && !s.value) b.click(); })")
        await pg.click('#create'); await pg.wait_for_timeout(900)
        c=(await pg.evaluate("(window.__creates||[]).pop()") or {}).get('p',{})
        ok('created with goal hybrid', c.get('goal')=='hybrid', c.get('goal'))
        ex=[(d['week'],x) for d in c.get('days',[]) if d['week']<c.get('weeks',5) for x in d['exercises'] if MUSCLE.get(x['exercise_id'])!='Cardio']
        legs=[x['target_rir'] for w,x in ex if MUSCLE.get(x['exercise_id']) in LEG]; up=[x['target_rir'] for w,x in ex if MUSCLE.get(x['exercise_id']) and MUSCLE.get(x['exercise_id']) not in LEG]
        ok('hand-built: legs/core 3 reps short every hard week', legs and all(r==3 for r in legs), legs[:8])
        ok('hand-built: upper body never below 2', up and all(r>=2 for r in up), up[:8])
        await ctx.close()
        # 11. a hand-built hybrid meso (goal only, no fork): mode card + conditioning, no lineage sentence
        ctx,pg=await ctxp(br, "window.__MESO_PATCH = { goal: 'hybrid' };", errs); await pg.goto(B+'#/meso/m1'); await pg.wait_for_timeout(1500)
        t=await pg.locator('body').inner_text()
        ok('hand-built hybrid: mode card, no "shared history" line, no fork button', 'Hybrid Athlete mode' in t and 'shared history' not in t and await pg.locator('#forkHyb').count()==0, t[:300])
        await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1800)
        ok('hand-built hybrid: conditioning card on the workout', await pg.locator('#hybridCond [data-cond]').count()==1)
        ok('hand-built hybrid: the mode tip on the workout', 'Hybrid Athlete.' in await pg.locator('body').inner_text())
        await ctx.close()
        # 12. feedback drivers: same recovery answer, hypertrophy vs Hybrid Athlete
        async def adj(goal):
            # a Chest stall two sessions running with good recovery and an easy workload → the engine asks for +1 set
            fx=FB.replace("workload: 1, joint_pain: 0, pump: 2, performance: 0","workload: 0, joint_pain: 0, pump: 1, performance: 0").replace("return rpcOk || wrote ? [] : [__row];","return rpcOk || wrote ? [] : [{ ...__row, id: 'mf0', soreness: 0, adjusted: true, workout_days: { ...__row.workout_days, completed_at: '2026-11-03T18:00:00Z' } }, __row];")
            fx+="window.__WE_PATCH = w => !w.workout_days ? w : ['w1', 'w2'].includes(w.id) ? { ...w, target_sets: 2 } : { ...w, target_sets: 1, workout_day_id: 'd21', workout_days: { ...w.workout_days, id: 'd21', week: 2 } };"
            ctx,pg=await ctxp(br, fx+(f"window.__MESO_PATCH = {{ goal: '{goal}' }};" if goal else ''), errs)
            await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1300)
            if not await pg.get_by_text('Before you start').count(): await ctx.close(); return None, ''
            await pg.locator('[data-k="soreness"][data-m="Chest"][data-v="0"], [data-k="soreness"][data-m="Chest"]').first.click()
            await pg.click('#go'); await pg.wait_for_timeout(1500)
            r=await pg.evaluate("(window.__rpcs||[]).filter(r => r.fn === 'apply_feedback_adjustment').map(r => r.args.p_changes)")
            toast=await pg.evaluate("[...document.querySelectorAll('.toast, [role=status]')].map(e => e.textContent).join(' | ')")
            wes=await pg.evaluate("Object.fromEntries([...document.querySelectorAll('.card[data-we]')].map(c => [c.dataset.we, 0]))")
            await ctx.close(); return (r[0] if r else None), toast
        base,_=await adj(None); hyb,toast=await adj('hybrid')
        cur={'w1':2,'w2':2,'w3':1,'w4':1,'w5':1}
        grew=lambda ch: [c for c in (ch or []) if c.get('target_sets') is not None and c['target_sets']>cur.get(c['id'].split('_')[0], 99)]
        ok('hypertrophy: this rating adds sets (the test means something)', bool(grew(base)), base)
        ok('Hybrid Athlete: the same rating adds none', hyb is not None and not grew(hyb), hyb)
        ok('Hybrid Athlete: the coach note says why', 'Hybrid Athlete: sets don’t go up automatically' in toast, toast[:240])
        ok('no page errors', not errs, errs[:3])
        await br.close()
    srv.terminate()
    for r in R: print(*r)
    f=[r for r in R if r[0]=='FAIL']
    print(f'HYBRID238 {"PASSED" if not f else "FAILED"} ({len(R)-len(f)}/{len(R)})'); sys.exit(1 if f else 0)
asyncio.run(main())
