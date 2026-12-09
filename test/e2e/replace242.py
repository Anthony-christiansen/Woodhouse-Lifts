# v1.22.2 (independent audit 2026-12-08, F04): Replace is several separate requests. Until it's one database transaction
# (proposed; needs an approved migration), a failure part-way can't leave you with neither the old sets nor the new exercise.
# Mock: w1 = Incline Dumbbell Press with 2 logged sets today.
#  - with logged sets: an explicit OK naming how many sets are removed; Cancel → nothing sent
#  - no signal → stopped before anything is removed
#  - sets of this exercise still waiting on the phone → sent first; if they can't be, nothing is removed or switched
#  - the switch is refused after the sets were removed → the same sets (same ids) and the rating are put back
#  - normal case: sets removed, exercise switched, queue cleared only after the switch, Today + later weeks
#  - a failure on the later weeks: today stays replaced, a clear message, no crash
import os, asyncio, subprocess, sys, json
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8854'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
DEL="window.__DEL_ROWS = (t, eqs) => t === 'sets' ? [{ id: 's1', workout_exercise_id: 'w1', set_index: 1, weight: 70, reps: 11, completed_at: '2026-12-09T10:00:00Z', based_on: 'old-s1' }, { id: 's2', workout_exercise_id: 'w1', set_index: 2, weight: 70, reps: 10, completed_at: '2026-12-09T10:02:00Z' }] : t === 'exercise_feedback' ? [{ id: 'f1', workout_exercise_id: 'w1', workload: 1, joint_pain: 0 }] : null;"
async def page(br, init='', dialog='accept'):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("try { localStorage.setItem('wl_warmup_seen','1'); localStorage.setItem('wl_whatsnew_seen:u1','9.9.9') } catch {};"+DEL+init)
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); dl=[]
    pg.on('dialog', lambda d: (dl.append(d.message), asyncio.ensure_future(d.accept() if dialog=='accept' else d.dismiss())))
    await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1400)
    await pg.evaluate("document.getElementById('sheet').hidden || document.querySelector('#sheet #later')?.click()"); await pg.wait_for_timeout(200)
    return ctx, pg, errs, dl
async def replace(pg, scope='today'):
    await pg.locator('[data-replace="w1"]').click(); await pg.wait_for_timeout(600)
    await pg.locator('#sheet [data-rp]').first.click(); await pg.wait_for_timeout(300)
    await pg.evaluate("window.__ops = []; window.__writes = []; window.__deletes = []")
    await pg.locator(f'#sheet [data-scope="{scope}"]').click(); await pg.wait_for_timeout(900)
ops=lambda pg: pg.evaluate("(window.__ops||[]).map(o => [o[0], o[1]])")
toast=lambda pg: pg.evaluate("[...document.querySelectorAll('.toast, [role=status], [role=alert]')].map(e => e.textContent).join(' | ')")
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        # 1. Cancel the OK → nothing sent
        ctx,pg,errs,dl=await page(br, dialog='dismiss'); await replace(pg)
        ok('logged sets: an explicit OK that names how many sets go', dl and 'removes the 2 sets' in dl[-1], dl)
        ok('Cancel → nothing removed or switched', await ops(pg)==[], await ops(pg)); await ctx.close()
        # 2. no signal → stopped before anything is removed
        ctx,pg,errs,dl=await page(br); await pg.evaluate("Object.defineProperty(navigator, 'onLine', { get: () => false, configurable: true })")
        await replace(pg)
        ok('no signal: nothing removed or switched', await ops(pg)==[], await ops(pg))
        ok('no signal: says so', 'Nothing was changed' in await toast(pg), await toast(pg)); await ctx.close()
        # 3. a set of this exercise still waiting on the phone and it can't be sent → nothing happens
        ctx,pg,errs,dl=await page(br, "window.__FAIL_NET = true;")
        q=await pg.evaluate("Object.keys(localStorage).find(k => k.startsWith('wl_pending_sets'))")
        await pg.evaluate("""(() => { const k = Object.keys(localStorage).find(k => k.startsWith('wl_pending_sets')) || 'wl_pending_sets_v1:u1';
          const q = JSON.parse(localStorage.getItem(k) || '{}'); q['w1:3'] = { workout_exercise_id: 'w1', set_index: 3, weight: 70, reps: 9, completed_at: new Date().toISOString(), _v: 'x' }; localStorage.setItem(k, JSON.stringify(q)); })()""")
        await replace(pg)
        o=await ops(pg)
        ok('unsynced sets: nothing removed or switched', not any(x[0] in ('delete',) or x[1]=='workout_exercises' for x in o), o)
        ok('unsynced sets: still on the phone', await pg.evaluate("Object.values(localStorage).some(v => v.includes('\"w1:3\"'))"))
        ok('unsynced sets: says why', 'waiting to sync' in await toast(pg), await toast(pg)); await ctx.close()
        # 4. the switch is refused after the sets were removed → put back
        ctx,pg,errs,dl=await page(br, "window.__REFUSE = (t, p) => t === 'workout_exercises';"); await replace(pg)
        rws=await pg.evaluate("(window.__rows||[]).filter(x => x[1] === 'upsert').map(x => [x[0], x[2]])")
        rows=[r for t,v in rws if t=='sets' for r in (v if isinstance(v, list) else [v])]
        ok('refused switch: the removed sets are put back (same ids)', sorted(r['id'] for r in rows)==['s1','s2'], rows)
        ok('…marked as the rows themselves (passes the delete guard)', rows and all(r.get('based_on')==r['id'] for r in rows), rows)
        dels=await pg.evaluate("(window.__deletes||[]).map(d => d[0])")
        ok('…and the rating, if it was removed', ('exercise_feedback' not in dels) or any(t=='exercise_feedback' for t,_ in rws), [dels, rws])
        ok('…and it says so', 'put back' in await toast(pg), await toast(pg))
        ok('…sheet stays open to try again', await pg.locator('#sheet:not([hidden]) [data-scope]').count()==2); await ctx.close()
        # 5. normal case
        ctx,pg,errs,dl=await page(br); await replace(pg)
        o=await ops(pg)
        ok('normal: sets removed, then the exercise switched', ['delete','sets'] in o and ['write','workout_exercises'] in o and o.index(['delete','sets']) < o.index(['write','workout_exercises']), o)
        ok('normal: no put-back writes', not any(x==['write','sets'] for x in o), o)
        ok('normal: done message', '→' in await toast(pg), await toast(pg))
        ok('no page errors', not errs, errs[:2]); await ctx.close()
        # 6. later weeks fail → today stays replaced, clear message
        ctx,pg,errs,dl=await page(br, "window.__REFUSE = (t, p) => t === 'workout_exercises' && !('flag' in p);")
        await pg.evaluate("window.__WE_PATCH = w => w && w.workout_days ? { ...w, workout_days: { ...w.workout_days, completed_at: null, week: 3 } } : w")
        await replace(pg, 'future')
        t=await toast(pg)
        ok('later weeks refused: today replaced, later weeks named', 'for today' in t and 'Later weeks' in t, t)
        ok('no page errors (later weeks)', not errs, errs[:2]); await ctx.close()
        await br.close()
    srv.terminate()
    for r in R: print(*r)
    f=[r for r in R if r[0]=='FAIL']
    print(f'REPLACE242 {"PASSED" if not f else "FAILED"} ({len(R)-len(f)}/{len(R)})'); sys.exit(1 if f else 0)
asyncio.run(main())
