"""Integration checks with isolated browsers and a loopback-only server."""
import sys
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright
from serve import server, ROOT
sys.stdout.reconfigure(encoding='utf8')
out = ROOT / 'build'
out.mkdir(exist_ok=True)
srv = server(0)
threading.Thread(target=srv.serve_forever, daemon=True).start()
errors=[]
def watch(g):
    g.set_default_timeout(16000)
    g.on('requestfailed',lambda r:print('Resource',r.url,r.failure,flush=True))
    g.on('pageerror',lambda e: (errors.append(str(e)),print('ERROR',e,flush=True)))
    return g

def startup(b):
    g=watch(b.new_page())
    manifest_requests=[]
    g.on('request',lambda r: manifest_requests.append(r.url) if 'app.webmanifest' in r.url else None)
    g.on('console',lambda m: errors.append(m.text) if m.type=='error' else None)
    # A stalled font must not block opening the library.
    g.add_init_script("""addEventListener('DOMContentLoaded',()=>{
      const load=document.fonts.load.bind(document.fonts);
      document.fonts.load=async(...args)=>{
        delete document.fonts.load;
        await new Promise(resolve=>window.releaseStart=resolve);
        return load(...args);
      };
    },true)""")
    g.goto((ROOT/'design/index.html').as_uri())
    g.wait_for_function('!!window.releaseStart')
    assert g.evaluate("!doc && document.elementFromPoint(350,350)!==cv")
    g.mouse.move(350,350)
    g.mouse.click(450,450)
    # Events already queued on the canvas must also be harmless.
    for event in ('pointermove','pointerdown','pointerup'):
        g.dispatch_event('#board',event,dict(pointerId=5,clientX=350,clientY=350))
    g.wait_for_function('window.READY')
    g.evaluate('window.releaseStart()')
    assert not g.locator('link[rel=manifest]').count() and not manifest_requests
    g.click('[data-new]')
    g.mouse.move(212,212)
    g.mouse.down()
    g.evaluate('home()')
    g.mouse.up()
    assert g.evaluate('!doc && !act && !ptr.size && !pinch')
    g.click('[data-new]')
    g.keyboard.press('c')
    g.mouse.click(200,200)
    g.fill('#edit','Startup test')
    g.keyboard.press('Escape')
    assert g.evaluate("doc.items[0].text==='Startup test'")
    g.close()
    assert not errors,errors
    print('file startup, early pointer events, navigation and editing OK',flush=True)

def storage_startup(b):
    url=(ROOT/'design/index.html').as_uri()
    with b.new_context() as context:
        old=watch(context.new_page())
        old.goto((ROOT/'design/icon.svg').as_uri())
        old.evaluate("""()=>new Promise((resolve,reject)=>{
          const q=indexedDB.open('expanse',1);
          q.onupgradeneeded=()=>{
            q.result.createObjectStore('boards',{keyPath:'id'});
            q.result.createObjectStore('kv');
          };
          q.onsuccess=()=>{
            window.oldDB=q.result;
            const tx=oldDB.transaction('boards','readwrite');
            tx.objectStore('boards').put({id:'alpha',title:'old',items:[],place:'garden',updated:1});
            tx.oncomplete=()=>resolve();
          };
          q.onerror=reject;
        })""")
        old.evaluate("localStorage.setItem('prostor-draft:broken','{')")
        g=watch(context.new_page())
        g.goto(url)
        g.wait_for_function('window.READY')
        assert g.evaluate("!temporary && localStorage.getItem('prostor-draft:broken')==='{'")
        g.click('.paper[role=button]')
        g.evaluate("async()=>{addBatch([newCard(0,0,{text:'saved'})]);await flush();await archive(doc.board,true)}")
        g.reload()
        g.wait_for_function('window.READY')
        g.click('.paper[role=button]')
        assert g.evaluate("async()=>doc.items[0].text==='saved' && (await versionsFor('alpha')).length>0")
    g=watch(b.new_page())
    g.add_init_script("""Object.defineProperty(window,'indexedDB',{get(){throw new DOMException('Denied','SecurityError')}});
        FontFaceSet.prototype.load=()=>Promise.reject(Error('Font failed'));""")
    g.goto(url)
    g.wait_for_function('window.READY')
    assert g.is_visible('#storageNote')
    g.click('[data-new]')
    g.evaluate("addBatch([newCard(0,0,{text:'temporary'})])")
    g.click('#bHome')
    g.click('.paper[role=button]')
    assert g.evaluate("doc.items[0].text==='temporary'")
    g.close()
    print('legacy library with open tab, invalid draft, blocked storage and font failure OK',flush=True)

