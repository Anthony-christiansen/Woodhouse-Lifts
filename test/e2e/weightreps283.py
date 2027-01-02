# Weight/reps audit (owner, 2026-12-31): what the workout screen does when you change a set's weight yourself.
#  - a weight past the automatic ~5 % cap is not a "Manual bump … injury risk" warning (70 → 75 lb showed one before)
#  - an equivalent-effort estimate below the rep range is never shown as the target and never logged by one ✓:
#    the reps box shows the range (8–15), and ✓ asks for the reps you did (before: "5–6", and ✓ logged 5)
#  - inside the range nothing changes: the estimate is shown and one ✓ logs it
#  - reps you typed are never replaced; the prescribed RIR is what's logged
#  - offline: the reps you type after the prompt are kept on the phone and sent once
#  - WL-001: a weight with no estimate (e.g. a light week) clears the row's old suggestion instead of logging it
#  - WL-001: the heavy-side note names the programmed range, last time, and the weight that stays in range
# Mock: Incline Dumbbell Press (w1, range 8–15), set 3: last time 70 × 10, suggestion 70 × 10 at 2 RIR.
# Fails on main before this change (placeholder "5–6" and ✓ logs 5 reps at 80 lb; 'Manual bump' at 75 lb).
import os, asyncio, subprocess, sys
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8875'))
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
SETS="(window.__writes||[]).filter(x=>x[0]==='sets').map(x=>x[1])"
CLOSE="document.getElementById('sheet').hidden=true"
TOASTS="[...document.querySelectorAll('.toast')].map(x=>x.innerText).join('|')"
ROW='[data-we="w1"] .set[data-idx="3"]'
def logged(ws, we='w1', idx=3): return [s for s in ws if s.get('workout_exercise_id')==we and s.get('set_index')==idx and s.get('completed_at')]
# WL-001: the same mock with its week 2 turned into the light (deload) week of a 3-week program — there the app
# suggests its own light-week numbers and has no equivalent-effort estimate for another weight
LIGHT=MOCK.replace("weeks: 5, days_per_week: 4, status: 'active'","weeks: 3, days_per_week: 4, status: 'active'").replace(
    "for (let w = 1; w <= 5; w++) for (let d = 1; d <= 4; d++) days.push({ id: `d${w}${d}`, week: w,",
    "for (let w = 1; w <= 2; w++) for (let d = 1; d <= 4; d++) days.push({ id: `d${w}${d}`, week: w === 2 ? 3 : w,")
assert LIGHT != MOCK and LIGHT.count('w === 2 ? 3') == 1, 'light-week mock patch no longer applies'
async def page(br, init='', mock=None):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    body=mock or MOCK
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=body))
    await ctx.add_init_script("localStorage.setItem('wl_warmup_seen','1');"+init)
    pg=await ctx.new_page(); pg.set_default_timeout(5000); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1500); await pg.evaluate(CLOSE); await pg.evaluate("window.__writes = []")
    return ctx, pg, errs
