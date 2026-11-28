# Adversarial QA (post-update review, owner approved 2026-11-28): things ordinary tests don't do on purpose.
#   A) switch accounts with a set still unsynced: it is never sent while the other account is signed in, it stays
#      queued for its owner, and it syncs once that account is back — never mixed into the other account;
#   B) reload in the middle of a save (the answer never arrives): after the reload the set is still there with the
#      right numbers and gets saved, with nothing left waiting;
#   C) tap ✓ on and off quickly 10 times: whatever the screen ends on is what the server ends with.
import os, json
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8835'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
QK="wl_pending_sets_v1:"
async def newctx(br):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    return ctx
async def log_set(pg, idx=2, w='70', r='10'):
    row=pg.locator('.card[data-we="w1"] .set').nth(idx)
    await row.locator('[data-f="weight"]').fill(w); await row.locator('[data-f="reps"]').fill(r); await row.locator('.check').click()
    return row
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        # ---- A) account switch with an unsynced set
        ctx=await newctx(br); pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.add_init_script("window.__FB = []; try { localStorage.setItem('wl_warmup_seen','1') } catch {}")
        await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1200)
        await pg.evaluate("window.__OFFLINE = true; window.__writes = [];")
        await log_set(pg); await pg.wait_for_timeout(800)
        q1=await pg.evaluate(f"localStorage.getItem('{QK}u1')")
        ok('A: offline set kept on the phone for account u1', bool(q1) and '"reps":10' in q1, q1)
        # another person signs in on this phone, and the signal comes back
        await pg.evaluate("window.__UID = 'u2'; window.__OFFLINE = false; window.__writes = []; window.__authEmit('SIGNED_IN', 'u2')"); await pg.wait_for_timeout(2500)
        sent=await pg.evaluate("(window.__writes||[]).filter(w => w[0]==='sets').length")
        ok("A: u1's set is NOT sent while u2 is signed in", sent == 0, sent)
        ok("A: still queued for u1 (not moved, not dropped)", '"reps":10' in (await pg.evaluate(f"localStorage.getItem('{QK}u1')") or ''))
        ok("A: nothing queued under u2", not (await pg.evaluate(f"localStorage.getItem('{QK}u2')") or '').strip('{} '))
        # u1 signs back in → it syncs
        await pg.evaluate("window.__UID = 'u1'; window.__authEmit('SIGNED_IN', 'u1')"); await pg.wait_for_timeout(2500)
        sets=await pg.evaluate("(window.__writes||[]).filter(w => w[0]==='sets').map(w => w[1])")
        ok("A: back as u1, the set syncs", any(s.get('reps') == 10 and s.get('weight') == 70 for s in sets), sets)
        left=await pg.evaluate(f"localStorage.getItem('{QK}u1')") or ''
        ok("A: …and nothing is left waiting", left.strip('{} ') == '', left[:120])
        ok('A: no page errors', not errs, errs[:2]); await ctx.close()
        # ---- B) reload in the middle of a save
        ctx=await newctx(br); pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.add_init_script("window.__FB = []; try { localStorage.setItem('wl_warmup_seen','1') } catch {}")
        await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1200)
        await pg.evaluate("window.__DELAY = (t) => t === 'sets' ? 60000 : 0")   # the answer never comes back before the reload
        await log_set(pg, 2, '72.5', '9'); await pg.wait_for_timeout(400)
        mid=await pg.evaluate(f"localStorage.getItem('{QK}u1')") or ''
        ok('B: before the answer, the set is already on the phone', '"reps":9' in mid, mid[:160])
        # Reload with writes still failing (the mock doesn't store saves), so the screen must come from the phone copy.
        await ctx.add_init_script("window.__FAIL_NET = sessionStorage.getItem('failnet') === '1'")
        await pg.evaluate("sessionStorage.setItem('failnet','1')")
        await pg.reload(); await pg.wait_for_timeout(2500)
        row=pg.locator('.card[data-we="w1"] .set').nth(2)
        shown=(await row.locator('[data-f="weight"]').input_value(), await row.locator('[data-f="reps"]').input_value(), await row.evaluate("r => r.classList.contains('done')"))
        ok('B: after the reload the set is still there, unchanged and done', shown == ('72.5', '9', True), shown)
        await pg.evaluate("sessionStorage.removeItem('failnet'); window.__FAIL_NET = false; window.__writes = []; window.dispatchEvent(new Event('online'))"); await pg.wait_for_timeout(2000)
        sets=await pg.evaluate("(window.__writes||[]).filter(w => w[0]==='sets').map(w => w[1])")
        ok('B: …and it gets saved', any(s.get('reps') == 9 and s.get('weight') == 72.5 for s in sets), sets)
        await pg.wait_for_timeout(800)
        left=await pg.evaluate(f"localStorage.getItem('{QK}u1')") or ''
        ok('B: nothing left waiting', left.strip('{} ') == '', left[:160])
        ok('B: no page errors', not errs, errs[:2]); await ctx.close()
        # ---- C) rapid ✓ on/off
        ctx=await newctx(br); pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.add_init_script("window.__FB = []; try { localStorage.setItem('wl_warmup_seen','1') } catch {}; window.__DELAY = (t) => t === 'sets' ? Math.floor(Math.random() * 120) : 0;")
        await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1200)
        # the first set of an exercise (ticking the LAST set opens that exercise's rating, which blocks further taps)
        row=pg.locator('.card[data-we="w2"] .set').nth(0)
        await row.locator('[data-f="weight"]').fill('0'); await row.locator('[data-f="reps"]').fill('8')
        for i in range(10): await row.locator('.check').click(); await pg.wait_for_timeout(40)
        await pg.evaluate("(()=>{const x=document.getElementById('sheet'); if(x && !x.hidden){ x.hidden=true; x.innerHTML=''; }})()")
        await pg.wait_for_timeout(2500)
        done=await row.evaluate("r => r.classList.contains('done')")
        sets=await pg.evaluate("(window.__writes||[]).filter(w => w[0]==='sets' && w[1].workout_exercise_id === 'w2' && w[1].set_index === 1).map(w => w[1])")
        last=sets[-1] if sets else {}
        ok('C: the last thing the server got matches the screen', bool(sets) and ((last.get('completed_at') is not None) == done), (done, last))
        left=await pg.evaluate(f"localStorage.getItem('{QK}u1')") or ''
        ok('C: nothing left waiting', left.strip('{} ') == '', left[:160])
        ok('C: no page errors', not errs, errs[:2]); await ctx.close()
        await br.close()
    srv.terminate()
    fails=[x for x in R if x[0]=='FAIL']
    for x in R: print(*x)
    print(f'ADV221 {"PASSED" if not fails else "FAILED"} ({len(R)-len(fails)}/{len(R)})')
    sys.exit(1 if fails else 0)
asyncio.run(main())
