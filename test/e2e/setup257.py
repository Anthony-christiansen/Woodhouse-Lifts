# 1.28.0 (readiness plan O2, ONB-01/02): five-question setup, then the suggested plan (O3, 1.29.0) and, through Customize, the
# builder with the answers filled in. Synthetic data.
#  - a new account's "Build my first plan" opens the setup; Skip goes straight to today's builder;
#  - the answers write the existing settings only (profile equipment, sore spots, account experience / session length /
#    detail) and nothing else; the builder opens with goal, days, time, experience and starting effort filled in;
#  - no signal at the end: "Not saved", nothing changes, the answers stay;
#  - a second phone gets experience and session length from the account; a phone keeps its own values;
#  - the builder's own taps also save to the account;
#  - labelled radio groups, 44 px targets, no sideways scroll at 320 px, no page errors.
import os, asyncio, subprocess, sys, json, re
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8869'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
NEW="window.__MESOS = []; window.__META = { display_name: 'Alex' };"

async def page(br, init='', hash='#/', w=390):
    ctx=await br.new_context(viewport={'width':w,'height':844},is_mobile=True,has_touch=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("localStorage.setItem('wl_warmup_seen','1');"+init)
    pg=await ctx.new_page(); pg.set_default_timeout(4000); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(B+hash); await pg.wait_for_timeout(1400); return ctx, pg, errs
async def nxt(pg): await pg.click('#next'); await pg.wait_for_timeout(500)
checked=lambda pg, sel: pg.evaluate(f"[...document.querySelectorAll('{sel}')].filter(b => b.getAttribute('aria-checked') === 'true').map(b => Object.values(b.dataset)[0])")
small=lambda pg: pg.evaluate("[...document.querySelectorAll('#app button, #app label.chip')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 44).map(b => b.innerText.slice(0, 30) + ' ' + b.getBoundingClientRect().height)")
wide=lambda pg: pg.evaluate('document.documentElement.scrollWidth')

async def main():
    await asyncio.sleep(0.6)
    async with async_playwright() as p:
        br=await p.chromium.launch()
        # 1. the whole setup, as a new lifter
        ctx,pg,errs=await page(br, NEW)
        await pg.click('#welcome [data-go]'); await pg.wait_for_timeout(700)
        ok('welcome: "Build my first plan" opens the setup', pg.url.endswith('#/setup'), pg.url)
        ok('step 1: says Step 1 of 5 and asks the goal', 'step 1 of 5' in (await pg.inner_text('#app')).lower() and 'main goal' in (await pg.inner_text('#q')).lower())
        ok('step 1: four plain goals, Build muscle preselected', await pg.locator('[data-goal]').count()==4 and await checked(pg,'[data-goal]')==['hypertrophy'])
        ok('step 1: radio group labelled by the question', await pg.get_attribute('[role=radiogroup]','aria-labelledby')=='q')
        t1=(await pg.inner_text('#app')).lower()
        ok('step 1: no jargon on the goal choices', not re.search(r'\b(hypertrophy|mesocycle|rir|deload)\b', t1), t1)
        T=await pg.inner_text('#app')
        ok('step 1: the owner-approved goal labels', all(s in T for s in ['Build muscle','Get stronger','Build muscle and improve athletic performance','Improve power and speed (experimental)']), T)
        hy=(await pg.inner_text('[data-goal=hybrid]')).lower(); at=(await pg.inner_text('[data-goal=athletic]')).lower()
        ok('step 1: the athletic goal says what training it adds', all(s in hy for s in ['conditioning','running','sprints','jumps']), hy)
        ok('step 1: power and speed says what it is and that it is experimental', all(s in at for s in ['explosive','3–5 reps','experimental','can’t measure']), at)
        await pg.click('[data-goal=strength]'); await pg.wait_for_timeout(200)
        ok('step 1: choosing Get stronger checks it', await checked(pg,'[data-goal]')==['strength'])
        await nxt(pg)
        ok('step 2: background, nothing preselected for a new account', await checked(pg,'[data-exp]')==[])
        await pg.click('#next'); await pg.wait_for_timeout(400)
        ok('step 2: Next without an answer stays and says why', pg.url.endswith('#/setup/2') and 'Pick how much lifting' in await pg.inner_text('body'))
        await pg.click('[data-exp=new]'); await pg.wait_for_timeout(200)
        ok('step 2: New → Guided suggested', await checked(pg,'[data-sdetail]')==['guided'])
        await pg.click('[data-exp=experienced]'); await pg.wait_for_timeout(200)
        ok('step 2: Experienced → Detailed suggested', await checked(pg,'[data-sdetail]')==['detailed'])
        await pg.click('[data-exp=new]'); await pg.wait_for_timeout(200); await pg.click('[data-sdetail=balanced]'); await pg.wait_for_timeout(200)
        ok('step 2: your own detail pick wins over the suggestion', await checked(pg,'[data-sdetail]')==['balanced'] and await checked(pg,'[data-exp]')==['new'])
        ok('step 2: every target ≥ 44 px', not await small(pg), await small(pg))
        await nxt(pg)
        ok('step 3: equipment, all ticked by default', await pg.locator('input[name=seq]:checked').count()==7)
        for x in ['Barbell','Machine','Cable','Smith Machine']: await pg.uncheck(f'input[name=seq][value="{x}"]')
        await nxt(pg)
        ok('step 4: days and time', await pg.locator('[data-days]').count()==5 and await pg.locator('[data-min]').count()==5)
        ok('step 4: new lifter starts at 3 days, 45 min', await checked(pg,'[data-days]')==['3'] and await checked(pg,'[data-min]')==['45'])
        await pg.click('[data-min="60"]'); await pg.wait_for_timeout(200)
        await pg.evaluate('window.__writes=[]')
        await pg.click('[data-area]'); await pg.wait_for_timeout(600)
        w=await pg.evaluate('window.__writes')
        ok('step 4: a sore spot saves at once, the same way Settings does', len(w)==1 and w[0][0]=='profiles' and list(w[0][1].keys())==['avoid_tags'], w)
        ok('step 4: no sideways scroll', await wide(pg)<=390)
        await nxt(pg)
        txt=await pg.inner_text('#app')
        ok('step 5: plain summary of the answers', all(s in txt for s in ['Get stronger','New to lifting','Balanced view','3 days a week, about 60 min','Dumbbell, Kettlebell, Band','Going easy on']), txt)
        ok('step 5: "mesocycle" only with its explanation', 'a few weeks (a “mesocycle”)' in txt)
        await pg.evaluate('window.__writes=[]; window.__metaWrites=[]; window.__rpcs=[]; window.__rows=[]')
        await pg.click('#next'); await pg.wait_for_timeout(1500)
        w=await pg.evaluate('window.__writes'); mw=await pg.evaluate('window.__metaWrites'); rp=await pg.evaluate('window.__rpcs')
        ok('build: one profile write, equipment only', w==[['profiles',{'equipment':['Dumbbell','Kettlebell','Band']},[['id','u1']]]], w)
        ok('build: one account save: experience, session length, detail', mw==[{'data':{'experience':'new','session_minutes':60,'detail':'balanced'}}], mw)
        ok('build: the name in the account metadata is kept', (await pg.evaluate('window.__META')).get('display_name')=='Alex')
        ok('build: nothing created (no RPC)', rp==[], rp)
        ls=await pg.evaluate("[localStorage.getItem('wl_experience'), localStorage.getItem('wl_session_minutes')]")
        ok('build: this phone has the same values', ls==['new','60'], ls)
        ok('build: shows the suggested plan, ready to start (O3)', pg.url.endswith('#/new') and await pg.is_visible('#create') and await pg.is_visible('#customize'), pg.url)
        await pg.click('#customize'); await pg.wait_for_timeout(500); await pg.click('#back1'); await pg.wait_for_timeout(500)   # the builder's first step
        ok('builder: goal Get stronger filled in', await checked(pg,'[data-goal]')==['strength'])
        ok('builder: 3 days and 60 min filled in', await checked(pg,'[data-days]')==['3'] and await checked(pg,'[data-min]')==['60'])
        ok('builder: experience New filled in', await checked(pg,'[data-exp]')==['new'])
        ok('builder: starts Conservative (as the builder does for New)', re.search(r'now\s+Conservative', await pg.inner_text('#advEffort summary')) is not None)
        ok('builder: sore spots shown as Yes', await checked(pg,'[data-inj]')==['yes'])
        ok('builder: equipment shown as saved', 'Dumbbell, Kettlebell, Band' in await pg.inner_text('#app'))
        ok('no page errors', not errs, errs[:2]); await ctx.close()
        # 2. no signal on "Build my plan"
        ctx,pg,errs=await page(br, NEW, hash='#/setup')
        await nxt(pg); await pg.click('[data-exp=some]'); await nxt(pg); await nxt(pg); await nxt(pg)
        await pg.evaluate('window.__FAIL_NET=true; window.__metaWrites=[]'); await pg.click('#next'); await pg.wait_for_timeout(1200)
        ok('no signal: says Not saved and stays on step 5', 'Not saved' in await pg.inner_text('body') and pg.url.endswith('#/setup/5'), pg.url)
        ok('no signal: account not changed, phone not changed', (await pg.evaluate('window.__META')).get('experience') is None and await pg.evaluate("localStorage.getItem('wl_experience')") is None)
        ok('no signal: button usable again', await pg.is_enabled('#next') and (await pg.inner_text('#next')).strip()=='Build my plan')
        await pg.evaluate('window.__FAIL_NET=false'); await pg.click('#next'); await pg.wait_for_timeout(1200)
        ok('signal back: the same answers save and the plan opens', pg.url.endswith('#/new') and (await pg.evaluate('window.__META')).get('experience')=='some')
        ok('no page errors (no signal)', not errs, errs[:2]); await ctx.close()
        # 3. Skip: today's builder, nothing saved
        ctx,pg,errs=await page(br, NEW, hash='#/setup')
        await pg.evaluate('window.__metaWrites=[]; window.__writes=[]'); await pg.click('#skip'); await pg.wait_for_timeout(900)
        ok('skip: opens the builder, saves nothing', pg.url.endswith('#/new') and await pg.evaluate('window.__metaWrites.length + window.__writes.length')==0)
        await ctx.close()
        # 4. second phone: account values fill this phone's gaps, never overwrite
        ctx,pg,errs=await page(br, "window.__META = { experience: 'some', session_minutes: 90, effort_mode: 'main1' };", hash='#/new')
        ls=await pg.evaluate("[localStorage.getItem('wl_experience'), localStorage.getItem('wl_session_minutes'), localStorage.getItem('wl_effort_mode')]")
        ok('second phone: experience, time and effort come from the account', ls==['some','90','main1'], ls)
        ok('second phone: builder shows Some and 90 min', await checked(pg,'[data-exp]')==['some'] and await checked(pg,'[data-min]')==['90'])
        await pg.evaluate('window.__metaWrites=[]'); await pg.click('[data-min="45"]'); await pg.wait_for_timeout(500)
        ok("builder's own taps also save to the account", await pg.evaluate('window.__metaWrites')==[{'data':{'session_minutes':45}}], await pg.evaluate('window.__metaWrites'))
        ok('no page errors (second phone)', not errs, errs[:2]); await ctx.close()
        ctx,pg,errs=await page(br, "window.__META = { experience: 'experienced', session_minutes: 120 }; localStorage.setItem('wl_experience','new'); localStorage.setItem('wl_session_minutes','45');", hash='#/new')
        ls=await pg.evaluate("[localStorage.getItem('wl_experience'), localStorage.getItem('wl_session_minutes')]")
        ok("a phone with its own values keeps them", ls==['new','45'], ls); await ctx.close()
        # 5. existing account with plans: Home unchanged (no setup prompt)
        ctx,pg,errs=await page(br)
        ok('existing account: no welcome card, Home as before', await pg.locator('#welcome').count()==0 and await pg.locator('[data-go="#/workout"]').count()>0)
        await ctx.close()
        # 6. 320 px, every step
        ctx,pg,errs=await page(br, NEW+"localStorage.setItem('wl_experience','some');", hash='#/setup', w=320)
        widths=[]
        for i in range(5):
            widths.append(await wide(pg))
            if i<4: await nxt(pg)
        ok('320 px: no sideways scroll on any step', all(x<=320 for x in widths), widths)
        ok('320 px: no page errors', not errs, errs[:2]); await ctx.close()
        await br.close()
    srv.terminate()
asyncio.run(main())
fails=[r for r in R if r[0]=='FAIL']
for r in R: print(r[0], r[1], '' if r[0]=='PASS' else str(r[2])[:300])
print(f"SETUP TESTS: {len(R)-len(fails)}/{len(R)} passed"); sys.exit(1 if fails else 0)
