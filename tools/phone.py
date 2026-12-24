"""Opens the prototype in Chrome on the Mi 9 over USB and drives it through DevTools only (no taps on the screen).
python tools/phone.py <outdir>   With several phones connected set ANDROID_SERIAL. Closes its own tab and brings PhoneBox back at the end."""
import functools, http.server, json, os, shutil, subprocess, sys, threading, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding="utf-8")
R = Path(__file__).resolve().parent.parent; OUT = Path(sys.argv[1]); ADB = shutil.which("adb") or os.path.expandvars(r"%LOCALAPPDATA%/Android/Sdk/platform-tools/adb.exe")
adb = lambda *a: subprocess.run([ADB, *a], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=20).stdout
if "mCallState=0" not in adb("shell", "dumpsys telephony.registry"): sys.exit("a call is going on, not touching the phone")
if "mWakefulness=Awake" not in adb("shell", "dumpsys power"): sys.exit("the screen is off, not waking it")
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Q, directory=str(R / "design"))); threading.Thread(target=srv.serve_forever, daemon=True).start()
port = srv.server_port; URL = f"http://127.0.0.1:{port}/index.html"; tab = None
adb("reverse", f"tcp:{port}", f"tcp:{port}"); adb("forward", "tcp:9444", "localabstract:chrome_devtools_remote")
try:
    adb("shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", URL, "com.android.chrome"); time.sleep(5)
    with sync_playwright() as p:
        b = p.chromium.connect_over_cdp("http://127.0.0.1:9444", timeout=15000)
        g = next((x for c in b.contexts for x in c.pages if x.url.startswith(URL)), None)
        if not g: sys.exit("our tab did not open")
        tab = g; g.on("pageerror", lambda e: print("ERR", e)); g.wait_for_function("window.READY", timeout=20000); J = g.evaluate
        print("screen", J("[innerWidth,innerHeight,devicePixelRatio]"))
        def mine():
            if "com.android.chrome/" not in next((l for l in adb("shell", "dumpsys window").splitlines() if "mCurrentFocus" in l), ""): raise SystemExit("another app is in front, stopping")
        g.set_default_timeout(15000)
        def shot(n): time.sleep(1.2); mine(); (OUT / f"{n}.png").write_bytes(subprocess.run([ADB, "exec-out", "screencap", "-p"], capture_output=True).stdout)
        J("document.querySelector('[data-new]').click()"); shot("30_mi9_start"); J("document.querySelector('[data-s=think]').click()"); time.sleep(2.5); shot("31_mi9_think"); J("setTool('pen')"); shot("32_mi9_pen")
        PAN = """async(z)=>{cam={x:0,y:0,z};dirty=true;await new Promise(r=>setTimeout(r,900));const t=[];let l=performance.now();for(let i=0;i<90;i++){if(document.hidden)return 'the page went to the background';await new Promise(r=>{requestAnimationFrame(r);setTimeout(r,500)});const n=performance.now();t.push(n-l);l=n;cam.x+=6/z;dirty=true}t.sort((a,b)=>a-b);return {fps:Math.round(1000*90/t.reduce((a,b)=>a+b)),p95:+t[85].toFixed(1),worst:+t[89].toFixed(1),objects:drawn}}"""
        print("pan, small board", J(PAN, 1))
        J("""()=>{const it=[];for(let i=0;i<5000;i++){const pts=[];for(let k=0;k<40;k++)pts.push(k*3,20+Math.sin(k/3+i)*18,.5);it.push({id:'s'+i,t:'stroke',x:(i%100)*130,y:Math.floor(i/100)*60,w:120,h:40,pts,size:4,color:'ink',at:i})}for(let i=0;i<500;i++)it.push(newCard((i%25)*240,3200+Math.floor(i/25)*150,{text:'Карточка '+i}));const own=doc.board.id;clearTimeout(saveT);unsaved=false;db('boards','readwrite',s=>s.delete(own));open({id:'load',title:'Нагрузка',place:'garden',items:it,created:1,updated:1});flush=async()=>{};save=()=>{}}""")
        for z in (1, .35, .08): mine(); print("pan, 5500 objects, zoom", z, J(PAN, z))
        g.close()
finally:
    adb("forward", "--remove", "tcp:9444"); adb("reverse", "--remove", f"tcp:{port}")
    if "com.android.chrome/" in next((l for l in adb("shell", "dumpsys window").splitlines() if "mCurrentFocus" in l), ""): adb("shell", "monkey", "-p", "net.oxog.phonebox.deskpanel", "-c", "android.intent.category.LAUNCHER", "1")
