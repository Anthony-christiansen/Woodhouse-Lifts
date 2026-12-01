# v1.21.14 (QA audit v1.21.13):
#   F01 (P1) a failed exercise_feedback read must not make every exercise count as rated. One retry; if that fails too,
#       a visible notice with Try again, and the exercise questions keep coming (answers are upserts: no duplicates).
#       A missing table (an older database) still turns exercise ratings off, quietly, as before.
#   F02 (P2) the rating opens right after a mid-save ✓, but if that set is then refused, the screen says so: the row is
#       not left looking done and saved, and the summary counts it as a sync problem.
import os, json, asyncio, subprocess, sys
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8838'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
async def page(br, init=''):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("window.__FB = []; try { localStorage.setItem('wl_warmup_seen','1') } catch {}; " + init)
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1500)
    return ctx, pg, errs
async def finish(pg, we, delay_first=0):
    rows=await pg.locator(f'.card[data-we="{we}"] .set:not(.done)').count()
    for i in range(rows):
        row=pg.locator(f'.card[data-we="{we}"] .set:not(.done)').first
        await row.locator('[data-f="weight"]').fill('40'); await row.locator('[data-f="reps"]').fill('9'); await row.locator('.check').click()
        await pg.wait_for_timeout(400 + delay_first)
async def sheet(pg):
    return (await pg.inner_text('#sheet')) if await pg.locator('#sheet:not([hidden])').count() else ''
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        # ---- F01a: the read fails every time
        ctx, pg, errs = await page(br, "window.__fbReads = 0; window.__READ_ERR = t => t === 'exercise_feedback' ? (window.__fbReads++, { message: 'upstream timed out', code: '57014' }) : null")
        note=(await pg.inner_text('#exFbProblem')) if await pg.locator('#exFbProblem').count() else ''
        ok('F01: a failed read shows a notice', 'exercise ratings' in note.lower() and 'try again' in note.lower(), note)
        await finish(pg, 'w2'); s=await sheet(pg)
        ok('F01: finishing an exercise still asks the exercise questions (workload, joint pain)', 'Workload' in s and 'Joint pain' in s, s[:200])
        await pg.evaluate("window.__READ_ERR = null")
        if await pg.locator('#sheet:not([hidden]) #later').count(): await pg.locator('#sheet #later').click()
        await pg.wait_for_timeout(400)
        had=await pg.locator('#exFbProblem button').count()
        if had: await pg.locator('#exFbProblem button').click(); await pg.wait_for_timeout(1500)
        ok('F01: Try again reloads the ratings and the notice goes away', had and await pg.locator('#exFbProblem').count() == 0)
        ok('F01: no page errors', not errs, errs[:2]); await ctx.close()
        # ---- F01b: the first read fails, the retry works → no notice, existing rating shown
        ctx, pg, errs = await page(br, "window.__fbReads = 0; window.__FIX = { exercise_feedback: [{ workout_exercise_id: 'w1', workload: 1, joint_pain: 0 }] }; window.__READ_ERR = t => t === 'exercise_feedback' && window.__fbReads++ === 1 ? { message: 'TypeError: Failed to fetch' } : null")   # read 0 = last week's ratings, read 1 = this workout's (fails), read 2 = the retry)
        ok('F01: one failed read, retry works → no notice', await pg.evaluate('window.__fbReads') == 3 and await pg.locator('#exFbProblem').count() == 0)
        line=(await pg.inner_text('[data-exrate="w1"]')) if await pg.locator('[data-exrate="w1"]').count() else ''
        ok('F01: …and the existing rating is shown', 'pretty good' in line.lower(), line)
        ok('F01: no page errors (b)', not errs, errs[:2]); await ctx.close()
        # ---- F01c: the table doesn't exist (older database) → exercise ratings off, no notice (unchanged)
        ctx, pg, errs = await page(br, "window.__READ_ERR = t => t === 'exercise_feedback' ? { code: '42P01', message: 'relation \"public.exercise_feedback\" does not exist' } : null")
        ok('F01: missing table → no notice (ratings off, as before)', await pg.locator('#exFbProblem').count() == 0)
        await finish(pg, 'w2'); s=await sheet(pg)
        ok('F01: missing table → no exercise questions', 'Joint pain' not in s or 'This exercise' not in s, s[:200])
        ok('F01: no page errors (c)', not errs, errs[:2]); await ctx.close()

        # ---- F02: the last set's ✓ lands mid-save, the rating opens, then that set is refused
        ctx, pg, errs = await page(br)
        rows=await pg.locator('.card[data-we="w2"] .set').count()
        for i in range(rows - 1):
            r=pg.locator('.card[data-we="w2"] .set').nth(i)
            await r.locator('[data-f="weight"]').fill('40'); await r.locator('[data-f="reps"]').fill('9'); await r.locator('.check').click(); await pg.wait_for_timeout(400)
        await pg.evaluate("window.__REFUSE = (t, p) => t === 'sets' && p.reps === 99; window.__REFUSE_MS = 1200")
        last=pg.locator('.card[data-we="w2"] .set').nth(rows - 1)
        await last.locator('[data-f="weight"]').fill('40'); await last.locator('[data-f="reps"]').fill('99'); await last.locator('.check').click()
        await pg.wait_for_timeout(300)
        ok('F02: the rating opens right away', 'Workload' in await sheet(pg))
        await pg.wait_for_timeout(3000)
        st=await last.evaluate("r => [r.classList.contains('done'), r.classList.contains('failed')]")
        ok('F02: after the refusal the last set shows as not saved (failed), not as done and saved', st[1] is True, st)
        warn=(await pg.inner_text('[data-exrate="w2"], .card[data-we="w2"] .ex-unsaved')) if await pg.locator('.card[data-we="w2"] .ex-unsaved').count() else ''
        ok('F02: the exercise says a set didn’t save', 'didn’t save' in warn or "didn't save" in warn, warn)
        q=json.loads(await pg.evaluate("localStorage.getItem('wl_pending_sets_v1:u1')") or '{}')
        failed=await pg.evaluate("Object.keys(localStorage).filter(k => k.includes('failed')).map(k => localStorage.getItem(k)).join('')")
        ok('F02: the refused set is in Sync problems', '"reps":99' in failed, failed[:160])
        # recovery: correct the refused set → it saves, the line goes away
        await pg.locator('#sheet #later').click() if await pg.locator('#sheet:not([hidden]) #later').count() else None
        await pg.wait_for_timeout(300)
        await last.locator('[data-f="reps"]').fill('9'); await last.locator('[data-f="reps"]').dispatch_event('change'); await pg.wait_for_timeout(800)
        st=await last.evaluate("r => [r.classList.contains('done'), r.classList.contains('failed')]")
        ok('F02 recovery: correcting the set saves it (done, not failed)', st == [True, False], st)
        ok('F02 recovery: …and the "didn’t save" line goes away', await pg.locator('.card[data-we="w2"] .ex-unsaved').count() == 0)
        ok('F02: no page errors', not errs, errs[:2]); await ctx.close()

        # ---- F02 offline: last ✓ mid-save with no signal → rating opens, set queued (not "didn't save"), syncs later
        ctx, pg, errs = await page(br)
        rows=await pg.locator('.card[data-we="w2"] .set').count()
        for i in range(rows - 1):
            r=pg.locator('.card[data-we="w2"] .set').nth(i)
            await r.locator('[data-f="weight"]').fill('40'); await r.locator('[data-f="reps"]').fill('9'); await r.locator('.check').click(); await pg.wait_for_timeout(400)
        await pg.evaluate("window.__DELAY = t => t === 'sets' ? 1200 : 0")
        last=pg.locator('.card[data-we="w2"] .set').nth(rows - 1)
        await last.locator('[data-f="weight"]').fill('40'); await last.locator('[data-f="weight"]').dispatch_event('change'); await pg.wait_for_timeout(100)
        await pg.evaluate("window.__OFFLINE = true")
        await last.locator('[data-f="reps"]').fill('9'); await last.locator('.check').click(); await pg.wait_for_timeout(300)
        ok('F02 offline: the rating opens right away', 'Workload' in await sheet(pg))
        await pg.wait_for_timeout(3000)
        ok('F02 offline: no "didn’t save" line (it is waiting, not refused)', await pg.locator('.card[data-we="w2"] .ex-unsaved').count() == 0)
        q=json.loads(await pg.evaluate("localStorage.getItem('wl_pending_sets_v1:u1')") or '{}')
        ok('F02 offline: the set is waiting on the phone, done', bool((q.get(f'w2:{rows}') or {}).get('completed_at')), q.get(f'w2:{rows}'))
        await pg.evaluate("window.__OFFLINE = false; window.__DELAY = null; window.__writes = []; window.dispatchEvent(new Event('online'))"); await pg.wait_for_timeout(2500)
        sent=[w[1] for w in await pg.evaluate("(window.__writes||[]).filter(w => w[0]==='sets')")]
        ok('F02 offline: it syncs as done once back online', any(x.get('set_index') == rows and x.get('completed_at') for x in sent), sent)
        ok('F02 offline: no page errors', not errs, errs[:2]); await ctx.close()
        await br.close()
    srv.terminate()
    for r in R: print(*r)
    fails=[r for r in R if r[0]=='FAIL']
    print(f'FBREL224 {"PASSED" if not fails else "FAILED"} ({len(R)-len(fails)}/{len(R)})'); sys.exit(1 if fails else 0)
asyncio.run(main())
