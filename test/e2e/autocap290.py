# WL-002–005 (owner decisions 2027-01-02): the automatic +5 lb ceiling on the workout screen.
#  - last time 400 × 10 at 3 RIR, this week 2 RIR: the suggested weight is 405 (was 410: the 2.5 % step, under +5 %)
#  - one ✓ logs exactly the suggestion (405 and its reps) at the prescribed RIR — nothing else
#  - a weight typed by hand (420) is not capped and is logged as typed
#  - D1: a dumbbell lift's weight column reads "lb each"; other equipment reads "lb"
# Mock: Incline Dumbbell Press (w1, range 8–15), set 3, with last time's sets patched to 400 lb at 3 RIR.
# Fails before this change (suggestion 410; header "lb").
import os, asyncio, subprocess, sys, time
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8876'))
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
SETS="(window.__writes||[]).filter(x=>x[0]==='sets').map(x=>x[1])"
CLOSE="document.getElementById('sheet').hidden=true"
ROW='[data-we="w1"] .set[data-idx="3"]'
def logged(ws, we='w1', idx=3): return [s for s in ws if s.get('workout_exercise_id')==we and s.get('set_index')==idx and s.get('completed_at')]
HEAVY=MOCK.replace("weight: 70, reps: 11, rir: 2, completed_at: now }","weight: 400, reps: 11, rir: 3, completed_at: now }").replace(
    "weight: 70, reps: 10, rir: 2, completed_at: now }","weight: 400, reps: 10, rir: 3, completed_at: now }")
# a neutral Chest rating ("Pretty good", not sore, no joint pain): the mock's default rating holds the lift
HEAVY=HEAVY.replace("muscle_feedback: [{ muscle_group: 'Chest', soreness: 3, workload: 3, joint_pain: 2,","muscle_feedback: [{ muscle_group: 'Chest', soreness: 1, workload: 1, joint_pain: 0, performance: 0,")
assert HEAVY.count('weight: 400') == 2 and "workload: 1, joint_pain: 0, performance: 0" in HEAVY, '400 lb mock patch no longer applies'
DB=MOCK.replace("ex('e1','Incline Dumbbell Press','Chest')","{ ...ex('e1','Incline Dumbbell Press','Chest'), equipment: 'Dumbbell' }")
assert DB != MOCK, 'dumbbell mock patch no longer applies'
async def page(br, mock):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=mock))
    await ctx.add_init_script("localStorage.setItem('wl_warmup_seen','1');")
    pg=await ctx.new_page(); pg.set_default_timeout(5000); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1500); await pg.evaluate(CLOSE); await pg.evaluate("window.__writes = []")
    return ctx, pg, errs
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        # 1. the suggestion and one-tap logging
        ctx,pg,errs=await page(br, HEAVY); row=pg.locator(ROW); w=row.locator('[data-f="weight"]'); reps=row.locator('[data-f="reps"]'); ck=row.locator('.check')
        wv=await w.input_value(); sug=await reps.get_attribute('data-sug'); ph=await reps.get_attribute('placeholder')
        ok('400 × 10 @3 → @2: suggested weight is 405 (at most +5 lb)', wv=='405', wv)
        ok('…with a rep target inside 8–15', sug is not None and sug.isdigit() and 8 <= int(sug) <= 15, (sug, ph))
        note=await pg.locator('[data-we="w1"]').inner_text()
        ok('…and no "up to 5% on an easy week" wording on the card', 'easy week' not in note and '410' not in note, note[:300])
        await ck.click(); await pg.wait_for_timeout(900)
        got=logged(await pg.evaluate(SETS))
        ok('one ✓ logs exactly 405 × the suggested reps at the prescribed 2 RIR, once', len(got)==1 and got[0]['weight']==405 and str(got[0]['reps'])==sug and got[0]['rir']==2, got)
        ok('no page errors (suggestion)', not errs, errs[:2]); await ctx.close()
        # 2. a weight typed by hand is never capped
        ctx,pg,errs=await page(br, HEAVY); row=pg.locator(ROW); w=row.locator('[data-f="weight"]'); reps=row.locator('[data-f="reps"]'); ck=row.locator('.check')
        await w.fill('420'); await w.dispatch_event('change'); await pg.wait_for_timeout(300)
        ok('typing 420 keeps 420 (manual weights are not capped)', await w.input_value()=='420', await w.input_value())
        await reps.fill('8'); await ck.click(); await pg.wait_for_timeout(900)
        got=logged(await pg.evaluate(SETS))
        ok('…and logs 420 × 8 as typed', len(got)==1 and got[0]['weight']==420 and got[0]['reps']==8, got)
        ok('no page errors (manual)', not errs, errs[:2]); await ctx.close()
        # 3. D1: "lb each" on dumbbell lifts only
        ctx,pg,errs=await page(br, DB)
        h1=await pg.locator('[data-we="w1"] .set-head').inner_text(); h3=await pg.locator('[data-we="w3"] .set-head').inner_text()
        a1=await pg.locator(ROW+' [data-f="weight"]').get_attribute('aria-label')
        ok('dumbbell lift: the weight column reads "lb each"', 'lb each' in h1, h1)
        ok('…and the weight box is labelled "lb each" for screen readers', 'lb each' in (a1 or ''), a1)
        ok('machine lift: the column reads "lb" (no "each")', 'lb' in h3 and 'each' not in h3, h3)
        sw=await pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
        ok('no sideways scroll at 390 px with "lb each"', sw)
        ok('no page errors (dumbbell)', not errs, errs[:2]); await ctx.close()
        # 4. 320 px: the longer label still fits
        ctx=await br.new_context(viewport={'width':320,'height':700},is_mobile=True)
        await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=DB))
        await ctx.add_init_script("localStorage.setItem('wl_warmup_seen','1');")
        pg=await ctx.new_page(); await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1500); await pg.evaluate(CLOSE)
        sw=await pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
        hd=await pg.evaluate("(() => { const h = document.querySelector('[data-we=\"w1\"] .set-head div:nth-child(2)'); return h ? h.scrollWidth <= h.clientWidth + 1 : false })()")
        ok('320 px: no sideways scroll, and "lb each" fits its column', sw and hd, (sw, hd))
        await ctx.close(); await br.close()
    for r in R: print(*r)
    f=[r for r in R if r[0]=='FAIL']
    print(f"AUTOCAP290 {'PASSED' if not f else 'FAILED'} ({len(R)-len(f)}/{len(R)})")
    return 1 if f else 0
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(1)
try: code=asyncio.run(main())
finally: srv.terminate()
sys.exit(1 if code else 0)
