# O3 (owner's acceptance requirement 2026-12-20): a beginner signs up, answers the setup questions and starts a usable
# plan without the exercise editor. Synthetic data.
#  - after setup, the suggested plan is shown in plain words (every day, every exercise and its sets), nothing created yet;
#  - "Start this plan" creates it with the builder's own create (one create_mesocycle) and opens it;
#  - the plan started is exactly the one the builder would create from the same answers (Customize → Create);
#  - Customize opens the editor with that plan; the editor is never required;
#  - no signal on Start: "nothing was saved", the button works again, the retry uses the same key (no duplicate);
#  - focus on the plan's heading, 44 px targets, no sideways scroll at 320 px, no page errors.
import os, asyncio, subprocess, sys, json, re
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8893'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
NEW="window.__MESOS = []; window.__META = { display_name: 'Alex' };"
small=lambda pg: pg.evaluate("[...document.querySelectorAll('#app button')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 44).map(b => b.innerText.slice(0, 30) + ' ' + b.getBoundingClientRect().height)")

async def page(br, w=390):
    ctx=await br.new_context(viewport={'width':w,'height':844},is_mobile=True,has_touch=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("localStorage.setItem('wl_warmup_seen','1');"+NEW)
    pg=await ctx.new_page(); pg.set_default_timeout(4000); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(B+'#/'); await pg.wait_for_timeout(1400); return ctx, pg, errs

async def setup(pg, goal='hypertrophy', exp='new'):
    # a beginner: Build my first plan, then the five questions with their defaults (no exercise editor anywhere)
    await pg.click('#welcome [data-go]'); await pg.wait_for_timeout(600)
    await pg.click(f'[data-goal={goal}]'); await pg.click('#next'); await pg.wait_for_timeout(400)
    await pg.click(f'[data-exp={exp}]'); await pg.click('#next'); await pg.wait_for_timeout(400)
    for _ in range(2): await pg.click('#next'); await pg.wait_for_timeout(400)
    await pg.evaluate('window.__rpcs=[]; window.__creates=[]')
    await pg.click('#next'); await pg.wait_for_timeout(1800)

def days_of(c): return [(d['week'], d['day_index'], d['label'], [(e['exercise_id'], e['target_sets'], e['target_rir']) for e in d['exercises']]) for d in c['p']['days']]

async def main():
    await asyncio.sleep(0.6)
    async with async_playwright() as p:
        br=await p.chromium.launch()
        # 1. the beginner's path: setup → the plan in plain words → Start this plan
        ctx,pg,errs=await page(br)
        await setup(pg)
        txt=await pg.inner_text('#app')
        ok('after setup: the suggested plan, not the editor', pg.url.endswith('#/new') and await pg.locator('#create').count()==1 and await pg.locator('#fillAll').count()==0 and await pg.locator('select').count()==0, txt[:200])
        ok('nothing is created before Start', await pg.evaluate('window.__creates.length')==0)
        ok('says the goal in the setup’s words, weeks, days and minutes', all(s in txt for s in ['Build muscle', 'weeks', '3 days a week', 'about 45 min']), txt[:300])
        ok('no "Hypertrophy" or RIR jargon', not re.search(r'\b(Hypertrophy|RIR|deload)\b', txt), txt)
        cards=await pg.evaluate("[...document.querySelectorAll('#app .card ul')].slice(1).map(u => [...u.querySelectorAll('li')].map(l => l.innerText))")
        ok('every day lists its exercises with sets', len(cards)==3 and all(len(c)>=3 and all(re.search(r' · \d+ sets?$', x) for x in c) for c in cards), cards)
        ok('singular "1 set"', not re.search(r'\b1 sets\b', txt))
        ok('focus is on the plan’s heading', await pg.evaluate("document.activeElement?.id")=='q')
        ok('every button ≥ 44 px', not await small(pg), await small(pg))
        ok('Customize is offered, not required', await pg.is_visible('#customize') and await pg.is_enabled('#create'))
        await pg.click('#create'); await pg.wait_for_timeout(1500)
        cr=await pg.evaluate('window.__creates')
        ok('Start: one create, then the new plan opens', len(cr)==1 and pg.url.endswith('#/meso/m1'), (len(cr), pg.url))
        c=cr[0]['p'] if cr else {}
        ok('Start: a full plan (every week, every day, every exercise picked)', c and len(c['days'])==c['weeks']*c['days_per_week'] and all(e['exercise_id'] for d in c['days'] for e in d['exercises']), c and (c['weeks'], c['days_per_week']))
        ok('Start: week 1 easiest (RIR highest), sets never 0', c and all(e['target_sets']>=1 for d in c['days'] for e in d['exercises']) and max(e['target_rir'] for d in c['days'] if d['week']==1 for e in d['exercises'])>=min(e['target_rir'] for d in c['days'] if d['week']==c['weeks']-1 for e in d['exercises']))
        ok('no page errors', not errs, errs)
        quick=c
        await ctx.close()

        # 2. the same answers through Customize → the editor's own Create: the identical plan
        ctx,pg,errs=await page(br)
        await setup(pg)
        await pg.click('#customize'); await pg.wait_for_timeout(700)
        ok('Customize opens the editor (step 2) with this plan', 'Step 2 of 2' in await pg.inner_text('#app') and await pg.locator('#fillAll').count()==1)
        await pg.click('#create'); await pg.wait_for_timeout(1500)
        cr=await pg.evaluate('window.__creates')
        ed=cr[0]['p'] if cr else {}
        same=lambda k: quick.get(k)==ed.get(k)
        ok('the started plan is exactly what the builder creates', bool(ed) and days_of({'p':quick})==days_of({'p':ed}) and all(same(k) for k in ['name','weeks','days_per_week','focus','goal','priorities']),
           [k for k in ['name','weeks','days_per_week','focus','goal','priorities'] if not same(k)])
        ok('no page errors (Customize)', not errs, errs)
        await ctx.close()

        # 3. no signal on Start
        ctx,pg,errs=await page(br)
        await setup(pg, goal='strength', exp='some')
        await pg.evaluate("window.__RPC_ERR = { create_mesocycle: { message: 'TypeError: Failed to fetch' } }")
        await pg.click('#create'); await pg.wait_for_timeout(900)
        body=await pg.inner_text('body')
        ok('no signal: says nothing was saved and to tap Start again', 'nothing was saved' in body and 'Tap Start this plan again' in body, body[-300:])
        ok('no signal: still on the plan, button usable', pg.url.endswith('#/new') and await pg.is_enabled('#create') and (await pg.inner_text('#create')).strip()=='Start this plan')
        await pg.evaluate("window.__RPC_ERR = null"); await pg.click('#create'); await pg.wait_for_timeout(1500)
        cr=await pg.evaluate('window.__creates')
        ok('retry: created once more with the same key (the server returns the same plan, no duplicate)', len(cr)==2 and cr[0]['p']['client_key']==cr[1]['p']['client_key'] and pg.url.endswith('#/meso/m1'))
        ok('no page errors (no signal)', not errs, errs)
        await ctx.close()

        # 4. 320 px
        ctx,pg,errs=await page(br, w=320)
        await setup(pg)
        ok('320 px: no sideways scroll', await pg.evaluate('document.documentElement.scrollWidth')<=320, await pg.evaluate('document.documentElement.scrollWidth'))
        await ctx.close()
        await br.close()
    srv.kill()
    for r in R: print(*r)
    bad=[r for r in R if r[0]!='PASS']
    print('START TESTS:', 'ALL PASSED' if not bad else f'{len(bad)} FAILED', f'({len(R)} checks)')
    sys.exit(1 if bad else 0)
asyncio.run(main())
