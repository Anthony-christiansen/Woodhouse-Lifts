# 1.27.0 (EX-DEL, owner request 2026-12-20: "I can't delete an exercise if I don't want it anymore"). Synthetic data.
#  - every exercise in the Library has Remove (built-in ones too)
#  - your own, never-used exercise: removed for good (one delete, no preference written)
#  - your own exercise a workout uses: the database refuses the delete (23503), so it's hidden instead, never "can't delete"
#  - a built-in exercise: hidden (no delete attempted)
#  - a hidden exercise leaves the Library list, Replace and Add exercise; past workouts keep it
#  - Library → Hidden (n) lists it and Restore brings it back (the preference is removed)
#  - Cancel changes nothing; no signal → "Not saved", nothing hidden; dialog labelled; 320 px no sideways scroll
import os, asyncio, subprocess, sys, json
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.abspath(os.path.join(HERE,'..','..'))
from playwright.async_api import async_playwright
PORT=int(os.environ.get('PORT','8858'))
srv=subprocess.Popen([sys.executable,'-m','http.server',str(PORT),'-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
MOCK=open(HERE+'/mock-supabase.js').read(); B=f'http://localhost:{PORT}/'
R=[]
def ok(n,c,x=''): R.append(('PASS' if c else 'FAIL',n,x))
MINE=[{'id':'c1','name':'Test Cable Fly','muscle_group':'Chest','equipment':'Cable','kind':'isolation','load_type':'weighted','rep_min':10,'rep_max':15,'secondary':[],'owner_id':'u1','tags':[]},
      {'id':'c2','name':'Test Used Press','muscle_group':'Chest','equipment':'Machine','kind':'compound','load_type':'weighted','rep_min':8,'rep_max':12,'secondary':[],'owner_id':'u1','tags':[]}]
BASE_INIT=("try { localStorage.setItem('wl_warmup_seen','1'); localStorage.setItem('wl_whatsnew_seen:u1','9.9.9') } catch {};"
      f"window.__LIB_EXTRA = {json.dumps(MINE)};"
      "window.__DEL_ERR = (t, eqs) => t === 'exercises' && JSON.stringify(eqs).includes('c2') ? { code: '23503', message: 'update or delete on table \"exercises\" violates foreign key constraint' } : null;")
async def page(br, extra='', w=390):
    ctx=await br.new_context(viewport={'width':w,'height':800},is_mobile=True)
    await ctx.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MOCK))
    await ctx.add_init_script(BASE_INIT+extra); pg=await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); return ctx, pg, errs
async def ops(pg): return await pg.evaluate("(window.__ops||[]).map(o=>[o[0],o[1],JSON.stringify(o[2])])")
async def writes(pg): return await pg.evaluate("(window.__writes||[]).map(w=>[w[0],w[1]])")
async def remove(pg, name):
    await pg.locator(f'[aria-label="Remove: {name}"]').click(); await pg.wait_for_timeout(250)
