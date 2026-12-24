"""Sharing: two people and a viewer on one board, through the real local server. Parts: people | storm | weight."""
import random, sys, threading, time
sys.stdout.reconfigure(encoding="utf-8")
from playwright.sync_api import sync_playwright
from serve import server
bad = []
def ok(name, yes, note=""):
    print(("ok   " if yes else "FAIL ") + name, note, flush=True); bad.extend([] if yes else [name])
def wait(g, js, name, t=8000):
    try: g.wait_for_function(js, timeout=t); ok(name, True)
    except Exception: ok(name, False, str(g.evaluate("live&&{seq:live.seq,offline:live.offline,can:canSync(live),bar:$('sessionBar')?.textContent}")))
srv = server(0); threading.Thread(target=srv.serve_forever, daemon=True).start()
def page(b, **k):
    g = b.new_context(viewport={"width": 1280, "height": 800}, **k).new_page(); g.set_default_timeout(12000); g.on("pageerror", lambda e: ok("page error " + str(e), False)); return g
def watch(g): g.evaluate("()=>{window.ERRS=[];const f=sync;window.LAST=[];sync=async s=>{const rec={t:Math.round(performance.now())};LAST.push(rec);if(LAST.length>4)LAST.shift();try{const r=await f(s);rec.done=Math.round(performance.now()-rec.t);return r}catch(e){ERRS.push(e.stack.slice(0,300));throw e}}}")
def host(b):
    g = page(b); g.goto(srv.base); g.wait_for_function("window.READY"); g.click("[data-new]"); g.evaluate("addBatch([newCard(0,0,{text:'A1'}),newCard(300,0,{text:'A2'}),newCard(600,0,{text:'A3'})])")
    g.evaluate("actions.share().then(()=>actions.publish())"); g.wait_for_function("dialog.open&&document.querySelector('#editLink')"); l = g.input_value("#editLink"), g.input_value("#readOnly"); g.evaluate("dialog.close()"); watch(g); return (g, *l)
def join(b, link):
    g = page(b); g.goto(link); g.wait_for_function("window.READY&&!!live"); watch(g); return g