def test(b):
    startup(b)
    storage_startup(b)
    g=watch(b.new_page(viewport=dict(width=1280,height=800)))
    g.goto(srv.base)
    g.wait_for_function('window.READY')
    assert g.locator('link[rel=manifest]').count()==1
    assert g.evaluate("async()=>{const r=await fetch(document.querySelector('link[rel=manifest]').href);return r.ok && !!(await r.json()).start_url}")
    click=g.click
    J=g.evaluate
    act=lambda a:click('[data-action='+a+']:visible')
    more=lambda a:(click('#bMore'),act(a))
    click('#quick')
    g.fill('#thought','Идея для проверки')
    act('note')
    click('.paper[role=button]')
    g.wait_for_timeout(650)
    J('pick([doc.items[0].id])')
    act('details')
    g.locator('#steps input[type=text]').first.fill('Шаг один')
    g.keyboard.press('Enter')
    g.keyboard.insert_text('Шаг два')
    g.locator('#steps input[type=checkbox]').nth(1).check()
    g.fill('#due','2026-12-24')
    g.fill('#comment','Проверить')
    act('applyDetails')
    assert J("doc.items[0].checks[1].done && doc.items[0].comments.length===1")
    act('details')
    click('#studio summary')
    act('child')
    g.wait_for_function('doc.board.parent')
    click('#upBoard')
    g.wait_for_function('doc.items[0]?.link')
    more('history')
    act('checkpoint')
    g.wait_for_selector('#preview')
    act('close')
    more('insert')
    act('formula')
    act('makeFormula')
    assert J('!!doc.items.at(-1).formula')
    more('insert')
    act('table')
    act('makeTable')
    assert J('!!doc.items.at(-1).table')
    J('pick([])')
    more('arrange')
    g.select_option('#method','line')
    act('applyLayout')
    g.wait_for_timeout(800)
    assert J('new Set(doc.items.map(i=>i.y)).size===1')
    more('calendar')
    act('close')
    more('toggleMap')
    assert g.is_visible('#mapView')
    print('library, child, history, table, formula, layout, calendar, map OK',flush=True)
    more('share')
    act('publish')
    g.wait_for_function("document.querySelector('#qr')?.naturalWidth>0")
    edit=g.input_value('#editLink')
    read=g.input_value('#readOnly')
    act('close')
    h=watch(b.new_page())
    h.goto(edit)
    h.wait_for_function('window.READY && !!live')
    v=watch(b.new_page())
    v.goto(read)
    v.wait_for_function('window.READY && viewOnly()')
    h.evaluate("addBatch([newCard(0,0,{text:'guest edit'})])")
    J("addBatch([newCard(0,0,{text:'owner edit'})])")
    for p in (g,h,v):
        p.wait_for_function("doc.items.some(i=>i.text==='guest edit')&&doc.items.some(i=>i.text==='owner edit')",timeout=12000)
    assert v.evaluate("service('sync','{}',{'X-Session':live.token}).then(()=>false,()=>true)")
    more('share')
    act('disconnect')
    print('sharing, QR, simultaneous edits, readonly OK',flush=True)
    h.close()
    v.close()
    g.wait_for_function('!live')
    more('history')
    with g.expect_download(timeout=9000) as d:act('video')
    d.value.save_as(out/'replay.webm')
    act('close')
    click('#bHome')
    g.wait_for_selector('[data-new]')
    click('#browse')
    act('manage')
    g.fill('#folder','Планы')
    click('#star')
    act('saveInfo')
    g.wait_for_selector('#filter')
    act('close')
    click('.paper .x')
    g.wait_for_timeout(450)
    click('#browse')
    g.select_option('#filter','trash')
    act('restore')
    act('close')
    click('.paper[role=button]')
    g.wait_for_timeout(500)
    assert J('doc.board.star && doc.board.folder==="Планы"')
    print('webm, folders, star, trash OK',flush=True)
    g.wait_for_function('!!navigator.serviceWorker.controller')
    g.context.set_offline(True)
    g.reload()
    g.wait_for_function('window.READY')
    g.wait_for_selector('.paper[role=button]')
    print('offline OK',flush=True)
    g.close()
    regressions(b)
    for k in ('plan','think','gather','explain'):
        g=watch(b.new_page(viewport=dict(width=393,height=851),has_touch=True,is_mobile=True))
        g.goto((ROOT/'design/index.html').as_uri())
        g.wait_for_function('window.READY')
        g.tap('[data-new]')
        g.tap('[data-s='+k+']')
        g.wait_for_function('doc.items.length>0&&!replay&&!fly')
        g.screenshot(path=str(out/('mobile_'+k+'.png')))
        assert g.evaluate('cam.z>=.85')
        g.close()
    print('all mobile templates OK',flush=True)

