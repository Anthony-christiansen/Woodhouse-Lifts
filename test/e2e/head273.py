# v1.35.0 (owner-approved workout UI cleanup, PR 1; spec §2 and §5): one compact header at the top of the workout.
#  - "Week N of M" (the program's length), a mode chip (Light week / Hybrid / Strength / Athletic), the save state,
#    and ONE progress bar of working sets with "X of Y sets"
#  - the top bar shows only the day's name (the week moved into the header)
#  - progress follows every logged, undone, added, removed and skipped set; skipped exercises and cardio never count
#  - the save state says "Saved" or "On this phone · N to sync" (offline); a queued set never reads as saved
#  - previews show progress but no save state
#  - presentation only: the set write is unchanged (same weight, reps and planned RIR)
#  - accessible: a real <progress> named by its visible count; 320 px with no sideways scroll; axe clean, dark and light
#  - leaving and coming back never lets an old screen's listener write into the new header
# Fails on 1.34.0 (no header); passes on 1.35.0.
import os, asyncio, subprocess, sys
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8913'))
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
AXE=os.path.join(HERE,'..','node_modules','axe-core','axe.min.js')
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
SETS="(window.__writes||[]).filter(x=>x[0]==='sets').map(x=>x[1])"
CLOSE="document.getElementById('sheet').hidden=true"
COUNT="(()=>{const rows=[...document.querySelectorAll('.card[data-we]:not([data-muscle=\"Cardio\"]):not(.skipped) .set')];return [rows.filter(r=>r.classList.contains('done')).length, rows.length]})()"
async def page(br, w=390, scheme='dark', init='', path='#/workout/d21', axe=False):
    ctx=await br.new_context(viewport={'width':w,'height':844},is_mobile=True,color_scheme=scheme,bypass_csp=axe)   # bypass_csp only so axe can be injected
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("localStorage.setItem('wl_warmup_seen','1');"+init)
    pg=await ctx.new_page(); pg.set_default_timeout(5000); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(B+path); await pg.wait_for_timeout(1500); await pg.evaluate(CLOSE); await pg.evaluate("window.__writes = []")
    return ctx, pg, errs
