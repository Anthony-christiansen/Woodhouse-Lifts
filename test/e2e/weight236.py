# v1.21.20 (owner report 2026-12-07): "weight auto match not working". Changing set 1's weight carried to later sets only
# when they already showed a suggested weight — an exercise with no history (new to you, or swapped in) left sets 2+
# empty, so you typed the same weight on every set.
# Mock: week 1 with nothing to carry from (no suggestions) and today's sets cleared.
#  - typing set 1's weight fills the later open sets
#  - changing set 1 again updates them (they're still following set 1)
#  - a later set you typed yourself is never overwritten; a finished set is never changed
#  - with history (suggested weights) it still works as before
import os, asyncio, subprocess, sys
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8850'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
async def page(br, fresh):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    init="try { localStorage.setItem('wl_warmup_seen','1') } catch {};"
    if fresh: init+="window.__WE_PATCH = w => w.id === 'w1' ? { ...w, sets: [] } : w;"
    if fresh: init+="window.__DAYS_PATCH = d => d.id === 'd21' ? { ...d, week: 1 } : d; window.__CARRY = [];"
    await ctx.add_init_script(init)
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1400); return ctx, pg, errs
async def weights(card): return await card.locator('.set [data-f="weight"]').evaluate_all("els => els.map(e => e.value)")
async def setw(card, i, v):
    w=card.locator('.set').nth(i).locator('[data-f="weight"]'); await w.fill(v); await w.dispatch_event('change'); await card.page.wait_for_timeout(150)
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        ctx,pg,errs=await page(br, True); c=pg.locator('.card[data-we="w1"]')
        w0=await weights(c); ok('no history: sets start empty', all(v=='' for v in w0), w0)
        await setw(c,0,'80'); w=await weights(c)
        ok('set 1 weight fills the later sets', w[1:]==['80']*(len(w)-1) and len(w)>=3, w)
        await setw(c,0,'85'); w=await weights(c)
        ok('changing set 1 again updates them', w[1:]==['85']*(len(w)-1), w)
        await setw(c,2,'90'); await setw(c,0,'75'); w=await weights(c)
        ok('a later set you typed is kept', w[1]=='75' and w[2]=='90', w)
        r=c.locator('.set').nth(1); await r.locator('[data-f="reps"]').fill('8'); await r.locator('.check').click(); await pg.wait_for_timeout(400)
        await setw(c,0,'70'); w=await weights(c)
        ok('a finished set is never changed', w[1]=='75', w)
        ok('no page errors (no history)', not errs, errs[:2]); await ctx.close()
        ctx,pg,errs=await page(br, False); c=pg.locator('.card[data-we="w1"]')
        w0=await weights(c); ok('with history: the open set shows a suggested weight', w0[2]!='' and await c.locator('.set').nth(2).locator('[data-f="weight"]').evaluate("e => e.classList.contains('sug')"), w0)
        await setw(c,1,'72.5'); w=await weights(c)
        ok('with history: a weight change still carries to the suggested set', w[2]=='72.5', w)
        ok('no page errors (history)', not errs, errs[:2]); await ctx.close()
        await br.close()
    srv.terminate()
    for r in R: print(*r)
    f=[r for r in R if r[0]=='FAIL']
    print(f'WEIGHT236 {"PASSED" if not f else "FAILED"} ({len(R)-len(f)}/{len(R)})'); sys.exit(1 if f else 0)
asyncio.run(main())
