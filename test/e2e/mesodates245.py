# v1.22.5 (audit 2026-12-15 WL-09, a user's request): mesos with the same name are told apart by their dates.
#  - Mesocycles list: each row shows a date line — "Started <first workout> · Last trained <last>" or "Created … · Not started"
#  - two mesos with the SAME name (and the same created_at, like imports) read differently and sort newest-trained first
#  - status groups unchanged (Current / Paused / Past); a planned meso says "Not started"; no projected end dates
#  - the screen reader hears name, status and dates; no sideways scrolling on a 320 px phone
#  - the meso page, All-time totals and the builder's "Carry on from last meso" show the same date line
import os, asyncio, subprocess, sys, json, re
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8857'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
EXTRA=[
  {'id':'m2','name':'Whole Body Meso A','weeks':5,'days_per_week':4,'status':'completed','focus':'whole','priorities':{},'created_at':'2026-08-01T00:00:00Z'},
  {'id':'m3','name':'Whole Body Meso A','weeks':5,'days_per_week':4,'status':'completed','focus':'whole','priorities':{},'created_at':'2026-08-01T00:00:00Z'},
  {'id':'m4','name':'Next block','weeks':4,'days_per_week':4,'status':'planned','focus':'whole','priorities':{},'created_at':'2026-12-14T17:00:00Z','started_on':'2026-12-21'},
]
RANGE=[{'id':'r1','mesocycle_id':'m1','completed_at':'2026-12-03T19:55:00Z'},{'id':'r2','mesocycle_id':'m1','completed_at':'2026-12-13T03:30:00Z'},
       {'id':'r3','mesocycle_id':'m2','completed_at':'2026-08-04T18:00:00Z'},{'id':'r4','mesocycle_id':'m2','completed_at':'2026-09-02T18:00:00Z'},
       {'id':'r5','mesocycle_id':'m3','completed_at':'2026-09-15T18:00:00Z'},{'id':'r6','mesocycle_id':'m3','completed_at':'2026-10-20T18:00:00Z'}]
INIT=("try { localStorage.setItem('wl_warmup_seen','1'); localStorage.setItem('wl_whatsnew_seen:u1','9.9.9') } catch {};"
      f"window.__MESO_EXTRA = {json.dumps(EXTRA)}; window.__RANGE_DAYS = {json.dumps(RANGE)};")
async def page(br, w=390):
    ctx=await br.new_context(viewport={'width':w,'height':800},is_mobile=True, timezone_id='America/Denver')
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script(INIT); pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); return ctx, pg, errs
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        ctx,pg,errs=await page(br); await pg.goto(B+'#/mesos'); await pg.wait_for_timeout(1400)
        rows=await pg.evaluate("[...document.querySelectorAll('[data-meso]')].map(b => ({ id: b.dataset.meso, name: b.querySelector('b').textContent, dates: b.querySelector('.meso-dates')?.textContent, label: b.getAttribute('aria-label'), text: b.innerText }))")
        d={r['id']:r for r in rows}
        ok('every meso row has a date line', rows and all(r['dates'] for r in rows), rows)
        ok('current meso: first and last actual workouts (evening Dec 12 in Denver stays Dec 12)', d.get('m1',{}).get('dates')=='Started Dec 3, 2026 · Last trained Dec 12', d.get('m1'))
        ok('same name, same created_at — different date lines', d['m2']['name']==d['m3']['name'] and d['m2']['dates']!=d['m3']['dates'], (d['m2'], d['m3']))
        ok('…newest-trained first in Past', [r['id'] for r in rows].index('m3') < [r['id'] for r in rows].index('m2'), [r['id'] for r in rows])
        ok('planned meso: "Created … · Not started · Planned start …"', d['m4']['dates']=='Created Dec 14, 2026 · Not started · Planned start Dec 21, 2026', d['m4'])
        ok('no projected end dates anywhere', not any(re.search(r'\bend', r['dates'] or '', re.I) for r in rows))
        hs=[h.lower() for h in await pg.locator('h2').all_inner_texts()]
        ok('status groups kept: Current, Past', 'current' in hs and 'past' in hs, hs)
        ok('screen reader hears name, status and dates (from the visible text, no aria-label override)', all(r['label'] is None and r['name'] in r['text'] and r['dates'] in r['text'] for r in rows), rows[0])
        ok('no page errors (list)', not errs, errs[:2])
        # meso page
        await pg.locator('[data-meso="m1"]').click(); await pg.wait_for_timeout(1200)
        ok('meso page shows its date line', await pg.locator('.meso-dates').count()>=1)
        await ctx.close()
        # 320 px phone
        ctx,pg,errs=await page(br, 320); await pg.goto(B+'#/mesos'); await pg.wait_for_timeout(1400)
        ow=await pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        ok('320 px phone: no sideways scrolling', ow<=0, ow)
        await ctx.close()
        # All-time totals
        ctx,pg,errs=await page(br); await pg.goto(B+'#/stats/totals'); await pg.wait_for_timeout(1500)
        ok('All-time totals: rows carry a date line', await pg.locator('.meso-dates').count()>=1 or 'Started' in await pg.inner_text('body'))
        await ctx.close()
        # builder: which meso "Carry on" means
        ctx,pg,errs=await page(br); await pg.goto(B+'#/new'); await pg.wait_for_timeout(1500)
        t=await pg.inner_text('body')
        ok('builder: "Last meso: <name> · <dates>" under Carry on', 'Last meso:' in t and ('Started' in t or 'Created' in t), t[t.find('Last meso'):t.find('Last meso')+120])
        ok('no page errors (builder)', not errs, errs[:2]); await ctx.close()
        await br.close()
    srv.terminate()
    for x in R: print(*x)
    f=[x for x in R if x[0]=='FAIL']
    print(f'MESODATES245 {"PASSED" if not f else "FAILED"} ({len(R)-len(f)}/{len(R)})'); sys.exit(1 if f else 0)
asyncio.run(main())