async def head(pg):
    return await pg.evaluate("""(()=>{const h=document.getElementById('wkHead'); if(!h) return null; const p=h.querySelector('progress');
      return {text:h.innerText, count:h.querySelector('#wkCount').textContent, save:h.querySelector('#wkSave').textContent.trim(),
        saveCls:h.querySelector('#wkSave').className, value:p.value, max:p.max, hidden:p.hidden, label:p.getAttribute('aria-labelledby'),
        first:document.querySelector('#app').firstElementChild===h, title:document.getElementById('title').textContent}})()""")
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        # 1. the header: week of the program, count, top-bar title
        ctx,pg,errs=await page(br); h=await head(pg); d,t=await pg.evaluate(COUNT)
        ok('the compact header is the first thing on the workout', h and h['first'], h)
        ok('it says "Week N of 5" (the program is 5 weeks)', h and 'of 5' in h['text'] and h['text'].startswith('Week '), h and h['text'])
        ok('the top bar shows the day name only, no "Wk"', h and 'Wk' not in h['title'] and h['title'].strip()!='', h and h['title'])
        ok('one progress bar, named by its visible count', h and h['label']=='wkCount' and await pg.locator('#app progress').count()==1)
        ok('the count matches the set rows on screen', h and h['count']==f'{d} of {t} lifting sets' and h['value']==d and h['max']==t, (h, d, t))
        # 2. log one set → +1; the write is the same one-tap write as before
        before=d
        await pg.locator('.card[data-we="w1"] .set[data-idx="3"] .check').click(); await pg.wait_for_timeout(900); await pg.evaluate(CLOSE)   # logging the last set opens its rating sheet
        h=await head(pg); d,t=await pg.evaluate(COUNT)
        ws=[s for s in await pg.evaluate(SETS) if s.get('workout_exercise_id')=='w1' and s.get('set_index')==3 and s.get('completed_at')]
        ok('logging a set moves the count up by one', d==before+1 and h['count']==f'{d} of {t} lifting sets' and h['value']==d, (h, d))
        ok('…and the saved set is unchanged: 70 × 10 at the planned 2 RIR', len(ws)==1 and ws[0]['weight']==70 and ws[0]['reps']==10 and ws[0]['rir']==2, ws)
        ok('…the save state reads "Saved" once synced', h['save']=='Saved', h['save'])
        # 3. a later tap undoes → −1
        await pg.wait_for_timeout(700); await pg.locator('.card[data-we="w1"] .set[data-idx="3"] .check').click(); await pg.wait_for_timeout(900); await pg.evaluate(CLOSE)   # logging the last set opens its rating sheet
        h=await head(pg); d2,_=await pg.evaluate(COUNT)
        ok('undoing a set moves the count back down', d2==before and h['count'].startswith(f'{before} of'), (h, d2))
        # 4. + set / − set change the total
        await pg.locator('.card[data-we="w1"] [data-addset]').click(); await pg.wait_for_timeout(300)
        h=await head(pg); _,t2=await pg.evaluate(COUNT)
        ok('+ set adds one to the total', t2==t+1 and h['count'].endswith(f'of {t2} lifting sets') and h['max']==t2, (h, t2))
        await pg.locator('.card[data-we="w1"] [data-rmset]').click(); await pg.wait_for_timeout(600)
        h=await head(pg); _,t3=await pg.evaluate(COUNT)
        ok('− set takes it away again', t3==t and h['max']==t, (h, t3))
        # 5. skip an exercise → its sets leave the total, done or not
        w2=await pg.locator('.card[data-we="w2"] .set').count(); d0,t0=await pg.evaluate(COUNT)
        pg.once('dialog', lambda dg: asyncio.ensure_future(dg.accept()))
        await pg.locator('[data-skip="w2"]').click(); await pg.wait_for_timeout(900)
        sk=await pg.locator('.card[data-we="w2"].skipped').count(); h=await head(pg); d1,t1=await pg.evaluate(COUNT)
        ok('skipping an exercise takes its sets out of the total (never counted as done)', sk==1 and t1==t0-w2 and h['max']==t1 and h['count']==f'{d1} of {t1} lifting sets', (sk, w2, t0, t1, h))
        cr=await pg.evaluate("document.querySelectorAll('.card[data-we][data-muscle=\"Cardio\"]:not(.skipped) .set').length")
        allr=await pg.evaluate("document.querySelectorAll('.card[data-we]:not(.skipped) .set').length")
        ok('cardio rows never count (this day has cardio rows, and the total leaves them out)', cr>0 and h['max']==allr-cr, (cr, allr, h['max']))
        # 5b. owner 2026-12-24: the bar counts LIFTING sets; a full bar must not read as the whole workout done while cardio waits
        await pg.evaluate("document.querySelectorAll('.card[data-we]:not([data-muscle=\"Cardio\"]):not(.skipped) .set').forEach(r => r.classList.add('done'))"); await pg.wait_for_timeout(200)
        h=await head(pg); d5,t5=await pg.evaluate(COUNT)
        cardio_open=await pg.evaluate("[...document.querySelectorAll('.card[data-we][data-muscle=\"Cardio\"] .set')].filter(r => !r.classList.contains('done')).length")
        ok('all lifting done, cardio still to do: it says "N of N lifting sets", nothing about the workout being done', d5==t5 and h['count']==f'{t5} of {t5} lifting sets' and cardio_open>0 and not any(w in h['text'].lower() for w in ('done','complete','finished')), (h, cardio_open))
        ok('…the cardio card is still there to log', await pg.locator('.card[data-we][data-muscle="Cardio"]').count()>0)
        ok('no page errors (header)', not errs, errs[:2]); await ctx.close()
        # 6. offline: a queued set says "on this phone", never "Saved" — and the header never changes height
        ctx,pg,errs=await page(br); await pg.evaluate("window.__OFFLINE=true")
        GEO="[document.getElementById('wkHead').getBoundingClientRect().height, document.querySelector('.card[data-we]').getBoundingClientRect().top + scrollY]"   # the first exercise card, just below the header
        g0=await pg.evaluate(GEO)
        await pg.locator('.card[data-we="w1"] .set[data-idx="3"] .check').click(); await pg.wait_for_timeout(1500); await pg.evaluate(CLOSE)
        h=await head(pg)
        g1=await pg.evaluate(GEO)
        ok('the header keeps its height when the save state appears (rows below never move)', g0==g1, (g0, g1))
        ok('offline: the header says the set is on this phone, waiting to sync', '1 to sync' in h['save'] and 'kept on this phone' in h['save'] and 'Saved' not in h['save'], h['save'])
        await pg.evaluate("window.__OFFLINE=false; window.dispatchEvent(new Event('online'))"); await pg.wait_for_timeout(2500)
        h=await head(pg)
        ok('back online: it turns to "Saved" by itself', h['save']=='Saved', h['save'])
        ok('…still the same height', await pg.evaluate(GEO)==g0, (g0, await pg.evaluate(GEO)))
        ok('no page errors (offline)', not errs, errs[:2]); await ctx.close()
        # 6b. regression (found by flows3 on this branch): type, then ✓ straight away with no signal. The blur save
        #     changes the save state mid-tap; the ✓ must still log the set (done, queued), not land elsewhere.
        for w in (390, 320):
            ctx,pg,errs=await page(br, w=w); row=pg.locator('[data-we="w3"] .set').first
            await row.locator('[data-f="weight"]').fill('200'); await row.locator('[data-f="reps"]').fill('8')
            await pg.evaluate("window.__FAIL_NET = true"); await row.locator('.check').click(); await pg.wait_for_timeout(400)
            cls=await row.get_attribute('class'); q=await pg.evaluate("Object.values(JSON.parse(localStorage.getItem('wl_pending_sets_v1:u1')||'{}'))")
            ok(f'{w} px: type then ✓ with no signal logs the set (done + queued, kept as done)', 'done' in cls and 'queued' in cls and len(q)==1 and q[0].get('completed_at'), (cls, q))
            ok(f'no page errors (type-then-tap {w})', not errs, errs[:2]); await ctx.close()
        # 7. preview: progress, no save state
        ctx,pg,errs=await page(br, path='#/workout/d22/view'); h=await head(pg)
        ok('a preview shows progress but no save state', h and h['save']=='' and 'lifting sets' in h['count'], h)
        ok('no page errors (preview)', not errs, errs[:2]); await ctx.close()
        # 8. leave and come back: the old screen's listeners never write into the new header
        ctx,pg,errs=await page(br)
        await pg.evaluate("location.hash='#/'"); await pg.wait_for_timeout(1200); await pg.evaluate("location.hash='#/workout/d21'"); await pg.wait_for_timeout(1500); await pg.evaluate(CLOSE)
        await pg.locator('.card[data-we="w1"] .set[data-idx="3"] .check').click(); await pg.wait_for_timeout(900); await pg.evaluate(CLOSE)   # logging the last set opens its rating sheet
        await pg.evaluate("window.dispatchEvent(new Event('wl-sync'))"); await pg.wait_for_timeout(200)
        h=await head(pg); d,t=await pg.evaluate(COUNT)
        ok('after leaving and coming back the header still matches the rows', h['count']==f'{d} of {t} lifting sets' and h['value']==d and h['save']=='Saved', (h, d, t))
        ok('no page errors (return)', not errs, errs[:2]); await ctx.close()
        # 9. small phones, both themes: fits, first set visible, axe clean
        for scheme in ('dark','light'):
            ctx,pg,errs=await page(br, w=320, scheme=scheme, axe=True)
            ok(f'320 px {scheme}: no sideways scroll', await pg.evaluate("document.documentElement.scrollWidth")<=320)
            hb=await pg.evaluate("document.getElementById('wkHead').getBoundingClientRect().height")
            tr=await pg.evaluate("[...document.querySelectorAll('#wkHead .wk-line, #wkHead .wk-bar, #wkCount')].map(e => e.scrollWidth - e.clientWidth)")
            ok(f'320 px {scheme}: nothing in the header is cut off or wraps', all(x<=0 for x in tr) and hb<=56, (tr, hb))
            # the longest realistic header: a 12-week program, 20 sets, with the Light week chip
            await pg.evaluate("""(()=>{const h=document.getElementById('wkHead'); h.querySelector('.wk-week').textContent='Week 12 of 12';
              h.querySelector('#wkCount').textContent='20 of 20 lifting sets'; if(!h.querySelector('.pill')){const c=document.createElement('span'); c.className='pill info'; c.textContent='Light week'; h.querySelector('.wk-bar').prepend(c);}})()""")
            fits=[]
            for st in ('✓ Saved', '⟳ Saving…', '⟳ 99 to sync<span class="sr-only"> — kept on this phone</span>', '⚠ Not saved yet<span class="sr-only"> — x</span>', '⚠ Not synced<span class="sr-only"> — x</span>'):
                await pg.evaluate("t => { const s=document.getElementById('wkSave'); s._html=null; s.innerHTML=t; }", st); await pg.wait_for_timeout(50)
                tr2=await pg.evaluate("[...document.querySelectorAll('#wkHead .wk-line, #wkHead .wk-bar, #wkCount')].map(e => e.scrollWidth - e.clientWidth)")
                hb2=await pg.evaluate("document.getElementById('wkHead').getBoundingClientRect().height")
                bw=await pg.evaluate("document.getElementById('wkProg').getBoundingClientRect().width")
                fits.append((st[:14], all(x<=0 for x in tr2), round(hb2,1), round(bw)))
            ok(f'320 px {scheme}: the longest header (Week 12 of 12 · 20 of 20 lifting sets, Light week) fits with every save state, same height, bar ≥ 60 px', all(f[1] and f[2]==round(hb,1) and f[3]>=60 for f in fits), (round(hb,1), fits))
            await pg.reload(); await pg.wait_for_timeout(1500); await pg.evaluate(CLOSE)
            ok(f'320 px {scheme}: the header is compact (≤ 56 px tall)', hb<=56, hb)
            ok('axe-core is installed for this check', os.path.exists(AXE))
            await pg.add_script_tag(path=AXE)
            v=await pg.evaluate("axe.run(document.getElementById('wkHead'), {runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}}).then(r => r.violations.map(v => v.id + ':' + v.nodes.length))")
            ok(f'axe (WCAG 2.2 A/AA) finds nothing in the header at 320 px, {scheme}', not v, v)
            if os.environ.get('SHOTS'): await pg.screenshot(path=os.path.join(os.environ['SHOTS'], f'header-320-{scheme}.png'))
            ok(f'no page errors (320 {scheme})', not errs, errs[:2]); await ctx.close()
        ctx,pg,errs=await page(br)
        top=await pg.evaluate("document.querySelector('.card[data-we] .set').getBoundingClientRect().top")
        ok('390 px: the first set row is on screen without scrolling', top<844-120, top)
        if os.environ.get('SHOTS'): await pg.screenshot(path=os.path.join(os.environ['SHOTS'], 'header-390-dark.png'))
        await ctx.close()
        await br.close()
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try: asyncio.run(main())
except Exception as e: ok('test ran to the end', False, str(e).splitlines()[0])
finally: srv.terminate()
fails=[r for r in R if r[0]=='FAIL']
for r in R: print(r[0], r[1], '' if r[0]=='PASS' else str(r[2])[:400])
print(f"HEAD273 {'PASSED' if not fails else 'FAILED'} ({len(R)-len(fails)}/{len(R)})"); sys.exit(1 if fails else 0)
