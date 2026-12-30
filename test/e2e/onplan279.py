# PRG-01 (owner decision 2026-12-30): a muscle's session can be saved as "on plan" (performance 2). Until the migration
# that allows 2 is applied, the server refuses it (23514 naming the performance check): the app then saves 1 instead
# (improving: ends a stall run, never adds sets) — nothing lost, nothing in Sync problems. Other refusals are unchanged.
import os, re
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8836'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
NET=re.search(r"from '(\./net\.js[^']*)'", open(ROOT+'/app.js').read()).group(1)   # the app's own module instance (signed in)
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
SAVE = """async (perf) => { const n = await import('""" + NET + """');
  const r = await n.durableWrite({ kind: 'upsert', table: 'muscle_feedback', values: { workout_day_id: 'd21', muscle_group: 'Back', performance: perf }, onConflict: 'workout_day_id,muscle_group' });
  const w = (window.__writes || []).filter(x => x[0] === 'muscle_feedback').map(x => x[1].performance);
  const failed = localStorage.getItem(n.qFailedKey()) || '';
  return { r, w, failed }; }"""
async def run(br, init, perf):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.add_init_script("window.__FB = []; try { localStorage.setItem('wl_warmup_seen','1') } catch {}" + init)
    await pg.goto(B+'#/'); await pg.wait_for_timeout(1200)
    out = await pg.evaluate(SAVE, perf); await ctx.close()
    return out, errs
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        o, e = await run(br, '', 2)
        ok('migrated database: "on plan" saved as 2', o['r'] == 'saved' and o['w'] == [2], o)
        o, e2 = await run(br, 'window.__NOPERF2 = true;', 2)
        ok('database without the value: saved as 1 instead', o['r'] == 'saved' and o['w'] == [1], o)
        ok('…nothing kept aside in Sync problems', '"muscle_feedback"' not in o['failed'], o['failed'][:200])
        o, e3 = await run(br, 'window.__NOPERF2 = true;', 0)
        ok('other values are untouched by the fallback (0 saved as 0)', o['r'] == 'saved' and o['w'] == [0], o)
        o, e4 = await run(br, "window.__REFUSE = t => t === 'muscle_feedback';", 2)
        ok('a different refusal (another check) is still kept aside, not rewritten', o['r'] == 'failed' and o['w'] == [] and '"muscle_feedback"' in o['failed'], o)
        ok('no page errors', not (e + e2 + e3 + e4), (e + e2 + e3 + e4)[:2])
        await br.close()
    srv.terminate()
    for s, n, x in R: print(s, n, '' if s == 'PASS' else x)
    print(f"\n{sum(1 for r in R if r[0]=='PASS')}/{len(R)} passed"); sys.exit(0 if all(r[0]=='PASS' for r in R) else 1)
asyncio.run(main())
