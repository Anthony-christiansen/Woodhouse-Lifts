# v1.33.0 (owner decision 2026-12-22, UX-EX-01): remove an exercise from today, or from today and every later eligible
# workout of this day.
#  - a visible Remove button on each exercise (labelled), and Replace's sheet links to it
#  - the sheet lists the exact later weeks that change, and the ones kept and why, before anything happens
#  - later rows go only on workouts not completed, skipped or started, with no set and no rating, never leaving a day empty
#  - today goes only when nothing of it is logged or rated; otherwise only later weeks are offered
#  - the app never deletes the rows itself: it calls remove_planned_exercises (check + delete in one locked database
#    transaction; its races are tested on real PostgreSQL in test/pg.removeex.mjs) and shows what the database kept
#  - sets waiting to sync on this phone keep their row; a retry after a lost answer reuses the request id
#  - offline / failed / the database function missing: nothing is removed, and it says so (never a fallback delete)
#  - Undo calls undo_exercise_removal and says what couldn't be put back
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
    await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1500); await pg.evaluate(CLOSE); await pg.evaluate("window.__writes=[]; window.__deletes=[]; window.__rows=[]; window.__rpcs=[]")
    return ctx, pg, errs
async def open_rm(pg, we):
    await pg.click(f'[data-remove="{we}"]'); await pg.wait_for_timeout(800); return await pg.locator('#sheet').inner_text()
