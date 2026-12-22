# v1.33.0 (owner decision 2026-12-22, UX-EX-01): remove an exercise from today, or from today and every later eligible
# workout of this day.
#  - a visible Remove button on each exercise (labelled), and Replace's sheet links to it
#  - the sheet lists the exact later weeks that change, and the ones kept and why, before anything happens
#  - later rows go only on workouts not completed, skipped or started, with no set and no rating, never leaving a day empty
#  - today goes only when nothing of it is logged or rated; otherwise only later weeks are offered
#  - checked again just before deleting: something logged or started meanwhile is kept
#  - offline / failed: nothing is removed, and it says so
#  - Undo puts the same rows back (same ids and values)
#  - never a delete of sets or of any completed/started workout's row
# Fails on 1.32.1 (no Remove button, no later-weeks removal).
import os, asyncio, subprocess, sys, json
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8903'))
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
CLOSE="document.getElementById('sheet').hidden=true"
TOASTS="[...document.querySelectorAll('.toast')].map(x=>x.innerText).join('|')"
DELS="(window.__deletes||[]).filter(d=>d[0]==='workout_exercises').map(d=>d[2])"
SETDELS="(window.__deletes||[]).filter(d=>d[0]!=='workout_exercises').map(d=>d[0])"
def row(id, ex, day, week, started=None, done=None, skipped=None, sets=(), fb=(), siblings=3, pos=3):
    return {'id': id, 'user_id': 'u1', 'workout_day_id': day, 'exercise_id': ex, 'position': pos, 'target_sets': 4, 'target_rir': 2 if week < 5 else 4,
            'notes': None, 'flag': None, 'skipped_at': None, 'copied_from': None, 'sets': [{'id': s} for s in sets], 'exercise_feedback': [{'workout_exercise_id': id} for _ in fb],
            'workout_days': {'id': day, 'week': week, 'day_index': 1, 'mesocycle_id': 'm1', 'completed_at': done, 'skipped_at': skipped, 'started_at': started, 'superseded_at': None,
                             'workout_exercises': [{'id': f'{day}_{i}'} for i in range(siblings)]}}
