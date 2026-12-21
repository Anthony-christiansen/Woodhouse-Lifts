# 1.27.0 (readiness plan O1): "How much the app explains" — Guided, Balanced or Detailed. Display only. Synthetic data.
#  - an existing account (no setting) is Balanced; the page is marked data-detail="balanced";
#  - Settings saves the choice to the account's metadata, keeping the other metadata (the name);
#  - no signal / refused: says "Not saved", keeps the old choice;
#  - the same workout shows identical targets (weights, reps, sets, RIR) in all three levels — nothing reaches the engine;
#  - accessible radio group, 44 px targets, no sideways scroll at 320 px.
import os, asyncio, subprocess, sys, json
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8867'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
# what the workout prescribes: every set row's text and every input's value / placeholder, in order
PRESCRIPTION="""[...document.querySelectorAll('#app .set, #app .ex-card, #app [data-we]')].map(e => e.innerText.replace(/\\s+/g,' ').trim())
  .concat([...document.querySelectorAll('#app input')].map(i => (i.name||i.id||'') + '=' + i.value + '|' + (i.placeholder||'')))"""

async def page(br, init='', hash='#/settings', w=390):
    ctx=await br.new_context(viewport={'width':w,'height':844},is_mobile=True,has_touch=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("localStorage.setItem('wl_warmup_seen','1');"+init)
    pg=await ctx.new_page(); pg.set_default_timeout(4000); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(B+hash); await pg.wait_for_timeout(1500); return ctx, pg, errs

async def main():
    await asyncio.sleep(0.6)
    async with async_playwright() as p:
        br=await p.chromium.launch()
        # 1. existing account: no setting → Balanced
        ctx,pg,errs=await page(br,"window.__META={display_name:'Alex'};")
        ok('existing account: page marked balanced', await pg.evaluate("document.body.dataset.detail")=='balanced')
        ok('existing account: Balanced is the checked option', await pg.get_attribute('[data-detail-pick=balanced]','aria-checked')=='true')
        ok('radio group is labelled', await pg.get_attribute('#detailCard [role=radiogroup]','aria-label')=='How much the app explains')
        sizes=await pg.evaluate("[...document.querySelectorAll('[data-detail-pick]')].map(b=>b.getBoundingClientRect().height)")
        ok('each option is at least 44 px tall', all(h>=44 for h in sizes), sizes)
        # 2. choose Guided: saved to metadata, name kept, page re-marked
        await pg.click('[data-detail-pick=guided]'); await pg.wait_for_timeout(800)
        meta=await pg.evaluate('window.__META'); writes=await pg.evaluate('window.__metaWrites')
        ok('Guided saved to the account metadata', meta.get('detail')=='guided', meta)
        ok('only the detail key is sent (the name is kept)', writes==[{'data':{'detail':'guided'}}] and meta.get('display_name')=='Alex', writes)
        ok('page marked guided', await pg.evaluate("document.body.dataset.detail")=='guided')
        ok('Guided now checked', await pg.get_attribute('[data-detail-pick=guided]','aria-checked')=='true')
        ok('says it was saved', 'saved' in (await pg.inner_text('body')).lower())
        # tapping the current one sends nothing
        await pg.click('[data-detail-pick=guided]'); await pg.wait_for_timeout(400)
        ok('tapping the current level sends nothing', len(await pg.evaluate('window.__metaWrites'))==1)
        ok('no page errors', not errs, errs[:2]); await ctx.close()
        # 3. a second phone: the account's choice is there
        ctx,pg,errs=await page(br,"window.__META={detail:'detailed'};", hash='#/')
        ok('another phone: the saved level applies', await pg.evaluate("document.body.dataset.detail")=='detailed'); await ctx.close()
        # 4. no signal: not saved, old choice kept
        ctx,pg,errs=await page(br,"window.__META={detail:'balanced'};")
        await pg.evaluate('window.__FAIL_NET=true'); await pg.click('[data-detail-pick=detailed]'); await pg.wait_for_timeout(800)
        body=await pg.inner_text('body')
        ok('no signal: says not saved', 'Not saved' in body)
        ok('no signal: Balanced still checked and the page unchanged', await pg.get_attribute('[data-detail-pick=balanced]','aria-checked')=='true' and await pg.evaluate("document.body.dataset.detail")=='balanced')
        ok('no signal: buttons usable again', await pg.is_enabled('[data-detail-pick=detailed]'))
        await pg.evaluate("window.__FAIL_NET=false; window.__UPDATE_ERR={message:'refused', status:422}"); await pg.click('[data-detail-pick=detailed]'); await pg.wait_for_timeout(800)
        ok('refused: says not saved, keeps Balanced', 'Not saved' in await pg.inner_text('body') and await pg.get_attribute('[data-detail-pick=balanced]','aria-checked')=='true')
        ok('no page errors (failures)', not errs, errs[:2]); await ctx.close()
        # 5. identical workout in every level
        seen={}
        for lvl in ['guided','balanced','detailed']:
            ctx,pg,errs=await page(br,f"window.__META={{detail:'{lvl}'}};", hash='#/workout/d21')
            seen[lvl]=await pg.evaluate(PRESCRIPTION)
            ok(f'{lvl}: workout renders without errors', len(seen[lvl])>3 and not errs, errs[:2]); await ctx.close()
        ok('identical targets in Guided, Balanced and Detailed', seen['guided']==seen['balanced']==seen['detailed'],
           [x for x in zip(seen['guided'],seen['detailed']) if x[0]!=x[1]][:2])
        # 6. 320 px
        ctx,pg,errs=await page(br,"", w=320)
        sw=await pg.evaluate('document.documentElement.scrollWidth')
        ok('320 px: no sideways scroll on Settings', sw<=320, sw); await ctx.close()
        await br.close()
    srv.terminate()
asyncio.run(main())
fails=[r for r in R if r[0]=='FAIL']
for r in R: print(r[0], r[1], '' if r[0]=='PASS' else str(r[2])[:300])
print(f"DETAIL LEVEL TESTS: {len(R)-len(fails)}/{len(R)} passed"); sys.exit(1 if fails else 0)