async def set_weight(pg, v):
    w=pg.locator(ROW+' [data-f="weight"]'); await w.fill(str(v)); await w.dispatch_event('change'); await pg.wait_for_timeout(250)
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        # 1. heavier than the range supports: no 1–2 / 5-rep target, nothing logged by itself
        ctx,pg,errs=await page(br); row=pg.locator(ROW); reps=row.locator('[data-f="reps"]'); ck=row.locator('.check')
        await set_weight(pg, 80)
        ph=await reps.get_attribute('placeholder'); sug=await reps.get_attribute('data-sug'); t=await pg.evaluate(TOASTS)
        ok('70 × 10 → 80 lb: the reps box shows the range 8–15, no estimate', ph=='8–15' and not sug, (ph, sug))
        ok('…a neutral note says to do the reps you can and type them', '80 lb is heavier than the programmed 8–15 reps' in t and 'may get fewer than 8' in t and '~' not in t and 'injury' not in t, t)
        ok('…✓ reads "? reps" (it will ask, not invent)', '× ? reps' in (await ck.get_attribute('aria-label')), await ck.get_attribute('aria-label'))
        await ck.click(); await pg.wait_for_timeout(700)
        t=await pg.evaluate(TOASTS); focused=await pg.evaluate("document.activeElement?.dataset?.f")
        ok('one ✓ with the box empty asks for reps and logs nothing', 'Enter reps first' in t and not logged(await pg.evaluate(SETS)), t)
        ok('…and puts the cursor in the reps box', focused=='reps', focused)
        await reps.fill('7'); await ck.click(); await pg.wait_for_timeout(900)
        w=logged(await pg.evaluate(SETS))
        ok('typed 7 → logs 80 × 7 at the prescribed 2 RIR, once', len(w)==1 and w[0]['weight']==80 and w[0]['reps']==7 and w[0]['rir']==2, w)
        ok('no page errors (heavy)', not errs, errs[:2]); await ctx.close()
        # 2. inside the range: unchanged one-tap logging of the estimate
        ctx,pg,errs=await page(br); row=pg.locator(ROW); reps=row.locator('[data-f="reps"]'); ck=row.locator('.check')
        await set_weight(pg, 65)
        ph=await reps.get_attribute('placeholder'); sug=await reps.get_attribute('data-sug'); t=await pg.evaluate(TOASTS)
        ok('70 × 10 → 65 lb: an in-range estimate is shown as before', ph and '–' in ph and sug and 8<=int(sug)<=15 and ph.startswith(sug+'–'), (ph, sug))
        ok('…no note for a lighter weight', t=='', t)
        await ck.click(); await pg.wait_for_timeout(900)
        w=logged(await pg.evaluate(SETS))
        ok('…one ✓ logs it at 2 RIR', len(w)==1 and w[0]['weight']==65 and w[0]['reps']==int(sug) and w[0]['rir']==2, (w, sug))
        ok('no page errors (in range)', not errs, errs[:2]); await ctx.close()
        # 3. a routine manual step past the automatic cap: no "Manual bump / injury" warning
        ctx,pg,errs=await page(br)
        await set_weight(pg, 75); t=await pg.evaluate(TOASTS)
        ok('70 → 75 lb (+7 %, over the automatic cap): no manual-bump or injury warning', 'Manual bump' not in t and 'injury' not in t and 'risk' not in t, t)
        await set_weight(pg, 72.5); t=await pg.evaluate(TOASTS)
        ok('70 → 72.5 lb: no weight warning', 'Manual bump' not in t and 'big jump' not in t and 'typo' not in t, t)
        # a genuinely big jump still gets a neutral note; a typo is still flagged
        await set_weight(pg, 90); t=await pg.evaluate(TOASTS)
        ok('70 → 90 lb (+29 %, 8 steps): neutral big-jump note', 'big jump' in t and 'injury' not in t, t)
        await set_weight(pg, 700); t=await pg.evaluate(TOASTS); cls=await pg.locator(ROW+' [data-f="weight"]').get_attribute('class')
        ok('70 → 700 lb: still asks if it is a typo, box marked', 'typo' in t and 'odd' in (cls or ''), (t, cls))
        ok('no page errors (notes)', not errs, errs[:2]); await ctx.close()
        # 4. reps you typed are never replaced by a change of weight
        ctx,pg,errs=await page(br); row=pg.locator(ROW); reps=row.locator('[data-f="reps"]')
        await reps.fill('9'); await set_weight(pg, 80)
        ok('typed 9, then 80 lb: the box still says 9', await reps.input_value()=='9', await reps.input_value())
        await row.locator('.check').click(); await pg.wait_for_timeout(900)
        w=logged(await pg.evaluate(SETS))
        ok('…✓ logs 80 × 9', len(w)==1 and w[0]['reps']==9 and w[0]['weight']==80, w)
        # going back to the suggested weight restores a number
        ctx2,pg2,errs2=await page(br); row2=pg2.locator(ROW); reps2=row2.locator('[data-f="reps"]')
        await set_weight(pg2, 80); await set_weight(pg2, 70)
        ok('80 → back to 70: an in-range number is suggested again', (await reps2.get_attribute('data-sug') or '').isdigit(), await reps2.get_attribute('placeholder'))
        ok('no page errors (typed)', not errs and not errs2, (errs+errs2)[:2]); await ctx.close(); await ctx2.close()
        # 6. WL-001: no estimate for the new weight (light week) → the old suggestion is cleared, never logged for it
        ctx,pg,errs=await page(br, mock=LIGHT); row=pg.locator(ROW); reps=row.locator('[data-f="reps"]'); ck=row.locator('.check')
        ok('light week: the mock opens as the light week', 'Light (deload) week' in await pg.inner_text('body'))
        w0=await row.locator('[data-f="weight"]').input_value(); s0=await reps.get_attribute('data-sug'); p0=await reps.get_attribute('placeholder')
        ok('light week: the row opens with its own suggestion', bool(w0) and bool(s0), (w0, s0, p0))
        await set_weight(pg, 100)
        ph=await reps.get_attribute('placeholder'); sug=await reps.get_attribute('data-sug'); lab=await ck.get_attribute('aria-label')
        ok('light week, 100 lb typed: the light-week reps are cleared (range shown, no number)', ph=='8–15' and not sug and '× ? reps' in lab, (ph, sug, lab))
        await ck.click(); await pg.wait_for_timeout(700)
        ok('…✓ asks for reps and logs nothing (was: logged 100 × the light-week reps)', 'Enter reps first' in (await pg.evaluate(TOASTS)) and not logged(await pg.evaluate(SETS)), await pg.evaluate(SETS))
        await set_weight(pg, w0)
        ok('back to the suggested weight: its own suggestion comes back', await reps.get_attribute('data-sug')==s0 and await reps.get_attribute('placeholder')==p0, (await reps.get_attribute('placeholder'), await reps.get_attribute('data-sug')))
        await ck.click(); await pg.wait_for_timeout(900)
        w=logged(await pg.evaluate(SETS))
        ok('…and one ✓ logs it, as before', len(w)==1 and w[0]['weight']==float(w0) and w[0]['reps']==int(s0), w)
        ok('no page errors (light week)', not errs, errs[:2]); await ctx.close()
        # 5. offline: the reps typed after the prompt are kept on the phone and sent once
        ctx,pg,errs=await page(br); row=pg.locator(ROW); reps=row.locator('[data-f="reps"]'); ck=row.locator('.check')
        await set_weight(pg, 80)
        await pg.evaluate("window.__OFFLINE = true")
        await ck.click(); await pg.wait_for_timeout(500)
        ok('offline, empty box: asks for reps, queues nothing', 'Enter reps first' in (await pg.evaluate(TOASTS)), await pg.evaluate(TOASTS))
        await reps.fill('6'); await ck.click(); await pg.wait_for_timeout(900)
        q=list((await pg.evaluate("JSON.parse(localStorage.getItem('wl_pending_sets_v1:u1')||'{}')")).values())
        ok('offline: 80 × 6 at 2 RIR kept on the phone', any(s.get('workout_exercise_id')=='w1' and s.get('set_index')==3 and s.get('reps')==6 and s.get('weight')==80 and s.get('rir')==2 and s.get('completed_at') for s in q), q)
        await pg.evaluate("window.__OFFLINE = false; window.__writes = []; window.dispatchEvent(new Event('online'))"); await pg.wait_for_timeout(1800)
        w=logged(await pg.evaluate(SETS)); left=await pg.evaluate("JSON.parse(localStorage.getItem('wl_pending_sets_v1:u1')||'{}')")
        ok('back online: sent once, 80 × 6 at 2 RIR, queue empty', len(w)==1 and w[0]['reps']==6 and w[0]['weight']==80 and w[0]['rir']==2 and not left, (w, left))
        ok('no page errors (offline)', not errs, errs[:2]); await ctx.close()
        await br.close()
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try: asyncio.run(main())
except Exception as e: ok('test ran to the end', False, str(e).splitlines()[0])
finally: srv.terminate()
fails=[r for r in R if r[0]=='FAIL']
for r in R: print(r[0], r[1], '' if r[0]=='PASS' else str(r[2])[:400])
print(f"WEIGHTREPS283 {'PASSED' if not fails else 'FAILED'} ({len(R)-len(fails)}/{len(R)})"); sys.exit(1 if fails else 0)
