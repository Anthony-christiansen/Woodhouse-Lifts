# 1.25.0 (readiness plan PRIV-01, part 1): Settings → Your data → "Download my data". Synthetic data, mock server only.
#  - one JSON file with every table, only the signed-in account's rows (another account's rows and the shared
#    exercise library are left out), paged past 1000 rows; every read filtered on the owner column;
#  - read-only: nothing is written; all or nothing: a failed read or a server that leaks rows offers no file;
#  - says when changes on this phone haven't synced yet (they aren't in the file);
#  - a real button: keyboard works, 44 px, no sideways scroll at 320 px.
import os, asyncio, subprocess, sys, json, re
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8868'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
TABLES=['profiles','mesocycles','workout_days','workout_exercises','sets','set_tombstones','muscle_feedback','exercise_feedback',
  'exercises','exercise_prefs','templates','cardio_sessions','conditioning_logs','activity_sessions','activity_segments','app_feedback','exercise_removals']
OWN={'profiles':'id','exercises':'owner_id'}
# two accounts' rows in every table (u1 = signed in, u2 = someone else) + the shared library; set N_SETS of u1's sets
FIX="""(n) => { const own = t => t === 'profiles' ? 'id' : t === 'exercises' ? 'owner_id' : 'user_id', F = {};
  for (const t of %s) F[t] = ['u1', 'u2'].flatMap(u => Array.from({ length: t === 'sets' && u === 'u1' ? n : 2 }, (_, i) =>
    ({ id: t === 'profiles' ? u : t + '-' + u + '-' + i, row_id: t + '-' + u + '-' + i, exercise_id: 'x' + i, [own(t)]: u, note: 'synthetic' })));
  F.profiles = [{ id: 'u1', display_name: 'Alex', unit: 'lb', bodyweight: 200, equipment: null, avoid_tags: [] }, { id: 'u2', display_name: 'Other' }];
  F.exercises.push({ id: 'shared1', owner_id: null, name: 'Library lift' });
  window.__FIX = F; }""" % json.dumps(TABLES)

