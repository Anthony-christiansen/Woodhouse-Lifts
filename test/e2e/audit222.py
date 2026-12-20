# v1.21.12 (QA audit v1.21.11):
#   P1   cardio: minutes/RPE and ✓ changed while a save is in flight go on the phone at once, survive a reload, and the
#        server ends with them (was: kept only in the page until the first save answered);
#   P1/P2 a refused save with a newer edit queued behind it: the newer edit is sent right away, the row ends in the
#        state that edit asked for, and no stale "send again" fires on a later save.
#   P2   two tabs, both offline, saving different sets alternately and quickly: every set from both tabs is in the
#        phone queue (neither tab's write drops the other's), and all of them sync once back online.
#   P2   old app versions: version.json matches APP_VERSION; a newer version shows "is ready" + Reload; below `min` it
#        says an update is needed; the same version (or no file) shows nothing.
#   P2   switch while another phone had unsynced sets: those sets reach the old day after the switch. Home still shows
#        the switched-to day in progress; opening the old day says its sets are kept and how to carry on there.
import os, json
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8836'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
QK="wl_pending_sets_v1:u1"
async def newctx(br):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("window.__FB = []; try { localStorage.setItem('wl_warmup_seen','1') } catch {}")
    await ctx.add_init_script("window.__FAIL_NET = sessionStorage.getItem('failnet') === '1'")
    return ctx
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        # ---- P1: cardio, change + ✓ while the first save is still on its way, then reload
        ctx=await newctx(br); pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1200)
        await pg.evaluate("window.__DELAY = (t) => t === 'sets' ? 60000 : 0")
        row=pg.locator('.card[data-we="w5"] .set').first
        await row.locator('[data-f="duration"]').fill('20'); await row.locator('[data-f="duration"]').dispatch_event('change')   # save 1 in flight
        await pg.wait_for_timeout(150)
        await row.locator('.set-more summary').click()   # v1.26.0 (CAR-03): RPE is optional, under the bout
        await row.locator('[data-f="rpe"]').fill('7'); await row.locator('.check').click()                                    # during save 1
        await pg.wait_for_timeout(300)
        q=json.loads(await pg.evaluate(f"localStorage.getItem('{QK}')") or '{}').get('w5:1') or {}
        ok('P1 cardio: before the answer, minutes, RPE and ✓ are already on the phone', q.get('duration_min') == 20 and q.get('rpe') == 7 and bool(q.get('completed_at')), q)
        ok('P1 cardio: the row shows done straight away', await row.evaluate("r => r.classList.contains('done')"))
        await pg.evaluate("sessionStorage.setItem('failnet','1')")
        await pg.reload(); await pg.wait_for_timeout(2500)
        row=pg.locator('.card[data-we="w5"] .set').first
        shown=(await row.locator('[data-f="duration"]').input_value(), await row.locator('[data-f="rpe"]').input_value(), await row.evaluate("r => r.classList.contains('done')"))
        ok('P1 cardio: after a reload it is still there and done', shown == ('20', '7', True), shown)
        await pg.evaluate("sessionStorage.removeItem('failnet'); window.__FAIL_NET = false; window.__writes = []; window.dispatchEvent(new Event('online'))"); await pg.wait_for_timeout(2000)
        sets=await pg.evaluate("(window.__writes||[]).filter(w => w[0]==='sets').map(w => w[1])")
        ok('P1 cardio: …and the server gets 20 min, RPE 7, done', any(s.get('duration_min') == 20 and s.get('rpe') == 7 and s.get('completed_at') for s in sets), sets)
        left=await pg.evaluate(f"localStorage.getItem('{QK}')") or ''
        ok('P1 cardio: nothing left waiting', left.strip('{} ') == '', left[:160])
        ok('P1 cardio: no page errors', not errs, errs[:2]); await ctx.close()

        # ---- P1/P2: first save refused, a corrected edit made during it
        ctx=await newctx(br); pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1200)
        # the server refuses reps 99 (a check constraint) after 1.5 s, so a correction can be made while it's on its way
        await pg.evaluate("window.__REFUSE = (t, p) => t === 'sets' && p.reps === 99; window.__REFUSE_MS = 1500")
        row=pg.locator('.card[data-we="w2"] .set').first
        await row.locator('[data-f="weight"]').fill('40'); await row.locator('[data-f="weight"]').dispatch_event('change'); await pg.wait_for_timeout(300)
        await row.locator('[data-f="reps"]').fill('99'); await row.locator('.check').click()   # leaving reps sends 99 (refused, slowly); the ✓ rides on it
        await pg.wait_for_timeout(300)
        await row.locator('[data-f="reps"]').fill('9'); await row.locator('[data-f="reps"]').dispatch_event('change')        # correction during the refused save
        await pg.wait_for_timeout(2500)
        sets=await pg.evaluate("(window.__writes||[]).filter(w => w[0]==='sets').map(w => w[1])")
        ok('P1/P2: the correction is sent once the first save is refused', any(s.get('reps') == 9 and s.get('completed_at') for s in sets), sets)
        st=(await row.evaluate("r => [r.classList.contains('done'), r.classList.contains('failed'), !!r.dataset.again]"))
        ok('P1/P2: the row ends done, not marked failed, nothing left to send again', st == [True, False, False], st)
        q=json.loads(await pg.evaluate(f"localStorage.getItem('{QK}')") or '{}')
        ok('P1/P2: nothing left waiting on the phone', not q, q)
        failed=await pg.evaluate("Object.keys(localStorage).filter(k => k.includes('failed')).map(k => localStorage.getItem(k)).join('')")
        ok('P1/P2: the refused copy was replaced by the correction, so it is not listed as a sync problem', '"reps":99' not in failed, failed[:200])
        # a later ordinary save must not be hijacked by a stale flag: untick → the server gets not-done
        n0=len(sets); await row.locator('.check').click(); await pg.wait_for_timeout(800)
        sets=await pg.evaluate("(window.__writes||[]).filter(w => w[0]==='sets').map(w => w[1])")
        ok('P1/P2: a later untick is sent as not done, exactly once', len(sets) == n0 + 1 and sets[-1].get('completed_at') is None, sets[n0:])
        ok('P1/P2: no page errors', not errs, errs[:2]); await ctx.close()
        # ---- P2: two tabs writing the same phone queue
        ctx=await newctx(br); errs=[]
        a=await ctx.new_page(); b=await ctx.new_page()
        for pg in (a, b): pg.on('pageerror', lambda e: errs.append(str(e))); await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1200); await pg.evaluate("window.__OFFLINE = true")
        rows=[('w2',0),('w3',0),('w2',1),('w3',1),('w4',0),('w3',2)]   # none finishes an exercise (that opens the rating sheet)
        for i,(we,idx) in enumerate(rows):
            pg = a if i % 2 == 0 else b
            r=pg.locator(f'.card[data-we="{we}"] .set').nth(idx)
            await r.locator('[data-f="weight"]').fill(str(30+i)); await r.locator('[data-f="reps"]').fill('8'); await r.locator('.check').click()
        await a.wait_for_timeout(600)
        q=json.loads(await a.evaluate(f"localStorage.getItem('{QK}')") or '{}')
        want={f'{we}:{idx+1}' for we,idx in rows}
        ok('P2 tabs: every set from both tabs is on the phone', want <= set(q), sorted(want - set(q)))
        ok('P2 tabs: each with the numbers its own tab saved', all(q.get(f'{we}:{idx+1}',{}).get('weight') == 30+i for i,(we,idx) in enumerate(rows)), {k: q[k].get('weight') for k in q})
        await a.evaluate("window.__OFFLINE = false; window.__writes = []; window.dispatchEvent(new Event('online'))"); await a.wait_for_timeout(2500)
        sent={f"{w[1]['workout_exercise_id']}:{w[1]['set_index']}" for w in await a.evaluate("(window.__writes||[]).filter(w => w[0]==='sets')")}
        ok('P2 tabs: all of them sync once back online', want <= sent, sorted(want - sent))
        ok('P2 tabs: no page errors', not errs, errs[:2]); await ctx.close()
        # ---- P2: version check
        import re
        appv=re.search(r"APP_VERSION = '([^']+)'", open(ROOT+'/app.js').read()).group(1)
        vj=json.load(open(ROOT+'/version.json'))
        ok('P2 version: version.json "latest" matches APP_VERSION', vj.get('latest') == appv, (vj, appv))
        async def bar_for(body):
            ctx=await newctx(br)
            if body is not None: await ctx.route('**/version.json', lambda r: r.fulfill(status=200, content_type='application/json', body=body))
            pg=await ctx.new_page(); e=[]; pg.on('pageerror', lambda x: e.append(str(x)))
            await pg.goto(B+'#/'); await pg.wait_for_timeout(1200)
            t=(await pg.inner_text('#updBar')) if await pg.locator('#updBar').count() else ''
            cls=(await pg.get_attribute('#updBar','class')) if t else ''
            await ctx.close(); return t, cls, e
        t,c,e=await bar_for(json.dumps({'latest':'99.0.0','min':'1.0.0'}))
        ok('P2 version: newer version → "is ready" with Reload', 'is ready' in t and 'Reload' in t and 'needed' not in c, (t, c))
        t,c,e2=await bar_for(json.dumps({'latest':'99.0.0','min':'99.0.0'}))
        ok('P2 version: below the minimum → "Update needed"', 'Update needed' in t and 'needed' in c, (t, c))
        t,c,e3=await bar_for(None)
        ok('P2 version: same version → no bar', t == '', t)
        ok('P2 version: no page errors', not (e + e2 + e3), (e + e2 + e3)[:2])
        # ---- P2: sets that reached a day after the switch away from it
        ctx=await newctx(br)
        await ctx.add_init_script("window.__DAYS_PATCH = d => d.id === 'd21' ? { ...d, started_at: null } : d.id === 'd22' ? { ...d, started_at: '2026-11-28T18:00:00Z' } : d")
        pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(B+'#/'); await pg.wait_for_timeout(1300)
        home=await pg.inner_text('main')
        ok('P2 switch: Home shows the switched-to day as the workout in progress', 'Workout in progress' in home and 'Full Body B' in home, home[:120])
        await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1300)
        late=(await pg.inner_text('#lateHere')) if await pg.locator('#lateHere').count() else ''
        ok('P2 switch: the old day says its late sets are kept', '2 sets are already logged on this day' in late and 'kept' in late, late)
        ok('P2 switch: …and offers to carry on there (nothing logged on the other day)', 'Start this day instead' in late and await pg.locator('#startInstead').count() == 1, late)
        sets=await pg.locator('.card[data-we="w1"] .set.done').count()
        ok('P2 switch: the late sets are shown on the day they were logged for', sets == 2, sets)
        ok('P2 switch: no page errors', not errs, errs[:2]); await ctx.close()
        await br.close()
    srv.terminate()
    for r in R: print(*r)
    fails=[r for r in R if r[0]=='FAIL']
    print(f'AUDIT222 {"PASSED" if not fails else "FAILED"} ({len(R)-len(fails)}/{len(R)})'); sys.exit(1 if fails else 0)
asyncio.run(main())
