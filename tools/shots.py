"""Pictures for the README and the site, with sample boards.  python tools/shots.py <outdir>"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding="utf-8")
R = Path(__file__).resolve().parent.parent; OUT = Path(sys.argv[1]); OUT.mkdir(exist_ok=True, parents=True)
DEMO = """async()=>{
const at=Date.now(),C=(x,y,text,color='ink',status=0,o={})=>newCard(x,y,{text,color,status,w:170,h:104,...o}),A=(a,b)=>({id:uid(),t:'arrow',a:{id:a.id},b:{id:b.id},color:'grey',at});
const T=(x,y,text,size=26)=>({id:uid(),t:'text',x,y,w:10,h:30,text,size,color:'ink',at});
const stroke=(x,y,f,n,color='red',size=4)=>{const p=[];let X=1e9,Y=1e9,U=-1e9,V=-1e9;for(let i=0;i<=n;i++){const [a,b]=f(i/n);p.push([a,b]);X=Math.min(X,a);Y=Math.min(Y,b);U=Math.max(U,a);V=Math.max(V,b)}return {id:uid(),t:'stroke',x:x+X,y:y+Y,w:U-X,h:V-Y,pts:p.flatMap(([a,b])=>[a-X,b-Y,.6]),size,color,at}};
const save=async(title,place,items,o={})=>{items.forEach(i=>{if(i.t!=='stroke'&&i.t!=='arrow')fitItem(i)});await putBoard({id:uid(),title,place,items,created:at,updated:at+(o.up||0),rev:1,...o})};
{const a=C(-85,0,'Выбрать даты','ochre',2),b=C(-180,160,'Купить билеты','ink',2),c=C(10,160,'Забронировать домик у озера','blue',2),d=C(-180,320,'Собрать аптечку','green',1),e=C(10,320,'Взять палатку у Кати','plum'),f=C(-85,480,'Выезжаем 12 июля','red');
await save('Поездка на Алтай','garden',[T(-180,-62,'Поездка на Алтай',30),a,b,c,d,e,f,A(a,b),A(a,c),A(b,d),A(c,e),A(d,f),A(e,f),stroke(-92,474,t=>[92+100*Math.cos(t*6.6-2)*(1+t*.03),58+66*Math.sin(t*6.6-2)*(1+t*.05)],60)],{up:3});}
{const m={id:uid(),t:'shape',kind:'ellipse',x:-95,y:-62,w:190,h:124,text:'День рождения мамы',color:'ochre',at},l=[['Испечь медовик',-80,-300,'red'],['Старые фото на стену',20,-185,'ochre'],['Позвать тётю Олю',20,95,'green'],['Песня хором',-80,215,'blue'],['Цветы с утра',-180,95,'plum'],['Пикник в саду',-180,-185,'grey']].map(([t,x,y,c])=>C(x,y,t,c,0,{w:160,h:92}));
await save('День рождения','cafe',[m,...l,...l.map(c=>A(m,c))],{up:2});}
await save('Дела на неделю','attic',[C(0,0,'Записаться к зубному','red'),C(0,120,'Полить цветы у соседей','green'),C(0,240,'Дочитать книгу','blue',1),C(0,360,'Починить велосипед','ochre',1),C(0,480,'Оплатить интернет','ink',2),C(0,600,'Позвонить бабушке','plum',2)],{up:1});
prefs.finished=4;prefs.mode='day';prefs.hints=new Proxy({},{get:()=>true});prefs.last='garden';}"""
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome"); c = b.new_context(viewport=dict(width=393, height=852), device_scale_factor=2, has_touch=True, is_mobile=True); g = c.new_page(); J = g.evaluate
    g.on("pageerror", lambda e: print("ERR", e)); g.goto((R / "design/index.html").as_uri()); g.wait_for_function("window.READY"); J(DEMO)
    def shot(n): g.wait_for_timeout(1600); J("$('toast').hidden=true"); g.screenshot(path=str(OUT / (n + ".png"))); print(n)
    go = lambda t: J("async t=>{await navigate((await boards()).find(b=>b.title===t));fit(1)}", t)
    J("home()"); g.wait_for_timeout(500); J("$('sheets').scrollLeft=190"); shot("1-home")
    go("Поездка на Алтай"); shot("2-plan")
    go("День рождения"); shot("3-ideas")
    go("Дела на неделю"); J("setView('list')"); shot("4-list"); J("setView('board')")
    go("Поездка на Алтай"); J("prefs.mode='dusk';prefs.sheet='dark';dress();fit(1)"); shot("5-evening")
    J("prefs.sheet='auto';doc.items.forEach(i=>{if(i.t==='card')i.status=2});dress();lookUp()"); g.wait_for_timeout(1500); shot("6-place")
    b.close()
