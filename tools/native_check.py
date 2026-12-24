"""The page side of the Android app, with a pretended phone behind the bridge and a real sharing server."""
import base64, json, sys, threading, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding="utf-8")
from serve import server, pdf_pages
OUT = Path(sys.argv[1]); bad = []
def ok(n, yes, note=""): print("ok  " if yes else "FAIL", n, note if not yes else "", flush=True); bad.extend([] if yes else [n])
srv = server(0); threading.Thread(target=srv.serve_forever, daemon=True).start()
files, saved, shared, opened, looks, out = {}, [], [], [], [], {}
def call(op, *a):
    if op == "append": files[a[0]] = (b"" if a[2] else files[a[0]]) + base64.b64decode(a[1])
    if op == "save": saved.append(a[1]); return ""
    if op == "share": shared.append(json.loads(a[0]))
    if op == "open": opened.append(a[0])
    if op == "look": looks.append(a[0])
    if op == "pdf":
        l = []
        for n, p in enumerate(pdf_pages(files[a[1]])): out[f"p{n}.jpg"] = base64.b64decode(p["src"].split(",")[1]); l.append(dict(w=p["w"], h=p["h"], url=f"/out/p{n}.jpg"))
        return l
    if op == "http":
        r = urllib.request.Request(a[1], data=None if a[3] is None else a[3].encode(), headers={"X-Prostor": "1", "X-Session": a[2]})
        return urllib.request.urlopen(r, timeout=9).read().decode()
FAKE = """window.ProstorNative={};for(const m of ['append','share','open','look','drop','ready'])ProstorNative[m]=(...a)=>{(window.Q=(window.Q||Promise.resolve()).then(()=>phoneCall(m,...a)))};
for(const m of ['save','pdf','http'])ProstorNative[m]=(n,...a)=>{(window.Q||Promise.resolve()).then(()=>phoneCall(m,n,...a)).then(v=>nativeReply(n,true,v),e=>nativeReply(n,false,String(e)))};"""
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome"); c = b.new_context(viewport={"width": 393, "height": 780}, has_touch=True, is_mobile=True); g = c.new_page(); g.set_default_timeout(8000); J = g.evaluate
    g.on("pageerror", lambda e: ok("page error " + str(e), False)); g.expose_function("phoneCall", call); g.add_init_script(FAKE)
    g.route("**/out/*", lambda r: r.fulfill(body=out[r.request.url.split("/")[-1]], content_type="image/jpeg"))
    g.goto(srv.base); g.wait_for_function("window.READY"); time.sleep(.3)
    J("nativeInsets(30,16)"); ok("insets reach the layout", J("getComputedStyle($('top')).top") == "38px", J("getComputedStyle($('top')).top"))
    ok("nothing to go back to on the first screen", J("nativeBack()") is False)
    g.tap("[data-new]"); g.tap("[data-s=plan]"); g.wait_for_function("doc.items.length>5&&!replay&&!fly"); ok("status bar icons follow the page", looks[0] is False and True in looks)
    g.screenshot(path=str(OUT / "n_board.png"))
    J("ex.fmt='pdf';ex.what='all';runExport()"); g.wait_for_function("/Загрузки/.test($('toast').textContent)"); ok("PDF is saved whole", saved[-1].endswith(".pdf") and files[saved[-1]].startswith(b"%PDF") and b"%%EOF" in files[saved[-1]][-20:]); g.screenshot(path=str(OUT / "n_saved.png"))
    g.tap("#toast button"); time.sleep(.3); ok("and can be sent", shared and shared[-1] == [saved[-1]])
    J("actions.share()"); g.screenshot(path=str(OUT / "n_share.png")); g.tap("[data-action=sendCopy]"); [g.wait_for_timeout(100) for _ in range(60) if len(shared) < 2]; ok("a copy of the board is sent", shared[-1][0].endswith(".prostor") and json.loads(files[shared[-1][0]])["board"]["items"])
    import pymupdf
    with pymupdf.open() as d:
        for n in range(3): d.new_page().insert_text((50, 90), f"Page {n}", fontsize=40)
        raw = d.tobytes()
    n = J("doc.items.length"); out["x"] = raw
    J("nativeShared([{url:'/out/x',file:'x',name:'a.pdf',type:'application/pdf'}])"); g.wait_for_function(f"doc.items.length==={n + 3}"); ok("shared PDF becomes three pages", J("doc.items.at(-1).locked&&doc.items.at(-1).src.startsWith('data:image/jpeg')"))
    order = []
    J("pick([doc.items[0].id]);actions.details()"); order.append(J("[nativeBack(),dialog.open]")); order.append(J("[nativeBack(),sel.size]")); J("$('bMore').click()"); order.append(J("[nativeBack(),$('panel').hidden]")); J("setView('list')"); order.append(J("[nativeBack(),view]")); J("setTool('pen')"); order.append(J("[nativeBack(),tool]")); J("lookUp()"); order.append(J("[nativeBack(),away]"))
    ok("back closes one thing at a time", order == [[True, False], [True, 0], [True, True], [True, "board"], [True, "select"], [True, False]], order); J("nativeBack()"); g.wait_for_function("!doc"); ok("then leads to the library", J("nativeBack()") is False)
    J("nativeNote('Купить лампу')"); g.wait_for_selector("#thought"); ok("shared text waits in a new note", g.input_value("#thought") == "Купить лампу"); g.screenshot(path=str(OUT / "n_note.png")); J("dialog.close()")
    copy = files[shared[-1][0]]; out["y"] = copy; k = J("boards().then(l=>l.length)"); J("nativeShared([{url:'/out/y',file:'y',name:'План.prostor',type:'application/octet-stream'}])"); time.sleep(1); ok("a sent board opens", J("boards().then(l=>l.length)") == k + 1 or J("!!doc&&doc.items.length>5"))
    h = b.new_page(); h.goto(srv.base); h.wait_for_function("window.READY"); h.click("[data-new]"); h.evaluate("addBatch([newCard(0,0,{text:'с компьютера'})]);actions.share().then(()=>actions.publish())"); h.wait_for_function("document.querySelector('#editLink')?.value"); link = h.input_value("#editLink"); h.evaluate("dialog.close()")
    J("dialog.close()"); J("home()"); g.wait_for_function("!doc"); J("actions.share()"); g.fill("#joinLink", link); g.tap("[data-action=joinBoard]"); g.wait_for_function("!!live&&doc.items.some(i=>i.text==='с компьютера')"); J("addBatch([newCard(0,300,{text:'с телефона'})])"); h.wait_for_function("doc.items.some(i=>i.text==='с телефона')"); ok("phone and computer share a board", True)
    J("(()=>{const a=document.createElement('a');a.href='https://example.org/';a.target='_blank';a.click()})()"); time.sleep(.3); ok("links go to the phone's browser", opened == ["https://example.org/"], opened)
    b.close()
print("FAILED" if bad else "ALL OK", bad or ""); srv.shutdown()
