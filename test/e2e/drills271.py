# v1.34.0 (owner review 2026-12-23 of the conditioning audit): the three fixes and the polish, each failing on e3aad56.
#  OTHER-01 "Other / not listed": your own name, measured in reps, seconds or both; kept in History, "Last time" and Edit;
#           its reps are never counted as jumps; "Any jumping or landing?" decides whether it counts as impact work
#  DEL-01   delete a drill logged by mistake: confirm, only that one goes, Undo restores the same session; Hybrid's day
#           row is recomputed; offline the delete waits in the queue; a newer edit from another device is never deleted
#  FB-01    two optional questions on jumps & landings — pain (None / Mild / Significant) and landing control
#           (Controlled / A little unstable / Poor); stored apart, shown in History and "Last time"; never adds volume;
#           significant pain pauses Hybrid's impact work
#  VAL-01   nothing typed is silently changed: out-of-range numbers are explained; whole-session limits are checked
#           before saving (never a refusal parked in Sync problems)
#  UX-02    every logger control is >= 44 px; routine how-to text sits behind the info control; axe clean at 320 px
import os, asyncio, subprocess, sys, json, re
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8871'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
AXE=os.path.join(HERE,'..','node_modules','axe-core','axe.min.js')
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
RPCS="(window.__rpcs||[]).filter(r => r.fn==='save_activity_session').map(r => r.args.p)"
DELS="(window.__deletes||[]).filter(d => d[0]==='activity_sessions').map(d => Object.fromEntries(d[1]))"
QUEUE="JSON.parse(localStorage.getItem('wl_pending_ops_v1:u1') || '[]')"
FAILED="JSON.parse(localStorage.getItem('wl_pending_sets_v1:failed:u1') || '[]')"
SHOTS=os.environ.get('SHOTS')
async def page(br, init='', url='#/cardio', w=390, scheme='dark'):
    init="if (localStorage.getItem('t_del_off')) window.__DEL_OFFLINE = true;"+init
    ctx=await br.new_context(viewport={'width':w,'height':844},is_mobile=True,color_scheme=scheme,bypass_csp=True)   # bypass_csp only so axe can be injected
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("try { localStorage.setItem('wl_warmup_seen','1'); localStorage.setItem('wl_whatsnew_seen:u1','9.9.9') } catch {};"+init)
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.dialogs=[]; pg.answer=True
    pg.on('dialog', lambda d: (pg.dialogs.append(d.message), asyncio.ensure_future(d.accept() if pg.answer else d.dismiss())))
    await pg.goto(B+url); await pg.wait_for_timeout(1600); return ctx, pg, errs
async def openlog(pg): await pg.click('#sprintCard summary'); await pg.wait_for_timeout(800)
async def kind(pg, k, root='body'): await pg.locator(f'{root} #spKind').select_option(k); await pg.wait_for_timeout(300)
async def labels(pg, root='body'): return await pg.evaluate(f"[...document.querySelector('{root}').querySelectorAll('.sp-row[data-rep=\"0\"] .sp-f span')].map(s => s.textContent)")
async def toast(pg): return ' '.join(await pg.locator('#toast, .toast').all_inner_texts())
async def shot(pg, name):
    if SHOTS: await pg.screenshot(path=os.path.join(SHOTS, name), full_page=True)
import datetime
TODAY=datetime.date.today().isoformat()
def sess(i, mod, segs, **kw):
    base={'id':f'as{i}','client_key':f'xxxxxxxx-0000-0000-0000-00000000000{i}','workout_day_id':None,'mesocycle_id':None,'slot':'sprint','modality':mod,'category':'athletic','mode':'drill',
          'status':'done','performed_on':TODAY,'completed_at':f'{TODAY}T08:0{i}:00+00:00','created_at':f'{TODAY}T08:0{i}:00+00:00','units':'imperial','reps':len(segs),'next_day':None,'copied_from':None,'symptoms':None,
          'activity_segments':[dict(idx=n, phase='work', done=True, **g) for n, g in enumerate(segs)]}
    base.update(kw); return base
