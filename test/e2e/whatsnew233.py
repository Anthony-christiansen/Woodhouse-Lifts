# v1.21.19 (owner request 2026-12-04): after an update, a "What's new" card pops up once, on Home.
#  - an existing account that has never seen the card: notes for the recent versions, newest first
#  - "Got it" (or closing the card) → it doesn't come back on reload
#  - last seen 1.21.18 → only 1.21.19's notes
#  - already on the current version → no card
#  - a brand-new account (created today) → no card; it starts counting from this version
#  - never pops up over a workout; it waits for Home
#  - Settings → "What's new" opens it again any time; the full changelog link is still there
#  - no page errors
import os, asyncio, subprocess, sys, json, re
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8847'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
APPV=re.search(r"APP_VERSION = '([\d.]+)'", open(ROOT+'/app.js').read()).group(1)
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
KEY='wl_whatsnew_seen:u1'
async def ctxp(br, seen=None, profile=None, errs=None):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    init="window.__WHATSNEW = true; try { localStorage.setItem('wl_warmup_seen','1') } catch {};"
    if seen: init+=f"if (!sessionStorage.getItem('seeded')) {{ localStorage.setItem('{KEY}', '{seen}'); sessionStorage.setItem('seeded','1'); }}"
    if profile: init+=f"window.__PROFILE = {json.dumps(profile)};"
    await ctx.add_init_script(init)
    pg=await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)) if errs is not None else None); return ctx, pg
card = "#sheet:not([hidden]) .whatsnew"
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox']); errs=[]
        # 1. existing account, never seen the card
        ctx,pg=await ctxp(br, errs=errs); await pg.goto(B+'#/'); await pg.wait_for_timeout(1500)
        shown=await pg.locator(card).count()==1
        ok('existing account: card pops up on Home', shown)
        t=await pg.locator(card).inner_text() if shown else ''
        ok(f'card is about {APPV}', APPV in t, t[:200])
        vs=re.findall(r'\b1\.\d+\.\d+', t)   # any version (was 1.2x only: from 1.31.1 on, one 1.2x entry is left among the 5 shown)
        ok('recent versions, newest first', len(vs)>=2 and vs==sorted(vs, key=lambda v: [int(x) for x in v.split('.')], reverse=True), vs)
        newest=re.search(r"title: '([^']+)'", open(ROOT+'/whatsnew.js').read()).group(1).replace("’","’")
        ok('plain words: shows the newest release’s note (was: Skip / New meso, which have since scrolled off the 5 shown)', newest in t, [newest, t[:300]])
        ok('no developer jargon (test names, file names)', not re.search(r'\.js|\.py|PR #|e2e|PGlite', t), t)
        await pg.locator(card+' #wnOk').click(); await pg.wait_for_timeout(300)
        ok('"Got it" closes it', await pg.locator(card).count()==0)
        await pg.reload(); await pg.wait_for_timeout(1500)
        ok('does not come back after reload', await pg.locator(card).count()==0)
        ok('remembers the version', await pg.evaluate(f"localStorage.getItem('{KEY}')")==APPV)
        # Settings → What's new
        await pg.goto(B+'#/settings'); await pg.wait_for_timeout(1200)
        await pg.locator('#whatsNewBtn').click(); await pg.wait_for_timeout(400)
        ok('Settings → What’s new opens it again', await pg.locator(card).count()==1)
        ok('full changelog link still there', await pg.locator(card+' a[href*="CHANGELOG.md"]').count()==1)
        await ctx.close()
        # 2. closing with the backdrop also counts as seen
        ctx,pg=await ctxp(br, errs=errs); await pg.goto(B+'#/'); await pg.wait_for_timeout(1500)
        await pg.keyboard.press('Escape'); await pg.wait_for_timeout(300)
        if await pg.locator(card).count(): await pg.mouse.click(195, 30); await pg.wait_for_timeout(300)
        await pg.reload(); await pg.wait_for_timeout(1500)
        ok('closing it any other way also counts as seen', await pg.locator(card).count()==0)
        await ctx.close()
        # 3. last seen the previous version → only the new one
        prev=re.findall(r"v: '([\d.]+)'", open(ROOT+'/whatsnew.js').read())[1]   # the release before this one (works across 1.21.x → 1.22.0)
        ctx,pg=await ctxp(br, seen=prev, errs=errs); await pg.goto(B+'#/'); await pg.wait_for_timeout(1500)
        t=await pg.locator(card).inner_text() if await pg.locator(card).count() else ''
        ok(f'last seen {prev}: only {APPV}', APPV in t and prev not in t, t[:200])
        await ctx.close()
        # 4. already current → nothing
        ctx,pg=await ctxp(br, seen=APPV, errs=errs); await pg.goto(B+'#/'); await pg.wait_for_timeout(1500)
        ok('already on this version: no card', await pg.locator(card).count()==0)
        await ctx.close()
        # 5. brand-new account → nothing, starts from this version
        from datetime import datetime, timezone
        ctx,pg=await ctxp(br, profile={'id':'u1','display_name':'Alex','unit':'lb','bodyweight':200,'equipment':None,'avoid_tags':[],'created_at':datetime.now(timezone.utc).isoformat()}, errs=errs)
        await pg.goto(B+'#/'); await pg.wait_for_timeout(1500)
        ok('new account: no card', await pg.locator(card).count()==0)
        ok('new account: starts counting from this version', await pg.evaluate(f"localStorage.getItem('{KEY}')")==APPV)
        await ctx.close()
        # 6. never over a workout
        ctx,pg=await ctxp(br, errs=errs); await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1500)
        ok('not shown over a workout', await pg.locator(card).count()==0)
        await pg.goto(B+'#/'); await pg.wait_for_timeout(1500)
        ok('shown when you get to Home', await pg.locator(card).count()==1)
        await ctx.close()
        ok('no page errors', not errs, errs[:3])
        await br.close()
    srv.terminate()
    for r in R: print(*r)
    f=[r for r in R if r[0]=='FAIL']
    print(f'WHATSNEW233 {"PASSED" if not f else "FAILED"} ({len(R)-len(f)}/{len(R)})'); sys.exit(1 if f else 0)
asyncio.run(main())