# Hack Squat (w3, nothing logged today): week 3 free, week 4 started, week 5 (light) free
LATER_W3=[row('w3_31','e5','d31',3), row('w3_41','e5','d41',4, started='2026-12-01T10:00:00Z'), row('w3_51','e5','d51',5)]
# Incline press (w1, 2 sets logged today): week 3 has a set (history), week 4 free, week 5 is the day's only exercise
LATER_W1=[row('w1_31','e1','d31',3, sets=['s9']), row('w1_41','e1','d41',4, pos=1), row('w1_51','e1','d51',5, siblings=1)]
async def page(br, init='', w=390):
    ctx=await br.new_context(viewport={'width':w,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("localStorage.setItem('wl_warmup_seen','1');"+init)
    pg=await ctx.new_page(); pg.set_default_timeout(5000); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1500); await pg.evaluate(CLOSE); await pg.evaluate("window.__writes=[]; window.__deletes=[]; window.__rows=[]")
    return ctx, pg, errs
async def open_rm(pg, we):
    await pg.click(f'[data-remove="{we}"]'); await pg.wait_for_timeout(800); return await pg.locator('#sheet').inner_text()
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        # 1. the button, the preview, remove today + later weeks, Undo
        ctx,pg,errs=await page(br, f"window.__LATER = {json.dumps(LATER_W3)};")
        b=pg.locator('[data-remove="w3"]')
        ok('each exercise has a labelled Remove button', await b.count()==1 and await b.get_attribute('aria-label')=='Remove Hack Squat' and await pg.locator('[data-remove]').count()>=4)
        t=await open_rm(pg,'w3')
        ok('the sheet says history is never deleted', 'never deleted' in t, t)
        ok('…offers today, and today + the 2 eligible later workouts', await pg.locator('#sheet [data-rm="today"]').count()==1 and 'Remove from today and 2 later workouts' in t, t)
        ok('…lists the exact days that change', 'Day 1: Week 3, Week 5.' in t, t)
        ok('…and the one kept, with the reason', 'Kept: Week 4 (started)' in t, t)
        await pg.click('#sheet [data-rm="both"]'); await pg.wait_for_timeout(1200)
        d=await pg.evaluate(DELS)
        ok('removes today’s row and the 2 eligible later rows only', d==[['w3','w3_31','w3_51']], d)
        ok('no set or rating is deleted directly', await pg.evaluate(SETDELS)==[], await pg.evaluate(SETDELS))
        note=await pg.locator('#rmNote').inner_text() if await pg.locator('#rmNote').count() else ''
        ok('says what was removed, with Undo', 'Removed Hack Squat from today and 2 later workouts.' in note and await pg.locator('#rmUndo').count()==1, note)
        await pg.click('#rmUndo'); await pg.wait_for_timeout(1000)
        rows=await pg.evaluate("(window.__rows||[]).filter(r=>r[0]==='workout_exercises' && r[1]==='upsert').map(r=>r[2])")
        back=rows[-1] if rows else []
        later=[r for r in back if r['id'] in ('w3_31','w3_51')]
        want=[{k:v for k,v in r.items() if k not in ('sets','exercise_feedback','workout_days')} for r in LATER_W3 if r['id']!='w3_41']
        ok('Undo puts the same rows back: same ids and values', sorted(r['id'] for r in back)==['w3','w3_31','w3_51'] and sorted(later,key=lambda r:r['id'])==want, back)
        ok('…with no embedded data in what it writes', all(not set(r)&{'sets','exercise_feedback','workout_days','exercises'} for r in back), [list(r) for r in back])
        ok('…and the notice goes', await pg.locator('#rmNote').count()==0)
        ok('no page errors (remove + undo)', not errs, errs[:2]); await ctx.close()
        # 2. logged history: today stays; a later week with a set stays; a day isn't left empty
        ctx,pg,errs=await page(br, f"window.__LATER = {json.dumps(LATER_W1)};")
        t=await open_rm(pg,'w1')
        ok('today stays when sets are logged, and it says why', await pg.locator('#sheet [data-rm="today"]').count()==0 and 'It stays today: you’ve logged 2 sets of it today.' in t, t)
        ok('…later weeks still offered: only the eligible one', 'Remove from 1 later workout' in t and 'Day 1: Week 4.' in t, t)
        ok('…a week with a set, and a day’s only exercise, are kept and named', 'Week 3 (has sets)' in t and 'Week 5 (only exercise that day)' in t, t)
        await pg.click('#sheet [data-rm="later"]'); await pg.wait_for_timeout(1200)
        d=await pg.evaluate(DELS)
        ok('removes only week 4’s row — never today’s logged row or a row with sets', d==[['w1_41']], d)
        ok('no page errors (history)', not errs, errs[:2]); await ctx.close()
        # 3. logged or started meanwhile → kept (checked again just before the delete)
        ctx,pg,errs=await page(br, f"window.__LATER = {json.dumps(LATER_W3)};")
        await open_rm(pg,'w3')
        await pg.evaluate("window.__SETS_OF = [{ workout_exercise_id: 'w3_31', completed_at: new Date().toISOString() }]; window.__DAYS_OF = ds => ds.map(d => d.id === 'd51' ? { ...d, started_at: '2026-12-22T10:00:00Z' } : d); 0")
        await pg.click('#sheet [data-rm="both"]'); await pg.wait_for_timeout(1200)
        d=await pg.evaluate(DELS)
        ok('a set logged / a workout started since the preview is kept', d==[['w3']], d)
        note=await pg.locator('#rmNote').inner_text() if await pg.locator('#rmNote').count() else ''
        ok('…and the notice says so', '2 kept: logged or started meanwhile.' in note, (note, await pg.evaluate(TOASTS), errs))
        await ctx.close()
        ctx,pg,errs=await page(br, f"window.__LATER = {json.dumps(LATER_W3)};")
        await open_rm(pg,'w3')
        await pg.evaluate("window.__SETS_OF = [{ workout_exercise_id: 'w3', completed_at: new Date().toISOString() }, { workout_exercise_id: 'w3_31', completed_at: null }, { workout_exercise_id: 'w3_51', completed_at: null }]")
        await pg.click('#sheet [data-rm="today"]'); await pg.wait_for_timeout(1000)
        ok('today’s set logged meanwhile (e.g. on another phone) → nothing removed', await pg.evaluate(DELS)==[] and 'Nothing was removed' in await pg.evaluate(TOASTS), await pg.evaluate(TOASTS))
        ok('no page errors (meanwhile)', not errs, errs[:2]); await ctx.close()
        # 4. offline: nothing removed, it says so; Cancel changes nothing
        ctx,pg,errs=await page(br, f"window.__LATER = {json.dumps(LATER_W3)};")
        await open_rm(pg,'w3'); await pg.evaluate("window.__OFFLINE = true")
        await pg.click('#sheet [data-rm="both"]'); await pg.wait_for_timeout(1000)
        ok('offline: nothing removed, and it says so', await pg.evaluate(DELS)==[] and 'No signal — nothing was removed' in await pg.evaluate(TOASTS), await pg.evaluate(TOASTS))
        await pg.evaluate("window.__OFFLINE = false")
        await open_rm(pg,'w3'); await pg.click('#sheet [data-rm="cancel"]'); await pg.wait_for_timeout(500)
        ok('Cancel changes nothing', await pg.evaluate(DELS)==[] and await pg.locator('#sheet').is_hidden())
        await pg.evaluate("window.__OFFLINE = true"); t=await open_rm(pg,'w3')
        ok('offline when opening: says later weeks couldn’t be read, nothing changed', 'Couldn’t read later weeks (no signal). Nothing was changed.' in t, t)
        ok('no page errors (offline)', not errs, errs[:2]); await ctx.close()
        # 5. Undo offline keeps the notice; a light-week row is restored with its own target
        ctx,pg,errs=await page(br, f"window.__LATER = {json.dumps(LATER_W3)};")
        await open_rm(pg,'w3'); await pg.click('#sheet [data-rm="both"]'); await pg.wait_for_timeout(1200)
        await pg.evaluate("window.__OFFLINE = true"); await pg.click('#rmUndo'); await pg.wait_for_timeout(800)
        ok('Undo offline: says so and keeps Undo available', 'couldn’t undo yet' in await pg.evaluate(TOASTS) and await pg.locator('#rmUndo').is_enabled(), await pg.evaluate(TOASTS))
        await pg.evaluate("window.__OFFLINE = false"); await pg.click('#rmUndo'); await pg.wait_for_timeout(1000)
        rows=await pg.evaluate("(window.__rows||[]).filter(r=>r[0]==='workout_exercises' && r[1]==='upsert').map(r=>r[2])")
        ok('…and works once back online (light week keeps its own target)', rows and any(r['id']=='w3_51' and r['target_rir']==4 for r in rows[-1]), rows[-1:] )
        ok('no page errors (undo offline)', not errs, errs[:2]); await ctx.close()
        # 6. 320 px: no sideways scroll on the workout or in the sheet; the button is a real target
        ctx,pg,errs=await page(br, f"window.__LATER = {json.dumps(LATER_W3)};", w=320)
        sw=await pg.evaluate("document.documentElement.scrollWidth")
        bb=await pg.locator('[data-remove="w3"]').bounding_box(); rb=await pg.locator('[data-replace="w3"]').bounding_box()
        ok('320 px: workout has no sideways scroll; Remove is the same size target as Replace (≥ 24 px, WCAG 2.5.8)', sw<=320 and bb and bb['height']>=rb['height']-0.5 and bb['width']>=24 and bb['height']>=24, (sw, bb, rb))
        await open_rm(pg,'w3'); sw=await pg.evaluate("document.documentElement.scrollWidth")
        ok('320 px: the Remove sheet has no sideways scroll', sw<=320, sw)
        await pg.evaluate(CLOSE); await pg.focus('[data-remove="w3"]'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(800)
        ok('keyboard: Enter on Remove opens the sheet', 'Remove Hack Squat' in await pg.locator('#sheet h3').inner_text())
        ok('no page errors (320 px)', not errs, errs[:2]); await ctx.close()
        await br.close()
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try: asyncio.run(main())
except Exception as e: ok('test ran to the end', False, str(e).splitlines()[0])
finally: srv.terminate()
fails=[r for r in R if r[0]=='FAIL']
for r in R: print(r[0], r[1], '' if r[0]=='PASS' else str(r[2])[:500])
print(f"REMOVEEX269 {'PASSED' if not fails else 'FAILED'} ({len(R)-len(fails)}/{len(R)})"); sys.exit(1 if fails else 0)
