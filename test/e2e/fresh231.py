# v1.21.18 (owner request 2026-12-03): a new meso starts lighter than the last one ended, on purpose — so week 1
# shows no negative flags. Mock: today is week 1; Incline press last meso (its week 4) was 80×11, 80×10; today 70 lb.
#  - set arrows vs the last meso are grey, never the orange ▼; no "under last week" toast
#  - the exercise pill reads "● New meso …", not "▼ −x%" in orange
#  - no "below your all-time best" note and no stalled / down coach warning carried in from the old meso
#  - the summary shows ● "New meso — starts lighter…", not ▼ / "An off day happens"; Chest reads "new meso, not compared"
#  - the saved muscle performance is "no comparison" (null), so a fresh-start dip can't cut next week's sets
#  - Home: a lift whose last sessions were a stall or drop in the OLD meso shows "New meso", not Stalled / Down
import os, asyncio, subprocess, sys
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8845'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
INIT="""try { localStorage.setItem('wl_warmup_seen','1') } catch {};
window.__DAYS_PATCH = d => d.id === 'd21' ? { ...d, week: 1 } : d;
const at = '2026-11-01T18:00:00Z';
window.__CARRY = [{ id: 'o1', exercise_id: 'e1', target_rir: 1, workout_day_id: 'old1',
  sets: [{ set_index: 1, weight: 80, reps: 11, rir: null, completed_at: at }, { set_index: 2, weight: 80, reps: 10, rir: null, completed_at: at }, { set_index: 3, weight: 80, reps: 10, rir: null, completed_at: at }],
  workout_days: { id: 'old1', week: 4, day_index: 1, completed_at: at, mesocycle_id: 'mPrev', mesocycles: { weeks: 5, name: 'Old Meso' } } }];"""
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox']); errs=[]
        ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
        await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
        await ctx.add_init_script(INIT)
        pg=await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1500)
        toasts=[]
        await pg.expose_function('__toast', lambda t: toasts.append(t))
        await pg.evaluate("new MutationObserver(() => { const t = document.querySelector('.toast'); if (t && t.textContent) window.__toast(t.textContent) }).observe(document.body, {subtree: true, childList: true, characterData: true})")
        card=pg.locator('.card[data-we="w1"]')
        ok('week 1 compares with the last meso', 'last meso' in (await card.inner_text()), (await card.inner_text())[:200])
        ok('no "below your all-time best" note in week 1', await pg.locator('.hist-note').count() == 0)
        ct=' '.join(await pg.locator('.coach-trend').all_inner_texts())
        ok('no stalled / down coach warning from the old meso', 'tap for a tip' not in ct, ct)
        for i,(w,r) in enumerate([(70,11),(70,10),(70,9)]):
            row=card.locator('.set').nth(i)
            await row.locator('[data-f="weight"]').fill(str(w)); await row.locator('[data-f="reps"]').fill(str(r))
            if await row.evaluate("e => e.classList.contains('done')"): await row.locator('[data-f="reps"]').dispatch_event('change')
            else: await row.locator('.check').click()
            await pg.wait_for_timeout(400)
        cls=await card.locator('.dir').evaluate_all("els => els.map(e => e.className)")
        ok('set arrows vs the last meso: none orange', not any('back' in c for c in cls), cls)
        t1=await card.locator('[data-dir="weight"]').first.get_attribute('title') or ''
        ok('the arrow says why', 'new meso' in t1, t1)
        ok('no "under last week" toast', not any('under last week' in t for t in toasts), toasts)
        pill=card.locator('[data-trend="w1"] .pill')
        pt=(await pill.inner_text()).strip() if await pill.count() else ''; pc=(await pill.get_attribute('class') or '') if await pill.count() else ''
        ok('pill: ● New meso, not ▼ in orange', pt.startswith('●') and 'New meso' in pt and 'bad' not in pc.split(), (pt, pc))
        for _ in range(4):
            if await pg.locator('#sheet #allNormal').count(): await pg.click('#sheet #allNormal'); await pg.wait_for_timeout(400)
        await pg.evaluate("window.__OFFLINE = true")
        for _ in range(4):
            await pg.click('#finish'); await pg.wait_for_timeout(900)
            if '#/summary' in pg.url: break
            if await pg.locator('#sheet #allNormal').count(): await pg.click('#sheet #allNormal'); await pg.wait_for_timeout(400)
        ok('Finish opens the summary', '#/summary' in pg.url, pg.url)
        t=await pg.inner_text('main'); perf=t[t.find('Performance'):][:200]
        marks=await pg.eval_on_selector_all('.sum-best .trend', 'els => els.map(e => e.className)')
        ok('summary: ● not ▼', marks and not any('down' in m for m in marks), marks)
        ok('summary: "New meso", no "off day"', 'New meso — starts lighter' in t and 'off day' not in t, t[:600])
        ok('summary: Chest "new meso, not compared"', 'Chest new meso, not compared' in perf, perf)
        ops=await pg.evaluate("Object.keys(localStorage).filter(k => k.startsWith('wl_pending_ops_v1')).flatMap(k => JSON.parse(localStorage.getItem(k) || '[]'))")
        chest=[o['values'] for o in ops if o.get('table') == 'muscle_feedback' and o.get('values',{}).get('muscle_group') == 'Chest']
        ok('saved Chest performance is "no comparison" (null), not −1', chest and all(v.get('performance') is None for v in chest), chest or [o.get('table') for o in ops])
        # Home: old-meso stall/drop not carried in
        await pg.evaluate("window.__OFFLINE = false")
        await pg.goto(B+'#/'); await pg.wait_for_timeout(1500)
        h=await pg.inner_text('main')
        pills=await pg.locator('.lift-row .pill').all_inner_texts()   # mock lift history is from an earlier meso (m0)
        ok('home: no stall / drop pill carried from the old meso', not any(x.strip().startswith(w) for x in pills for w in ('Ready for +1 rep','Recover first','Off week')), pills)
        ok('home: those lifts read "New meso"', any(x.strip() == 'New meso' for x in pills), pills)
        ok('no page errors', not errs, errs[:3])
        await br.close()
    srv.terminate()
    for r in R: print(*r)
    f=[r for r in R if r[0]=='FAIL']
    print(f'FRESH231 {"PASSED" if not f else "FAILED"} ({len(R)-len(f)}/{len(R)})'); sys.exit(1 if f else 0)
asyncio.run(main())