async def page(br, init='', w=390):
    ctx=await br.new_context(viewport={'width':w,'height':844},is_mobile=True,has_touch=True,accept_downloads=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script("localStorage.setItem('wl_warmup_seen','1');"+init)
    pg=await ctx.new_page(); pg.set_default_timeout(5000); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(B+'#/settings'); await pg.wait_for_timeout(1500); return ctx, pg, errs

async def download(pg, how='click'):
    async with pg.expect_download(timeout=8000) as dl:
        if how=='click': await pg.click('#exportBtn')
        else: await pg.focus('#exportBtn'); await pg.keyboard.press('Enter')
    d=await dl.value; return d.suggested_filename, json.load(open(await d.path()))

async def no_download(pg):
    got=[]; pg.on('download', lambda d: got.append(d))
    await pg.click('#exportBtn'); await pg.wait_for_timeout(1500); return got

async def main():
    await asyncio.sleep(0.6)
    async with async_playwright() as p:
        br=await p.chromium.launch()
        # 1. the card and a full download
        ctx,pg,errs=await page(br)
        ok('Settings has a "Your data" card', await pg.is_visible('#dataCard h3:has-text("Your data")'))
        ok('button says "Download my data"', (await pg.inner_text('#exportBtn')).strip()=='Download my data')
        h=await pg.evaluate("document.querySelector('#exportBtn').getBoundingClientRect().height")
        ok('button at least 44 px tall', h>=44, h)
        await pg.evaluate(f"({FIX})(1500); window.__writes=[]; window.__rows=[]; window.__rpcs=[]; window.__deletes=[]; window.__ranges=[]")
        name,data=await download(pg)
        ok('file name woodhouse-lifts-data-<date>.json', re.fullmatch(r'woodhouse-lifts-data-\d{4}-\d{2}-\d{2}\.json', name) is not None, name)
        ok('file says what it is', data.get('format')=='woodhouse-lifts-export' and data.get('format_version')==1 and bool(data.get('app_version')), {k:data.get(k) for k in ['format','format_version','app_version']})
        ok('account is the signed-in one', data.get('account',{}).get('id')=='u1', data.get('account'))
        ok('every table is in the file', sorted(data.get('tables',{}).keys())==sorted(TABLES), sorted(data.get('tables',{}).keys()))
        mine=all(all(r.get(OWN.get(t,'user_id'))=='u1' for r in data['tables'][t]) for t in TABLES)
        ok("only this account's rows (none of u2's)", mine and 'u2' not in json.dumps(data['tables']))
        ok('shared exercise library left out', all(r['id']!='shared1' for r in data['tables']['exercises']) and len(data['tables']['exercises'])==2)
        ok('paged past 1000: all 1500 sets', len(data['tables']['sets'])==1500 and len({r['id'] for r in data['tables']['sets']})==1500, len(data['tables']['sets']))
        ok('counts match the rows', all(data['counts'][t]==len(data['tables'][t]) for t in TABLES))
        rng=await pg.evaluate('window.__ranges')
        ok('every read filtered on the owner column = me', bool(rng) and all(e==[[OWN.get(t,'user_id'),'u1']] for t,e,_ in rng), [x for x in rng if x[1]!=[[OWN.get(x[0],'user_id'),'u1']]][:2])
        ok('sets read in 2 pages of 1000', [r for t,_,r in rng if t=='sets']==[[0,999],[1000,1999]], [r for t,_,r in rng if t=='sets'])
        w=await pg.evaluate('[(window.__writes||[]).length, (window.__rows||[]).length, (window.__rpcs||[]).length, (window.__deletes||[]).length]')
        ok('read-only: no writes, inserts, RPCs or deletes', w==[0,0,0,0], w)
        note=await pg.inner_text('#exportNote')
        total=sum(data['counts'].values())
        ok('note names the file and the record count', name in note and f'{total} records' in note, note)
        ok('no "not synced" warning when everything is synced', 'synced' not in note, note)
        ok('says Downloaded', 'Downloaded' in await pg.inner_text('body'))
        ok('button ready again', await pg.is_enabled('#exportBtn') and (await pg.inner_text('#exportBtn')).strip()=='Download my data')
        # keyboard
        name2,_=await download(pg, how='key')
        ok('keyboard: Enter on the focused button downloads', name2==name)
        ok('no page errors', not errs, errs[:2]); await ctx.close()
        # 2. a server that ignores the owner filter: refused, no file
        ctx,pg,errs=await page(br)
        await pg.evaluate(f"({FIX})(3); window.__LEAK=true")
        got=await no_download(pg); body=await pg.inner_text('body')
        ok("server leaks another account's rows: no file", not got)
        ok('…and says Not downloaded', 'Not downloaded' in body)
        ok('…button usable again', await pg.is_enabled('#exportBtn'))
        ok('no page errors (leak)', not errs, errs[:2]); await ctx.close()
        # 3. no signal: no partial file
        ctx,pg,errs=await page(br)
        await pg.evaluate(f"({FIX})(3); window.__OFFLINE=true")
        got=await no_download(pg); body=await pg.inner_text('body')
        ok('no signal: no file', not got)
        ok('no signal: says check your signal', 'check your signal' in body, body[-200:])
        ok('no page errors (offline)', not errs, errs[:2]); await ctx.close()
        # 4. a set waiting to sync on this phone: the file still downloads, and the note says it isn't in it
        q=json.dumps({'w1:3':{'workout_exercise_id':'w1','set_index':3,'weight':70,'reps':9,'rir':2,'_v':'t1'}})
        ctx,pg,errs=await page(br, "window.__FAIL_NET=true; localStorage.setItem('wl_pending_sets_v1:u1', %s);" % json.dumps(q))
        await pg.evaluate(f"({FIX})(3)")
        name,data=await download(pg); note=await pg.inner_text('#exportNote')
        ok('waiting to sync: still downloads', data.get('format')=='woodhouse-lifts-export')
        ok("waiting to sync: note says those changes aren't in it", 'haven’t synced' in note, note)
        ok('no page errors (unsynced)', not errs, errs[:2]); await ctx.close()
        # 5. 320 px
        ctx,pg,errs=await page(br, w=320)
        sw=await pg.evaluate('document.documentElement.scrollWidth')
        ok('320 px: no sideways scroll on Settings', sw<=320, sw)
        await pg.evaluate("window.__FIX={ profiles: [{ id: 'u1', display_name: 'Alex', unit: 'lb' }] }")
        name,data=await download(pg); note=await pg.inner_text('#exportNote')
        ok('one record: "1 record." (not "1 records")', '— 1 record.' in note, note)
        sw=await pg.evaluate('document.documentElement.scrollWidth')
        ok('320 px: no sideways scroll after downloading (long file name)', sw<=320, sw); await ctx.close()
        await br.close()
    srv.terminate()
asyncio.run(main())
fails=[r for r in R if r[0]=='FAIL']
for r in R: print(r[0], r[1], '' if r[0]=='PASS' else str(r[2])[:300])
print(f"EXPORT TESTS: {len(R)-len(fails)}/{len(R)} passed"); sys.exit(1 if fails else 0)
