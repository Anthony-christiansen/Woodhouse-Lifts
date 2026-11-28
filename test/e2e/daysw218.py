# v1.21.9 (QA audit v1.21.4 F03): "Start <day> instead" is one server step that re-checks at the moment you tap.
#   a) another phone logged a set on the workout in progress since this page loaded → refused (40001): you're told,
#      and taken back to that workout; nothing is written by the app itself;
#   b) no signal, and the switch didn't happen → "nothing was changed", you stay, the button works again;
#   c) no signal on the way BACK, but the server did switch → the app checks and opens the new day (no false error);
#   d) the database function is missing → a clear "database update" message, nothing written.
import os
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8832'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
# d21 is in progress with nothing logged (so the page offers "Start … instead"). APPLIED decides whether the server
# "really" switched: d21 un-started and d22 started once a switch call was made.
def init(err, applied):
    return f"""window.__FB = []; window.__LIVE_SETS = 0;
      const sw = () => (window.__rpcs || []).some(r => r.fn === 'switch_active_day') && {str(applied).lower()};
      window.__DAYS_PATCH = d => d.id === 'd21' ? (sw() ? d : {{ ...d, started_at: '2026-11-25T18:00:00Z' }}) : d.id === 'd22' && sw() ? {{ ...d, started_at: '2026-11-28T18:00:00Z' }} : d;
      {f"window.__RPC_ERR = {{ switch_active_day: {err} }};" if err else ''}"""
async def run(br, label, err, applied, check):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.add_init_script(init(err, applied))
    await pg.goto(B+'#/workout/d22'); await pg.wait_for_timeout(1300)
    has=await pg.locator('#startInstead').count()==1
    ok(f'{label}: offers Start … instead', has)
    if has:
        await pg.click('#startInstead'); await pg.wait_for_timeout(1500)
        toast=await pg.evaluate("[...document.querySelectorAll('[role=alert],[role=status],[aria-live]')].map(e => e.textContent).join(' | ')")
        direct=await pg.evaluate("(window.__writes||[]).filter(w => w[0]==='workout_days' && w[1].started_at === null).length")
        calls=await pg.evaluate("(window.__rpcs||[]).filter(r => r.fn === 'switch_active_day').length")
        ok(f'{label}: one server call, no client-side day writes', calls == 1 and direct == 0, (calls, direct))
        await check(pg, toast)
    ok(f'{label}: no page errors', not errs, errs[:2])
    await ctx.close()
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        async def refused(pg, toast):
            ok('refused: says the other workout has sets and stays your workout', 'has sets logged now' in toast and 'Nothing was changed' in toast, toast[:200])
            ok('refused: back on the workout in progress', pg.url.endswith('#/workout/d21'), pg.url)
        await run(br, 'sets logged elsewhere', "{ code: '40001', message: 'Sets were logged on the workout in progress — nothing was changed' }", False, refused)
        async def offline(pg, toast):
            ok('no signal: says nothing was changed', 'No signal' in toast and 'nothing was changed' in toast, toast[:200])
            ok('no signal: stays on the day, button works again', pg.url.endswith('#/workout/d22') and await pg.locator('#startInstead:not([disabled])').count()==1)
        await run(br, 'no signal', "{ code: '', message: 'TypeError: Failed to fetch' }", False, offline)
        async def lost(pg, toast):
            ok('answer lost but switched: no error shown', 'No signal' not in toast and 'nothing was changed' not in toast, toast[:200])
            ok('answer lost but switched: the new day opens for logging', await pg.locator('.card[data-we] input:not([disabled])').count()>0 and await pg.locator('#lookBanner').count()==0)
        await run(br, 'answer lost', "{ code: '', message: 'TypeError: Failed to fetch' }", True, lost)
        async def missing(pg, toast):
            ok('function missing: database-update message', 'database update' in toast and 'Nothing was changed' in toast, toast[:200])
        await run(br, 'function missing', "{ code: 'PGRST202', message: 'Could not find the function public.switch_active_day' }", False, missing)
        await br.close()
    srv.terminate()
    fails=[x for x in R if x[0]=='FAIL']
    for x in R: print(*x)
    print(f'DAYSW218 {"PASSED" if not fails else "FAILED"} ({len(R)-len(fails)}/{len(R)})')
    sys.exit(1 if fails else 0)
asyncio.run(main())
