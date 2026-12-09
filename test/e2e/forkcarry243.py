# v1.22.3 (owner report 2026-12-09, "I had to manually update biceps"): week 1 of a Hybrid Athlete copy took a lift's
# starting numbers from the ORIGINAL meso's week 1 — the very workouts the fork copied — so Day 5 started from Day 3's
# curls of two days earlier (35×7) instead of the last meso's Day 5. The fork and its original are one program:
#  - a forked meso's week 1 carries from the meso BEFORE the fork, same day (here 35×9 at 0 RIR → re-set for 3 RIR)
#  - the original's (copied) sessions are never "the last meso", even though they finished most recently
#  - the original, switched back to, doesn't carry from its own fork either
#  - a normal meso is unchanged (carry232 / fresh231 still pass)
import os, asyncio, subprocess, sys, json
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8855'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
BASE="""try { localStorage.setItem('wl_warmup_seen','1'); localStorage.setItem('wl_whatsnew_seen:u1','9.9.9') } catch {};
window.__DAYS_PATCH = d => d.id === 'd21' ? { ...d, week: 1, day_index: 5 } : d;
window.__WE_PATCH = w => w && w.id === 'w1' ? { ...w, sets: [], target_rir: 3 } : w;
const S = (at, xs, rir) => xs.map(([w, r], i) => ({ set_index: i + 1, weight: w, reps: r, rir: null, completed_at: at }));
const D = (id, meso, wk, di, at, name) => ({ id, week: wk, day_index: di, completed_at: at, mesocycle_id: meso, mesocycles: { weeks: 5, name } });
// the original (m0) — its week 1 Day 3, two days ago: 35×7 35×7 35×6 at 3 RIR (the fork copied this same workout)
// the meso before (m7) — week 4 Day 5: 35×9 ×3 at 0 RIR; week 4 Day 3: 35×10 35×10 35×9 at 0 RIR
window.__CARRY = [
  { id: 'o3', exercise_id: 'e1', target_rir: 3, sets: S('2026-12-07T18:50:00Z', [[35,7],[35,7],[35,6]]), workout_days: D('od3', 'm0', 1, 3, '2026-12-07T18:52:00Z', 'AC VIII') },
  { id: 'p5', exercise_id: 'e1', target_rir: 0, sets: S('2026-11-24T21:00:00Z', [[35,9],[35,9],[35,9]]), workout_days: D('pd5', 'm7', 4, 5, '2026-11-24T21:00:00Z', 'AC VII') },
  { id: 'p3', exercise_id: 'e1', target_rir: 0, sets: S('2026-11-21T21:00:00Z', [[35,10],[35,10],[35,9]]), workout_days: D('pd3', 'm7', 4, 3, '2026-11-21T21:00:00Z', 'AC VII') }];
window.__LAST_DAYS = [{ mesocycle_id: 'm0', completed_at: '2026-12-08T19:45:00Z' }, { mesocycle_id: 'm7', completed_at: '2026-11-24T21:00:00Z' }];
"""
async def run(br, extra):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script(BASE+extra)
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1500)
    await pg.evaluate("document.querySelector('#sheet:not([hidden]) #later')?.click()"); await pg.wait_for_timeout(200)
    card=pg.locator('.card[data-we="w1"]')
    t=await card.evaluate("c => c.textContent.replace(/\\s+/g, ' ')")
    w=await card.locator('.set').first.locator('[data-f="weight"]').evaluate("e => e.value || e.placeholder")
    r=await card.locator('.set').first.locator('[data-f="reps"]').evaluate("e => e.value || e.placeholder")
    await ctx.close(); return t, w.strip(), r.strip(), errs
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        hyb="window.__MESO_PATCH = { goal: 'hybrid', variant: 'hybrid_soccer', forked_from: 'm0', hybrid: { start_week: 2 } }; window.__MESO_EXTRA = [{ id: 'm0', name: 'AC VIII', weeks: 5, days_per_week: 5, status: 'paused', focus: 'whole', priorities: {} }];"
        t,w,r,errs=await run(br, hyb)
        ok('hybrid copy, week 1 Day 5: carries from the meso before the fork, same day (AC VII wk 4 Day 5: 35×9)', 'last meso wk 4: 35×9' in t, t[-200:])
        ok('…not from the original\'s Day 3 two days earlier (35×7)', '35×7' not in t, t[:300])
        ok('…set 1 re-set from 35×9 at 0 RIR for 3 RIR inside the 8–15 range (32.5 × 8), not 35 × 7', (w, r)==('32.5','8'), (w, r))
        ok('no page errors', not errs, errs[:2])
        # the original, switched back to: its fork isn't "the last meso" either
        orig="window.__LAST_DAYS = [{ mesocycle_id: 'm9', completed_at: '2026-12-09T22:00:00Z' }, { mesocycle_id: 'm7', completed_at: '2026-11-24T21:00:00Z' }]; window.__MESO_EXTRA = [{ id: 'm9', name: 'AC VIII — Hybrid Athlete', forked_from: 'm1', status: 'active', weeks: 5 }];"
        orig+="window.__CARRY = window.__CARRY.map(x => x.id === 'o3' ? { ...x, workout_days: { ...x.workout_days, mesocycle_id: 'm9' } } : x);"
        t,w,r,errs=await run(br, orig)
        ok('original, week 1 Day 5: carries from AC VII Day 5, not from its own hybrid copy', 'last meso wk 4: 35×9' in t and '35×7' not in t, t[-200:])
        ok('no page errors (original)', not errs, errs[:2])
        await br.close()
    srv.terminate()
    for x in R: print(*x)
    f=[x for x in R if x[0]=='FAIL']
    print(f'FORKCARRY243 {"PASSED" if not f else "FAILED"} ({len(R)-len(f)}/{len(R)})'); sys.exit(1 if f else 0)
asyncio.run(main())
