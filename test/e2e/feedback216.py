# v1.21.6 (QA audit v1.21.4 F04): the set adjustment after a recovery rating is ONE database call or nothing.
# - The function missing (PGRST202): no step-by-step fallback writes, a clear message, the workout still opens, and the
#   question comes back next session (not on every screen this session).
# - A network failure mid-save: same — nothing half-written, never trapped at "Before you start".
# - Normal case unchanged: one apply_feedback_adjustment call.
import os
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8830'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
FIX = """window.__FILTER_DAYS = true;
const __row = { id: 'mf1', muscle_group: 'Chest', soreness: null, workload: 1, joint_pain: 0, pump: 2, performance: 0, adjusted: false,
  workout_day_id: 'd11', workout_days: { id: 'd11', week: 1, day_index: 1, label: 'Full Body A', mesocycle_id: 'm1', completed_at: '2026-11-10T18:00:00Z' } };
// answered once the save really reached the server: the adjustment call succeeded, or a plain soreness update was written
Object.defineProperty(window, '__FB', { configurable: true, get() {
  const rpcOk = (window.__rpcs || []).some(r => r.fn === 'apply_feedback_adjustment') && !window.__RPC_ERR;
  const wrote = (window.__writes || []).some(([t, p]) => t === 'muscle_feedback' && p && p.soreness != null);
  return rpcOk || wrote ? [] : [__row]; } });"""
async def run(p, err, label):
    ctx=await p.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.add_init_script(FIX + (f"window.__RPC_ERR = {{ apply_feedback_adjustment: {err} }};" if err else ''))
    await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1200)
    gate = await pg.get_by_text('Before you start').count() > 0
    ok(f'{label}: recovery question shown first', gate)
    if gate:
        await pg.locator('[data-k="soreness"][data-m="Chest"]').nth(1).click()
        await pg.evaluate('window.__writes = []')
        await pg.click('#go'); await pg.wait_for_timeout(1500)
        writes = await pg.evaluate("(window.__writes || []).filter(([t]) => ['workout_exercises','muscle_feedback'].includes(t))")
        rpcs = await pg.evaluate("(window.__rpcs || []).filter(r => r.fn === 'apply_feedback_adjustment').length")
        opened = await pg.locator('.card[data-we]').count() > 0
        toast = await pg.evaluate("[...document.querySelectorAll('.toast, [role=alert], [role=status]')].map(e => e.textContent).join(' | ')")
        if err:
            ok(f'{label}: nothing written step by step', writes == [], writes)
            ok(f'{label}: the workout opens anyway (never trapped)', opened)
            ok(f'{label}: says what happened', ('database' in toast and 'Nothing was changed' in toast) if 'PGRST202' in err else 'nothing was changed' in toast, toast[:200])
            await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1000)
            ok(f'{label}: not asked again this session', await pg.get_by_text('Before you start').count() == 0)
        else:
            ok(f'{label}: one database call', rpcs == 1, rpcs)
            ok(f'{label}: workout opens', opened)
    ok(f'{label}: no page errors', not errs, errs[:2])
    await ctx.close()
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        await run(br, "{ code: 'PGRST202', message: 'Could not find the function public.apply_feedback_adjustment' }", 'function missing')
        await run(br, "{ code: '', message: 'TypeError: Failed to fetch' }", 'network failure')
        await run(br, None, 'normal')
        await br.close()
    srv.terminate()
    fails=[x for x in R if x[0]=='FAIL']
    for x in R: print(*x)
    print(f'FEEDBACK216 {"PASSED" if not fails else "FAILED"} ({len(R)-len(fails)}/{len(R)})')
    sys.exit(1 if fails else 0)
asyncio.run(main())
