# The test fixture's "today" cardio must be today on the phone's own clock. It used the UTC date, so on Sunday evenings
# in the Americas (after midnight UTC on Monday) it landed in next week and render_snapshot failed (2026-12-21).
# Deterministic: the clock is pinned to that window (Sunday 17:00 in Denver = Monday 00:00 UTC) and to an ordinary time.
import os, asyncio, subprocess, sys, re
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8896'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))

async def week_minutes(br, when, tz):
    ctx=await br.new_context(viewport={'width':390,'height':844},timezone_id=tz)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("localStorage.setItem('wl_warmup_seen','1');")
    pg=await ctx.new_page(); await pg.clock.set_fixed_time(when)
    await pg.goto(B+'#/cardio'); await pg.wait_for_timeout(1500)
    t=await pg.inner_text('#app'); await ctx.close()
    m=re.search(r'This week\s*(\d+)', t); return int(m.group(1)) if m else None

async def main():
    await asyncio.sleep(0.6)
    async with async_playwright() as p:
        br=await p.chromium.launch()
        for when, tz, label in [('2026-12-21T00:30:00Z', 'America/Denver', 'Sunday evening in Denver (already Monday in UTC)'),
                                ('2026-12-21T04:30:00Z', 'America/Los_Angeles', 'Sunday evening in Los Angeles'),
                                ('2026-12-16T18:00:00Z', 'America/Denver', 'an ordinary Wednesday'),
                                ('2026-12-20T23:30:00Z', 'Pacific/Auckland', 'Monday morning in Auckland')]:
            m=await week_minutes(br, when, tz)
            ok(f"today's fixture cardio counts in this week: {label}", m==35, m)
        await br.close()
    srv.kill()
    for r in R: print(*r)
    bad=[r for r in R if r[0]!='PASS']
    print('MOCK DATE TESTS:', 'ALL PASSED' if not bad else f'{len(bad)} FAILED', f'({len(R)} checks)')
    sys.exit(1 if bad else 0)
asyncio.run(main())
