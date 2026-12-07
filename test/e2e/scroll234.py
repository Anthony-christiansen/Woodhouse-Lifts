# v1.21.20 (owner report 2026-12-07): on iPhone, logging the first set of the next exercise made the screen "drop" —
# the finished exercise above folds to one line, everything below slides up, and you have to scroll back up.
# Chrome hides this with scroll anchoring; Safari doesn't have it. These checks turn anchoring OFF (= Safari) and
# also run with it ON (Chrome), and require that what you're looking at stays put.
#  - after the fold, the set you just logged is still exactly where it was on screen (±3 px)
#  - the finished exercise did fold (the fix keeps folding, it only stops the jump)
#  - nothing moves when the fold happens below you or when nothing folds
import os, asyncio, subprocess, sys
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8848'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
async def run(br, safari):
    ctx=await br.new_context(viewport={'width':390,'height':664},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    init="try { localStorage.setItem('wl_warmup_seen','1') } catch {};"
    if safari: init+="document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '* { overflow-anchor: none !important }'; document.head.appendChild(s); });"
    await ctx.add_init_script(init)
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1400)
    label='Safari' if safari else 'Chrome'
    # finish exercise 1 (w1)
    c1=pg.locator('.card[data-we="w1"]'); n=await c1.locator('.set').count()
    for i in range(n):
        row=c1.locator('.set').nth(i)
        if not await row.evaluate("e => e.classList.contains('done')"):
            await row.locator('[data-f="weight"]').fill('70'); await row.locator('[data-f="reps"]').fill('10')
            await row.scroll_into_view_if_needed(); await row.locator('.check').click(); await pg.wait_for_timeout(350)
    for _ in range(3):
        if await pg.locator('#sheet:not([hidden]) #later').count(): await pg.click('#sheet #later'); await pg.wait_for_timeout(300)
    ok(f'{label}: exercise 1 not folded yet (you may still fix a set)', not await c1.evaluate("e => e.classList.contains('folded')"))
    # log the first open set of exercise 2, with exercise 1 partly above the screen
    c2=pg.locator('.card[data-we="w2"]'); row=await c2.locator('.set:not(.done)').first.element_handle()   # a fixed handle: after logging, '.set:not(.done)' is the NEXT row
    await (await row.query_selector('[data-f="weight"]')).fill('100'); await (await row.query_selector('[data-f="reps"]')).fill('10')
    await row.evaluate("e => { const r = e.getBoundingClientRect(); window.scrollBy(0, r.top - innerHeight * 0.55); }"); await pg.wait_for_timeout(200)
    y0=await row.evaluate("e => e.getBoundingClientRect().top")
    above=await c1.evaluate("e => e.getBoundingClientRect().top < 0")
    tap="e => e.click()"   # a tap where it is — Playwright's click() would scroll the button clear of the bars first
    await (await row.query_selector('.check')).evaluate(tap); await pg.wait_for_timeout(600)
    for _ in range(3):
        if await pg.locator('#sheet:not([hidden]) #later').count(): await pg.click('#sheet #later'); await pg.wait_for_timeout(300)
    y1=await row.evaluate("e => e.getBoundingClientRect().top")
    ok(f'{label}: exercise 1 starts above the screen (the case that jumped)', above)
    ok(f'{label}: exercise 1 folded', await c1.evaluate("e => e.classList.contains('folded')"))
    ok(f'{label}: the set you logged stays where it was (moved {y1-y0:.0f}px)', abs(y1-y0) <= 3, (y0, y1))
    # a second set on the same exercise: nothing folds, nothing moves
    row2=await c2.locator('.set:not(.done)').first.element_handle() if await c2.locator('.set:not(.done)').count() else None
    if row2:
        await (await row2.query_selector('[data-f="reps"]')).fill('9'); y0=await row2.evaluate("e => e.getBoundingClientRect().top")
        await (await row2.query_selector('.check')).evaluate(tap); await pg.wait_for_timeout(500)
        for _ in range(3):
            if await pg.locator('#sheet:not([hidden]) #later').count(): await pg.click('#sheet #later'); await pg.wait_for_timeout(300)
        y1=await row2.evaluate("e => e.getBoundingClientRect().top")
        ok(f'{label}: no fold → no movement ({y1-y0:.0f}px)', abs(y1-y0) <= 3, (y0, y1))
    ok(f'{label}: no page errors', not errs, errs[:2])
    await ctx.close()
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        await run(br, True); await run(br, False)
        await br.close()
    srv.terminate()
    for r in R: print(*r)
    f=[r for r in R if r[0]=='FAIL']
    print(f'SCROLL234 {"PASSED" if not f else "FAILED"} ({len(R)-len(f)}/{len(R)})'); sys.exit(1 if f else 0)
asyncio.run(main())
