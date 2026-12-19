# v1.23.1 (review R75, 2026-12-19): the workout screen side of the P0 corrections. Synthetic data only.
#  - R75-02b: last week's set 2 was skipped and set 3 was logged at a much heavier weight → today's set 2 anchors on
#    set 1 (nearest logged set below it), never on set 3 by array position
#  - R75-05: the suggestion stays inside the rep range even after a 25-rep set on an 8–15 lift; the reps you actually
#    log are saved as typed (25, never truncated) and re-render as 25
import os, asyncio, subprocess, sys, json
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8863'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
SETS="(window.__writes||[]).filter(x=>x[0]==='sets').map(x=>x[1])"
CLOSE="document.getElementById('sheet').hidden=true"
async def page(br, init=''):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("localStorage.setItem('wl_warmup_seen','1');"+init)
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1500); await pg.evaluate(CLOSE); return ctx, pg, errs
async def val(loc): return await loc.evaluate("e => e.value || e.placeholder")
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        # R75-02b: set 2 skipped last week, set 3 logged heavier
        SKIP="""window.__WE_PATCH = w => w.id === 'w1' ? { ...w, sets: [
          { id: 's1', set_index: 1, weight: 70, reps: 11, rir: 2, completed_at: '2026-11-10T18:00:00Z' },
          { id: 's3', set_index: 3, weight: 100, reps: 8, rir: 2, completed_at: '2026-11-10T18:05:00Z' }] } : w;"""
        ctx,pg,errs=await page(br, SKIP)
        r2=pg.locator('[data-we="w1"] .set[data-idx="2"]')
        w2=await r2.locator('[data-f="weight"]').input_value()
        ok('set 2 (skipped last week) anchors on set 1, not set 3', w2!='' and float(w2) < 90, w2)
        ok('…its suggested weight is set 1’s (70)', w2 in ('70','72.5'), w2)
        await r2.locator('[data-f="weight"]').fill('70'); await r2.locator('[data-f="weight"]').dispatch_event('change'); await pg.wait_for_timeout(600)
        t=await r2.locator('[data-dir="weight"]').get_attribute('title') or ''
        ok('set 2’s ▲/▼ compares 70 with set 1 (70), not set 3 (100)', '70 → 70' in t and 'same as' in t, t)
        ok('no page errors (skipped slot)', not errs, errs[:2]); await ctx.close()
        # R75-05: last week 70 × 25 on an 8–15 lift → today's suggestion stays inside 8–15
        HIGH="""window.__WE_PATCH = w => w.id === 'w1' ? { ...w, sets: [
          { id: 's1', set_index: 1, weight: 70, reps: 25, rir: 2, completed_at: '2026-11-10T18:00:00Z' }] } : w;"""
        ctx,pg,errs=await page(br, HIGH)
        sugs=await pg.evaluate("[...document.querySelectorAll('[data-we=\"w1\"] .set:not(.done) [data-f=\"reps\"]')].map(e => e.dataset.sug)")
        ok('suggested reps stay inside 8–15 after a 25-rep set', sugs and all(s!='' and 8 <= int(s) <= 15 for s in sugs), sugs)
        ws=await pg.evaluate("[...document.querySelectorAll('[data-we=\"w1\"] .set:not(.done) [data-f=\"weight\"]')].map(e => e.value)")
        ok('…and the weight rises at most 5%', ws and all(w!='' and float(w) <= 70*1.05 for w in ws), ws)
        ok('no page errors (above range)', not errs, errs[:2]); await ctx.close()
        # Owner review: pain, "Too much" and poor recovery outrank the minimum — last week 70 × 6 on an 8–15 lift
        LOW="window.__WE_PATCH = w => w.id === 'w1' ? { ...w, sets: [{ id: 's1', set_index: 1, weight: 70, reps: 6, rir: 2, completed_at: '2026-11-10T18:00:00Z' }] } : w;"
        for what,fb,want in [('normal, recovered', "{ muscle_group: 'Chest', soreness: 1, workload: 1, joint_pain: 0, workout_days: { week: 1, day_index: 1 } }", '8'),
                             ('"Too much"', "{ muscle_group: 'Chest', soreness: 1, workload: 3, joint_pain: 0, workout_days: { week: 1, day_index: 1 } }", '6'),
                             ('joint pain', "{ muscle_group: 'Chest', soreness: 1, workload: 1, joint_pain: 2, workout_days: { week: 1, day_index: 1 } }", '6'),
                             ('poor recovery', "{ muscle_group: 'Chest', soreness: 3, workload: 1, joint_pain: 0, workout_days: { week: 1, day_index: 1 } }", '6')]:
            ctx,pg,errs=await page(br, LOW+f"window.__FB = [{fb}];")
            r2=pg.locator('[data-we="w1"] .set[data-idx="2"]')
            sug=await r2.locator('[data-f="reps"]').get_attribute('data-sug'); w2=await r2.locator('[data-f="weight"]').input_value()
            ok(f'{what}: 70×6 last week → set 2 suggests {want} reps at 70', sug==want and w2=='70', (sug,w2))
            ok(f'no page errors ({what})', not errs, errs[:2]); await ctx.close()
        # R75-05: you log 25 reps on 8–15 → saved as 25 (never truncated), and it re-renders as 25
        ctx,pg,errs=await page(br)
        row=pg.locator('[data-we="w1"] .set[data-idx="3"]')
        await row.locator('[data-f="reps"]').fill('25'); await row.locator('.check').click(); await pg.wait_for_timeout(900)
        w=[s for s in await pg.evaluate(SETS) if s.get('set_index')==3 and s.get('completed_at') and s.get('workout_exercise_id')=='w1']
        ok('25 reps on an 8–15 lift are saved as 25 at the target RIR', w and w[-1]['reps']==25 and w[-1]['rir']==2, w[-1:])
        ok('…and the box still shows 25', await row.locator('[data-f="reps"]').input_value()=='25')
        ok('no page errors (log 25)', not errs, errs[:2]); await ctx.close()
        SAVED="""window.__WE_PATCH = w => w.id === 'w1' ? { ...w, sets: [...w.sets,
          { id: 's3', set_index: 3, weight: 70, reps: 25, rir: 2, completed_at: new Date().toISOString() }] } : w;"""
        ctx,pg,errs=await page(br, SAVED)
        ok('a saved 25-rep set re-renders as 25', await pg.locator('[data-we="w1"] .set[data-idx="3"] [data-f="reps"]').input_value()=='25')
        ok('no page errors (re-render)', not errs, errs[:2]); await ctx.close()
        await br.close()
    srv.terminate()
asyncio.run(main())
fails=[r for r in R if r[0]=='FAIL']
for r in R: print(r[0], r[1], '' if r[0]=='PASS' else str(r[2])[:400])
print(f"R75 WORKOUT TESTS: {len(R)-len(fails)}/{len(R)} passed"); sys.exit(1 if fails else 0)