def regressions(b):
    g=watch(b.new_page(viewport=dict(width=1280,height=800)))
    g.goto(srv.base)
    g.wait_for_function('window.READY')
    click=g.click
    J=g.evaluate
    act=lambda a:click('[data-action='+a+']:visible')
    more=lambda a:(click('#bMore'),act(a))
    click('[data-new]')
    click('[data-s=plan]')
    g.wait_for_function("doc.items.length>0&&!replay&&!fly")
    g.mouse.dblclick(*J("()=>{const p=S(80,40);return [p.x,p.y]}"))
    g.fill('#edit','Текст до перезагрузки')
    def reopen():
        g.reload()
        g.wait_for_function('window.READY')
        click('.paper[role=button]')
    reopen()
    assert J("doc.items.some(i=>i.text==='Текст до перезагрузки')")
    click('[data-v=list]')
    g.locator('.mini span').first.click()
    g.keyboard.press('Control+a')
    g.keyboard.insert_text('Запись в списке')
    assert J("""()=>{const data=new DataTransfer();data.setData('text/plain','Текст');const evt=new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true});document.activeElement.dispatchEvent(evt);return !evt.defaultPrevented&&doc.items.length===11}""")
    reopen()
    assert J("doc.items.some(i=>i.text==='Запись в списке')")
    J("pasteText(Array.from({length:201},(_,i)=>'N'+i).join(String.fromCharCode(10)))")
    assert J("doc.items.at(-1).text==='N200'")
    g.keyboard.press('Control+z')
    print('drafts, paste and 201 lines OK',flush=True)
    more('history')
    act('checkpoint')
    g.wait_for_selector('#preview')
    act('close')
    J("addBatch([newCard(0,0,{text:'temporary'})])")
    more('history')
    J("document.querySelector('#time').value=0")
    act('restoreVersion')
    g.wait_for_function('!dialog.open')
    assert J("!doc.items.some(i=>i.text==='temporary')")
    J("pick([doc.items.find(i=>i.t==='card').id])")
    act('details')
    click('#studio summary')
    act('focus')
    assert J('focusItems(doc.items).length===1')
    click('#resume')
    assert J('focusItems(doc.items).length>1')
    J("pick(doc.items.filter(i=>i.t==='card').slice(0,2).map(i=>i.id))")
    act('details')
    act('group')
    J('pick([[...sel][0]])')
    assert J('sel.size===2')
    act('details')
    act('lock')
    count=J('doc.items.length')
    J('bin(sel)')
    assert J('doc.items.length')==count
    print('version, focus, group, lock OK',flush=True)
    from pymupdf import open as open_pdf
    with open_pdf() as pdf:
        pdf.new_page().insert_text((10,20),'PDF test')
        pdf.save(out/'import.pdf')
    more('insert')
    with g.expect_file_chooser() as picker:act('pdf')
    picker.value.set_files(out/'import.pdf')
    g.wait_for_function("doc.items.at(-1).t==='image' && doc.items.at(-1).locked")
    more('insert')
    with g.expect_file_chooser() as picker:act('markdown')
    picker.value.set_files(dict(name='example.md',mimeType='text/markdown',buffer=b'# Tasks\n- [x] ship'))
    g.wait_for_function("doc.items.at(-1).text==='ship'&&doc.items.at(-1).status===2")
    more('share')
    act('publish')
    g.wait_for_function("document.querySelector('#qr')?.naturalWidth>0")
    tablet=watch(b.new_page(viewport=dict(width=393,height=851),has_touch=True,is_mobile=True))
    tablet.goto(g.input_value('#editLink').replace('#edit=', '#pen='))
    tablet.wait_for_function("window.READY&&tool==='pen'")
    act('close')
    tablet.mouse.move(110,390)
    tablet.mouse.down()
    tablet.mouse.move(245,470,steps=9)
    tablet.mouse.up()
    g.wait_for_function("doc.items.at(-1).t==='stroke'")
    tablet.close()
    more('share')
    act('disconnect')
    print('PDF, Markdown, pen link OK',flush=True)
    g.close()

try:
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='chrome')
        try:
            test(browser)
            assert not errors,errors
        except Exception:
            for i,c in enumerate(browser.contexts):
                if c.pages:c.pages[0].screenshot(path=str(out/f'failed{i}.png'))
            raise
        finally:
            browser.close()
finally:
    srv.shutdown()
    srv.server_close()

