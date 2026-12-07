# v1.21.20 (owner report 2026-12-07): searching in Replace (and Add) "wigs out, won't search, gets stuck" on iPhone.
# The sheet sat at the bottom of the screen — behind the keyboard — and shrank on every letter as the list filtered,
# sliding further under the keyboard while Safari jerked the page to keep the box visible.
# Chrome here has no on-screen keyboard, so the keyboard is simulated the way Safari reports it: window.visualViewport
# shrinks (and can scroll) while window.innerHeight stays the same.
#  - with the keyboard up, the whole sheet sits ABOVE the keyboard (its bottom ≤ the visible bottom) and its top is
#    on screen; the search box is visible
#  - typing filters the list (non-matching exercises disappear, the match stays), and the sheet does not shrink and
#    slide while you type
#  - a pick after searching still shows both choices, and after the keyboard goes away the sheet is back to normal
#  - the same holds in Add an exercise
import os, asyncio, subprocess, sys
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8849'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
INIT="""try { localStorage.setItem('wl_warmup_seen','1') } catch {};
window.__LIB_EXTRA = ['Chest','Back'].flatMap(m => Array.from({length: 20}, (_, i) => ({ id: 'x' + m + i, name: m + (i === 7 ? ' Zebra Press' : ' Exercise ' + (i + 1)), muscle_group: m, equipment: 'Machine', kind: 'compound', load_type: 'weighted', rep_min: 8, rep_max: 15, secondary: [], owner_id: null, tags: [] })));
// Safari-style visual viewport we can shrink like the keyboard does
const vv = new EventTarget(); vv.width = innerWidth; vv.height = innerHeight; vv.offsetTop = 0; vv.offsetLeft = 0; vv.pageTop = 0; vv.scale = 1;
Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => vv });
window.__kb = (px, top = 0) => { vv.height = innerHeight - px; vv.offsetTop = top; vv.dispatchEvent(new Event('resize')); vv.dispatchEvent(new Event('scroll')); };"""
KB=330   # an iPhone keyboard plus its bar
RECT="sel => { const r = document.querySelector(sel).getBoundingClientRect(); return [r.top, r.bottom, r.height]; }"
async def check_sheet(pg, label, search, listsel, item, first_item, scope_sel):
    await pg.locator(search).focus(); await pg.evaluate(f"window.__kb({KB})"); await pg.wait_for_timeout(250)
    vis_bottom=844-KB
    t,b,h=await pg.evaluate(RECT, '#sheet .panel')
    ok(f'{label}: sheet sits above the keyboard (bottom {b:.0f} ≤ {vis_bottom})', b <= vis_bottom + 1, (t,b))
    ok(f'{label}: sheet top is on screen', t >= -1, (t,b))
    st,sb_,_=await pg.evaluate(RECT, search)
    ok(f'{label}: search box visible above the keyboard', st >= 0 and sb_ <= vis_bottom, (st,sb_))
    n0=await pg.locator(f'{listsel} {item}:not([hidden])').count()
    heights=[]
    for ch in 'zebr':
        await pg.locator(search).type(ch); await pg.wait_for_timeout(120)
        heights.append((await pg.evaluate(RECT, '#sheet .panel'))[2])
    n1=await pg.locator(f'{listsel} {item}:not([hidden])').count()
    ok(f'{label}: typing filters the list ({n0} → {n1})', n0 > 3 and n1 == 1, (n0, n1))
    ok(f'{label}: the match is the one shown', 'Zebra' in (await pg.locator(f'{listsel} {item}:not([hidden])').first.inner_text()))
    ok(f'{label}: the sheet does not shrink while you type', max(heights) - min(heights) <= 1 and abs(heights[0] - h) <= 1, (h, heights))
    t,b,_=await pg.evaluate(RECT, '#sheet .panel')
    ok(f'{label}: still above the keyboard after typing', b <= vis_bottom + 1 and t >= -1, (t,b))
    # pick, keyboard goes away, choices show
    await pg.locator(f'{listsel} {item}:not([hidden])').first.click(); await pg.evaluate("window.__kb(0)"); await pg.wait_for_timeout(400)
    vis=await pg.evaluate("""sel => [...document.querySelectorAll(sel)].every(el => { const r = el.getBoundingClientRect(), p = el.closest('.panel').getBoundingClientRect();
        return !el.hidden && r.height > 0 && r.top >= Math.max(0, p.top) - 1 && r.bottom <= Math.min(innerHeight, p.bottom) + 1; })""", scope_sel)
    ok(f'{label}: after a search and pick, both choices are on screen', vis)
    t,b,_=await pg.evaluate(RECT, '#sheet .panel')
    ok(f'{label}: keyboard gone → sheet back at the bottom', abs(b - 844) <= 2, (t,b))
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
        await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
        await ctx.add_init_script(INIT)
        pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1400)
        await pg.locator('[data-replace="w1"]').click(); await pg.wait_for_timeout(500)
        await check_sheet(pg, 'Replace', '#rpSearch', '#rpList', '[data-rp]', None, '[data-scope]')
        await pg.locator('[data-scope="today"]').click(); await pg.wait_for_timeout(800)
        ok('Replace: Just today still saves', await pg.locator('#sheet:not([hidden])').count() == 0)
        await pg.locator('#addEx').click(); await pg.wait_for_timeout(600)
        await pg.select_option('#sheet select', 'Chest') if await pg.locator('#sheet select').count() else None
        await pg.wait_for_timeout(300)
        await check_sheet(pg, 'Add', '#axSearch', '#axList', '[data-ax-id]', None, '[data-ax]')
        ok('no page errors', not errs, errs[:3])
        await br.close()
    srv.terminate()
    for r in R: print(*r)
    f=[r for r in R if r[0]=='FAIL']
    print(f'KBSHEET235 {"PASSED" if not f else "FAILED"} ({len(R)-len(f)}/{len(R)})'); sys.exit(1 if f else 0)
asyncio.run(main())