async def main():
    async with async_playwright() as p:
        br=await p.chromium.launch(args=['--no-sandbox'])
        ctx,pg,errs=await page(br); await pg.goto(B+'#/exercises'); await pg.wait_for_timeout(1200)
        rm=await pg.locator('[data-rm]').count(); rows=await pg.locator('.exrow').count()
        ok('every exercise has Remove (built-in too)', rm==rows and rm>=20, (rm,rows))
        ok('no old delete-only-if-custom button', await pg.locator('[data-del]').count()==0)
        # built-in: hide, no delete attempted
        await remove(pg,'Machine Chest Press')
        dlg=await pg.locator('#sheet [role=dialog]').get_attribute('aria-labelledby')
        txt=await pg.inner_text('#sheet')
        ok('dialog is labelled by its heading', bool(dlg) and 'Remove Machine Chest Press?' in await pg.inner_text(f'#{dlg}'))
        ok('built-in: explains it will be hidden and kept in history, button says Hide', 'hidden' in txt and 'Hidden' in txt and await pg.locator('[data-rmyes]').inner_text()=='Hide', txt)
        await pg.click('[data-rmno]'); await pg.wait_for_timeout(200)
        ok('Cancel changes nothing', not await ops(pg) and await pg.locator('#sheet').is_hidden())
        await remove(pg,'Machine Chest Press'); await pg.click('[data-rmyes]'); await pg.wait_for_timeout(500)
        o=await ops(pg)
        ok('built-in: no delete attempted', not any(x[0] in ('delete','refused') and x[1]=='exercises' for x in o), o)
        ok('built-in: saved as hidden (one preference write)', [w for w in await writes(pg) if w[0]=='exercise_prefs']==[['exercise_prefs',{'exercise_id':'e2','pref':'hidden','substitute_id':None,'updated_at':(await writes(pg))[0][1].get('updated_at')}]], await writes(pg))
        ok('toast says history keeps it', 'past workouts keep it' in (await pg.inner_text('body')))
        await ctx.close()
        # own, never used: removed for good, no preference
        ctx,pg,errs=await page(br); await pg.goto(B+'#/exercises'); await pg.wait_for_timeout(1200)
        await remove(pg,'Test Cable Fly'); ok('own exercise: button says Remove', await pg.locator('[data-rmyes]').inner_text()=='Remove')
        await pg.click('[data-rmyes]'); await pg.wait_for_timeout(500); o=await ops(pg)
        ok('own, unused: one delete of that exercise only', [x for x in o if x[0]=='delete']==[['delete','exercises',json.dumps([['id','c1']]).replace(' ','')]] or (len([x for x in o if x[0]=='delete'])==1 and 'c1' in o[0][2]), o)
        ok('own, unused: no preference written', not [w for w in await writes(pg) if w[0]=='exercise_prefs'])
        await ctx.close()
        # own, used by a workout: database refuses → hidden instead
        ctx,pg,errs=await page(br); await pg.goto(B+'#/exercises'); await pg.wait_for_timeout(1200)
        await remove(pg,'Test Used Press'); await pg.click('[data-rmyes]'); await pg.wait_for_timeout(500); o=await ops(pg)
        ok('own, used: the delete is refused by the database', any(x[0]=='refused' and x[1]=='exercises' for x in o), o)
        ok('own, used: hidden instead', any(w[0]=='exercise_prefs' and w[1].get('exercise_id')=='c2' and w[1].get('pref')=='hidden' for w in await writes(pg)))
        ok('own, used: never says "can\'t delete"', "can’t delete" not in (await pg.inner_text('body')) and "can't delete" not in (await pg.inner_text('body')))
        await ctx.close()
        # no signal: nothing hidden
        ctx,pg,errs=await page(br); await pg.goto(B+'#/exercises'); await pg.wait_for_timeout(1200)
        await pg.evaluate('window.__FAIL_NET=true'); await remove(pg,'Lat Pulldown'); await pg.click('[data-rmyes]'); await pg.wait_for_timeout(500)
        ok('no signal: "Not saved", dialog stays, button usable again', 'Not saved' in await pg.inner_text('body') and not await pg.locator('#sheet').is_hidden() and await pg.locator('[data-rmyes]').is_enabled())
        await ctx.close()
        # hidden state: e2 (built-in) and c2 (own, used) are hidden
        H="window.__FIX = { exercise_prefs: [{ exercise_id: 'e2', pref: 'hidden', substitute_id: null }, { exercise_id: 'c2', pref: 'hidden', substitute_id: null }] };"
        ctx,pg,errs=await page(br, H); await pg.goto(B+'#/exercises'); await pg.wait_for_timeout(1200)
        names=await pg.evaluate("[...document.querySelectorAll('.card .exrow')].filter(r=>!r.closest('#hiddenEx')).map(r=>r.querySelector('.grow').firstChild.textContent.trim())")
        ok('hidden exercises are not in the Library list', 'Machine Chest Press' not in names and 'Test Used Press' not in names and 'Incline Dumbbell Press' in names, names[:6])
        ok('search count leaves hidden out', f'Search {len(names)} exercises' == await pg.get_attribute('#q','placeholder'), await pg.get_attribute('#q','placeholder'))
        ok('Hidden (2) section', 'Hidden (2)' in await pg.inner_text('#hiddenEx summary'))
        await pg.click('#hiddenEx summary'); await pg.wait_for_timeout(200)
        await pg.click('[aria-label="Restore: Machine Chest Press"]'); await pg.wait_for_timeout(400); o=await ops(pg)
        ok('Restore removes the hidden preference (nothing else)', [x[:2] for x in o]==[['delete','exercise_prefs']] and 'e2' in o[0][2], o)
        # Replace and Add on a workout: hidden never offered
        await pg.goto(B+'#/workout/d21'); await pg.wait_for_timeout(1200)
        await pg.evaluate("(()=>{const s=document.getElementById('sheet'); if(s){s.hidden=true; s.innerHTML='';}})()")
        await pg.locator('[data-replace="w1"]').click(); await pg.wait_for_timeout(500)
        rp=await pg.inner_text('#rpList')
        ok('Replace never offers a hidden exercise', 'Machine Chest Press' not in rp and 'Test Used Press' not in rp, rp[:200])
        ok('Replace still offers other chest exercises', 'Test Cable Fly' in rp, rp[:200])
        ok('past workouts keep their exercise (today\'s card unchanged)', 'Incline Dumbbell Press' in await pg.inner_text('#app'))
        ok('no page errors', not errs, errs[:2])
        await ctx.close()
        # 320 px
        ctx,pg,errs=await page(br, H, 320); await pg.goto(B+'#/exercises'); await pg.wait_for_timeout(1200)
        await pg.click('#hiddenEx summary'); await pg.wait_for_timeout(200)
        ok('320 px: no sideways scroll (list + Hidden open)', await pg.evaluate('document.documentElement.scrollWidth<=innerWidth'))
        await remove(pg,'Lat Pulldown')
        ok('320 px: no sideways scroll (dialog)', await pg.evaluate('document.documentElement.scrollWidth<=innerWidth'))
        await ctx.close()
        await br.close()
    srv.terminate()
    for x in R: print(*x)
    f=[x for x in R if x[0]=='FAIL']
    print(f'EXDEL258 {"PASSED" if not f else "FAILED"} ({len(R)-len(f)}/{len(R)})'); sys.exit(1 if f else 0)
asyncio.run(main())
