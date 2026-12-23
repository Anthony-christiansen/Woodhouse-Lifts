# v1.34.0 (owner brief 2026-12-22 "Conditioning, HIIT & Plyometrics"): drills logged with the numbers that measure them.
#  CAT-01  the dropdown has the brief's drills in four groups; each has an info line
#  LOG-01  time-only (toe taps: seconds, count optional), count-only (snap-downs: reps), either (pogo: jumps, seconds or both)
#  LOG-02  "+ interval" keeps settings, never pre-completes the next row (a carried time is a hint, not a value)
#  REG-01  several drills in one workout: Save adds a new session; Edit changes exactly that one; the type can't be
#          changed under a saved session (no silent overwrite)
#  invalid / partial rows are named inline and never saved; jump rope intervals can be saved time-only (defect 1)
#  HYB-01  a footwork drill or jump-rope session from the Cardio page counts for Hybrid's next-day check; bike HIIT doesn't
#  Hybrid jumps item: the jump list only, sets of jumps, no RPE box; marks the day's jumps row; an older RPE row stays shown
#  HIST-01 History and the week's Cardio page list drill sessions as logged
#  SYNC-01 offline: saved on this phone, listed as waiting, reopened with the same client_key (no duplicate)
#  UX-01   320 px: no sideways scroll; every input labelled
import os, asyncio, subprocess, sys, json, re
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8870'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
RPCS="(window.__rpcs||[]).filter(r => r.fn==='save_activity_session').map(r => r.args.p)"
SHOTS=os.environ.get('SHOTS')
async def page(br, init='', url='#/cardio', w=390):
    ctx=await br.new_context(viewport={'width':w,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("try { localStorage.setItem('wl_warmup_seen','1'); localStorage.setItem('wl_whatsnew_seen:u1','9.9.9') } catch {};"+init)
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.dialogs=[]; pg.on('dialog', lambda d: (pg.dialogs.append(d.message), asyncio.ensure_future(d.accept())))   # "Switch type? … will be cleared": yes
    await pg.goto(B+url); await pg.wait_for_timeout(1600); return ctx, pg, errs
async def openlog(pg): await pg.click('#sprintCard summary'); await pg.wait_for_timeout(800)
async def kind(pg, k, root='body'): await pg.locator(f'{root} #spKind').select_option(k); await pg.wait_for_timeout(300)
async def labels(pg, root='body'): return await pg.evaluate(f"[...document.querySelector('{root}').querySelectorAll('.sp-row[data-rep=\"0\"] .sp-f span')].map(s => s.textContent)")
async def toast(pg): return ' '.join(await pg.locator('#toast, .toast').all_inner_texts())
async def shot(pg, name):
    if SHOTS: await pg.screenshot(path=os.path.join(SHOTS, name), full_page=True)
HYB={'goal':'hybrid','hybrid':{'start_week':1,'phase_offset':6,'impact_cleared':True}}
LEG="window.__DAYS_PATCH = d => d.id === 'd21' ? { ...d, workout_exercises: (d.workout_exercises || []).filter(w => ['Quads','Hamstrings','Glutes','Calves'].includes(w.exercises?.muscle_group)) } : d.day_index === 1 ? { ...d, day_index: 9 } : d;"
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        # ---------- CAT-01 + LOG-01 (time-only) + LOG-02 ----------
        ctx,pg,errs=await page(br, "localStorage.setItem('wl_sprint_kind','bench_toe_taps');")
        await openlog(pg)
        groups=await pg.evaluate("Object.fromEntries([...document.querySelectorAll('#spKind optgroup')].map(g => [g.label, [...g.querySelectorAll('option')].map(o => o.value)]))")
        ok('four groups + Other', list(groups)==['Running sprints','Machine & HIIT','Footwork & agility','Jumps & landings','Other'] and groups['Other']==['custom'], list(groups))
        need=['bench_toe_taps','high_knees','lateral_shuffle','fast_feet','agility_ladder','quick_steps']
        ok('footwork & agility drills offered', all(k in groups.get('Footwork & agility',[]) for k in need), groups.get('Footwork & agility'))
        ok('jump / hop drills offered', all(k in groups.get('Jumps & landings',[]) for k in ['pogo_jumps','lateral_line_hops','lateral_bound','snap_down','box_jump','broad_jump','tuck_jump','single_leg_hops']))
        ok('jump rope & burpees under Machine & HIIT', all(k in groups.get('Machine & HIIT',[]) for k in ['jump_rope_hiit','burpee_hiit','assault_bike_sprint']))
        ok('toe taps: seconds + an optional count, nothing else', await labels(pg)==['sec','taps (optional)'], await labels(pg))
        ok('an info line explains the drill', await pg.locator('[data-spinfo] summary').count()==1 and 'step' in (await pg.locator('[data-spinfo]').text_content()).lower())
        ok('rows are intervals', '+ interval' in await pg.locator('[data-addrep]').inner_text() and await pg.locator('.sp-row[data-rep="0"]').get_attribute('aria-label')=='Interval 1')
        ok('no RPE / % effort in the form', await pg.locator('[data-sprint] [data-f="session_rpe"], [data-sprint] [data-f="effort_pct"]').count()==0)
        await pg.fill('[data-rep="0"] [data-f="duration_s"]','30'); await pg.click('[data-addrep]'); await pg.wait_for_timeout(200)
        v=await pg.input_value('[data-rep="1"] [data-f="duration_s"]'); phd=await pg.get_attribute('[data-rep="1"] [data-f="duration_s"]','placeholder')
        ok('LOG-02: the next interval is NOT pre-filled with a result (30 shown as a hint)', v=='' and phd=='30', (v, phd))
        await pg.fill('[data-rep="1"] [data-f="duration_s"]','30'); await shot(pg, 'drill-timed-390.png')
        await pg.click('[data-spsave]'); await pg.wait_for_timeout(700)
        r=await pg.evaluate(RPCS)
        s=r[0]['session'] if r else {}; g=r[0]['segments'] if r else []
        ok('time-only drill saved: 2 intervals × 30 s, no count invented', len(r)==1 and s.get('modality')=='bench_toe_taps' and s.get('reps')==2 and [x.get('duration_s') for x in g]==[30,30] and all('reps' not in x for x in g) and s.get('contacts') is None, (s, g))
        ok('saved: athletic, drill mode, slot sprint, a client_key', s.get('category')=='athletic' and s.get('mode')=='drill' and s.get('slot')=='sprint' and len(r[0]['client_key'])==36 if r else False)
        ok('toast says what was saved', '2 intervals' in await toast(pg), await toast(pg))
        # ---------- REG-01: a second, different drill is a NEW session ----------
        ok('after saving, the logger is ready for another drill', await pg.locator('[data-saved] .sp-saved-row').count()==1 and await pg.locator('#spKind').is_enabled())
        await kind(pg, 'pogo_jumps')
        ok('pogo: seconds and jumps (either)', await labels(pg)==['sec','jumps'], await labels(pg))
        await pg.fill('[data-rep="0"] [data-f="reps"]','10'); await pg.click('[data-addrep]'); await pg.wait_for_timeout(200)
        ok('next set: jumps not copied', await pg.input_value('[data-rep="1"] [data-f="reps"]')=='')
        await pg.fill('[data-rep="1"] [data-f="reps"]','10'); await pg.click('[data-spsave]'); await pg.wait_for_timeout(700)
        r=await pg.evaluate(RPCS)
        ok('second drill = a second session (new client_key), first one untouched', len(r)==2 and r[1]['client_key']!=r[0]['client_key'] and r[1]['session']['modality']=='pogo_jumps' and r[1]['session']['contacts']==20, [x['session'].get('modality') for x in r])
        ok('both listed as logged here', await pg.locator('[data-saved] .sp-saved-row').count()==2 and '20 jumps' in await pg.locator('[data-saved]').inner_text())
        await pg.locator('[data-spedit]').first.click(); await pg.wait_for_timeout(500)
        ok('Edit reopens that drill with its numbers; type locked', await pg.locator('#spKind').is_disabled() and await pg.eval_on_selector('#spKind','s => s.value')=='bench_toe_taps' and await pg.input_value('[data-rep="1"] [data-f="duration_s"]')=='30' and 'Editing' in await pg.locator('[data-editing]').inner_text())
        await pg.fill('[data-rep="1"] [data-f="duration_s"]','25'); await pg.click('[data-spsave]'); await pg.wait_for_timeout(700)
        r=await pg.evaluate(RPCS)
        ok('Update changes exactly that session (same client_key, same type)', len(r)==3 and r[2]['client_key']==r[0]['client_key'] and r[2]['session']['modality']=='bench_toe_taps' and [x['duration_s'] for x in r[2]['segments']]==[30,25], r[2] if len(r)>2 else r)
        ok('no page errors (cardio)', not errs, errs[:2]); await ctx.close()
        # ---------- LOG-01 count-only, partial / invalid rows, jump rope time-only, single leg ----------
        ctx,pg,errs=await page(br, "localStorage.setItem('wl_sprint_kind','snap_down');")
        await openlog(pg)
        ok('snap-downs: reps only — no time box, no 0–2 box', await labels(pg)==['reps'], await labels(pg))
        await kind(pg, 'box_jump')
        await pg.fill('[data-rep="0"] [data-f="height_cm"]','30'); await pg.wait_for_timeout(150)
        ok('a started set says what it still needs', 'needs jumps' in await pg.locator('[data-rep="0"] [data-out]').inner_text())
        await pg.click('[data-spsave]'); await pg.wait_for_timeout(500)
        ok('…and is not saved', len(await pg.evaluate(RPCS))==0 and 'still needs jumps' in await toast(pg), await toast(pg))
        await kind(pg, 'pogo_jumps')
        ok('switching type asks before clearing numbers it doesn’t use (box height)', any('cleared' in m for m in pg.dialogs), pg.dialogs)
        await pg.fill('[data-rep="0"] [data-f="reps"]','2.5'); await pg.wait_for_timeout(150)
        ok('fractional jumps are refused inline', 'whole number' in await pg.locator('[data-rep="0"] [data-out]').inner_text())
        await pg.click('[data-spsave]'); await pg.wait_for_timeout(500)
        ok('…and not saved', len(await pg.evaluate(RPCS))==0)
        await kind(pg, 'single_leg_hops')
        await pg.fill('[data-rep="0"] [data-f="reps"]','8'); await pg.click('[data-spsave]'); await pg.wait_for_timeout(500)
        ok('single-leg hops need a leg', len(await pg.evaluate(RPCS))==0 and 'left or right' in await toast(pg), await toast(pg))
        await pg.select_option('[data-rep="0"] [data-f="side"]','left'); await pg.click('[data-spsave]'); await pg.wait_for_timeout(600)
        r=await pg.evaluate(RPCS)
        ok('…saved once a leg is chosen', len(r)==1 and r[0]['segments'][0].get('side')=='left' and r[0]['segments'][0].get('reps')==8, r)
        await kind(pg, 'jump_rope_hiit')
        ok('jump rope: seconds and skips', await labels(pg)==['sec','skips'], await labels(pg))
        await pg.fill('[data-rep="0"] [data-f="duration_s"]','45'); await pg.click('[data-spsave]'); await pg.wait_for_timeout(600)
        r=await pg.evaluate(RPCS)
        ok('regression: jump rope intervals save time-only (used to be impossible)', len(r)==2 and r[1]['session']['modality']=='jump_rope_hiit' and r[1]['segments'][0]['duration_s']==45, r[1:] )
        await kind(pg, 'assault_bike_sprint'); await shot(pg, 'drill-machine-390.png')
        ok('machine HIIT unchanged: watts / RPM, rows are intervals', 'watts' in await labels(pg) and '+ interval' in await pg.locator('[data-addrep]').inner_text())
        await kind(pg, 'open_sprint')
        ok('running sprints unchanged: yards + time, rows are sprints', await labels(pg)==['yd','sec'] and '+ sprint' in await pg.locator('[data-addrep]').inner_text())
        ok('no page errors (rows)', not errs, errs[:2]); await ctx.close()
        # ---------- HYB-01: footwork / jump rope sessions count for the next-day check; bike HIIT doesn't ----------
        for mod, cat, expect in [('bench_toe_taps','athletic',True), ('jump_rope_hiit','cardio',True), ('assault_bike_sprint','cardio',False)]:
            acts=[{'id':'as7','workout_day_id':None,'modality':mod,'category':cat,'status':'done','performed_on':'2026-12-18','completed_at':'2026-12-18T18:00:00Z','next_day':None,'copied_from':None,'activity_segments':[]}]
            ctx,pg,errs=await page(br, LEG+f"window.__MESO_PATCH = {json.dumps(HYB)}; window.__COND_LOGS = []; window.__FIX = {{ activity_sessions: {json.dumps(acts)} }};", '#/workout/d21'); await pg.wait_for_timeout(600)
            t=await pg.locator('#ndAsk').inner_text() if await pg.locator('#ndAsk').count() else ''
            ok(f'HYB-01: {mod} {"gets" if expect else "does not get"} the next-day question', bool(t)==expect, t)
            if expect and mod=='bench_toe_taps': ok('…naming what was done', 'toe taps' in t.lower(), t)
            ok(f'no page errors (hyb {mod})', not errs, errs[:2]); await ctx.close()
        # ---------- Hybrid jumps item ----------
        L2="window.__DAYS_PATCH = d => ({ ...d, day_index: d.id === 'd21' ? 9 : d.day_index, workout_exercises: (d.workout_exercises || []).filter(w => ['Quads','Hamstrings','Glutes','Calves'].includes(w.exercises?.muscle_group)) });"   # every day a leg day, d21 the last one = the jumps day
        old=[{'id':'cl1','mesocycle_id':'m1','workout_day_id':'d21','kind':'plyo','contacts':40,'session_rpe':5,'reps':None,'next_day':None,'poor_sleep':False}]
        ctx,pg,errs=await page(br, L2+f"window.__MESO_PATCH = {json.dumps(HYB)}; window.__COND_LOGS = {json.dumps(old)};", '#/workout/d21'); await pg.wait_for_timeout(900)
        j=pg.locator('#hybridCardio [data-kind="plyo"]')
        if await j.count()==0:
            ok('hybrid: a jumps day can be shown in the test', False, (await pg.locator('#hybridCardio').inner_text())[:300])
        else:
            opts=await j.locator('#spKind option').evaluate_all("os => os.map(o => o.value)")
            ok('hybrid jumps: the jump list only', 'pogo_jumps' in opts and 'snap_down' in opts and 'open_sprint' not in opts and 'high_knees' not in opts, opts)
            ok('hybrid jumps: no RPE / contacts boxes', await j.locator('[data-hf]').count()==0)
            ok('hybrid jumps: an earlier log (contacts + RPE) still shown', '40 jump contacts' in await j.locator('[data-plyo-earlier]').inner_text())
            await j.locator('#spKind').select_option('pogo_jumps'); await pg.wait_for_timeout(300)
            await j.locator('[data-rep="0"] [data-f="reps"]').fill('10'); await j.locator('[data-addrep]').click(); await pg.wait_for_timeout(200)
            await j.locator('[data-rep="1"] [data-f="reps"]').fill('10'); await j.locator('[data-spsave]').click(); await pg.wait_for_timeout(900)
            r=await pg.evaluate(RPCS)
            ok('hybrid jumps: saved on this workout, slot plyo', r and r[-1]['session']['slot']=='plyo' and r[-1]['session']['workout_day_id']=='d21', r[-1]['session'] if r else r)
            w=await pg.evaluate("(window.__writes||[]).filter(x => x[0]==='conditioning_logs').map(x => x[1])")
            ok('hybrid jumps: the day’s jumps row records 2 sets and 20 contacts (no RPE written)', any(x.get('kind')=='plyo' and x.get('reps')==2 and x.get('contacts')==20 and 'session_rpe' not in x for x in w), w)
            await shot(pg, 'drill-hybrid-jumps-390.png')
        ok('no page errors (hybrid jumps)', not errs, errs[:2]); await ctx.close()
        # ---------- HIST-01 ----------
        acts=[{'id':'as1','client_key':'k1','workout_day_id':None,'slot':'sprint','modality':'bench_toe_taps','category':'athletic','status':'done','performed_on':'2026-12-20','completed_at':'2026-12-20T18:00:00Z','copied_from':None,
               'activity_segments':[{'idx':0,'phase':'work','done':True,'duration_s':30},{'idx':1,'phase':'work','done':True,'duration_s':30}]},
              {'id':'as2','client_key':'k2','workout_day_id':None,'slot':'sprint','modality':'pogo_jumps','category':'athletic','status':'done','performed_on':'2026-12-20','completed_at':'2026-12-20T18:05:00Z','copied_from':None,
               'activity_segments':[{'idx':0,'phase':'work','done':True,'reps':10},{'idx':1,'phase':'work','done':True,'reps':10}]}]
        ctx,pg,errs=await page(br, f"window.__FIX = {{ activity_sessions: {json.dumps(acts)} }};", '#/history')
        t=await pg.locator('#app').inner_text()
        ok('HIST-01: History lists drill sessions as logged', 'Alternating bench toe taps' in t and '2 intervals · 0:30 each' in t and 'Pogo jumps' in t and '2 sets · 20 jumps' in t, t[:500])
        ok('no page errors (history)', not errs, errs[:2]); await ctx.close()
        ctx,pg,errs=await page(br, f"window.__FIX = {{ activity_sessions: {json.dumps(acts)} }};", '#/stats/cardio/2026-12-14')
        t=await pg.locator('[data-week-drills]').inner_text() if await pg.locator('[data-week-drills]').count() else ''
        ok('HIST-01: the week’s Cardio page lists them too (minutes untouched)', 'Pogo jumps' in t and '20 jumps' in t, t)
        ok('no page errors (week)', not errs, errs[:2]); await ctx.close()
        # ---------- "Last time" for a drill is facts only ----------
        ctx,pg,errs=await page(br, f"localStorage.setItem('wl_sprint_kind','pogo_jumps'); window.__FIX = {{ activity_sessions: {json.dumps([dict(acts[1], workout_day_id='dX')])} }};")
        await openlog(pg)
        t=await pg.locator('[data-last]').inner_text()
        ok('"Last time" (drill): what was done, no verdict', 'Last time' in t and '2 sets · 20 jumps' in t and not re.search(r'better|worse|improv', t, re.I), t)
        ok('no page errors (last time)', not errs, errs[:2]); await ctx.close()
        # ---------- SYNC-01 offline ----------
        ctx,pg,errs=await page(br, "localStorage.setItem('wl_sprint_kind','high_knees'); window.__RPC_ERR = { save_activity_session: { message: 'Failed to fetch' } };")
        await openlog(pg)
        await pg.fill('[data-rep="0"] [data-f="duration_s"]','20'); await pg.click('[data-spsave]'); await pg.wait_for_timeout(800)
        ok('offline: saved on this phone', 'Saved on this phone' in await toast(pg), await toast(pg))
        ok('offline: listed as waiting to sync', 'waiting to sync' in await pg.locator('[data-saved]').inner_text())
        q1=await pg.evaluate("JSON.parse(localStorage.getItem('wl_pending_ops_v1:u1') || '[]').filter(o => o.fn === 'save_activity_session').map(o => o.args.p.client_key)")
        await pg.reload(); await pg.wait_for_timeout(1600); await openlog(pg)
        ok('after a reload the queued drill is still listed', 'High knees' in await pg.locator('[data-saved]').inner_text() and 'waiting to sync' in await pg.locator('[data-saved]').inner_text())
        await pg.click('[data-spedit]'); await pg.wait_for_timeout(400)
        await pg.fill('[data-rep="0"] [data-f="duration_s"]','25'); await pg.click('[data-spsave]'); await pg.wait_for_timeout(800)
        q=await pg.evaluate("JSON.parse(localStorage.getItem('wl_pending_ops_v1:u1') || '[]').filter(o => o.fn === 'save_activity_session').map(o => o.args.p.client_key)")
        ok('editing the queued drill keeps its client_key (replay-safe, no duplicate)', len(q1)==1 and set(q)=={q1[0]}, (q1, q))
        ok('no page errors (offline)', not errs, errs[:2]); await ctx.close()
        # ---------- UX-01: 320 px ----------
        ctx,pg,errs=await page(br, "localStorage.setItem('wl_sprint_kind','single_leg_hops');", w=320)
        await openlog(pg); await pg.click('[data-addrep]'); await pg.wait_for_timeout(200)
        sw=await pg.evaluate("document.documentElement.scrollWidth")
        ok('320 px: no sideways scroll', sw<=320, sw)
        un=await pg.evaluate("[...document.querySelectorAll('[data-sprint] input, [data-sprint] select')].filter(i => !i.getAttribute('aria-label') && !i.closest('label') && !(i.id && document.querySelector(`label[for=\"${i.id}\"]`))).length")
        ok('every input is labelled', un==0, un)
        await shot(pg, 'drill-rep-320.png')
        ok('no page errors (320)', not errs, errs[:2]); await ctx.close()
        await br.close()
    srv.terminate()
asyncio.run(main())
fails=[r for r in R if r[0]=='FAIL']
for r in R: print(r[0], r[1], '' if r[0]=='PASS' else str(r[2])[:400])
print(f'{len(R)-len(fails)}/{len(R)} passed')
sys.exit(1 if fails else 0)
