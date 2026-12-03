# v1.21.18 (owner request 2026-12-03): no orange ▼ when reps went down because the weight went up.
# Mock last week (same day) for Incline press: 70×11, 70×10.
#  - heavier, fewer reps (75×7, 75×6, 75×6 — strength estimate −2.8%): the reps arrows are grey, not orange; no
#    "under last week" toast; the exercise pill reads "● Heavier · +5 lb, …", not "▼ −2.8%"; the workout summary
#    shows ● "Heavier … fewer reps is expected", not ▼ / "An off day happens"; Chest doesn't read "below last time"
#  - same weight, fewer reps (70×9, 70×8, 70×8) still gets the orange ▼, the "bad" pill and "An off day happens"
import os, asyncio, subprocess, sys
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8844'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox']); errs=[]
        for label, sets in [('heavier', [(75,7),(75,6),(75,6)]), ('same weight', [(70,9),(70,8),(70,8)])]:
            ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
            await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
            await ctx.add_init_script("try { localStorage.setItem('wl_warmup_seen','1') } catch {}")
            pg=await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
            await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1200)
            toasts=[]
            await pg.expose_function('__toast', lambda t: toasts.append(t))
            await pg.evaluate("new MutationObserver(() => { const t = document.querySelector('.toast'); if (t && t.textContent) window.__toast(t.textContent) }).observe(document.body, {subtree: true, childList: true, characterData: true})")
            card=pg.locator('.card[data-we="w1"]')
            for i,(w,r) in enumerate(sets):
                row=card.locator('.set').nth(i)
                await row.locator('[data-f="weight"]').fill(str(w)); await row.locator('[data-f="reps"]').fill(str(r))
                if await row.evaluate("e => e.classList.contains('done')"): await row.locator('[data-f="reps"]').dispatch_event('change')
                else: await row.locator('.check').click()
                await pg.wait_for_timeout(400)
            reps_cls=await card.locator('[data-dir="reps"]').evaluate_all("els => els.map(e => e.className)")
            pill=card.locator('[data-trend="w1"] .pill')
            pt=(await pill.inner_text()).strip() if await pill.count() else ''; pc=(await pill.get_attribute('class') or '') if await pill.count() else ''
            if label=='heavier':
                ok('heavier: no orange reps ▼ on any set', not any('back' in c for c in reps_cls), reps_cls)
                ok('heavier: reps arrows are grey', all('level' in c for c in reps_cls), reps_cls)
                t1=await card.locator('[data-dir="reps"]').first.get_attribute('title') or ''
                ok('heavier: the arrow explains why', 'heavier weight' in t1, t1)
                ok('heavier: no "under last week" toast', not any('under last week' in t for t in toasts), toasts)
                ok('heavier: pill is ● Heavier with what changed', pt.startswith('●') and 'Heavier' in pt and '+5 lb' in pt and '%' not in pt, pt)
                ok('heavier: pill is not the orange "bad" one', 'bad' not in pc.split(), pc)
            else:
                ok('same weight: reps still get the orange ▼', any('back' in c for c in reps_cls), reps_cls)
                ok('same weight: pill still ▼ with %, "bad"', pt.startswith('▼') and '%' in pt and 'bad' in pc.split(), (pt,pc))
            for _ in range(4):
                if await pg.locator('#sheet #allNormal').count(): await pg.click('#sheet #allNormal'); await pg.wait_for_timeout(400)
            await pg.evaluate("window.__OFFLINE = true")
            for _ in range(4):
                await pg.click('#finish'); await pg.wait_for_timeout(900)
                if '#/summary' in pg.url: break
                if await pg.locator('#sheet #allNormal').count(): await pg.click('#sheet #allNormal'); await pg.wait_for_timeout(400)
            ok(f'{label}: Finish opens the summary', '#/summary' in pg.url, pg.url)
            t=await pg.inner_text('main'); perf=t[t.find('Performance'):][:200]
            marks=await pg.eval_on_selector_all('.sum-best .trend', 'els => els.map(e => e.className)')   # only Incline press was done
            if label=='heavier':
                ok('heavier summary: ● not ▼', marks and all('down' not in m for m in marks) and any('plan' in m for m in marks), marks)
                ok('heavier summary: says heavier, not "off day"', 'fewer reps is expected' in t and 'off day' not in t, t[:700])
                ok('heavier summary: Chest not "below last time"', 'Chest below last time' not in perf, perf)
            else:
                ok('same weight summary: still ▼ and the off-day note', any('down' in m for m in marks) and 'An off day happens' in t, (marks, t[:300]))
            await ctx.close()
        ok('no page errors', not errs, errs[:3])
        await br.close()
    srv.terminate()
    for r in R: print(*r)
    f=[r for r in R if r[0]=='FAIL']
    print(f'ARROW230 {"PASSED" if not f else "FAILED"} ({len(R)-len(f)}/{len(R)})'); sys.exit(1 if f else 0)
asyncio.run(main())
