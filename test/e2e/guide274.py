# v1.36.0 (owner-approved workout UI cleanup, PR 2; spec §3 and §5): the warm-up reminder and the program
# explanations move into ONE optional "Warm-up & guide" sheet instead of paragraphs above the first exercise.
#  - after the first workout, the page shows one "Warm-up & guide" button where the warm-up paragraph was
#  - the first workout still shows the full warm-up card once; "Got it" turns it into the button (and focuses it)
#  - Hybrid / Strength / Athletic explanations are no longer paragraphs on the page; the guide has them, word for word
#  - light week: ONE actionable sentence stays on the page; the full per-day rules are in the guide
#  - important notices stay on the page: soreness / recovery heads-up, the Hybrid conditioning card, preview banners
#  - the sheet is a labelled dialog; Done and Escape close it and focus returns to the button
#  - less above the first exercise; 320 px with no sideways scroll; axe clean (page and sheet), dark and light
#  - presentation only: logging a set writes the same thing as before
# Fails on 1.35.0 (no guide button; paragraphs on the page); passes on 1.36.0.
import os, asyncio, subprocess, sys
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8914'))
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
AXE=os.path.join(HERE,'..','node_modules','axe-core','axe.min.js')
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
CLOSE="document.getElementById('sheet').hidden=true"
SETS="(window.__writes||[]).filter(x=>x[0]==='sets').map(x=>x[1])"
WARM=['5 min easy cardio + a few dynamic moves (leg swings, arm circles, bodyweight squats).',
      'for 2–3 light ramp-up sets worked out from today’s weight.',
      'never count toward your sets or progress — only log working sets.']
MODES={'hybrid':('Hybrid Athlete','Legs 3 reps short, upper body about 2 — keep the weights heavy, that’s what holds muscle. Your ratings can trim sets but won’t add them. Warm-up first; cardio, sprints and jumps are at the bottom, after your lifts.'),
       'strength':('Strength','Heavy main lifts first while you’re fresh; rest 3–5 min between them. Never grind to failure.'),
       'athletic':('Athleticism (experimental)','Move every rep of the main lifts as fast as you can with good form, and end the set when the speed drops — even if reps are left.')}
async def page(br, init="localStorage.setItem('wl_warmup_seen','1');", path='#/workout/d21', w=390, scheme='dark', axe=False):
    ctx=await br.new_context(viewport={'width':w,'height':844},is_mobile=True,color_scheme=scheme,bypass_csp=axe)   # bypass_csp only so axe can be injected
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script(init)
    pg=await ctx.new_page(); pg.set_default_timeout(5000); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(B+path); await pg.wait_for_timeout(1600); await pg.evaluate(CLOSE)
    return ctx, pg, errs
