"""Drives the prototype in Chrome from file://, like a person would.

Three independent parts: run them side by side.  python tools/check.py <outdir> desk|load|phone"""
import sys
sys.stdout.reconfigure(encoding="utf-8")
from pathlib import Path
from playwright.sync_api import sync_playwright
R = Path(__file__).resolve().parent.parent; OUT = Path(sys.argv[1]); PART = sys.argv[2]; OUT.mkdir(exist_ok=True, parents=True)
URL = (R / "design/index.html").as_uri(); bad = []
def ok(n, c, x=""):
    print("ok  " if c else "FAIL", n, x, flush=True)
    if not c: bad.append(n)
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    c = b.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True); g = c.new_page()
    g.on("pageerror", lambda e: ok("page error", False, str(e))); g.on("console", lambda m: m.type == "error" and ok("console", False, m.text))
    def shot(n): g.wait_for_timeout(900); g.screenshot(path=str(OUT / f"{n}.png"))
    J = g.evaluate
    if PART == "desk":
        g.goto(URL); g.wait_for_function("window.READY"); g.wait_for_timeout(1500); shot("01_home")
        g.click("[data-new]"); J("prefs.mode='day';dress()"); shot("02_start"); J("prefs.mode='dusk';dress()"); shot("17_start_dark"); J("prefs.mode='day';dress()"); g.set_viewport_size({"width": 1280, "height": 620}); shot("16_low"); ok("start fits a low window", J("(()=>{const r=$('start').getBoundingClientRect();return r.top>60&&r.bottom<innerHeight-6})()")); g.set_viewport_size({"width": 1440, "height": 900}); g.wait_for_timeout(200)
        g.click("[data-s=plan]"); g.wait_for_timeout(1700); ok("template", J("doc.items.length") == 11, J("doc.items.length")); shot("03_plan")
        n = J("doc.items.length")
        # pen
        g.keyboard.press("p"); g.mouse.move(420, 640); g.mouse.down()
        for i in range(40): g.mouse.move(420 + i * 8, 640 + (30 if i % 8 < 4 else -30))
        g.mouse.up(); ok("pen", J("doc.items.at(-1).t") == "stroke")
        g.keyboard.press("Control+z"); ok("undo", J("doc.items.length") == n); g.keyboard.press("Control+Shift+z"); ok("redo", J("doc.items.length") == n + 1)
        # eraser
        g.keyboard.press("e"); g.mouse.move(500, 560); g.mouse.down(); g.mouse.move(500, 720, steps=8); g.mouse.up(); ok("eraser", J("doc.items.length") == n); g.keyboard.press("Control+z"); ok("undo eraser", J("doc.items.length") == n + 1)
        # card, typed text, tab makes a tied neighbour
        g.keyboard.press("c"); g.mouse.click(400, 760); g.wait_for_timeout(100); g.keyboard.type("Позвонить мастеру"); g.keyboard.press("Tab"); g.wait_for_timeout(100); g.keyboard.type("Купить краску"); g.keyboard.press("Escape")
        ok("card+tab", J("doc.items.filter(i=>i.text==='Купить краску').length") == 1 and J("doc.items.at(-1).t") == "arrow", J("doc.items.slice(-3).map(i=>i.t+':'+(i.text||''))"))
        g.keyboard.press("Escape")
        # text tool
        k = J("doc.items.length"); g.keyboard.press("t"); g.mouse.click(300, 300); g.wait_for_timeout(120); g.keyboard.type("Заметка"); g.keyboard.press("Escape"); ok("text", J("doc.items.at(-1).text") == "Заметка"); g.keyboard.press("Control+z"); ok("undo text", J("doc.items.length") == k, J("doc.items.length")); 
        g.keyboard.press("t"); g.mouse.click(300, 300); g.wait_for_timeout(120); g.keyboard.press("Escape"); ok("empty text gone", J("doc.items.length") == k)
        # drag: moves, arrow follows
        J("fit(1)"); g.wait_for_timeout(300); q = J("(()=>{const i=doc.items.find(i=>i.text==='Первый шаг');const s=S(i.x+40,i.y+40);return [s.x,s.y,i.x]})()")
        g.mouse.move(q[0], q[1]); g.mouse.down(); g.mouse.move(q[0] - 60, q[1] + 90, steps=6); g.mouse.up(); ok("drag", J("doc.items.find(i=>i.text==='Первый шаг').x") < q[2]); shot("04_selected")
        # status dot lights a lamp
        q = J("(()=>{const s=statusSpot(doc.items.find(i=>i.text==='Первый шаг'));const o=S(s.x,s.y);return [o.x,o.y]})()"); g.mouse.click(*q); ok("done", J("lampsLit()") == 1); g.keyboard.press("Escape")
        # drag from + into the void makes a card
        k = J("doc.items.length"); J("pick([doc.items.find(i=>i.text==='Готово, когда…').id])"); q = J("(()=>{const g=grow(single())[1];const s=S(g.x,g.y);return [s.x,s.y]})()"); g.mouse.move(*q); g.mouse.down(); g.mouse.move(q[0], q[1] + 150, steps=5); g.mouse.up(); g.wait_for_timeout(80); g.keyboard.type("Праздник"); g.keyboard.press("Escape"); ok("pull a card", J("doc.items.length") == k + 2, J("doc.items.length") - k)
        # paste a list
        k = J("doc.items.length"); J("""(()=>{const d=new DataTransfer();d.setData('text/plain','- молоко\\n- [x] хлеб\\n3) чай');dispatchEvent(new ClipboardEvent('paste',{clipboardData:d}))})()"""); ok("paste list", J("doc.items.slice(-3).map(i=>i.text+i.status).join()") == "молоко0,хлеб2,чай0", J("doc.items.slice(-3).map(i=>i.text+i.status).join()"))
        ok("list lands on free space", J("(()=>{const n=doc.items.slice(-3);return n.every(a=>!doc.items.some(b=>!n.includes(b)&&meets(bounds(doc,b),a)))})()"))
        J("fit(1)"); g.wait_for_timeout(300); g.click("[data-v=cols]"); shot("05_cols"); g.click(".col[data-s='0'] .add"); g.keyboard.type("Из колонки"); g.keyboard.press("Enter"); ok("inline add", J("doc.items.at(-1).text") == "Из колонки"); g.click("[data-v=list]"); shot("06_list"); g.click("[data-v=board]")
        # a free arrow, search, two tabs
        J("fit(1)"); g.wait_for_timeout(300); k = J("doc.items.length"); q = J("(()=>{const i=doc.items.find(i=>i.text==='чай');const s=S(i.x+60,i.y+60);return [s.x,s.y]})()"); g.keyboard.press("a"); g.mouse.move(*q); g.mouse.down(); g.mouse.move(q[0] + 330, q[1] + 10, steps=5); g.mouse.up(); ok("free arrow", J("doc.items.length") == k + 1 and J("!doc.items.at(-1).b.id")); g.keyboard.press("Control+z")
        g.keyboard.press("Control+f"); g.keyboard.type("краск"); g.wait_for_timeout(500); shot("14_find"); ok("find", J("single().text") == "Купить краску"); g.keyboard.press("Escape")
        g.keyboard.press("p"); g.keyboard.down("Shift"); g.mouse.move(900, 780); g.mouse.down(); g.mouse.move(1000, 800, steps=6); g.mouse.up(); g.keyboard.up("Shift"); ok("straight line", J("doc.items.at(-1).pts.length") == 6); g.keyboard.press("Control+z"); g.keyboard.press("v")
        J("flush()"); g.wait_for_timeout(300); g2 = c.new_page(); g2.goto(URL); g2.wait_for_function("window.READY"); g2.click(".paper[role=button]"); g2.evaluate("doc.begin();doc.add(newCard(0,2000,{text:'из второй вкладки'}));doc.commit();flush()"); g2.wait_for_timeout(300); J("doc.begin();doc.add(newCard(0,2000,{text:'из первой'}));doc.commit();flush()"); g.wait_for_timeout(300)
        bs = J("db('boards','readonly',s=>s.getAll()).then(l=>l.map(b=>b.items.map(i=>i.text).filter(t=>/^из (вт|п)/.test(t)).join()))"); ok("two tabs keep both", sorted(bs) == ["из второй вкладки", "из первой"], bs); g2.close(); g.bring_to_front(); J("db('boards','readwrite',s=>s.delete(doc.board.id==='none'?'':'none'))")
        J("doc.undo()")
        # exports
        J("doc.begin();doc.add({id:uid(),t:'frame',x:-60,y:-160,w:900,h:500,title:'Начало',at:Date.now()});doc.add({id:uid(),t:'frame',x:880,y:-160,w:900,h:500,title:'Итог',at:Date.now()});doc.commit();fit(1)"); g.wait_for_timeout(200)
        for f in ("pdf", "png", "svg"):
            J("closePanel()"); g.click("#bExport"); g.click(f"[data-p=what] [data-v={'frames' if f == 'pdf' else 'all'}]"); g.click(f"[data-p=fmt] [data-v={f}]")
            if f == "pdf": shot("07_export")
            with g.expect_download() as d: g.click("[data-go=export]")
            d.value.save_as(str(OUT / f"out.{f}")); ok("export " + f, (OUT / f"out.{f}").stat().st_size > 3000, (OUT / f"out.{f}").stat().st_size)
            g.wait_for_timeout(500)
        with g.expect_download() as d: g.click("[data-go=copy]")
        d.value.save_as(str(OUT / "copy.prostor"))
        J("closePanel()"); g.click("#bPlace"); shot("08_place"); J("closePanel();lookUp()"); shot("15_day_lamp"); J("lookDown()"); J("prefs.mode='dusk';dress();closePanel()"); shot("09_evening")
        g.click("#bShow"); g.wait_for_timeout(1000); shot("10_show"); g.keyboard.press("ArrowRight"); g.wait_for_timeout(1000); g.keyboard.press("ArrowRight"); g.wait_for_timeout(700); ok("show ends", J("showing===null"))
        # reload: still there
        k = J("doc.items.length"); g.wait_for_timeout(700); g.reload(); g.wait_for_function("window.READY"); g.wait_for_timeout(600); shot("11_home2"); g.click(".paper[role=button]"); ok("persist", J("doc.items.length") == k)
        g.click("#bHome"); g.wait_for_timeout(300); g.set_input_files("#copyFile", str(OUT / "copy.prostor")); g.wait_for_timeout(700); ok("open copy", J("doc && doc.items.length") == k, J("doc && doc.items.length"))
        # finish
        g.click("#bPlace"); g.click("[data-go=finish]"); g.wait_for_function("away", timeout=40000); g.wait_for_timeout(5500); shot("12_finish"); ok("finish text", "Мансарда" in g.inner_text("#lookText"), g.inner_text("#lookText")); g.mouse.click(700, 400); g.wait_for_timeout(300); ok("back", not J("away"))
    if PART == "load":
        g.goto(URL); g.wait_for_function("window.READY")
        g.click("[data-new]"); J("prefs.mode='dusk'")
        for pl in ("cafe", "attic", "terrace"):
            J(f"doc.board.place='{pl}';doc.board.done=0;dress();lookUp()"); g.wait_for_timeout(1500); J("Place.light(3)"); shot("13_" + pl); J("lookDown()")
        # load
        r = J("""async()=>{const it=[];for(let i=0;i<5000;i++){const pts=[];for(let k=0;k<40;k++)pts.push(k*3,20+Math.sin(k/3+i)*18,.5);it.push({id:'s'+i,t:'stroke',x:(i%100)*130,y:Math.floor(i/100)*60,w:120,h:40,pts,size:4,color:'ink',at:i})}for(let i=0;i<500;i++)it.push(newCard((i%25)*240,3200+Math.floor(i/25)*150,{text:'Карточка '+i}));
          open({id:'load',title:'Нагрузка',place:'garden',items:it,created:1,updated:1});const m={};{const t=[];for(let i=0;i<20;i++){const a=performance.now();ctx.clearRect(0,0,9,9);ctx.getImageData(0,0,1,1);t.push(performance.now()-a)}t.sort((a,b)=>a-b);m.readback=+t[10].toFixed(1)}for(const [n,z] of [['all',.08],['mid',.35],['near',1]]){cam={x:0,y:0,z};const f0=performance.now();render();ctx.getImageData(0,0,1,1);const first=+(performance.now()-f0).toFixed(1);const t=[];for(let i=0;i<30;i++){cam.x+=3;const a=performance.now();render();ctx.getImageData(0,0,1,1);t.push(performance.now()-a)}t.sort((a,b)=>a-b);m[n]=[+t[15].toFixed(1),+t[29].toFixed(1),first,drawn]}doc.board.id='x';doc.onchange=()=>{};unsaved=false;clearTimeout(saveT);doc=null;return m}""")
        print("load, ms per frame [median, worst, first paint, objects]:", r); c.close()
    if PART == "phone":
        # phone
        c = b.new_context(viewport={"width": 393, "height": 851}, device_scale_factor=2, has_touch=True, is_mobile=True); c.set_default_timeout(8000); g = c.new_page(); J = g.evaluate
        g.on("pageerror", lambda e: ok("phone error", False, str(e))); g.goto(URL); g.wait_for_function("window.READY"); g.wait_for_timeout(1200); shot("20_phone_home"); g.tap("[data-new]"); shot("21_phone_start"); ok("start fits", J("(()=>{const r=$('start').getBoundingClientRect();return r.top>96&&r.bottom<$('tools').getBoundingClientRect().top})()")); g.set_viewport_size({"width": 393, "height": 690}); shot("28_phone_low"); ok("start fits under the address bar", J("(()=>{const r=$('start').getBoundingClientRect();return r.top>96&&r.bottom<$('tools').getBoundingClientRect().top})()")); g.set_viewport_size({"width": 393, "height": 851}); g.wait_for_timeout(200); g.tap("[data-s=think]"); g.wait_for_timeout(1700); J("prefs.mode='day';dress()"); shot("22_phone_think"); ok("tools fit", J("[...document.querySelectorAll('#tools button')].every(b=>b.getBoundingClientRect().right<=innerWidth-8)")); ok("card readable", J("cam.z") > .4, J("cam.z")); g.tap("#tools [data-t=pen]"); shot("23_phone_pen"); g.wait_for_timeout(100)
        s = c.new_cdp_session(g); T = lambda t, pts: s.send("Input.dispatchTouchEvent", {"type": t, "touchPoints": [{"x": x, "y": y, "id": i} for i, (x, y) in enumerate(pts)]})
        k = J("doc.items.length"); T("touchStart", [(100, 600)]); [T("touchMove", [(100 + i * 8, 600 - i * 4)]) for i in range(20)]; T("touchEnd", []); ok("finger draws", J("doc.items.length") == k + 1)
        z = J("cam.z"); T("touchStart", [(150, 400)]); T("touchStart", [(150, 400), (250, 400)]); [T("touchMove", [(150 - i * 5, 400), (250 + i * 5, 400)]) for i in range(12)]; T("touchEnd", []); ok("pinch", J("cam.z") > z * 1.5 and J("doc.items.length") == k + 1, J("cam.z") / z)
        J("fit(1)"); g.wait_for_timeout(200); g.tap("#bMore"); shot("27_phone_more"); g.tap("[data-m=bPlace]"); shot("24_phone_place"); J("closePanel()"); g.tap("[data-v=cols]"); shot("25_phone_cols"); J("setView('board');setTool('select');pick([doc.items.find(i=>i.t==='card').id])"); shot("26_phone_sel"); ok("delete in reach", J("(()=>{const r=document.querySelector('#sel [data-a=del]').getBoundingClientRect();return r.right<=innerWidth-8})()")); ok("selection bar clear", J("(()=>{const r=$('sel').getBoundingClientRect();return r.top>110&&r.bottom<$('tools').getBoundingClientRect().top&&r.left>=0&&r.right<=innerWidth})()"));
    b.close()
print("FAILED:", bad or "nothing")