T = "JSON.stringify(doc.items.map(i=>i.text))"
def people(b):
    a, edit, view = host(b); h = join(b, edit); v = join(b, view)
    a.evaluate("pick([doc.items[0].id]);change(i=>i.x+=50)"); x = a.evaluate("doc.items[0].x"); wait(h, f"doc.items[0].x==={x}", "a move reaches the guest")
    h.evaluate("addBatch([newCard(0,600,{text:'B1'})])"); wait(a, "doc.items.some(i=>i.text==='B1')", "guest card reaches host"); wait(v, "doc.items.some(i=>i.text==='B1')", "and the viewer")
    ok("selection and undo survive a remote change", a.evaluate("sel.size===1&&doc.undoStack.length===2"), a.evaluate("[sel.size,doc.undoStack.length]"))
    h.evaluate("pick([doc.items[0].id]);change(i=>i.color='red')"); wait(a, "doc.items[0].color==='red'", "guest colours the card the host moved")
    x = a.evaluate("doc.items[0].x"); a.evaluate("$('bUndo').click()"); ok("undo takes back only own move", a.evaluate("[doc.items[0].x,doc.items[0].color]") == [x - 50, "red"]); wait(h, f"doc.items[0].x==={x-50}&&doc.items[0].color==='red'", "undo reaches the guest")
    a.evaluate("pick([doc.items[1].id]);change(i=>i.x+=9)"); x = a.evaluate("doc.items[1].x"); h.wait_for_function(f"doc.items[1].x==={x}"); h.evaluate("pick([doc.items[1].id]);bin(sel)"); wait(a, "!doc.items.some(i=>i.text==='A2')&&sel.size===0", "deleted card leaves the host's selection")
    a.evaluate("doc.undo()"); ok("undo of a move does not revive a deleted card", not a.evaluate("doc.items.some(i=>i.text==='A2')"))
    h.evaluate("doc.undo()"); wait(a, "doc.items.some(i=>i.text==='A2')", "guest's own undo brings it back to everybody")
    a.evaluate("pick([doc.items.find(i=>i.text==='A3').id]);change(i=>i.text='от А')"); h.evaluate("pick([doc.items.find(i=>i.text==='A3').id]);change(i=>i.text='от Б')"); wait(a, "['от А','от Б'].every(t=>doc.items.some(i=>i.text===t))", "same text at once: both kept"); wait(h, "['от А','от Б'].every(t=>doc.items.some(i=>i.text===t))", "on both sides")
    a.evaluate("doc.begin();{const i=doc.items[0];doc.touch(i);doc.remove(i);doc.add(i)}doc.commit()"); time.sleep(1.5); ok("order of layers is shared", a.evaluate(T) == h.evaluate(T) == v.evaluate(T))
    a.evaluate("pick([doc.items[0].id]);change(i=>i.group='g');"); h.wait_for_function("doc.items[0].group==='g'"); a.evaluate("change(i=>{delete i.group})"); wait(h, "!doc.items[0].group", "a removed property is removed for others")
    a.evaluate("keep('prostor-me',{name:'Марина'})"); a.mouse.move(640, 300); a.mouse.move(700, 420); wait(h, "[...document.querySelectorAll('.peer')].some(e=>e.textContent==='Марина')", "guest sees the host's named pointer")
    time.sleep(1.2); p = h.evaluate("(()=>{const q=[...Peers.list.values()].find(q=>q.name==='Марина'),e=q.el.getBoundingClientRect(),s=S(q.tx,q.ty);return [e.x-s.x,e.y-s.y]})()"); ok("pointer stands on its place", max(map(abs, p)) < 3, p); h.screenshot(path=sys.argv[2] + "/peer.png")
    n = h.evaluate("boards().then(l=>l.length)")
    for _ in range(3): h.reload(); h.wait_for_function("window.READY&&!!live"); time.sleep(.8)
    ok("guest reload makes no copies", h.evaluate("boards().then(l=>l.length)") == n)
    h.evaluate("location.hash='';stopShare();addBatch([newCard(0,900,{text:'личное'})]);flush()"); time.sleep(.5); h.goto(edit); h.reload(); h.wait_for_function("window.READY&&!!live"); time.sleep(1)
    ok("private edits stay in a separate copy", h.evaluate("boards().then(l=>l.length)") == n + 1 and not a.evaluate("doc.items.some(i=>i.text==='личное')"))
    a.evaluate("addBatch([newCard(0,1200,{text:'до перезагрузки'})]);flush()"); a.reload(); a.wait_for_function("window.READY"); h.evaluate("addBatch([newCard(0,1500,{text:'пока хозяина не было'})])"); time.sleep(.8); a.click(".paper[role=button]"); wait(a, "!!live&&['до перезагрузки','пока хозяина не было'].every(t=>doc.items.some(i=>i.text===t))", "host returns after a reload with everything"); wait(h, "doc.items.some(i=>i.text==='до перезагрузки')", "and the guest gets the host's last card")
    time.sleep(1.2); ok("all boards are equal at the end", a.evaluate(T) == h.evaluate(T) == v.evaluate(T), (a.evaluate("doc.items.length"), h.evaluate("doc.items.length"), v.evaluate("doc.items.length")))
    ok("a viewer cannot write", v.evaluate("service('sync','{\"seq\":1}',{'X-Session':live.token}).then(()=>false,()=>true)"))
    ok("a broken patch changes nothing", a.evaluate("service('sync',JSON.stringify({seq:live.seq,del:[doc.items[0].id],set:[5]}),{'X-Session':live.token}).then(()=>false,()=>true)") and a.evaluate("service('sync?seq=0',undefined,{'X-Session':live.token}).then(r=>r.patch.set.length===doc.items.length)"))
STORM = """async([seed,ms])=>{let s=seed;const r=n=>(s=(s*16807)%2147483647)%n,end=performance.now()+ms;let k=0;while(performance.now()<end){
 const l=doc.items.filter(i=>i.t==='card'),i=l[r(l.length)],what=r(9);k++;
 if(what<3||l.length<6)addBatch([newCard(r(3000),r(2000),{text:seed+'-'+k})]);
 else if(what===3){pick([i.id]);bin(sel)} else if(what===4)doc.undo(); else if(what===5)doc.redo();
 else if(what===6){const j=l[r(l.length)];if(i!==j){doc.begin();doc.add({id:uid(),t:'arrow',a:{id:i.id},b:{id:j.id},color:'ink',at:Date.now()});doc.commit()}}
 else if(what===7){doc.begin();doc.touch(i);doc.items.splice(doc.items.indexOf(i),1);doc.items.push(i);i.x+=1;doc.commit()}
 else{pick([i.id]);change(o=>{o.x+=r(90)-40;if(r(2))o.color=COLORS[r(COLORS.length)]})}
 await new Promise(f=>setTimeout(f,40+r(200)))}return k}"""
