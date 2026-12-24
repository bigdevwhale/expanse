"""Bars, cards and columns must not cover each other on a phone, upright and on its side.  python tools/layout_check.py <outdir>"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding="utf-8")
R = Path(__file__).resolve().parent.parent; OUT = Path(sys.argv[1]); OUT.mkdir(exist_ok=True, parents=True); bad = []
def ok(n, yes, note=""): print("ok  " if yes else "FAIL", n, note if not yes else "", flush=True); bad.extend([] if yes else [n])
# Visible bars that overlap each other or leave the screen.
CLASH = """()=>{const top=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-t'))||0,out=[];
const l=['#bHome','#title','#views','#bMore','#tools','#zoom','#sel','#opts','#mapView'].map(s=>[s,document.querySelector(s)]).filter(([,e])=>e&&!e.hidden&&e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden').map(([s,e])=>[s,e.getBoundingClientRect()]);
for(const [s,r] of l)if(r.top<top-1||r.left<-1||r.right>innerWidth+1||r.bottom>innerHeight+1)out.push(s+' off screen');
l.forEach(([s,a],i)=>l.slice(i+1).forEach(([t,b])=>{if(a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1)out.push(s+' x '+t)}));return out}"""
# Cards hidden by the bars that are always there.
UNDER = """()=>{const v=$('views').getBoundingClientRect(),t=$('tools').getBoundingClientRect();return doc.items.filter(i=>i.t==='card').filter(i=>{const a=S(i.x,i.y),b=S(i.x+i.w,i.y+i.h);return a.y<v.bottom||(narrow()?b.y>t.top:a.x<t.right)||b.y>innerHeight||b.x>innerWidth}).map(i=>i.text)}"""
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    for w, h, top, low in [(393, 851, 27, 16), (360, 740, 24, 16), (823, 392, 27, 16), (780, 360, 24, 16)]:
        n = f"{w}x{h}"; c = b.new_context(viewport=dict(width=w, height=h), has_touch=True, is_mobile=True); g = c.new_page(); g.set_default_timeout(8000); J = g.evaluate
        g.on("pageerror", lambda e: ok("page error " + str(e), False)); g.goto((R / "design/index.html").as_uri()); g.wait_for_function("window.READY")
        J("([t,b])=>{const s=document.documentElement.style;s.setProperty('--safe-t',t+'px');s.setProperty('--safe',b+'px');prefs.map=true;prefs.mode='day';dispatchEvent(new Event('resize'))}", [top, low]); g.wait_for_timeout(300)
        r = J("['h1','#quick','#browse','.paper'].map(s=>{const r=document.querySelector(s).getBoundingClientRect();return [r.top,r.bottom]})"); ok(n + " first screen", r[0][0] >= top - 1 and r[0][1] <= r[1][0] + 1 and r[2][1] <= r[3][0] + 1, r); g.screenshot(path=str(OUT / f"l_{n}_home.png"))
        g.tap("[data-new]"); g.wait_for_timeout(900); ok(n + " start", not J(CLASH), J(CLASH)); g.screenshot(path=str(OUT / f"l_{n}_start.png"))
        g.tap("[data-s=think]"); g.wait_for_function("doc.items.length>5&&!replay&&!fly"); g.wait_for_timeout(300); ok(n + " template is clear of the bars", not J(UNDER), J(UNDER))
        ok(n + " map is shown", g.locator("#mapView").is_visible()); J("fit(1)"); g.wait_for_timeout(300); ok(n + " fit is clear of the bars", not J(UNDER), J(UNDER)); ok(n + " bars", not J(CLASH), J(CLASH))
        J("pick([doc.items.find(i=>i.t==='card').id])"); g.wait_for_timeout(200); ok(n + " card actions", g.locator("#sel").is_visible() and not J(CLASH), J(CLASH)); g.screenshot(path=str(OUT / f"l_{n}_sel.png"))
        if w > 760: ok(n + " every action fits", J("$('sel').scrollWidth<=$('sel').clientWidth+1"), J("[$('sel').scrollWidth,$('sel').clientWidth]"))
        # a double tap puts the caret at the end, typing adds to the text
        J("pick([])"); q = J("(()=>{const i=doc.items.find(i=>i.text==='Для кого'),s=S(i.x+30,i.y+26);return [s.x,s.y]})()"); g.touchscreen.tap(*q); g.touchscreen.tap(*q); g.wait_for_timeout(500)
        ok(n + " caret at the end", J("[!!editing,$('edit').selectionStart,$('edit').selectionEnd]") == [True, 8, 8], J("[!!editing,$('edit').selectionStart,$('edit').selectionEnd]")); ok(n + " no map while typing", not g.locator("#mapView").is_visible())
        g.set_viewport_size(dict(width=w, height=int(h * .62 if h > 500 else 170))); g.wait_for_timeout(300); r = J("(()=>{const r=$('edit').getBoundingClientRect(),t=$('views'),k=$('tools').getBoundingClientRect(),v=getComputedStyle(t).visibility!=='hidden';return [r.top>=(v?t.getBoundingClientRect().bottom:0),r.top+20<(narrow()?k.top:innerHeight)]})()"); ok(n + " text stays above the keyboard", all(r), r); g.screenshot(path=str(OUT / f"l_{n}_keys.png"))
        g.set_viewport_size(dict(width=w, height=h)); g.keyboard.type("!"); g.keyboard.press("Escape"); ok(n + " typing adds", J("doc.items.some(i=>i.text==='Для кого!')"))
        J("setTool('pen')"); g.wait_for_timeout(200); ok(n + " pen options", not J(CLASH) and not g.locator("#mapView").is_visible(), J(CLASH)); g.screenshot(path=str(OUT / f"l_{n}_pen.png")); J("setTool('select')")
        J("setView('cols')"); g.wait_for_timeout(200); r = J("[$('data').getBoundingClientRect().top>=$('views').getBoundingClientRect().bottom,$('data').getBoundingClientRect().left>=(narrow()?0:$('tools').getBoundingClientRect().right),(()=>{const b=document.querySelector('.mini .properties'),r=document.createRange();r.selectNodeContents(b);return r.getClientRects().length===1&&r.getBoundingClientRect().height<24})()]"); ok(n + " columns", all(r), r); g.screenshot(path=str(OUT / f"l_{n}_cols.png")); J("setView('board')")
        J("$('bMore').click()"); g.wait_for_timeout(300); r = J("(()=>{const r=$('panel').getBoundingClientRect();return [r.top,r.bottom,innerHeight]})()"); ok(n + " menu", r[0] >= top and r[1] <= r[2] + 1, r); g.screenshot(path=str(OUT / f"l_{n}_menu.png")); c.close()
    b.close()
print("FAILED" if bad else "ALL OK", bad or ""); sys.exit(bool(bad))
