# Audit 2026-12-20 CAR-01/02: the Cardio page's "Save cardio" is duplicate-safe and durable offline. Synthetic data only.
#  - CAR-01: a double tap (slow server) used to insert two sessions. Now the button is disabled while saving and the
#    save is an upsert by a client-made id, so a replay can never add a second row.
#  - CAR-02: offline used to show "TypeError: Failed to fetch", throw, and queue nothing. Now it is kept on the phone
#    ("waiting to sync" in the list and in this week's minutes), survives a reload, and syncs once with the same id.
#  - a refused save (server check) says so, keeps what you typed and re-enables the button; out-of-range values are
#    caught before sending. A session still waiting to sync has no delete button; a failed delete says so (no throw).
import os, asyncio, subprocess, sys, json
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8865'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
CALLS="(window.__rows||[]).filter(x=>x[0]==='cardio_sessions' && x[1]!=='delete').map(x=>Array.isArray(x[2])?x[2][0]:x[2])"
LANDED="(window.__writes||[]).filter(x=>x[0]==='cardio_sessions').map(x=>x[1])"
# offline until localStorage says otherwise (survives a reload)
OFF="window.__FAIL_NET = localStorage.getItem('t_online') !== '1';"
async def page(br, init='', w=390):
    ctx=await br.new_context(viewport={'width':w,'height':844},is_mobile=True,has_touch=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("localStorage.setItem('wl_warmup_seen','1');"+init)
    pg=await ctx.new_page(); pg.set_default_timeout(4000); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(B+'#/cardio'); await pg.wait_for_timeout(1500); return ctx, pg, errs
async def toast(pg): return await pg.evaluate("(document.querySelector('.toast')||{}).innerText||''")
async def week_min(pg): return await pg.evaluate("[...document.querySelectorAll('.card')].find(c=>/This week/.test(c.innerText))?.querySelector('.big')?.innerText||''")
async def s1(br):   # CAR-01: double tap with a slow server
    ctx,pg,errs=await page(br, "window.__DELAY=(t)=>t==='cardio_sessions'?900:0;")
    await pg.fill('input[name=minutes]','30')
    await pg.evaluate("()=>{const b=document.querySelector('#f button.primary'); b.click(); b.click(); b.click();}")
    dis=await pg.evaluate("document.querySelector('#f button.primary')?.disabled")
    ok('double tap: the button is disabled while saving', dis is True, dis)
    await pg.wait_for_timeout(2200)
    c=await pg.evaluate(CALLS)
    ok('…exactly one save request', len(c)==1, c)
    ok('…carrying its own id (replay-safe upsert)', len(c)==1 and len(str(c[0].get('id','')))>=32, c)
    ok('…"Cardio saved"', 'saved' in (await toast(pg)).lower(), await toast(pg))
    ok('no page errors (double tap)', not errs, errs[:2]); await ctx.close()
async def s2(br):   # CAR-02: offline save → kept on the phone, shown, survives reload, syncs once
    ctx,pg,errs=await page(br, OFF)
    before=await week_min(pg)
    await pg.fill('input[name=minutes]','30'); await pg.click('#f button.primary'); await pg.wait_for_timeout(1500)
    t=await toast(pg)
    ok('offline: says it is saved on this phone (no raw error)', 'phone' in t.lower() and 'TypeError' not in t, t)
    ok('…no uncaught error', not errs, errs[:2])
    ok('…listed as waiting to sync', 'waiting to sync' in (await pg.locator('#app').inner_text()).lower())
    ok('…and counted in this week’s minutes', before!=await week_min(pg), (before, await week_min(pg)))
    first=await pg.evaluate(CALLS)
    await pg.reload(); await pg.wait_for_timeout(1500)
    ok('reload (still offline): still listed as waiting to sync', 'waiting to sync' in (await pg.locator('#app').inner_text()).lower())
    await pg.evaluate("localStorage.setItem('t_online','1'); window.__FAIL_NET=false; window.dispatchEvent(new Event('online'))"); await pg.wait_for_timeout(1500)
    landed=await pg.evaluate(LANDED)
    ok('back online: it syncs once', len(landed)==1, landed)
    ok('…with the id it was given offline (a replay can’t duplicate)', landed and first and landed[0].get('id')==first[0].get('id'), (first, landed))
    await pg.evaluate("window.dispatchEvent(new Event('online'))"); await pg.wait_for_timeout(1200)
    ok('…another sync sends nothing more', len(await pg.evaluate(LANDED))==1, await pg.evaluate(LANDED))
    ok('no page errors (offline)', not errs, errs[:2]); await ctx.close()
async def s3(br):   # refused by the server (permanent)
    ctx,pg,errs=await page(br, "window.__REFUSE=(t)=>t==='cardio_sessions';")
    await pg.fill('input[name=minutes]','30'); await pg.click('#f button.primary'); await pg.wait_for_timeout(1500)
    t=await toast(pg)
    ok('refused: says it couldn’t be saved', 'couldn' in t.lower(), t)
    ok('…keeps what you typed and re-enables Save', await pg.input_value('input[name=minutes]')=='30' and not await pg.evaluate("document.querySelector('#f button.primary').disabled"))
    ok('…not listed as waiting to sync', 'waiting to sync' not in (await pg.locator('#app').inner_text()).lower())
    ok('no page errors (refused)', not errs, errs[:2]); await ctx.close()
async def s4(br):   # out-of-range values are caught first
    ctx,pg,errs=await page(br)
    await pg.fill('input[name=minutes]','700'); await pg.click('#f button.primary'); await pg.wait_for_timeout(800)
    ok('700 minutes: caught before sending', await pg.evaluate(CALLS)==[] and 'minutes' in (await toast(pg)).lower(), await toast(pg))
    await pg.fill('input[name=minutes]','30'); await pg.fill('input[name=hr]','300'); await pg.click('#f button.primary'); await pg.wait_for_timeout(800)
    ok('heart rate 300: caught before sending', await pg.evaluate(CALLS)==[] and 'heart' in (await toast(pg)).lower(), await toast(pg))
    ok('no page errors (validation)', not errs, errs[:2]); await ctx.close()
async def s5(br):   # delete: pending rows can't be deleted; a failed delete says so
    ctx,pg,errs=await page(br, OFF)
    await pg.fill('input[name=minutes]','30'); await pg.click('#f button.primary'); await pg.wait_for_timeout(1500)
    pend=pg.locator('tr', has_text='waiting to sync')
    ok('a session waiting to sync has no delete button', await pend.count()==1 and await pend.locator('[data-del]').count()==0)
    pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    await pg.evaluate('window.__OFFLINE=true')
    await pg.locator('[data-del]').first.click(); await pg.wait_for_timeout(1200)
    t=await toast(pg)
    ok('deleting with no signal: says so, no uncaught error', 'signal' in t.lower() and not errs, (t, errs[:2]))
    await ctx.close()
async def s6(br):   # small phone
    ctx,pg,errs=await page(br, OFF, w=320)
    await pg.fill('input[name=minutes]','30'); await pg.click('#f button.primary'); await pg.wait_for_timeout(1200)
    ov=await pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    ok('320 px: no horizontal overflow (with a pending row)', ov<=0, ov)
    ok('no page errors (320 px)', not errs, errs[:2]); await ctx.close()
async def s7(br):   # two phones, one offline: each session lands once, with its own id
    (c1,p1,e1),(c2,p2,e2)=await page(br, OFF), await page(br)
    for pg in (p1,p2): await pg.fill('input[name=minutes]','30'); await pg.click('#f button.primary'); await pg.wait_for_timeout(1200)
    await p1.evaluate("localStorage.setItem('t_online','1'); window.__FAIL_NET=false; window.dispatchEvent(new Event('online'))"); await p1.wait_for_timeout(1500)
    a1, a2 = await p1.evaluate(LANDED), await p2.evaluate(LANDED)
    ok('two phones: each session lands exactly once', len(a1)==1 and len(a2)==1, (a1, a2))
    ok('…as two different sessions (different ids)', a1 and a2 and a1[0]['id']!=a2[0]['id'], (a1, a2))
    ok('no page errors (two phones)', not e1 and not e2, (e1[:1], e2[:1])); await c1.close(); await c2.close()
async def guard(name, coro):
    try: await coro
    except Exception as e: ok(f'{name}: scenario ran to the end', False, str(e).splitlines()[0])
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        for name, fn in [('double tap', s1), ('offline', s2), ('refused', s3), ('validation', s4), ('delete', s5), ('320 px', s6), ('two phones', s7)]:
            await guard(name, fn(br))
        await br.close()
    srv.terminate()
asyncio.run(main())
fails=[r for r in R if r[0]=='FAIL']
for r in R: print(r[0], r[1], '' if r[0]=='PASS' else str(r[2])[:300])
print(f"CARDIO SAVE TESTS: {len(R)-len(fails)}/{len(R)} passed"); sys.exit(1 if fails else 0)
