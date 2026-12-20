# v1.21.16 — owner report 2026-12-02: Sync problems showed a cardio set refused by sets_duration_min_check (the server
# only takes 0 < minutes ≤ 600), though the same set was saved fine moments later.
#   1) 0 minutes (or more than 600) is caught on the phone with a clear message — nothing is sent, nothing is refused.
#   2) a refusal is resolved by a later successful save of the same set: it leaves Sync problems by itself;
#      a refusal of a different set stays.
import os, json, asyncio, subprocess, sys
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8841'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
FK="wl_pending_sets_v1:failed:u1"
async def page(br):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    # the server's check constraints, as in production
    await ctx.add_init_script("window.__FB = []; try { localStorage.setItem('wl_warmup_seen','1') } catch {}; window.__REFUSE = (t, p) => t === 'sets' && ((p.duration_min != null && !(p.duration_min > 0 && p.duration_min <= 600)) || (p.reps != null && p.reps > 100))")
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1300)
    return ctx, pg, errs
failed=lambda pg: pg.evaluate(f"JSON.parse(localStorage.getItem('{FK}') || '[]')")
toast=lambda pg: pg.evaluate("[...document.querySelectorAll('.toast, #toast')].map(t => t.textContent).join(' ')")
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        # 1) cardio: 0 minutes
        ctx, pg, errs = await page(br)
        row=pg.locator('.card[data-we="w5"] .set').first
        await row.locator('.set-more summary').click()   # v1.28.0 (CAR-03): RPE is optional, under the bout
        await row.locator('[data-f="rpe"]').fill('6'); await row.locator('[data-f="duration"]').fill('0'); await row.locator('[data-f="duration"]').dispatch_event('change'); await pg.wait_for_timeout(300)
        t=await toast(pg)
        ok('0 minutes: a clear message', 'Minutes must be more than 0' in t, t)
        await row.locator('.check').click(); await pg.wait_for_timeout(600)
        sent=[w[1] for w in await pg.evaluate("(window.__writes||[]).filter(w => w[0]==='sets')")]
        ok('0 minutes: nothing with 0 minutes is sent', not any(x.get('duration_min') == 0 for x in sent), sent)
        ok('0 minutes: the row is not ticked', not await row.evaluate("r => r.classList.contains('done')"))
        ok('0 minutes: nothing in Sync problems', await failed(pg) == [], await failed(pg))
        await row.locator('[data-f="duration"]').fill('700'); await row.locator('[data-f="duration"]').dispatch_event('change'); await pg.wait_for_timeout(300)
        ok('700 minutes: caught too, nothing in Sync problems', await failed(pg) == [] and not any(w[1].get('duration_min') == 700 for w in await pg.evaluate("(window.__writes||[]).filter(w => w[0]==='sets')")))
        await row.locator('[data-f="duration"]').fill('2'); await row.locator('.check').click(); await pg.wait_for_timeout(700)
        sent=[w[1] for w in await pg.evaluate("(window.__writes||[]).filter(w => w[0]==='sets')")]
        ok('then 2 minutes saves, done', any(x.get('duration_min') == 2 and x.get('completed_at') for x in sent) and await row.evaluate("r => r.classList.contains('done')"), sent[-1:])
        ok('no page errors (cardio)', not errs, errs[:2]); await ctx.close()

        # 2) a refusal resolved by a later save of the same set; another set's refusal stays
        ctx, pg, errs = await page(br)
        a=pg.locator('.card[data-we="w2"] .set').nth(0); b=pg.locator('.card[data-we="w3"] .set').nth(0)
        for r in (a, b):
            await r.locator('[data-f="weight"]').fill('40'); await r.locator('[data-f="reps"]').fill('150'); await r.locator('[data-f="reps"]').dispatch_event('change'); await pg.wait_for_timeout(500)
        f=await failed(pg)
        ok('two refused sets are listed', len(f) == 2, [(x['workout_exercise_id'], x['reps']) for x in f])
        await a.locator('[data-f="reps"]').fill('9'); await a.locator('[data-f="reps"]').dispatch_event('change'); await pg.wait_for_timeout(600)
        f=await failed(pg)
        ok('correcting one: its refusal leaves Sync problems by itself', [x['workout_exercise_id'] for x in f] == ['w3'], f)
        ok('…the other set’s refusal stays', len(f) == 1 and f[0]['reps'] == 150, f)
        await pg.goto(B+'#/settings'); await pg.wait_for_timeout(900)
        t=await pg.inner_text('main')
        ok('Settings lists the one that is still a problem', '1 change was refused' in t, t[:200])
        ok('no page errors (resolve)', not errs, errs[:2]); await ctx.close()
        await br.close()
    srv.terminate()
    for r in R: print(*r)
    fails=[r for r in R if r[0]=='FAIL']
    print(f'CARDIO227 {"PASSED" if not fails else "FAILED"} ({len(R)-len(fails)}/{len(R)})'); sys.exit(1 if fails else 0)
asyncio.run(main())
