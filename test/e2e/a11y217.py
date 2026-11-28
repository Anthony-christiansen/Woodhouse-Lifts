# QA audit v1.21.4 F07 — accessibility of the states the screen-by-screen scan (a11y.py) never reaches.
# axe (WCAG 2.0/2.1/2.2 A + AA, incl. 2.5.8 target size) on: open dialogs (exercise info, add exercise, replace,
# light-week preview), the recovery questions, a failed-save message, the light week's weight range and look-only mode,
# in dark and light. Plus keyboard and reflow:
#   - a dialog takes focus, the page behind is inert, Escape closes it and focus returns to the button that opened it;
#   - one set can be logged with the keyboard only (type weight, type reps, press the ✓ button);
#   - look-only mode: every input is disabled (reads as unavailable, not silently ignored);
#   - 320 CSS px wide (= 200% zoom on a 640 px window, WCAG 1.4.10 reflow): no sideways scrolling.
# Fails on any serious/critical violation (same bar as a11y.py); moderate ones are printed.
import os, json
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
AXE=os.path.join(HERE,'..','node_modules','axe-core','axe.min.js')
if not os.path.exists(AXE): print('a11y217.py: axe-core not installed — FAIL'); sys.exit(1)
PORT=int(os.environ.get('PORT','8831'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]; NOTES=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
TAGS="['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']"
REC="""window.__FB = [{ id: 'mf1', muscle_group: 'Chest', soreness: null, workload: 1, joint_pain: 0, pump: 2, performance: 0, adjusted: false,
  workout_day_id: 'd11', workout_days: { id: 'd11', week: 1, day_index: 1, label: 'Full Body A', mesocycle_id: 'm1', completed_at: '2026-11-10T18:00:00Z' } }];"""
LIVE="""window.__FB = []; window.__LIVE_SETS = 3; window.__DAYS_PATCH = d => d.id === 'd21' ? { ...d, started_at: '2026-11-25T18:00:00Z' } : d;"""
async def axe(pg, label):
    await pg.add_script_tag(path=AXE)
    res=await pg.evaluate("axe.run(document, {runOnly: {type: 'tag', values: "+TAGS+"}}).then(r => r.violations.map(v => ({id: v.id, impact: v.impact, n: v.nodes.length, eg: v.nodes.slice(0,2).map(n => n.target.join(' '))})))")
    bad=[v for v in res if v['impact'] in ('serious','critical')]
    for v in res:
        if v not in bad: NOTES.append(f"{label}: {v['impact']} {v['id']} x{v['n']} {v['eg']}")
    ok(f'axe {label}', not bad, json.dumps(bad)[:700])
async def page(br, scheme, init='window.__FB = [];', width=390):
    ctx=await br.new_context(viewport={'width':width,'height':844},is_mobile=True,color_scheme=scheme,bypass_csp=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: asyncio.ensure_future(d.dismiss()))
    await pg.add_init_script(init + "try { localStorage.setItem('wl_warmup_seen', '1'); } catch {}")
    return ctx, pg, errs
async def dialog(pg, opener, label):
    """Open a dialog with the keyboard, check focus/inert/axe, close with Escape, check focus returns."""
    btn=pg.locator(opener).first
    if not await btn.count(): ok(f'{label}: opener present', False, opener); return
    await btn.focus(); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(700)
    st=await pg.evaluate("""() => { const s = document.getElementById('sheet'), p = s && s.querySelector('[role=dialog]');
      return { open: !!s && !s.hidden, modal: p?.getAttribute('aria-modal'), named: !!(p?.getAttribute('aria-labelledby') || p?.getAttribute('aria-label')),
        focusIn: !!p && p.contains(document.activeElement), inert: document.getElementById('app').hasAttribute('inert') }; }""")
    ok(f'{label}: opens as a named modal dialog', st['open'] and st['modal']=='true' and st['named'], st)
    ok(f'{label}: focus moves into it, page behind is inert', st['focusIn'] and st['inert'], st)
    await axe(pg, label+' (open)')
    await pg.keyboard.press('Escape'); await pg.wait_for_timeout(400)
    back=await pg.evaluate("(sel) => { const s = document.getElementById('sheet'); const b = document.querySelector(sel); return { closed: s.hidden, back: !!b && (document.activeElement === b), inert: document.getElementById('app').hasAttribute('inert') }; }", opener)
    ok(f'{label}: Escape closes it, focus returns to its button', back['closed'] and back['back'] and not back['inert'], back)
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        for scheme in ('dark','light'):
            # 1) workout dialogs, opened and closed with the keyboard
            ctx,pg,errs=await page(br, scheme)
            await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1300)
            await dialog(pg, '[data-info="w1"]', f'{scheme} exercise info')
            await dialog(pg, '#addEx', f'{scheme} add exercise')
            await dialog(pg, '[data-replace="w1"]', f'{scheme} replace exercise')
            # 2) keyboard-only: log set 3 of the first exercise
            w=pg.locator('.card[data-we="w1"] .set').nth(2)
            await w.locator('[data-f="weight"]').focus(); await pg.keyboard.press('Control+A'); await pg.keyboard.type('70')
            await pg.keyboard.press('Tab'); await pg.keyboard.type('10')
            await pg.keyboard.press('Tab')
            on_check=await pg.evaluate("document.activeElement?.classList.contains('check')")
            ok(f'{scheme} keyboard: Tab goes weight → reps → ✓', on_check)
            await pg.keyboard.press('Enter'); await pg.wait_for_timeout(800)
            ok(f'{scheme} keyboard: Enter on ✓ logs the set', await w.evaluate("r => r.classList.contains('done')"))
            await pg.evaluate("(()=>{const x=document.getElementById('sheet'); if(x && !x.hidden){ x.hidden=true; x.innerHTML=''; }})()")
            ok(f'{scheme} no page errors (workout)', not errs, errs[:2]); await ctx.close()
            # 3) light-week preview dialog on the meso page
            ctx,pg,errs=await page(br, scheme, 'window.__FB = []; window.__DONE_THROUGH = 2;')
            await pg.goto(B+'#/meso/m1'); await pg.wait_for_timeout(1300)
            await dialog(pg, '#lightNow', f'{scheme} light-week preview')
            await ctx.close()
            # 4) recovery questions + the failed-save message (no signal)
            ctx,pg,errs=await page(br, scheme, REC + "window.__FILTER_DAYS = true; window.__RPC_ERR = { apply_feedback_adjustment: { code: '', message: 'TypeError: Failed to fetch' } };")
            await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1200)
            ok(f'{scheme} recovery questions shown', await pg.get_by_text('Before you start').count()>0)
            await axe(pg, f'{scheme} recovery questions')
            seg=await pg.evaluate("[...document.querySelectorAll('[data-k=soreness]')].every(b => b.tagName === 'BUTTON' && b.textContent.trim())")
            ok(f'{scheme} recovery choices are real buttons with text', seg)
            await pg.locator('[data-k="soreness"][data-m="Chest"]').nth(1).click(); await pg.click('#go'); await pg.wait_for_timeout(1400)
            live=await pg.evaluate("[...document.querySelectorAll('[role=alert],[role=status],[aria-live]')].map(e => e.textContent).join(' | ')")
            ok(f'{scheme} failed save is announced (live region)', 'nothing was changed' in live, live[:160])
            await axe(pg, f'{scheme} after a failed save')
            await ctx.close()
            # 5) light week (deload) with its weight range
            ctx,pg,errs=await page(br, scheme)
            await pg.goto(B+'#/workout/d51'); await pg.wait_for_timeout(1200)
            if await pg.get_by_text('Just look at').count(): await pg.get_by_text('Just look at').click(); await pg.wait_for_timeout(1200)
            ok(f'{scheme} light-week range shown', await pg.locator('.wt-range').count()>0)
            await axe(pg, f'{scheme} light week + range')
            await ctx.close()
            # 6) look-only mode (another workout in progress)
            ctx,pg,errs=await page(br, scheme, LIVE)
            await pg.goto(B+'#/workout/d22'); await pg.wait_for_timeout(1300)
            ok(f'{scheme} look-only banner', await pg.locator('#lookBanner').count()>0)
            dis=await pg.evaluate("[...document.querySelectorAll('.card[data-we] input')].every(i => i.disabled)")
            ok(f'{scheme} look-only: every input is disabled (reads as unavailable)', dis)
            await axe(pg, f'{scheme} look-only')
            await ctx.close()
        # 7) reflow at 320 CSS px (200% zoom): no sideways scrolling on the main logging screens
        for s in ('#/', '#/workout/d21', '#/meso/m1', '#/settings'):
            ctx,pg,errs=await page(br, 'light', 'window.__FB = [];', width=320)
            await pg.goto(B+s); await pg.wait_for_timeout(1100)
            sw=await pg.evaluate("document.documentElement.scrollWidth")
            ok(f'reflow 320px {s}: no sideways scroll', sw<=320, sw)
            await ctx.close()
        await br.close()
    srv.kill()
    for r in R: print(*r)
    for n in NOTES[:20]: print('NOTE', n)
    fails=[x for x in R if x[0]=='FAIL']
    print(f'A11Y217 {"PASSED" if not fails else "FAILED"} ({len(R)-len(fails)}/{len(R)})')
    sys.exit(1 if fails else 0)
asyncio.run(main())
