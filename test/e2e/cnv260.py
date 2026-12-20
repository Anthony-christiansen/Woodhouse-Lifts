# v1.29.0 (CNV-01, owner decision 2026-12-20): converting to Hybrid Athlete leaves out the original's extra cardio by
# default; the person can choose to keep it.
#  - the dry run tells the database the hybrid's start week
#  - the preview names what's left out (from the dry run) and says the original keeps it, logged work is always copied
#  - "Keep my other cardio too" is unticked by default → create sends keep_cardio: false
#  - ticking it changes the wording back and sends keep_cardio: true (volume mode still kept)
#  - nothing to leave out (or an older database that doesn't report it) → no option, wording as before
#  - keyboard: the option is a labelled checkbox and keeps focus after ticking; no page errors
import os, asyncio, subprocess, sys, json
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8860'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
DRY={'dry_run':True,'cutoff':'2026-12-09T18:00:00Z','days':20,'exercises':80,'logged_sets':31,'partial_sets':0,'exercise_ratings':12,'muscle_ratings':9,'plan_rows':0,
     'extra_cardio':12,'extra_cardio_names':[{'name':'Assault Bike','n':4},{'name':'Sprints','n':4},{'name':'Zone 2 Cardio','n':4}],'start_week':2}
async def ctxp(br, init='', errs=None):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("try { localStorage.setItem('wl_warmup_seen','1'); localStorage.setItem('wl_whatsnew_seen:u1','9.9.9') } catch {}; window.__WE_BY_DAY = true;"+init)
    pg=await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)) if errs is not None else None); return ctx, pg
rpcs = lambda pg: pg.evaluate("(window.__rpcs||[]).filter(r => r.fn === 'fork_mesocycle').map(r => r.args.p)")
async def preview(br, errs, dry):
    ctx,pg=await ctxp(br, f"window.__FORK_DRY = {json.dumps(dry)};", errs); await pg.goto(B+'#/meso/m1'); await pg.wait_for_timeout(1500)
    await pg.locator('#forkHyb').click(); await pg.wait_for_timeout(800)
    return ctx, pg, pg.locator('#sheet:not([hidden])')
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox']); errs=[]
        # 1. default: left out, unticked
        ctx,pg,sh=await preview(br, errs, DRY)
        d=await rpcs(pg)
        ok('dry run sends the start week', len(d)==1 and d[0].get('dry_run') is True and isinstance((d[0].get('hybrid') or {}).get('start_week'), int), d)
        t=await sh.inner_text()
        ok('preview: says what is left out, by name', 'Left out: 12 planned cardio sessions' in t and 'Assault Bike ×4, Sprints ×4, Zone 2 Cardio ×4' in t, t[:900])
        ok('preview: the original keeps them; logged work always copied', 'keeps them' in t and 'anything you’ve logged is always copied' in t)
        ok('preview: no "nothing removed" claim while leaving them out', 'Nothing added, removed or swapped' not in t)
        box=sh.locator('#fkKeep')
        ok('"Keep my other cardio too" offered, unticked', await box.count()==1 and not await box.is_checked())
        ok('the option is labelled', 'Keep my other cardio too' in (await box.evaluate("e => e.closest('label').textContent")))
        await sh.locator('#fkGo').click(); await pg.wait_for_timeout(1000)
        d=await rpcs(pg)
        ok('create (default): keep_cardio false', len(d)==2 and d[-1].get('keep_cardio') is False and not d[-1].get('dry_run'), d[-1:])
        await ctx.close()
        # 2. keep them
        ctx,pg,sh=await preview(br, errs, DRY)
        await sh.locator('[data-mode="guide"]').click(); await pg.wait_for_timeout(300)
        await pg.locator('#fkKeep').focus(); await pg.keyboard.press('Space'); await pg.wait_for_timeout(300)
        sh=pg.locator('#sheet:not([hidden])'); t=await sh.inner_text()
        ok('ticked with the keyboard: stays ticked, keeps focus', await pg.locator('#fkKeep').is_checked() and await pg.evaluate("document.activeElement?.id")=='fkKeep')
        ok('ticked: wording back to "nothing removed"', 'Nothing added, removed or swapped' in t and 'Left out:' not in t)
        ok('ticked: volume choice kept', await sh.locator('[data-mode="guide"].on').count()==1)
        await sh.locator('#fkGo').click(); await pg.wait_for_timeout(1000)
        d=await rpcs(pg)
        ok('create (kept): keep_cardio true, guide mode', d[-1].get('keep_cardio') is True and (d[-1].get('hybrid') or {}).get('volume_mode')=='guide', d[-1:])
        await ctx.close()
        # 3. nothing to leave out / older database
        for name, dry in (('nothing to leave out', {**DRY, 'extra_cardio': 0, 'extra_cardio_names': []}), ('older database (not reported)', {k: v for k, v in DRY.items() if not k.startswith('extra') and k != 'start_week'})):
            ctx,pg,sh=await preview(br, errs, dry); t=await sh.inner_text()
            ok(f'{name}: no option, wording as before', await sh.locator('#fkKeep').count()==0 and 'Nothing added, removed or swapped' in t)
            await ctx.close()
        ok('no page errors', not errs, errs[:3])
        await br.close()
    srv.terminate()
    for r in R: print(*r)
    f=[r for r in R if r[0]=='FAIL']
    print(f'CNV260 {"PASSED" if not f else "FAILED"} ({len(R)-len(f)}/{len(R)})'); sys.exit(1 if f else 0)
asyncio.run(main())