def storm(b):
    a, edit, view = host(b); l = [a, join(b, edit), join(b, edit)]; v = join(b, view)
    for g, s in zip(l, [int(x)*int(sys.argv[3] if len(sys.argv) > 3 else 1) for x in (11, 222, 3333)]): g.evaluate("([c,a])=>{window.K=null;(" + STORM + ")(a).then(k=>K=k,e=>K='ERR '+e)}", [0, [s, 11000]])
    for g in l: g.wait_for_function("window.K!==null", timeout=30000)
    print("errors:", [g.evaluate("[ERRS.length,ERRS[0],live?.offline,canSync(live)]") for g in (*l, v)])
    print("changes made:", [g.evaluate("K") for g in l]); full = "JSON.stringify(doc.items.map(i=>{const {link,...o}=i;return Object.keys(o).sort().map(k=>[k,o[k]])}))"
    t0 = time.time(); state = "({seq:live.seq,n:doc.items.length,base:live.base.items.length,off:live.offline,can:canSync(live),pend:!!diff(live.base,publicData(doc.board)),last:LAST,now:Math.round(performance.now()),act:!!act,ed:!!editing,rep:!!replay,show:!!showing,dlg:dialog.open,ae:document.activeElement.tagName})"
    while time.time() - t0 < 8:
        got = [g.evaluate(full) for g in (*l, v)]
        if len(set(got)) == 1 and not any(g.evaluate("!!diff(live.base,publicData(doc.board))") for g in l): break
        time.sleep(.3)
    took = round(time.time() - t0, 1); ok("after a storm all four boards are identical", len(set(got)) == 1, f"{took} s"); ok("and settle within 3 s", took < 3, "" if took < 3 else [g.evaluate(state) for g in (*l, v)])
    ok("no arrow hangs in the air", a.evaluate("doc.items.every(i=>i.t!=='arrow'||doc.map.has(i.a.id)&&doc.map.has(i.b.id))"))
def weight(b):
    a, edit, _ = host(b); h = join(b, edit)
    a.evaluate("""()=>{window.LOG=[];const f=window.fetch;window.fetch=async(u,o)=>{if(/sync/.test(u)&&o?.body)LOG.push(o.body.length);return f(u,o)};const c=document.createElement('canvas');c.width=1100;c.height=1500;const g=c.getContext('2d'),l=[];for(let k=0;k<20;k++){g.fillStyle='#fff';g.fillRect(0,0,1100,1500);g.fillStyle='#222';g.font='20px serif';for(let y=60;y<1450;y+=28)g.fillText(('Страница '+k+' строка '+y+' обычный текст учебника ').repeat(3),50,y,1000);l.push({id:uid(),t:'image',src:c.toDataURL('image/jpeg',.9),x:0,y:k*1100,w:720,h:980,at:Date.now(),locked:true})}addBatch(l)}""")
    wait(h, "doc.items.length===23", "20 pages reach the guest", 15000); time.sleep(1); print("pages, MB", a.evaluate("LOG.splice(0).map(n=>+(n/1e6).toFixed(1))"))
    a.evaluate("doc.begin();doc.add({id:uid(),t:'stroke',x:0,y:0,w:50,h:50,pts:[0,0,.5,50,50,.5],size:4,color:'ink',at:Date.now()});doc.commit()"); wait(h, "doc.items.length===24", "stroke arrives"); time.sleep(.6)
    n = a.evaluate("LOG.splice(0)"); ok("one stroke is under 1 KB", len(n) == 1 and n[0] < 1000, n)
    a.evaluate("doc.begin();{const i=doc.items.find(i=>i.t==='image');doc.touch(i);i.x+=40}doc.commit()"); time.sleep(1.5); n = a.evaluate("LOG.splice(0)"); ok("moving a picture does not resend it", len(n) == 1 and n[0] < 1000, n)
    ms = a.evaluate("()=>{const t=performance.now();for(let k=0;k<10;k++)diff(live.base,publicData(doc.board));return +((performance.now()-t)/10).toFixed(1)}"); ok("idle check is light, ms", ms < 8, ms)
if __name__ == "__main__":
    with sync_playwright() as p:
        b = p.chromium.launch(channel="chrome"); globals()[sys.argv[1]](b); b.close()
    print("FAILED" if bad else "ALL OK", sys.argv[1], bad or ""); srv.shutdown(); sys.exit(bool(bad))
