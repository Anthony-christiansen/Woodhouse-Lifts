# v1.32.1 (owner decision 2026-12-22, UX-LOG-01): one ✓ logs one set.
#  - a blank reps box logs the suggested reps it shows (was: the first ✓ only filled the box and asked for a second tap)
#  - typed reps are logged exactly as typed (10 suggested → 12 done logs 12), always at the prescribed RIR
#  - the Next-set bar's Log and the row's ✓ are the same single tap
#  - a fast double tap logs one set (it doesn't log and then undo); a deliberate later tap still undoes
#  - offline: the one tap is kept on the phone and sent once when the signal returns
#  - no suggestion, or a weighted lift with no weight → it asks, and logs nothing
#  - the ✓'s label says the exact numbers before the tap; a screen reader hears the logged numbers after it
# Fails on 1.32.0 (two taps); passes on 1.32.1.
import os, asyncio, subprocess, sys
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8902'))
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
SETS="(window.__writes||[]).filter(x=>x[0]==='sets').map(x=>x[1])"
CLOSE="document.getElementById('sheet').hidden=true"
TOASTS="[...document.querySelectorAll('.toast')].map(x=>x.innerText).join('|')"
ROW='[data-we="w1"] .set[data-idx="3"]'   # mock: 70 lb, suggestion 10 reps, target 2 RIR, not logged yet
def logged(ws, we='w1', idx=3): return [s for s in ws if s.get('workout_exercise_id')==we and s.get('set_index')==idx and s.get('completed_at')]
async def page(br, init=''):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("localStorage.setItem('wl_warmup_seen','1');"+init)
    pg=await ctx.new_page(); pg.set_default_timeout(5000); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1500); await pg.evaluate(CLOSE); await pg.evaluate("window.__writes = []")
    return ctx, pg, errs
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        # 1. row ✓: one tap logs the suggestion shown
        ctx,pg,errs=await page(br); row=pg.locator(ROW); ck=row.locator('.check')
        reps=row.locator('[data-f="reps"]')
        ok('before the tap: the reps box shows the suggested 10', await reps.input_value()=='' and await reps.get_attribute('placeholder')=='10')
        ok('…styled as a suggestion, fully visible', await reps.evaluate("e => getComputedStyle(e, '::placeholder').opacity")=='1')
        ok('before the tap: ✓ says exactly what it logs', await ck.get_attribute('aria-label')=='Log set 3: 70 lb × 10 reps at 2 RIR', await ck.get_attribute('aria-label'))
        await ck.click(); await pg.wait_for_timeout(900)
        w=logged(await pg.evaluate(SETS))
        ok('one ✓ logs the set: 70 × 10 at the prescribed 2 RIR', len(w)==1 and w[0]['weight']==70 and w[0]['reps']==10 and w[0]['rir']==2, w)
        ok('…no "tap again" prompt', 'again' not in (await pg.evaluate(TOASTS)), await pg.evaluate(TOASTS))
        ok('…the box now holds the logged 10 and ✓ reads as logged', await reps.input_value()=='10' and await ck.get_attribute('aria-pressed')=='true')
        live=await pg.evaluate("(document.getElementById('logLive')||{}).textContent||''")
        ok('screen readers hear the logged numbers', live=='Logged set 3: 70 lb × 10 reps at 2 RIR' and await pg.evaluate("document.getElementById('logLive')?.getAttribute('aria-live')")=='polite', live)
        ok('no page errors (row ✓)', not errs, errs[:2]); await ctx.close()
        # 2. typed reps are logged as typed: 10 suggested, 12 done
        ctx,pg,errs=await page(br); row=pg.locator(ROW)
        await row.locator('[data-f="reps"]').fill('12'); await row.locator('.check').click(); await pg.wait_for_timeout(900)
        w=logged(await pg.evaluate(SETS))
        ok('typed 12 (suggested 10) logs 12 at 2 RIR, once', len(w)==1 and w[0]['reps']==12 and w[0]['rir']==2 and w[0]['weight']==70, w)
        ok('no page errors (typed)', not errs, errs[:2]); await ctx.close()
        # 3. Next-set bar: same one tap
        ctx,pg,errs=await page(br)
        bt=await pg.locator('#nextBar .nb-what').inner_text()
        await pg.click('#nbLog'); await pg.wait_for_timeout(900)
        w=logged(await pg.evaluate(SETS))
        ok('Next-set bar logs what it shows in one tap', 'set 3' in bt and '10 reps at 2 RIR' in bt and len(w)==1 and w[0]['reps']==10, (bt, w))
        ok('no page errors (bar)', not errs, errs[:2]); await ctx.close()
        # 4. double tap logs one set; a deliberate later tap still undoes
        ctx,pg,errs=await page(br); row=pg.locator(ROW); ck=row.locator('.check')
        await ck.dblclick(); await pg.wait_for_timeout(1200)
        ws=await pg.evaluate(SETS); w=[s for s in ws if s.get('workout_exercise_id')=='w1' and s.get('set_index')==3]
        ok('a fast double tap logs the set once and leaves it logged', len(logged(ws))>=1 and all(s.get('completed_at') for s in w) and await ck.get_attribute('aria-pressed')=='true', w)
        await pg.evaluate(CLOSE); await pg.evaluate("document.getElementById('sheet').removeAttribute('data-lock')")
        await ck.click(timeout=5000); await pg.wait_for_timeout(900)
        w=[s for s in await pg.evaluate(SETS) if s.get('workout_exercise_id')=='w1' and s.get('set_index')==3]
        ok('a later tap still undoes it (undo kept)', w and not w[-1].get('completed_at') and w[-1]['reps']==10 and await ck.get_attribute('aria-pressed')=='false', w[-1:])
        ok('no page errors (double tap)', not errs, errs[:2]); await ctx.close()
        # 5. offline: kept on the phone, sent once when back online
        ctx,pg,errs=await page(br); row=pg.locator(ROW)
        await pg.evaluate("window.__OFFLINE = true"); await row.locator('.check').click(); await pg.wait_for_timeout(900)
        q=await pg.evaluate("Object.entries(localStorage).filter(([k]) => k.startsWith('wl_pending_sets_v1')).map(([k, v]) => Object.values(JSON.parse(v))).flat()")
        ok('offline: one tap keeps the set on the phone (70 × 10 at 2 RIR, logged)', any(s.get('workout_exercise_id')=='w1' and s.get('set_index')==3 and s.get('reps')==10 and s.get('rir')==2 and s.get('completed_at') for s in q) and 'queued' in (await row.get_attribute('class')), q)
        await pg.evaluate("window.__OFFLINE = false; window.__writes = []; window.dispatchEvent(new Event('online'))"); await pg.wait_for_timeout(1800)
        w=logged(await pg.evaluate(SETS))
        left=await pg.evaluate("Object.entries(localStorage).filter(([k]) => k.startsWith('wl_pending_sets_v1')).map(([k, v]) => Object.keys(JSON.parse(v)).length).reduce((a, b) => a + b, 0)")
        ok('…back online it is sent once and the queue empties', len(w)==1 and w[0]['reps']==10 and left==0, (w, left))
        ok('no page errors (offline)', not errs, errs[:2]); await ctx.close()
        # 6. nothing to log yet → it asks, never invents a number
        ctx,pg,errs=await page(br); r2=pg.locator('[data-we="w2"] .set[data-idx="1"]')
        ok('a set with no suggestion shows the rep range, not a number', await r2.locator('[data-f="reps"]').get_attribute('data-sug')=='' )
        await r2.locator('.check').click(); await pg.wait_for_timeout(600)
        t=await pg.evaluate(TOASTS)
        ok('no suggestion + blank reps → "Enter reps first", nothing logged', 'Enter reps first' in t and not logged(await pg.evaluate(SETS),'w2',1), t)
        r3=pg.locator('[data-we="w3"] .set[data-idx="1"]')   # a weighted lift with no weight yet
        await r3.locator('[data-f="reps"]').fill('10'); await pg.evaluate("window.__writes = []"); await r3.locator('.check').click(); await pg.wait_for_timeout(600)
        t=await pg.evaluate(TOASTS)
        ok('weighted lift with no weight → "Enter the weight first", nothing logged', 'Enter the weight first' in t and not logged(await pg.evaluate(SETS),'w3',1), t)
        ok('no actual-RIR control anywhere', await pg.locator('[data-rir1], .rir1, [data-f="rir"]').count()==0)
        ok('no page errors (asks)', not errs, errs[:2]); await ctx.close()
        await br.close()
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try: asyncio.run(main())
except Exception as e: ok('test ran to the end', False, str(e).splitlines()[0])
finally: srv.terminate()
fails=[r for r in R if r[0]=='FAIL']
for r in R: print(r[0], r[1], '' if r[0]=='PASS' else str(r[2])[:400])
print(f"ONETAP268 {'PASSED' if not fails else 'FAILED'} ({len(R)-len(fails)}/{len(R)})"); sys.exit(1 if fails else 0)
