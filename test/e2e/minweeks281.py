# PRG-08 (owner decision 2026-12-30): a NEW meso has at least 3 weeks. "Run it again" on an older 2-week meso (an
# import) used to copy its 2 weeks (3 → 0 RIR, no light week); now the new meso gets 3. The old meso is not changed.
import os, json
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8838'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=(open(HERE+'/mock-supabase.js').read()
      .replace("weeks: 5, days_per_week: 4, status: 'active'", "weeks: 2, days_per_week: 4, status: 'active'", 1)
      .replace("completed_at: w === 1 ? '2026-11-10T18:00:00Z' : null", "completed_at: w <= 2 ? '2026-11-10T18:00:00Z' : null"))
B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
async def main():
    try:
        async with async_playwright() as p:
            br=await p.chromium.launch(args=['--no-sandbox'])
            ctx=await br.new_context(viewport={'width':360,'height':900})
            await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
            pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(B+'#/meso/m1'); await pg.wait_for_timeout(900)
            await pg.click('#again'); await pg.wait_for_timeout(500)
            pick = pg.locator('#sheet [data-week]:not([disabled])')
            if await pick.count(): await pick.first.click(); await pg.wait_for_timeout(600)
            await pg.click('#fillAll'); await pg.wait_for_timeout(300); await pg.click('#create'); await pg.wait_for_timeout(800)
            c = await pg.evaluate("JSON.stringify(window.__creates || null)")
            sent = json.loads(c) if c and c != 'null' else None
            p0 = (sent[-1] if isinstance(sent, list) else sent) or {}
            p0 = p0.get('p', p0)
            ok('create_mesocycle is sent 3 weeks', p0.get('weeks') == 3, str(c)[:300])
            wks = sorted({d.get('week') for d in p0.get('days', [])})
            ok('…with days for weeks 1–3 (week 3 the light week)', wks == [1, 2, 3], wks)
            ok('no page errors', not errs, errs[:2])
            await br.close()
    finally:
        srv.terminate()
    for s, n, x in R: print(s, n, '' if s == 'PASS' else x)
    print(f"\n{sum(1 for r in R if r[0]=='PASS')}/{len(R)} passed"); sys.exit(0 if R and all(r[0]=='PASS' for r in R) else 1)
asyncio.run(main())
