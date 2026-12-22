# v1.15.0 — add an exercise during a meso (today / today + later weeks), remove an unlogged one,
# the RIR dropdown's number no longer sits on its arrow, and More → Send feedback.
import os
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8815'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
SHOTS=os.environ.get('SHOTS')
ROWS="(t,k)=>(window.__rows||[]).filter(r=>r[0]===t&&r[1]===k).map(r=>r[2])"
async def close_sheets(pg):
    for _ in range(4):
        if await pg.locator('.sheet:not([hidden]) [data-skip], .sheet:not([hidden]) .sheet-x').count()==0: break
        await pg.locator('.sheet:not([hidden]) [data-skip], .sheet:not([hidden]) .sheet-x').first.click(); await pg.wait_for_timeout(200)
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=2)
        await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
        errs=[]
        pg=await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1200)
        await pg.evaluate("window.closeSheet ? closeSheet() : document.getElementById('sheet').hidden=true")
        # v1.23.1 (review R75, owner rule): the set-1 RIR dropdown is gone — RIR is the prescribed effort, not an input
        ok('no set-1 RIR dropdown', await pg.locator('[data-rir1], .rir1').count()==0)
        # Add exercise
        ok('Add an exercise button shown', await pg.locator('#addEx').count()==1)
        await pg.click('#addEx'); await pg.wait_for_timeout(500)
        await pg.select_option('#axMuscle','Quads'); await pg.wait_for_timeout(200)
        names=await pg.locator('[data-ax-id]').all_inner_texts()
        ok('already-in-today exercises not offered', not any('Hack Squat' in n for n in names) and any('Leg Extension' in n for n in names), names)
        await pg.locator('[data-ax-id]', has_text='Leg Extension').click(); await pg.wait_for_timeout(200)
        await pg.select_option('#axSets','2')
        if SHOTS: await pg.locator('#sheet .panel').screenshot(path=os.path.join(SHOTS,'add-exercise.png'))
        await pg.click('[data-ax="future"]'); await pg.wait_for_timeout(800)
        ins=await pg.evaluate(f"({ROWS})('workout_exercises','insert')")
        today=ins[0] if ins else {}
        ok('adds today with the chosen sets', today.get('workout_day_id')=='d21' and today.get('exercise_id')=='e6' and today.get('target_sets')==2 and today.get('position')==6, today)
        ok('target effort follows this week', today.get('target_rir') is not None, today)
        later=ins[1] if len(ins)>1 else []
        ok('adds to every later week of this day', isinstance(later,list) and sorted(r['workout_day_id'] for r in later)==['d31','d41','d51'], later)
        ok('light week gets 70% of the sets (2 → 1)', any(r['workout_day_id']=='d51' and r['target_sets']==1 for r in later), later)
        # Remove an unlogged exercise (Pull-Up has no sets)
        await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1000)
        await pg.evaluate("document.getElementById('sheet').hidden=true")
        # v1.33.0 (UX-EX-01): Remove is its own button; Replace's sheet links to it. Full matrix in removeex269.py.
        await pg.click('[data-replace="w2"]'); await pg.wait_for_timeout(400)
        ok('Replace links to Remove', await pg.locator('#rpRemove').count()==1)
        await pg.click('#rpRemove'); await pg.wait_for_timeout(700)
        ok('…which opens the Remove sheet for that exercise', 'Remove Pull-Up' in await pg.locator('#sheet h3').inner_text())
        await pg.click('#sheet [data-rm="today"]'); await pg.wait_for_timeout(900)
        rm=await pg.evaluate("(window.__rpcs||[]).filter(r=>r.fn==='remove_planned_exercises').map(r=>r.args)")
        ok('removes just that exercise from today (one database call, no direct delete)', rm and rm[-1]['p_ids']==['w2'] and rm[-1]['p_today']=='w2' and not [d for d in await pg.evaluate("window.__deletes||[]") if d[0]=='workout_exercises'], rm)
        await pg.evaluate("document.getElementById('sheet').hidden=true")
        await pg.click('[data-remove="w1"]'); await pg.wait_for_timeout(700)
        ok('no remove from today when sets are logged', await pg.locator('#sheet [data-rm="today"]').count()==0 and 'It stays today' in await pg.locator('#sheet').inner_text())
        await pg.evaluate("document.getElementById('sheet').hidden=true")
        # Feedback
        await pg.goto(B+'#/explore'); await pg.wait_for_timeout(500)
        ok('More lists Send feedback', await pg.locator('[data-go="#/feedback"]').count()==1)
        await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(500); await pg.goto(B+'#/feedback'); await pg.wait_for_timeout(700)
        ok('Send is off until a rating or note', await pg.is_disabled('#fbSend'))
        await pg.click('[data-star="4"]'); await pg.click('[data-kind="bug"]'); await pg.fill('#fbMsg','RIR arrow overlaps')
        ok('stars show 4 picked', await pg.locator('[data-star][aria-pressed="true"]').count()==4)
        if SHOTS: await pg.locator('main .card').first.screenshot(path=os.path.join(SHOTS,'feedback.png'))
        await pg.click('#fbSend'); await pg.wait_for_timeout(500)
        fb=(await pg.evaluate(f"({ROWS})('app_feedback','insert')") or [{}])[-1]
        ok('sends rating, kind, note, version, screen', fb.get('rating')==4 and fb.get('kind')=='bug' and fb.get('message')=='RIR arrow overlaps' and fb.get('app_version') and fb.get('screen')=='workout', fb)
        await pg.evaluate("window.__NO_FEEDBACK = true"); await pg.goto(B+'#/explore'); await pg.goto(B+'#/feedback'); await pg.wait_for_timeout(500)
        ok('before the table exists: says so, Send stays off', 'isn’t switched on yet' in await pg.inner_text('main') and await pg.is_disabled('#fbSend'))
        ok('no page errors', not errs, errs)
        await br.close()
try: asyncio.run(main())
finally: srv.terminate()
for r in R: print(*r)
bad=[r for r in R if r[0]=='FAIL']
print('V1.15.0 MID-MESO + FEEDBACK TESTS', 'FAILED' if bad else 'PASSED', f'({len(R)-len(bad)}/{len(R)})')
sys.exit(1 if bad else 0)
