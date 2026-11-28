# v1.21.11: every saved set records the app version that saved it (sets.app_version), so old app versions still in use
# can be seen. A database without that column (42703 naming it) → the set is saved without it, and the delete guard's
# based_on is still sent (only the missing field is dropped). Nothing goes to "Sync problems".
import os, re
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8834'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
VER=re.search(r"APP_VERSION = '([^']+)'", open(ROOT+'/app.js').read()).group(1)
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
async def run(br, label, init):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.add_init_script("window.__FB = []; try { localStorage.setItem('wl_warmup_seen','1') } catch {}" + init)
    await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1200)
    row=pg.locator('.card[data-we="w1"] .set').nth(2)
    await row.locator('[data-f="weight"]').fill('70'); await row.locator('[data-f="reps"]').fill('10'); await row.locator('.check').click()
    await pg.wait_for_timeout(1500)
    sets=await pg.evaluate("(window.__writes||[]).filter(w => w[0]==='sets').map(w => w[1])")
    failed=await pg.evaluate("Object.keys(localStorage).filter(k => k.startsWith('wl_failed_sets')).map(k => localStorage.getItem(k)).join('')")
    await ctx.close()
    return sets, failed, errs
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        sets, failed, errs = await run(br, 'normal', '')
        last = sets[-1] if sets else {}
        ok('the saved set carries the app version', last.get('app_version') == VER, (VER, last))
        ok('…and still says which row it was edited from (based_on key present)', 'based_on' in last, last)
        ok('normal: no page errors', not errs, errs[:2])
        sets, failed, errs = await run(br, 'no column', 'window.__NOVER = true;')
        landed = [s for s in sets if 'app_version' not in s]
        ok('database without the column: saved without app_version', len(landed) >= 1, sets)
        ok('…based_on still sent (only the missing field is dropped)', bool(landed) and 'based_on' in landed[-1], landed[-1:] )
        ok('…nothing in Sync problems', failed in ('', '[]', '{}'), failed[:200])
        ok('no column: no page errors', not errs, errs[:2])
        await br.close()
    srv.terminate()
    fails=[x for x in R if x[0]=='FAIL']
    for x in R: print(*x)
    print(f'VER220 {"PASSED" if not fails else "FAILED"} ({len(R)-len(fails)}/{len(R)})')
    sys.exit(1 if fails else 0)
asyncio.run(main())