async def app_text(pg): return await pg.evaluate("document.getElementById('app').innerText")
async def sheet_text(pg): return await pg.evaluate("document.getElementById('sheet').hidden ? '' : document.getElementById('sheet').textContent")
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        # 1. returning user: one button, no paragraphs; the sheet has the warm-up words
        ctx,pg,errs=await page(br); t=await app_text(pg)
        b=pg.locator('#guideBtn')
        ok('one "Warm-up & guide" button on the page', await b.count()==1 and (await b.inner_text()).strip()=='Warm-up & guide', await b.count())
        ok('…it says it opens a dialog', await b.get_attribute('aria-haspopup')=='dialog')
        ok('the warm-up paragraph is no longer on the page', 'Warm up first' not in t and 'Warm-ups aren’t logged' not in t)
        ok('important notices stay on the page (soreness heads-up)', await pg.locator('#app .heads-up').count()==1 and 'still sore' in t)
        await b.click(); await pg.wait_for_timeout(200); st=await sheet_text(pg)
        ok('the guide is a labelled dialog', await pg.evaluate("(() => { const d = document.querySelector('#sheet [role=dialog]'); return !!d && document.getElementById(d.getAttribute('aria-labelledby'))?.textContent === 'Warm-up & guide' })()"))
        ok('the guide has the warm-up steps, word for word', all(x in st for x in WARM), st[:300])
        ok('a plain hypertrophy program shows no program paragraph in the guide', not any(m[0] in st for m in MODES.values()), st[:300])
        await pg.click('#closeGuide'); await pg.wait_for_timeout(150)
        ok('Done closes it and focus returns to the button', await sheet_text(pg)=='' and await pg.evaluate("document.activeElement?.id")=='guideBtn')
        await b.click(); await pg.wait_for_timeout(150); await pg.keyboard.press('Escape'); await pg.wait_for_timeout(150)
        ok('Escape closes it too, focus back on the button', await sheet_text(pg)=='' and await pg.evaluate("document.activeElement?.id")=='guideBtn')
        # presentation only: a set logs exactly as before
        await pg.evaluate("window.__writes = []"); await pg.locator('.card[data-we="w1"] .set[data-idx="3"] .check').click(); await pg.wait_for_timeout(900)
        ws=[s for s in await pg.evaluate(SETS) if s.get('workout_exercise_id')=='w1' and s.get('set_index')==3 and s.get('completed_at')]
        ok('logging is unchanged: one ✓ logs 70 × 10 at the planned 2 RIR', len(ws)==1 and ws[0]['weight']==70 and ws[0]['reps']==10 and ws[0]['rir']==2, ws)
        ok('no page errors (returning)', not errs, errs[:2]); await ctx.close()
        # 2. first workout: the full card once; "Got it" → the button, focused; stays after reload
        ctx,pg,errs=await page(br, init='')
        ok('first workout, plain program: the full warm-up card is shown once, with no separate guide button', await pg.locator('#warmNote').is_visible() and await pg.locator('#guideBtn').count()==0)
        await pg.click('#warmOk'); await pg.wait_for_timeout(150)
        ok('"Got it" turns it into the guide button, with focus on it', await pg.locator('#warmNote').count()==0 and await pg.evaluate("document.activeElement?.id")=='guideBtn')
        await pg.click('#guideBtn'); await pg.wait_for_timeout(150)
        st=await sheet_text(pg); ok('…and the button works right away', all(x in st for x in WARM)); await pg.click('#closeGuide')
        await pg.reload(); await pg.wait_for_timeout(1500); await pg.evaluate(CLOSE)
        ok('after a reload: the button, not the card', await pg.locator('#guideBtn').count()==1 and await pg.locator('#warmNote').count()==0)
        ok('no page errors (first time)', not errs, errs[:2]); await ctx.close()
        # 2b. first workout with a program explanation: the card AND the guide button; Got it leaves exactly one button
        ctx,pg,errs=await page(br, init="window.__MESO_PATCH = { goal: 'strength' };")
        ok('first workout, Strength: the warm-up card and the guide button are both there', await pg.locator('#warmNote').is_visible() and await pg.locator('#guideBtn').count()==1)
        await pg.click('#warmOk'); await pg.wait_for_timeout(150)
        ok('…"Got it" removes the card and leaves one guide button, focused', await pg.locator('#warmNote').count()==0 and await pg.locator('#guideBtn').count()==1 and await pg.evaluate("document.activeElement?.id")=='guideBtn')
        await pg.click('#guideBtn'); await pg.wait_for_timeout(150); st=await sheet_text(pg)
        ok('…and it opens the Strength explanation', MODES['strength'][1] in st); await pg.click('#closeGuide')
        ok('no page errors (first time, Strength)', not errs, errs[:2]); await ctx.close()
        # 3. program explanations: off the page, in the guide word for word
        for goal,(title,body) in MODES.items():
            ctx,pg,errs=await page(br, init=f"localStorage.setItem('wl_warmup_seen','1'); window.__MESO_PATCH = {{ goal: '{goal}' }};")
            t=await app_text(pg)
            ok(f'{goal}: the explanation is no longer a paragraph on the page', body[:40] not in t, t[:200])
            await pg.click('#guideBtn'); await pg.wait_for_timeout(150); st=await sheet_text(pg)
            ok(f'{goal}: the guide has it, word for word', title in st and body in st, st[-300:])
            if goal=='hybrid':
                await pg.click('#closeGuide')
                ok('hybrid: the conditioning card stays on the page', await pg.locator('#hybridCond [data-cond]').count()==1)
            ok(f'no page errors ({goal})', not errs, errs[:2]); await ctx.close()
        # 4. light week: one actionable sentence on the page; the full rules in the guide
        ctx,pg,errs=await page(br, path='#/workout/d51')
        if await pg.get_by_text('Just look at').count(): await pg.get_by_text('Just look at').click(); await pg.wait_for_timeout(1300); await pg.evaluate(CLOSE)
        dn=await pg.locator('#deloadNote').inner_text() if await pg.locator('#deloadNote').count() else ''
        ok('light week: the page keeps one clear sentence', 'Light (deload) week.' in dn and ('80% of last week’s weight' in dn or 'half of last week’s weight' in dn) and 'Later days' not in dn, dn)
        ok('light week: the header still says "Light week"', 'Light week' in await pg.locator('#wkHead').inner_text())
        await pg.click('#guideBtn'); await pg.wait_for_timeout(150); st=await sheet_text(pg)
        ok('light week: the guide has the full per-day rules', 'Later days that repeat these muscles: half the weight, same reps.' in st and '70% of the sets' in st, st[:400])
        ok('no page errors (light week)', not errs, errs[:2]); await ctx.close()
        # 5. a finished workout still has the guide
        ctx,pg,errs=await page(br, path='#/workout/d11')
        ok('a finished workout still has the guide button', await pg.locator('#guideBtn').count()==1)
        ok('no page errors (finished)', not errs, errs[:2]); await ctx.close()
        # 6. less above the first exercise; small phones; axe
        ctx,pg,errs=await page(br)
        gl=await pg.evaluate("document.querySelector('.guide-line').getBoundingClientRect().height")
        ok('the guide line takes one row (≤ 48 px)', gl<=48, gl)
        TOP="document.querySelector('.card[data-we]').getBoundingClientRect().top + scrollY"
        top=await pg.evaluate(TOP)
        ok('390 px, plain program: the first exercise starts no lower than in 1.35.0 (259.4 px with the warm-up paragraph)', top<=259.5, top)
        if os.environ.get('SHOTS'): await pg.screenshot(path=os.path.join(os.environ['SHOTS'], 'guide-390-dark.png'))
        await ctx.close()
        for goal in ('strength','athletic'):
            ctx,pg,errs=await page(br, init=f"localStorage.setItem('wl_warmup_seen','1'); window.__MESO_PATCH = {{ goal: '{goal}' }};")
            t2=await pg.evaluate(TOP)
            ok(f'390 px, {goal}: no program paragraph above the first exercise (it starts where a plain program does)', abs(t2-top)<1, (t2, top)); await ctx.close()
        for scheme in ('dark','light'):
            ctx,pg,errs=await page(br, w=320, scheme=scheme, axe=True, init="localStorage.setItem('wl_warmup_seen','1'); window.__MESO_PATCH = { goal: 'hybrid' };")
            ok(f'320 px {scheme}: no sideways scroll', await pg.evaluate("document.documentElement.scrollWidth")<=320)
            bh=await pg.evaluate("document.getElementById('guideBtn').getBoundingClientRect().height")
            ok(f'320 px {scheme}: the guide button is at least 44 px tall', bh>=44, bh)
            ok('axe-core is installed for this check', os.path.exists(AXE))
            await pg.add_script_tag(path=AXE)
            TAGS="{runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}}"
            v=await pg.evaluate(f"axe.run(document.querySelector('.guide-line'), {TAGS}).then(r => r.violations.map(v => v.id + ':' + v.nodes.length))")
            ok(f'axe (WCAG 2.2 A/AA): the guide button, 320 px {scheme}', not v, v)
            await pg.click('#guideBtn'); await pg.wait_for_timeout(200)
            v=await pg.evaluate(f"axe.run(document.querySelector('#sheet .panel'), {TAGS}).then(r => r.violations.map(v => v.id + ':' + v.nodes.length))")
            ok(f'axe (WCAG 2.2 A/AA): the open guide, 320 px {scheme}', not v, v)
            if os.environ.get('SHOTS'): await pg.screenshot(path=os.path.join(os.environ['SHOTS'], f'guide-sheet-320-{scheme}.png'))
            ok(f'no page errors (320 {scheme})', not errs, errs[:2]); await ctx.close()
        await br.close()
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try: asyncio.run(main())
except Exception as e: ok('test ran to the end', False, str(e).splitlines()[0])
finally: srv.terminate()
fails=[r for r in R if r[0]=='FAIL']
for r in R: print(r[0], r[1], '' if r[0]=='PASS' else str(r[2])[:400])
print(f"GUIDE274 {'PASSED' if not fails else 'FAILED'} ({len(R)-len(fails)}/{len(R)})"); sys.exit(1 if fails else 0)
