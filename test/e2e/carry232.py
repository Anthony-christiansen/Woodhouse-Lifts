# v1.21.18 (owner report 2026-12-04): week 1 of a new meso carried a lift from the WRONG day of the last meso.
# Incline press was on two days of the last meso's final week: day 1 (chest day, 75×10, 75×9, 75×5) and day 3
# (60×14, 60×12, 60×10, 60×8, finished later). Today is day 1 → it must start from day 1's 75s, not day 3's 60s.
#  - the "last meso" line shows the same-day session (75×10 …)
#  - set 1's suggested weight is 75, not 60
#  - when today's day had no session of that lift last meso, the most recent one is still used (old behaviour)
import os, asyncio, subprocess, sys
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8846'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
def init(day_a):
    return """try { localStorage.setItem('wl_warmup_seen','1') } catch {};
window.__DAYS_PATCH = d => d.id === 'd21' ? { ...d, week: 1 } : d;
const S = (at, xs) => xs.map(([w, r], i) => ({ set_index: i + 1, weight: w, reps: r, rir: 0, completed_at: at }));
const D = (id, di, at) => ({ id, week: 4, day_index: di, completed_at: at, mesocycle_id: 'mPrev', mesocycles: { weeks: 5, name: 'Old Meso' } });
window.__CARRY = [
  { id: 'oA', exercise_id: 'e1', target_rir: 0, workout_day_id: 'oldA', sets: S('2026-11-21T01:00:00Z', [[75,10],[75,9],[75,5]]), workout_days: D('oldA', %d, '2026-11-21T01:00:00Z') },
  { id: 'oB', exercise_id: 'e1', target_rir: 0, workout_day_id: 'oldB', sets: S('2026-11-24T21:00:00Z', [[60,14],[60,12],[60,10],[60,8]]), workout_days: D('oldB', 3, '2026-11-24T21:00:00Z') }];""" % day_a
async def run(br, day_a):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script(init(day_a))
    # today's own logged sets would hide the suggestion: start the day fresh
    await ctx.add_init_script("window.__WE_PATCH = w => w.id === 'w1' ? { ...w, sets: [] } : w;")
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1500)
    card=pg.locator('.card[data-we="w1"]'); t=await card.inner_text()
    w1=await card.locator('.set').first.locator('[data-f="weight"]').evaluate("e => e.value || e.placeholder")
    await ctx.close(); return t, w1, errs
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        t, w, errs = await run(br, 1)
        ok('same day: last-meso line is the same day (75×10…)', '75×10' in t and '60×14' not in t, t[:400])
        ok('same day: set 1 starts at 75, not 60', w.strip() in ('75','75.0'), w)
        ok('no page errors', not errs, errs[:2])
        t, w, errs = await run(br, 2)   # neither old session was on today's day → most recent (60s) as before
        ok('no same-day session: most recent is used (60×14…)', '60×14' in t, t[:400])
        ok('no same-day session: set 1 starts at 60', w.strip() in ('60','60.0'), w)
        await br.close()
    srv.terminate()
    for r in R: print(*r)
    f=[r for r in R if r[0]=='FAIL']
    print(f'CARRY232 {"PASSED" if not f else "FAILED"} ({len(R)-len(f)}/{len(R)})'); sys.exit(1 if f else 0)
asyncio.run(main())
