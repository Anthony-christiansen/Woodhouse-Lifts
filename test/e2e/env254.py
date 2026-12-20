# 1.23.4 (readiness plan: separate staging): the app chooses its backend from its own address. Synthetic data only.
#  - the official address starts as before, with the production project;
#  - localhost NEVER uses production: only an explicit test project (the suite's mock declares one); without one it refuses;
#  - an unknown address shows "can't start here" and never creates a database client;
#  - a configured staging address uses the staging project and shows a TEST bar on every screen.
# Made-up host names are resolved to this machine with Chromium's --host-resolver-rules.
import os, asyncio, subprocess, sys, json
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8866'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
# the suite's mock client, recording what it was created with
MOCK=open(HERE+'/mock-supabase.js').read().replace('export function createClient() {', 'export function createClient(...a) { window.__clientArgs = a;', 1)
ENV_SRC=open(ROOT+'/env.js').read()
PROD_URL='https://dnknmtzcmmdepwheagmq.supabase.co'
# a staging-configured copy of env.js, for the banner test only (a fake project; nothing is contacted)
STAGED=ENV_SRC.replace("hosts: [],", "hosts: ['wl-staging.test'],", 1).replace("supabaseUrl: '',", "supabaseUrl: 'https://stagingfake000.supabase.co',", 1) \
  .replace("supabaseKey: '',", "supabaseKey: 'sb_publishable_TEST',", 1).replace("siteUrl: '',", "siteUrl: 'http://wl-staging.test/',", 1)
assert STAGED != ENV_SRC
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))

NOTEST=MOCK.replace("globalThis.__WL_TEST_ENV = ", "globalThis.__WL_TEST_ENV_UNUSED = ", 1)
PRODTEST=MOCK.replace("supabaseUrl: 'https://localtest000.supabase.co'", "supabaseUrl: '"+PROD_URL+"'", 1)
assert NOTEST!=MOCK and PRODTEST!=MOCK
async def open_at(br, host, staged=False, mock=None):
    ctx=await br.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    sup=[]; body=mock or MOCK
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=body))
    async def blk(r): sup.append(r.request.url); await r.abort()
    await ctx.route('**/*.supabase.co/**', blk)
    if staged: await ctx.route('**/env.js*', lambda r: r.fulfill(status=200, content_type='application/javascript', body=STAGED))
    await ctx.add_init_script("localStorage.setItem('wl_warmup_seen','1');")
    pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(f'http://{host}:{PORT}/'); await pg.wait_for_timeout(1500)
    return ctx, pg, errs, sup

async def main():
    await asyncio.sleep(0.6)
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--host-resolver-rules=MAP wl-unknown.test 127.0.0.1, MAP wl-staging.test 127.0.0.1'])
        # 1. localhost with the suite's explicit test project: the fake project, never production
        ctx,pg,errs,sup=await open_at(br,'localhost')
        args=await pg.evaluate('window.__clientArgs || null')
        ok('localhost: database client created with the explicit test project', bool(args) and args[0]=='https://localtest000.supabase.co', args)
        ok('localhost: never the production project', bool(args) and PROD_URL not in json.dumps(args), args)
        ok('localhost: app renders (Home)', await pg.locator('button.primary').count()>0)
        ok('localhost: no TEST bar', await pg.locator('.test-banner').count()==0)
        ok('localhost: no page errors', not errs, errs[:2]); await ctx.close()
        # 1b. localhost with NO test configuration: refuses (it used to fall back to production)
        ctx,pg,errs,sup=await open_at(br,'localhost',mock=NOTEST)
        alert=await pg.locator('[role=alert]').all_inner_texts()
        ok('localhost without a test configuration: refuses, says why', any('only uses a test database' in a for a in alert), alert)
        ok('localhost without a test configuration: no database client', await pg.evaluate('window.__clientArgs === undefined'))
        ok('localhost without a test configuration: no sign-in form', await pg.locator('input[type=password]').count()==0); await ctx.close()
        # 1c. a "test" configuration that is really production: refused
        ctx,pg,errs,sup=await open_at(br,'localhost',mock=PRODTEST)
        ok('localhost with production as the "test" project: refused', await pg.evaluate('window.__clientArgs === undefined') and await pg.locator('[role=alert]').count()==1); await ctx.close()
        # 2. unknown address: refuses, says why, never creates a client
        ctx,pg,errs,sup=await open_at(br,'wl-unknown.test')
        alert=await pg.locator('[role=alert]').all_inner_texts()
        ok('unknown address: says it can\u2019t start here', any('can\u2019t start here' in a for a in alert), alert)
        ok('unknown address: no database client was created', await pg.evaluate('window.__clientArgs === undefined'))
        ok('unknown address: no sign-in form', await pg.locator('input[type=password]').count()==0)
        ok('unknown address: no request to any database', not sup, sup[:2])
        ok('unknown address: the only page error is the deliberate stop', all('not starting' in e for e in errs), errs[:2]); await ctx.close()
        # 3. staging (configured copy): staging project, TEST bar on screen and in the title
        ctx,pg,errs,sup=await open_at(br,'wl-staging.test', staged=True)
        args=await pg.evaluate('window.__clientArgs || null')
        ok('staging: database client created with the staging project, not production', bool(args) and args[0]=='https://stagingfake000.supabase.co', args)
        ok('staging: TEST bar shown', 'TEST SITE' in ' '.join(await pg.locator('.test-banner').all_inner_texts()))
        ok('staging: title starts with TEST', (await pg.title()).startswith('TEST'))
        await pg.goto(f'http://wl-staging.test:{PORT}/#/settings'); await pg.wait_for_timeout(1200)
        ok('staging: TEST bar still there on another screen', await pg.locator('.test-banner').count()==1)
        sw=await pg.evaluate('document.documentElement.scrollWidth')
        ok('staging: no sideways scroll at 390 px with the bar', sw<=390, sw)
        ok('staging: no request to any real database', not sup, sup[:2])
        ok('staging: no page errors', not errs, errs[:2]); await ctx.close()
        await br.close()
    srv.terminate()
asyncio.run(main())
fails=[r for r in R if r[0]=='FAIL']
for r in R: print(r[0], r[1], '' if r[0]=='PASS' else str(r[2])[:300])
print(f"ENV TESTS (browser): {len(R)-len(fails)}/{len(R)} passed"); sys.exit(1 if fails else 0)