RPC="(window.__rpcs||[]).filter(r=>r.fn==='remove_planned_exercises').map(r=>r.args)"
UNDO="(window.__rpcs||[]).filter(r=>r.fn==='undo_exercise_removal').map(r=>r.args)"
NOTE="(document.getElementById('rmNote')||{}).innerText||''"
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        # 1. the button, the preview, remove today + later weeks through the database function, Undo
        ctx,pg,errs=await page(br, f"window.__LATER = {json.dumps(LATER_W3)};")
        b=pg.locator('[data-remove="w3"]')
        ok('each exercise has a labelled Remove button', await b.count()==1 and await b.get_attribute('aria-label')=='Remove Hack Squat' and await pg.locator('[data-remove]').count()>=4)
        t=await open_rm(pg,'w3')
        ok('the sheet says history is never deleted', 'never deleted' in t, t)
        ok('…offers today, and today + the 2 eligible later workouts', await pg.locator('#sheet [data-rm="today"]').count()==1 and 'Remove from today and 2 later workouts' in t, t)
        ok('…lists the exact days that change', 'Day 1: Week 3, Week 5.' in t, t)
        ok('…and the one kept, with the reason', 'Kept: Week 4 (started)' in t, t)
        await pg.click('#sheet [data-rm="both"]'); await pg.wait_for_timeout(1200)
        c=await pg.evaluate(RPC)
        ok('one database call removes today and the 2 eligible rows (today named as today)', len(c)==1 and c[0]['p_ids']==['w3','w3_31','w3_51'] and c[0]['p_today']=='w3' and len(c[0]['p_request'])==36, c)
        ok('the app deletes nothing itself', await pg.evaluate(DELS)==[] and await pg.evaluate(SETDELS)==[], await pg.evaluate("window.__deletes"))
        note=await pg.evaluate(NOTE)
        ok('says what was removed, with Undo', 'Removed Hack Squat from today and 2 later workouts.' in note and await pg.locator('#rmUndo').count()==1, note)
        await pg.click('#rmUndo'); await pg.wait_for_timeout(1000)
        u=await pg.evaluate(UNDO)
        ok('Undo asks the database to put that removal back', u==[{'p_removal': 'rm-'+c[0]['p_request'][:8]}], u)
        ok('…says it is back, and the notice goes', 'Hack Squat is back' in await pg.evaluate(TOASTS) and await pg.locator('#rmNote').count()==0, await pg.evaluate(TOASTS))
        ok('no page errors (remove + undo)', not errs, errs[:2]); await ctx.close()
        # 2. logged history: today stays; a later week with a set stays; a day isn't left empty
        ctx,pg,errs=await page(br, f"window.__LATER = {json.dumps(LATER_W1)};")
        t=await open_rm(pg,'w1')
        ok('today stays when sets are logged, and it says why', await pg.locator('#sheet [data-rm="today"]').count()==0 and 'It stays today: you’ve logged 2 sets of it today.' in t, t)
        ok('…later weeks still offered: only the eligible one', 'Remove from 1 later workout' in t and 'Day 1: Week 4.' in t, t)
        ok('…a week with a set, and a day’s only exercise, are kept and named', 'Week 3 (has sets)' in t and 'Week 5 (only exercise that day)' in t, t)
        await pg.click('#sheet [data-rm="later"]'); await pg.wait_for_timeout(1200)
        c=await pg.evaluate(RPC)
        ok('asks only for week 4’s row — never today’s logged row or a row with sets', len(c)==1 and c[0]['p_ids']==['w1_41'] and c[0]['p_today'] is None, c)
        ok('no page errors (history)', not errs, errs[:2]); await ctx.close()
        # 3. the database refuses some (logged / started meanwhile, e.g. on another phone): they are kept and named
        ctx,pg,errs=await page(br, f"window.__LATER = {json.dumps(LATER_W3)}; window.__RM_REFUSE = {{ w3_31: 'has sets', w3_51: 'workout started' }};")
        await open_rm(pg,'w3'); await pg.click('#sheet [data-rm="both"]'); await pg.wait_for_timeout(1200)
        note=await pg.evaluate(NOTE)
        ok('rows the database protected are kept and the notice names why', 'Removed Hack Squat from today.' in note and '2 kept (has sets, started).' in note, note)
        await ctx.close()
        ctx,pg,errs=await page(br, f"window.__LATER = {json.dumps(LATER_W3)}; window.__RM_REFUSE = {{ w3: 'has sets' }};")
        await open_rm(pg,'w3'); await pg.click('#sheet [data-rm="today"]'); await pg.wait_for_timeout(1000)
        ok('all refused → nothing removed, and it says why', 'Nothing was removed: Hack Squat is protected (has sets).' in await pg.evaluate(TOASTS) and await pg.locator('#rmNote').count()==0, await pg.evaluate(TOASTS))
        ok('no page errors (refused)', not errs, errs[:2]); await ctx.close()
        # 4. a set waiting to sync on this phone keeps its row (it is not even sent)
        Q="window.__FAIL_NET = true; localStorage.setItem('wl_pending_sets_v1:u1', JSON.stringify({ 'w3_31:1': { workout_exercise_id: 'w3_31', set_index: 1, weight: 100, reps: 8, rir: 2, completed_at: '2026-12-22T10:00:00Z' } }));"
        ctx,pg,errs=await page(br, f"window.__LATER = {json.dumps(LATER_W3)};"+Q)
        await open_rm(pg,'w3')
        ok('the “waiting to sync” badge doesn’t cover the sheet’s buttons', await pg.locator('#syncBadge').is_hidden())
        await pg.click('#sheet [data-rm="both"]'); await pg.wait_for_timeout(1200)
        c=await pg.evaluate(RPC); note=await pg.evaluate(NOTE)
        ok('a row with a set waiting to sync on this phone is not sent, and is named', c and c[0]['p_ids']==['w3','w3_51'] and '1 kept (sets waiting to sync).' in note, (c, note))
        ok('…and that waiting set is still on the phone', 'w3_31:1' in await pg.evaluate("localStorage.getItem('wl_pending_sets_v1:u1')||''"))
        ok('no page errors (queue)', not errs, errs[:2]); await ctx.close()
        # 5. offline: nothing removed; tapping again once online reuses the request id (can't remove twice)
        ctx,pg,errs=await page(br, f"window.__LATER = {json.dumps(LATER_W3)};")
        await open_rm(pg,'w3'); await pg.evaluate("window.__OFFLINE = true")
        await pg.click('#sheet [data-rm="both"]'); await pg.wait_for_timeout(1000)
        ok('offline: not removed yet, and it says so', 'No signal — not removed yet' in await pg.evaluate(TOASTS) and await pg.locator('#rmNote').count()==0, await pg.evaluate(TOASTS))
        ok('…the sheet stays, ready to tap again', await pg.locator('#sheet [data-rm="both"]').is_enabled())
        await pg.evaluate("window.__OFFLINE = false"); await pg.click('#sheet [data-rm="both"]'); await pg.wait_for_timeout(1200)
        c=await pg.evaluate(RPC)
        ok('…the retry uses the same request id', len(c)==2 and c[0]['p_request']==c[1]['p_request'], c)
        ok('…and then removes', 'Removed Hack Squat' in await pg.evaluate(NOTE))
        await open_rm(pg,'w2'); await pg.click('#sheet [data-rm="cancel"]'); await pg.wait_for_timeout(500)
        ok('Cancel changes nothing', len(await pg.evaluate(RPC))==2 and await pg.locator('#sheet').is_hidden())
        await pg.evaluate("window.__OFFLINE = true"); t=await open_rm(pg,'w2')
        ok('offline when opening: says later weeks couldn’t be read, nothing changed', 'Couldn’t read later weeks (no signal). Nothing was changed.' in t, t)
        ok('no page errors (offline)', not errs, errs[:2]); await ctx.close()
        # 6. the database function isn't there yet (app deployed before the migration): nothing, and never a fallback delete
        ctx,pg,errs=await page(br, f"window.__LATER = {json.dumps(LATER_W3)}; window.__RPC_ERR = {{ remove_planned_exercises: {{ code: 'PGRST202', message: 'Could not find the function public.remove_planned_exercises' }} }};")
        await open_rm(pg,'w3'); await pg.click('#sheet [data-rm="both"]'); await pg.wait_for_timeout(1000)
        ok('function missing: "isn’t available yet", nothing deleted', 'Removing isn’t available yet — nothing was changed.' in await pg.evaluate(TOASTS) and await pg.evaluate(DELS)==[], await pg.evaluate(TOASTS))
        ok('no page errors (no function)', not errs, errs[:2]); await ctx.close()
        # 7. Undo: offline keeps it available; a partial undo says what wasn't put back
        ctx,pg,errs=await page(br, f"window.__LATER = {json.dumps(LATER_W3)}; window.__UNDO_RES = {{ restored: ['w3', 'w3_51'], not_restored: [{{ id: 'w3_31', reason: 'workout done' }}] }};")
        await open_rm(pg,'w3'); await pg.click('#sheet [data-rm="both"]'); await pg.wait_for_timeout(1200)
        await pg.evaluate("window.__OFFLINE = true"); await pg.click('#rmUndo'); await pg.wait_for_timeout(800)
        ok('Undo offline: says so and keeps Undo available', 'couldn’t undo yet' in await pg.evaluate(TOASTS) and await pg.locator('#rmUndo').is_enabled(), await pg.evaluate(TOASTS))
        await pg.evaluate("window.__OFFLINE = false"); await pg.click('#rmUndo'); await pg.wait_for_timeout(1000)
        ok('…once online: says what was put back and what wasn’t, and why', 'Hack Squat is back in 2 workouts; 1 not put back (workout done).' in await pg.evaluate(TOASTS), await pg.evaluate(TOASTS))
        ok('…two Undo calls for the same removal (harmless: the database answers a repeat the same)', len(await pg.evaluate(UNDO))==2)
        ok('no page errors (undo)', not errs, errs[:2]); await ctx.close()
        # 8. 320 px and keyboard
        ctx,pg,errs=await page(br, f"window.__LATER = {json.dumps(LATER_W3)};", w=320)
        sw=await pg.evaluate("document.documentElement.scrollWidth")
        bb=await pg.locator('[data-remove="w3"]').bounding_box(); rb=await pg.locator('[data-replace="w3"]').bounding_box()
        ok('320 px: workout has no sideways scroll; Remove is the same 44 px target as Replace', sw<=320 and bb and bb['height']>=43.9 and bb['width']>=43.9 and abs(bb['height']-rb['height'])<0.5, (sw, bb, rb))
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
