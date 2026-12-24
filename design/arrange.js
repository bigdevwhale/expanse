'use strict';
let focus=null,mapTransform;
function inFocus(i){return !focus?.hidden.has(i.id);}
function focusItems(items){return focus?items.filter(inFocus):items;}
function exitFocus(){
  if(!focus) return;
  cam=focus.cam;focus=null;fly=null;dirty=true;ver++;
  document.body.classList.remove('quiet');$('resume').hidden=true;
}
$('resume').onclick=exitFocus;
addEventListener('keydown',e=>{if(e.key==='Escape'&&focus&&!editing&&!dialog.open){exitFocus();e.stopImmediatePropagation();}},true);
function expandSelection(ids){
  const set=new Set(ids), groups=new Set([...set].map(id=>doc.get(id)?.group).filter(Boolean));
  if(groups.size) for(const i of doc.items) if(groups.has(i.group))set.add(i.id);
  return set;
}
function finishLasso(points){
  const shape=new Path2D();points.forEach(p=>shape.lineTo(p.x,p.y));shape.closePath();
  const ids=doc.items.filter(i=>{
    if(!inFocus(i))return false;
    const r=bounds(doc,i);return mctx.isPointInPath(shape,r.x+r.w/2,r.y+r.h/2);
  }).map(i=>i.id);
  setTool('select');pick(ids);
}
function drawExtras(vis){
  if(act?.kind==='lasso'){
    ctx.beginPath();act.points.forEach(p=>ctx.lineTo(p.x,p.y));ctx.strokeStyle='#b98324';ctx.lineWidth=2/cam.z;ctx.stroke();
    ctx.fillStyle='#b9832426';ctx.fill();
  }
  if(act?.kind==='move'){
    ctx.strokeStyle='#b98324';ctx.lineWidth=1/cam.z;ctx.beginPath();
    if(act.guideX!=null){ctx.moveTo(act.guideX,vis.y);ctx.lineTo(act.guideX,vis.y+vis.h);}
    if(act.guideY!=null){ctx.moveTo(vis.x,act.guideY);ctx.lineTo(vis.x+vis.w,act.guideY);}
    ctx.stroke();
  }
  if($('mapView').hidden || replay || showing) return;
  const c=$('mapView').getContext('2d'),items=focusItems(doc.items),u=union(doc,[...items,vis]);
  const z=Math.min(334/Math.max(1,u.w),208/Math.max(1,u.h)),x=180-(u.x+u.w/2)*z,y=114-(u.y+u.h/2)*z;
  mapTransform={x,y,z};c.clearRect(0,0,360,228);
  for(const i of items){
    const r=bounds(doc,i);c.fillStyle=FILL[i.color]||'#fffdf6';c.fillRect(x+r.x*z,y+r.y*z,Math.max(2,r.w*z),Math.max(2,r.h*z));
  }
  c.strokeStyle='#ffc04a';c.lineWidth=4;c.strokeRect(x+vis.x*z,y+vis.y*z,vis.w*z,vis.h*z);
}
$('mapView').onclick=e=>{
  if(!mapTransform)return;
  const {x,y,z}=mapTransform,r=e.currentTarget.getBoundingClientRect();
  fly=null;cam.x=((e.clientX-r.left)*360/r.width-x)/z-W/2/cam.z;
  cam.y=((e.clientY-r.top)*228/r.height-y)/z-H/2/cam.z; dirty=true;save();
};
let arrangement;
function layout(mode){
  const items=(sel.size?chosen():doc.items).filter(i=>isBox(i)&&!i.locked&&inFocus(i));
  if(!items.length)return [];
  const u=union(doc,items), rows=new Map(),edges=doc.items.filter(i=>i.t==='arrow'&&i.a.id&&i.b.id);
  const ranks=new Map(),ids=new Set(items.map(i=>i.id));
  if(mode==='tree'){
    const roots=items.filter(i=>!edges.some(e=>e.b.id===i.id&&ids.has(e.a.id)));
    const queue=roots.length?roots:[items[0]];
    queue.forEach(i=>ranks.set(i.id,0));
    for(const n of queue)for(const edge of edges)if(edge.a.id===n.id&&ids.has(edge.b.id)&&!ranks.has(edge.b.id)){
      ranks.set(edge.b.id,ranks.get(n.id)+1);queue.push(doc.get(edge.b.id));
    }
  }
  items.forEach((i,n)=>{
    const row=mode==='color'?COLORS.indexOf(i.color):mode==='status'?i.status||0:mode==='tree'?ranks.get(i.id)||0:mode==='line'?0:Math.floor(n/Math.ceil(Math.sqrt(items.length)));
    if(!rows.has(row)) rows.set(row,[]);rows.get(row).push(i);
  });
  const result=[],fixed=doc.items.filter(i=>!ids.has(i.id)&&isBox(i));let y=u.y;
  for(const key of [...rows.keys()].sort((a,b)=>a-b)){
    const row=rows.get(key);let x=u.x;
    for(const i of row){
      const o={...i,x,y};
      for(;;){const hit=fixed.find(f=>meets(f,o));if(!hit)break;o.x=hit.x+hit.w+42;}
      result.push(o);x=o.x+o.w+54;
    }
    y+=Math.max(...row.map(i=>i.h))+88;
  }
  return result;
}
function layoutPreview(){
  arrangement=layout($('method').value);
  const m=new Map(arrangement.map(i=>[i.id,i]));
  const items=doc.items.map(i=>m.get(i.id)||i);
  const c=$('layoutPreview'); c.width=460;c.height=308;thumb(c,{items});
  $('count').textContent=arrangement.length?'Объектов для раскладки · '+arrangement.length:'Выберите карточки, текст, изображения или фигуры';
}
Object.assign(actions,{
  focus(){
    const ids=new Set(sel);
    if(focus)exitFocus();
    dialog.close();closePanel();setView('board');
    focus={cam:{...cam},hidden:new Set(ids.size?doc.items.filter(i=>!ids.has(i.id)).map(i=>i.id):[])};
    if(ids.size) goTo(union(doc,chosen()),420,50);
    pick([]);setTool('select');document.body.classList.add('quiet');$('resume').hidden=false;dirty=true;
    if(ids.size)toast('Дважды нажмите на свободное место, чтобы добавить мысль');
  },
  toggleMap(){closePanel();setView('board');prefs.map=$('mapView').hidden;$('mapView').hidden=!prefs.map;dirty=true;savePrefs();},
  lasso(){closePanel();setTool('lasso');toast('Обведите объекты, которые хотите выделить');},
  arrange(){
    setView('board');
    sheet('Навести порядок',selectField('method','Расположение',[['grid','Сетка'],['tree','Дерево связей'],['line','Последовательность'],['color','По цветам'],['status','По статусам']],'grid')+
      '<canvas id="layoutPreview"></canvas><p id="count"></p><footer>'+button('applyLayout','Применить')+button('close','Отменить')+'</footer>');
    $('method').onchange=layoutPreview;layoutPreview();
  },
  applyLayout(){
    const next=new Map(arrangement.map(i=>[i.id,i]));
    change(i=>{i.x=next.get(i.id).x;i.y=next.get(i.id).y;},arrangement.map(i=>doc.get(i.id)));
    dialog.close();fit();
  },
  align(){sheet('Выровнять',["Слева","По центру","Справа","Сверху","По середине","Снизу"].map((n,i)=>button('alignTo',n,i)).join(''));},
  alignTo(id){const b=box();if(!b)return;const x=+id<3;
    change(i=>{if(i.t==='arrow') return;if(x)i.x=b.x+(b.w-i.w)*(id%3)/2;else i.y=b.y+(b.h-i.h)*(id%3)/2;});dialog.close();},
  shapeInk(){
    const b=box(),i=single();
    if(!b)return;
    const pts=chosen().flatMap(o=>Array.from({length:o.pts.length/3},(_,n)=>[2*(o.x+o.pts[n*3]-b.x)/b.w-1,2*(o.y+o.pts[n*3+1]-b.y)/b.h-1]));
    const err=f=>pts.reduce((s,[x,y])=>s+Math.abs(f(Math.abs(x),Math.abs(y))-1),0);
    const kind=[['rect',Math.max],['ellipse',Math.hypot],['diamond',(x,y)=>x+y]].sort((a,b)=>err(a[1])-err(b[1]))[0][0];
    const o={...b,t:'shape',kind,color:i?.color||'ink',text:'',id:uid(),at:Date.now()};
    doc.begin();chosen().forEach(x=>doc.remove(x));doc.add(o);doc.commit();pick([o.id]);dialog.close();
  }
});
function addBatch(items){
  if(!items.length)return;
  setTool('select');
  const u=union(doc,items),m=mid(),all=union(doc,doc.items);
  let dx=m.x-u.x-Math.min(350,u.w/2),dy=m.y-u.y-Math.min(190,u.h/2);
  if(all && doc.items.some(i=>i.t!=='frame'&&meets(bounds(doc,i),{...u,x:u.x+dx,y:u.y+dy})))dy=all.y+all.h+60-u.y;
  doc.begin();items.forEach(i=>{i.x+=dx;i.y+=dy;doc.add(i);});doc.commit();pick(items.map(i=>i.id));goTo(items[0],250,40);
}