HYB={'goal':'hybrid','hybrid':{'start_week':1,'phase_offset':6,'impact_cleared':True}}
L2="window.__DAYS_PATCH = d => ({ ...d, day_index: d.id === 'd21' ? 9 : d.day_index, workout_exercises: (d.workout_exercises || []).filter(w => ['Quads','Hamstrings','Glutes','Calves'].includes(w.exercises?.muscle_group)) });"
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        # ---------- OTHER-01 ----------
        prior=[sess(1,'custom',[{'reps':40}], name='Leg up to bench thing')]
        ctx,pg,errs=await page(br, f"localStorage.setItem('wl_sprint_kind','pogo_jumps'); window.__FIX = {{ activity_sessions: {json.dumps(prior)} }};")
        await openlog(pg)
        ok('OTHER-01: "Other / not listed" is offered', await pg.locator('#spKind option[value="custom"]').count()==1)
        await kind(pg, 'custom')
        ok('Other: a name box, measured in reps by default (one reps box, no time box)', await pg.locator('#spName').count()==1 and await labels(pg)==['reps'], await labels(pg))
        ok('Other: measure choices reps / seconds / both', await pg.locator('#spMeasure option').all_inner_texts()==['Reps','Seconds','Both'])
        ok('Other: earlier names are suggested', 'Leg up to bench thing' in await pg.locator('#spNames').inner_html())
        await pg.fill('[data-rep="0"] [data-f="reps"]','60'); await pg.click('[data-spsave]'); await pg.wait_for_timeout(500)
        ok('Other: not saved without a name, and says why', len(await pg.evaluate(RPCS))==0 and 'name' in (await toast(pg)).lower(), await toast(pg))
        await pg.fill('#spName','Leg up to bench thing'); await pg.locator('#spName').dispatch_event('change'); await pg.wait_for_timeout(400)
        ok('Other: "Last time" compares only the same name', '40 reps' in (await pg.locator('[data-last]').inner_text() if await pg.locator('[data-last]').count() else ''))
        await pg.fill('[data-rep="0"] [data-f="reps"]','60'); await pg.click('[data-spsave]'); await pg.wait_for_timeout(700)
        r=await pg.evaluate(RPCS); s=r[0]['session'] if r else {}
        ok('Other: saved with its name, as entered (1 set × 60 reps)', len(r)==1 and s.get('modality')=='custom' and s.get('name')=='Leg up to bench thing' and r[0]['segments'][0].get('reps')==60, r)
        ok('Other: its reps are not counted as jumps (no contacts)', s.get('contacts') is None and 'contacts' not in r[0]['segments'][0], s)
        ok('Other: "jumping or not sure" by default → treated as impact work (careful)', s.get('category')=='athletic', s)
        ok('Other: listed by its name', 'Leg up to bench thing' in await pg.locator('[data-saved]').inner_text())
        await pg.locator('[data-saved] [data-spedit]').last.click(); await pg.wait_for_timeout(500)
        ok('Other: Edit reopens it with its name and numbers', await pg.input_value('#spName')=='Leg up to bench thing' and await pg.input_value('[data-rep="0"] [data-f="reps"]')=='60' and await pg.locator('#spKind').is_disabled())
        await pg.locator('[data-newdrill]').click(); await pg.wait_for_timeout(300)
        await kind(pg, 'custom'); await pg.fill('#spName','Wall sit'); await pg.select_option('#spMeasure','time'); await pg.wait_for_timeout(300)
        ok('Other: seconds → one seconds box', await labels(pg)==['sec'], await labels(pg))
        await pg.select_option('#spJump','0'); await pg.wait_for_timeout(300)
        ok('Other, no jumping: no pain / landing questions', await pg.locator('[data-feedback]').count()==0)
        await pg.fill('[data-rep="0"] [data-f="duration_s"]','45'); await pg.click('[data-spsave]'); await pg.wait_for_timeout(700)
        r=await pg.evaluate(RPCS)
        ok('Other, no jumping: saved as non-impact, timed', len(r)==2 and r[1]['session']['category']=='cardio' and r[1]['session']['name']=='Wall sit' and r[1]['segments'][0]['duration_s']==45, r[1:] )
        ok('no page errors (other)', not errs, errs[:2]); await ctx.close()
        hist=[sess(1,'custom',[{'reps':60}], name='Leg up to bench thing'), sess(2,'drop_landing',[{'reps':10,'landing_quality':1},{'reps':10,'landing_quality':1}], symptoms='mild')]
        ctx,pg,errs=await page(br, f"window.__FIX = {{ activity_sessions: {json.dumps(hist)} }};", '#/history')
        t=await pg.locator('#app').inner_text()
        ok('OTHER-01: History shows the custom name and what was done', 'Leg up to bench thing' in t and '1 set · 60 reps' in t, t[:600])
        ok('FB-01: History shows pain and landing control apart, in words', 'pain: mild' in t and 'landings: a little unstable' in t, t[:600])
        ok('no page errors (history)', not errs, errs[:2]); await ctx.close()
        # an "Other" with jumping counts for Hybrid's next-day check; one without doesn't
        for cat, expect in [('athletic', True), ('cardio', False)]:
            a=[sess(3,'custom',[{'reps':60}], name='Bench thing', category=cat, performed_on='2026-12-18', completed_at='2026-12-18T18:00:00Z')]
            ctx,pg,errs=await page(br, L2+f"window.__MESO_PATCH = {json.dumps(HYB)}; window.__COND_LOGS = []; window.__FIX = {{ activity_sessions: {json.dumps(a)} }};", '#/workout/d21'); await pg.wait_for_timeout(900)
            t=await pg.locator('#ndAsk').inner_text() if await pg.locator('#ndAsk').count() else ''
            ok(f'OTHER-01: an "Other" {"with" if expect else "without"} jumping {"gets" if expect else "does not get"} the next-day question', bool(t)==expect and (not expect or 'bench thing' in t.lower()), t)
            ok(f'no page errors (other hyb {cat})', not errs, errs[:2]); await ctx.close()
        # ---------- FB-01 ----------
        ctx,pg,errs=await page(br, "localStorage.setItem('wl_sprint_kind','pogo_jumps');")
        await openlog(pg)
        fbt=await pg.locator('[data-feedback]').inner_text() if await pg.locator('[data-feedback]').count() else ''
        ok('FB-01: pogo asks pain and landing control, both optional, as words', all(x in fbt for x in ['Pain or discomfort','None','Mild','Significant','Landing control','Controlled','A little unstable','Poor']) and fbt.count('optional')==2, fbt)
        ok('FB-01: nothing is pre-selected', await pg.locator('[data-feedback] input:checked').count()==0)
        ok('FB-01: no 0–2 number anywhere', '0–2' not in (await pg.locator('.sp-rows').inner_text() + await pg.locator('[data-feedback]').inner_text()) and await pg.locator('[data-f="landing_quality"]').count()==0)
        await pg.fill('[data-rep="0"] [data-f="reps"]','20'); await pg.click('[data-spsave]'); await pg.wait_for_timeout(700)
        r=await pg.evaluate(RPCS)
        ok('FB-01: unanswered → nothing stored (no pain, no landing)', len(r)==1 and r[0]['session'].get('symptoms') is None and all('landing_quality' not in g for g in r[0]['segments']), r)
        await pg.fill('[data-rep="0"] [data-f="reps"]','20'); await pg.click('[data-addrep]'); await pg.fill('[data-rep="1"] [data-f="reps"]','20')
        await pg.click('[data-fb="pain"] input[value="mild"]'); await pg.click('[data-fb="landing"] input[value="1"]')
        await pg.click('[data-fb="landing"] input[value="1"]')   # a second tap clears it
        ok('FB-01: tapping the chosen answer again clears it', await pg.locator('[data-fb="landing"] input:checked').count()==0)
        await pg.click('[data-fb="landing"] input[value="1"]'); await shot(pg, 'drill-feedback-390.png')
        await pg.click('[data-spsave]'); await pg.wait_for_timeout(700)
        r=await pg.evaluate(RPCS); s=r[1]['session'] if len(r)>1 else {}; g=r[1]['segments'] if len(r)>1 else []
        ok('FB-01: pain stored on the session, landing control on its sets — apart', s.get('symptoms')=='mild' and [x.get('landing_quality') for x in g]==[1,1], (s.get('symptoms'), g))
        ok('FB-01: the jump count is unchanged by the answers (40 contacts)', s.get('contacts')==40, s)
        ok('FB-01: listed with both answers', 'pain: mild · landings: a little unstable' in await pg.locator('[data-saved]').inner_text(), await pg.locator('[data-saved]').inner_text())
        await pg.locator('[data-saved] [data-spedit]').last.click(); await pg.wait_for_timeout(400)
        ok('FB-01: Edit reopens the answers', await pg.locator('[data-fb="pain"] input[value="mild"]').is_checked() and await pg.locator('[data-fb="landing"] input[value="1"]').is_checked())
        ok('no page errors (feedback)', not errs, errs[:2]); await ctx.close()
        # "Last time" advice: holds or eases, never adds
        for segs, symp, expect in [([{'reps':20,'landing_quality':2}], 'none', None), ([{'reps':20,'landing_quality':1}], 'mild', 'same amount'), ([{'reps':20,'landing_quality':0}], 'none', 'easier'), ([{'reps':20}], 'significant', 'Skip impact')]:
            ctx,pg,errs=await page(br, f"localStorage.setItem('wl_sprint_kind','pogo_jumps'); window.__FIX = {{ activity_sessions: {json.dumps([sess(4,'pogo_jumps',segs, symptoms=symp, workout_day_id='dX')])} }};")
            await openlog(pg)
            adv=await pg.locator('[data-fbadvice]').inner_text() if await pg.locator('[data-fbadvice]').count() else ''
            last=await pg.locator('[data-last]').inner_text() if await pg.locator('[data-last]').count() else ''
            ok(f'FB-01: last time pain {symp}, landing {segs[0].get("landing_quality")} → {"no advice" if not expect else expect}', (expect in adv) if expect else adv=='', (adv, last))
            ok(f'FB-01: never suggests adding volume ({symp})', not re.search(r'\b(add|increase|more jumps|progress)\b', adv.replace('don’t add', ''), re.I), adv)
            ok(f'no page errors (advice {symp})', not errs, errs[:2]); await ctx.close()
        # significant pain on a drill pauses Hybrid's impact work (like a "worse" next day); a pain-free answer adds nothing
        for symp, paused in [('significant', True), ('none', False)]:
            d=(datetime.date.today()-datetime.timedelta(days=1)).isoformat()
            a=[sess(5,'drop_landing',[{'reps':10}], symptoms=symp, performed_on=d, completed_at=d+'T18:00:00Z', next_day=0)]
            ctx,pg,errs=await page(br, L2+f"window.__MESO_PATCH = {json.dumps(HYB)}; window.__COND_LOGS = []; window.__FIX = {{ activity_sessions: {json.dumps(a)} }};", '#/workout/d21'); await pg.wait_for_timeout(900)
            t=await pg.locator('#app').inner_text()
            ok(f'FB-01: {symp} pain on a recent drill → impact {"paused" if paused else "not paused"}', ('Impact paused' in t and 'significant pain' in t) if paused else 'Impact paused' not in t, t[:400])
            ok(f'no page errors (pause {symp})', not errs, errs[:2]); await ctx.close()
        # ---------- DEL-01 ----------
        two=[sess(1,'drop_landing',[{'reps':10},{'reps':10}]), sess(2,'pogo_jumps',[{'reps':20},{'reps':20}])]
        ctx,pg,errs=await page(br, f"window.__FIX = {{ activity_sessions: {json.dumps(two)} }};")
        await openlog(pg)
        ok('DEL-01: each logged drill has a Delete button', await pg.locator('[data-saved] [data-spdel]').count()==2)
        ok('DEL-01: drill Delete never wired to the Cardio page’s own delete (own attribute)', await pg.locator('[data-sprint] [data-del]').count()==0)
        pg.answer=False; await pg.locator('[data-saved] [data-spdel]').first.click(); await pg.wait_for_timeout(400); pg.answer=True
        ok('DEL-01: asks first; "Cancel" deletes nothing', any('Only this one' in m for m in pg.dialogs) and len(await pg.evaluate(DELS))==0 and await pg.locator('[data-saved] .sp-saved-row').count()==2, pg.dialogs)
        await pg.locator('[data-saved] [data-spdel]').first.click(); await pg.wait_for_timeout(700)
        d=await pg.evaluate(DELS)
        ok('DEL-01: deletes only that session, guarded by its version (client_key + completed_at)', d==[{'client_key':two[0]['client_key'],'completed_at':two[0]['completed_at']}], d)
        ok('DEL-01: the other drill stays', await pg.locator('[data-saved] .sp-saved-row').count()==1 and 'Pogo jumps' in await pg.locator('[data-saved]').inner_text())
        ok('DEL-01: an Undo is offered', await pg.locator('[data-undobtn]').count()==1 and 'Deleted' in await pg.locator('[data-undo]').inner_text())
        await pg.click('[data-undobtn]'); await pg.wait_for_timeout(700)
        r=await pg.evaluate(RPCS)
        ok('DEL-01: Undo restores the same session (same client_key, same sets, same time)', len(r)==1 and r[0]['client_key']==two[0]['client_key'] and [g['reps'] for g in r[0]['segments']]==[10,10] and r[0]['session']['completed_at']==two[0]['completed_at'] and r[0]['session']['modality']=='drop_landing', r)
        ok('DEL-01: both listed again', await pg.locator('[data-saved] .sp-saved-row').count()==2 and await pg.locator('[data-undo]').count()==0)
        ok('no page errors (delete)', not errs, errs[:2]); await ctx.close()
        # a newer edit from another device: the delete matches nothing → nothing removed, kept in Sync problems
        ctx,pg,errs=await page(br, f"window.__FIX = {{ activity_sessions: {json.dumps(two)} }}; window.__DEL_ROWS = (t, eqs) => t === 'activity_sessions' ? [] : null;")
        await openlog(pg)
        await pg.locator('[data-saved] [data-spdel]').first.click(); await pg.wait_for_timeout(900)
        f=await pg.evaluate(FAILED)
        ok('DEL-01: changed on another device → "Not deleted", nothing removed', 'Not deleted' in await toast(pg) and await pg.locator('[data-saved] .sp-saved-row').count()==2, await toast(pg))
        ok('DEL-01: …and the delete is kept in Sync problems with a plain reason', any(x.get('op',{}).get('kind')=='delete' and 'another device' in (x.get('reason') or x.get('error') or json.dumps(x)) for x in f), f)
        ok('no page errors (conflict)', not errs, errs[:2]); await ctx.close()
        # offline: the delete waits in the queue (in order) and the session stays hidden after a reload
        ctx,pg,errs=await page(br, f"window.__FIX = {{ activity_sessions: {json.dumps(two)} }};")
        await openlog(pg); await pg.evaluate("window.__OFFLINE = true")
        await pg.locator('[data-saved] [data-spdel]').first.click(); await pg.wait_for_timeout(800)
        q=await pg.evaluate(QUEUE)
        ok('DEL-01 offline: deleted on this phone, queued to sync', 'Deleted on this phone' in await toast(pg) and any(o['kind']=='delete' and o['eq']['client_key']==two[0]['client_key'] for o in q), (await toast(pg), q))
        await pg.evaluate("localStorage.setItem('t_del_off','1')")
        await pg.reload(); await pg.wait_for_timeout(1600); await openlog(pg)
        ok('DEL-01 offline: after a reload the queued delete still hides it; the other stays', await pg.locator('[data-saved] .sp-saved-row').count()==1 and 'Pogo' in await pg.locator('[data-saved]').inner_text())
        ok('no page errors (offline delete)', not errs, errs[:2]); await ctx.close()
        # an offline save followed by its delete: queued in that order (the save lands, then is deleted — never left behind)
        ctx,pg,errs=await page(br, "localStorage.setItem('wl_sprint_kind','pogo_jumps');")
        await openlog(pg); await pg.evaluate("window.__RPC_ERR = { save_activity_session: { message: 'Failed to fetch' } }; window.__OFFLINE = true")
        await pg.fill('[data-rep="0"] [data-f="reps"]','15'); await pg.click('[data-spsave]'); await pg.wait_for_timeout(700)
        await pg.locator('[data-saved] [data-spdel]').first.click(); await pg.wait_for_timeout(700)
        q=await pg.evaluate(QUEUE)
        ok('DEL-01 offline: save then delete queued in order, same client_key', [o['kind'] for o in q]==['rpc','delete'] and q[0]['args']['p']['client_key']==q[1]['eq']['client_key'] and q[1]['eq'].get('completed_at')==q[0]['args']['p']['session']['completed_at'], q)
        ok('no page errors (offline save+delete)', not errs, errs[:2]); await ctx.close()
        # Hybrid: deleting one of the day's jump drills recomputes the day's jumps row; deleting the last clears it
        dd=[sess(1,'drop_landing',[{'reps':10},{'reps':10}], slot='plyo', workout_day_id='d21', mesocycle_id='m1'), sess(2,'pogo_jumps',[{'reps':20},{'reps':20}], slot='plyo', workout_day_id='d21', mesocycle_id='m1')]
        ctx,pg,errs=await page(br, L2+f"window.__MESO_PATCH = {json.dumps(HYB)}; window.__COND_LOGS = []; window.__FIX = {{ activity_sessions: {json.dumps(dd)} }};", '#/workout/d21'); await pg.wait_for_timeout(900)
        j=pg.locator('#hybridCardio [data-kind="plyo"]')
        if await j.count()==0: ok('hybrid jumps day shown', False)
        else:
            ok('Hybrid: the logger uses its own attributes (never the lifting screen’s page-wide [data-edit] / [data-info] / [data-del])', await j.locator('[data-sprint] [data-edit], [data-sprint] [data-info], [data-sprint] [data-del]').count()==0)
            await j.locator('[data-spinfo] summary').click(); await pg.wait_for_timeout(200)
            await j.locator('[data-saved] [data-spedit]').first.click(); await pg.wait_for_timeout(500)
            ok('Hybrid: Edit reopens the drill (not the lifting rating flow)', 'Finish' not in await toast(pg) and await j.locator('[data-editing]').count()==1 and await j.locator('[data-rep="0"] [data-f="reps"]').input_value()=='10', await toast(pg))
            await j.locator('[data-newdrill]').click(); await pg.wait_for_timeout(300)
            await j.locator('[data-saved] [data-spdel]').first.click(); await pg.wait_for_timeout(900)
            w=await pg.evaluate("(window.__writes||[]).filter(x => x[0]==='conditioning_logs' && x[1].kind==='plyo').map(x => x[1])")
            ok('DEL-01 Hybrid: day row recomputed from what is left (2 sets, 40 contacts)', w and w[-1].get('reps')==2 and w[-1].get('contacts')==40, w)
            await j.locator('[data-saved] [data-spdel]').first.click(); await pg.wait_for_timeout(900)
            w=await pg.evaluate("(window.__writes||[]).filter(x => x[0]==='conditioning_logs' && x[1].kind==='plyo').map(x => x[1])")
            ok('DEL-01 Hybrid: last drill deleted → the day row no longer counts any jumps', w and w[-1].get('reps') is None and w[-1].get('contacts') is None, w)
        ok('no page errors (hybrid delete)', not errs, errs[:2]); await ctx.close()
        # ---------- VAL-01 ----------
        ctx,pg,errs=await page(br, "localStorage.setItem('wl_sprint_kind','high_knees');")
        await openlog(pg)
        await pg.fill('[data-rep="0"] [data-f="duration_s"]','0'); await pg.wait_for_timeout(200)
        out=await pg.locator('[data-rep="0"] [data-out]').inner_text()
        ok('VAL-01: 0 seconds is explained with the range, not silently dropped', '1–3600' in out and await pg.input_value('[data-rep="0"] [data-f="duration_s"]')=='0', out)
        await pg.click('[data-spsave]'); await pg.wait_for_timeout(400)
        ok('…and not saved', len(await pg.evaluate(RPCS))==0)
        await pg.fill('[data-rep="0"] [data-f="duration_s"]','4000'); await pg.wait_for_timeout(200)
        ok('VAL-01: 4000 seconds → "1–3600", kept as typed', '1–3600' in await pg.locator('[data-rep="0"] [data-out]').inner_text() and await pg.input_value('[data-rep="0"] [data-f="duration_s"]')=='4000')
        # 25 intervals × 3600 s = 25 h: over the database's 24 h session limit → caught here, not in Sync problems
        await pg.fill('[data-rep="0"] [data-f="duration_s"]','3600')
        for i in range(1,25): await pg.click('[data-addrep]'); await pg.fill(f'[data-rep="{i}"] [data-f="duration_s"]','3600')
        await pg.click('[data-spsave]'); await pg.wait_for_timeout(500)
        ok('VAL-01: a session over 24 h is refused on the form, with the reason', len(await pg.evaluate(RPCS))==0 and '24 hours' in await toast(pg) and len(await pg.evaluate(FAILED))==0, await toast(pg))
        await kind(pg, 'assault_bike_sprint'); await pg.click('[data-rmrep]') if await pg.locator('[data-rmrep]').count() else None
        rpm=await pg.locator('[data-rep="0"] [data-f="rpm"]').count()
        if rpm:
            await pg.fill('[data-rep="0"] [data-f="rpm"]','300'); await pg.wait_for_timeout(200)
            ok('VAL-01: RPM 300 → explained (10–250), not changed', '10–250' in await pg.locator('[data-rep="0"] [data-out]').inner_text() and await pg.input_value('[data-rep="0"] [data-f="rpm"]')=='300', await pg.locator('[data-rep="0"] [data-out]').inner_text())
        ok('no page errors (validation)', not errs, errs[:2]); await ctx.close()
        # ---------- UX-02 ----------
        for w, scheme in [(320,'dark'), (320,'light'), (390,'dark')]:
            ctx,pg,errs=await page(br, f"localStorage.setItem('wl_sprint_kind','drop_landing'); window.__FIX = {{ activity_sessions: {json.dumps(two)} }};", w=w, scheme=scheme)
            await openlog(pg); await pg.click('[data-addrep]'); await pg.wait_for_timeout(200)
            small=await pg.evaluate("[...document.querySelectorAll('[data-sprint] button, [data-sprint] select, [data-sprint] input[type=number], [data-sprint] input[type=text], [data-sprint] .sp-fb-opt span, [data-sprint] summary')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 44).map(e => (e.dataset && Object.keys(e.dataset)[0]) || e.tagName + ':' + e.textContent.trim().slice(0,20))")
            ok(f'UX-02 {w}px: every logger control is at least 44 px tall', not small, small)
            ok(f'UX-02 {w}px: routine how-to text is behind the info control', not await pg.locator('[data-how]').is_visible() and 'step' in (await pg.locator('[data-spinfo]').text_content()).lower())
            ok(f'UX-02 {w}px: no sideways scroll', await pg.evaluate("document.documentElement.scrollWidth")<=w)
            if w==320:
                ok('axe-core is installed for this check', os.path.exists(AXE))
                await pg.click('[data-fb="pain"] input[value="none"]'); await pg.click('[data-fb="landing"] input[value="2"]')
                await pg.add_script_tag(path=AXE)
                v=await pg.evaluate("axe.run(document.querySelector('[data-sprint]'), {runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}}).then(r => r.violations.map(v => v.id + ':' + v.nodes.length))")
                ok(f'UX-02: axe (WCAG 2.2 A/AA) finds nothing in the logger at 320 px, {scheme}', not v, v)
                await shot(pg, f'drill-feedback-320-{scheme}.png')
            ok(f'no page errors (ux {w} {scheme})', not errs, errs[:2]); await ctx.close()
        await br.close()
    srv.terminate()
asyncio.run(main())
fails=[r for r in R if r[0]=='FAIL']
for r in R: print(r[0], r[1], '' if r[0]=='PASS' else str(r[2])[:400])
print(f'{len(R)-len(fails)}/{len(R)} passed')
sys.exit(1 if fails else 0)
