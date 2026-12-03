# v1.21.18 (owner report 2026-12-03): after picking an exercise in Replace, only "Just today" showed and the sheet ran
# off the bottom of the phone, hiding "Today and every later week". Same layout in "Add an exercise".
#  - after a pick, BOTH choices are fully on screen (inside the viewport and inside the sheet's visible area),
#    on a tall phone and on a short one (iPhone SE with the Safari toolbar showing ≈ 375×560)
#  - the sheet never runs past the bottom of the screen
#  - the list stays usable: the picked exercise is still visible and highlighted, and a different one can be picked
#  - both choices still work: "Just today" and "Today and every later week" save the swap
import os, asyncio, subprocess, sys
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8843'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
async def page(br, w, h):
    ctx=await br.new_context(viewport={'width':w,'height':h},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    # a realistic library: ~20 chest and ~20 back exercises, so the lists are long like on a real account
    await ctx.add_init_script("try { localStorage.setItem('wl_warmup_seen','1') } catch {}; window.__LIB_EXTRA = ['Chest','Back'].flatMap(m => Array.from({length: 20}, (_, i) => ({ id: 'x' + m + i, name: m + ' Exercise ' + (i + 1), muscle_group: m, equipment: 'Machine', kind: 'compound', load_type: 'weighted', rep_min: 8, rep_max: 15, secondary: [], owner_id: null, tags: [] })));")
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1400)
    return ctx, pg, errs
# fully visible = inside the viewport AND inside the sheet panel's visible (scrolled) box
VIS="""el => { const r = el.getBoundingClientRect(), p = el.closest('.panel').getBoundingClientRect();
  return !el.hidden && r.height > 0 && r.top >= Math.max(0, p.top) - 1 && r.bottom <= Math.min(innerHeight, p.bottom) + 1; }"""
PANEL_ON_SCREEN="() => { const p = document.querySelector('#sheet .panel').getBoundingClientRect(); return p.top >= -1 && p.bottom <= innerHeight + 1; }"
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        for (w,h,label) in [(390,844,'tall phone'),(375,560,'short phone')]:
            ctx, pg, errs = await page(br, w, h)
            # --- Replace ---
            await pg.locator('[data-replace="w1"]').click(); await pg.wait_for_timeout(600)
            n=await pg.locator('#rpList [data-rp]').count()
            ok(f'{label} replace: list is long (real-size library)', n >= 15, n)
            ok(f'{label} replace: sheet fits on screen', await pg.evaluate(PANEL_ON_SCREEN))
            last=pg.locator('#rpList [data-rp]').last
            await last.click(); await pg.wait_for_timeout(500)
            t=await pg.locator('[data-scope="today"]').evaluate(VIS); f=await pg.locator('[data-scope="future"]').evaluate(VIS)
            ok(f'{label} replace: "Just today" fully visible after a pick', t)
            ok(f'{label} replace: "Today and every later week" fully visible after a pick', f)
            ok(f'{label} replace: sheet still fits on screen after a pick', await pg.evaluate(PANEL_ON_SCREEN))
            ok(f'{label} replace: picked exercise still visible and highlighted', await last.evaluate("x => x.classList.contains('on')") and await last.is_visible())
            first=pg.locator('#rpList [data-rp]').first
            if n > 1:
                await first.scroll_into_view_if_needed(); await first.click(); await pg.wait_for_timeout(300)
                ok(f'{label} replace: can change the pick', await first.evaluate("x => x.classList.contains('on')") and await pg.locator('[data-scope="future"]').evaluate(VIS))
            await pg.locator('[data-scope="future"]').click(); await pg.wait_for_timeout(800)
            ok(f'{label} replace: "Today and every later week" saves the swap', await pg.locator('#sheet:not([hidden])').count() == 0 and 'later week' in (await pg.inner_text('body')))
            # --- Add an exercise ---
            await pg.locator('#addEx').click(); await pg.wait_for_timeout(600)
            ok(f'{label} add: sheet fits on screen', await pg.evaluate(PANEL_ON_SCREEN))
            a=pg.locator('#axList [data-ax-id]').last; await a.scroll_into_view_if_needed(); await a.click(); await pg.wait_for_timeout(500)
            ok(f'{label} add: "Just today" fully visible after a pick', await pg.locator('[data-ax="today"]').evaluate(VIS))
            ok(f'{label} add: "Today and every later week" fully visible after a pick', await pg.locator('[data-ax="future"]').evaluate(VIS))
            ok(f'{label} add: sheet still fits on screen after a pick', await pg.evaluate(PANEL_ON_SCREEN))
            await pg.locator('[data-ax="today"]').click(); await pg.wait_for_timeout(800)
            ok(f'{label} add: "Just today" adds it', await pg.locator('#sheet:not([hidden])').count() == 0)
            ok(f'{label}: no page errors', not errs, errs)
            await ctx.close()
        await br.close()
    srv.terminate()
    for r in R: print(*r)
    f=[r for r in R if r[0]=='FAIL']
    print(f'REPLACE229 {"PASSED" if not f else "FAILED"} ({len(R)-len(f)}/{len(R)})'); sys.exit(1 if f else 0)
asyncio.run(main())
