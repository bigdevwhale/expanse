'use strict';
function validateBoard(b){
  if(!b||!Object.hasOwn(PLACES,b.place)||!Array.isArray(b.items))throw Error('Не удалось прочитать доску');
  if(typeof b.title!=='string'||b.title.length>500)throw Error('Неверное название');
  const ids=new Set();
  for(const i of b.items){
    if(!['frame','card','image','text','shape','arrow','stroke'].includes(i.t)||typeof i.id!=='string'||!/^[a-zA-Z0-9_-]+$/.test(i.id)||ids.has(i.id))throw Error('Неизвестный объект');
    ids.add(i.id);
    if(i.t==='card'&&![0,1,2].includes(i.status))throw Error('Неверный статус');
    if(i.color!=null&&!COLORS.includes(i.color))throw Error('Неверный цвет');
    if(i.due&&typeof i.due!=='string'||i.url&&typeof i.url!=='string'||i.link&&typeof i.link!=='string')throw Error('Неверные свойства');
    if(i.t==='text'&&typeof i.text!=='string')throw Error('Нет текста');
    if(i.t==='arrow'&&![i.a,i.b].every(p=>p&&(typeof p.id==='string'||[p.x,p.y].every(Number.isFinite))))throw Error('Неверная связь');
    if(i.t==='image'&&!/^data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+$/i.test(i.src))throw Error('Неверный формат изображения');
    if(i.t!=='arrow'&& ![i.x,i.y,i.w,i.h].every(Number.isFinite))throw Error('Неверные размеры');
    if(i.t==='stroke'&&(!Array.isArray(i.pts)||i.pts.length%3||!i.pts.every(Number.isFinite)))throw Error('Неверный штрих');
    if(['stroke','text'].includes(i.t)&&!Number.isFinite(i.size))throw Error('Неверный размер');
    if(i.t==='arrow'&&(!i.a||!i.b))throw Error('Неверная связь');
    if(i.text!=null&&typeof i.text!=='string')throw Error('Неверный текст');
    if(i.checks&&(!Array.isArray(i.checks)||!i.checks.every(c=>c&&typeof c.text==='string'))||i.comments&&(!Array.isArray(i.comments)||!i.comments.every(c=>typeof c==='string')))throw Error('Неверный список');
    if(i.audio&&!/^data:audio\/[a-z0-9.+-]+;base64,/i.test(i.audio))throw Error('Неверная запись');
  }
  return b;
}

let live=null;
// Only differences travel. An image or a recording is sent once, later only its position.
function eq(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
  if(Array.isArray(a))return a.length===b.length&&a.every((x,n)=>eq(x,b[n]));
  for(const k in a)if(!eq(a[k],b[k]))return false;
  for(const k in b)if(b[k]!==undefined&&a[k]===undefined)return false;
  return true;
}
// Long strings (pictures, recordings) are shared, not copied: comparing them again costs nothing.
const copyOf=i=>Object.fromEntries(Object.entries(i).map(([k,v])=>[k,v&&typeof v==='object'?clone(v):v]));
const byId=l=>new Map(l.map(i=>[i.id,i]));
function diff(base,now){
  const before=byId(base.items),here=byId(now.items),set=[],del=[];
  for(const i of now.items){
    const was=before.get(i.id);
    if(was===i)continue;
    const p={id:i.id,set:{},drop:[]};
    for(const k in i)if(i[k]!==undefined&&!(was&&eq(was[k],i[k])))p.set[k]=i[k];
    if(was)for(const k in was)if(was[k]!==undefined&&i[k]===undefined)p.drop.push(k);
    if(!was||p.drop.length||Object.keys(p.set).length)set.push(p);
  }
  for(const i of base.items)if(!here.has(i.id))del.push(i.id);
  const patch={set,del},order=base.items.filter(i=>here.has(i.id)).map(i=>i.id);
  for(const i of now.items)if(!before.has(i.id))order.push(i.id);
  if(now.items.some((i,n)=>i.id!==order[n]))patch.order=now.items.map(i=>i.id);
  for(const k of ['title','place'])if(base[k]!==now[k])patch[k]=now[k];
  return set.length||del.length||patch.order||patch.title!==undefined||patch.place?patch:null;
}
function patched(base,p){
  const map=byId(base.items);
  for(const id of p.del||[])map.delete(id);
  for(const c of p.set||[]){
    const was=map.get(c.id);
    if(was&&c.new)map.delete(c.id);
    const i={...(c.new?null:was),...c.set,id:c.id};
    for(const k of c.drop||[])delete i[k];
    map.set(c.id,i);
  }
  const items=p.order?p.order.filter(id=>map.has(id)).map(id=>{const i=map.get(id);map.delete(id);return i;}).concat([...map.values()]):[...map.values()];
  return {title:p.title??base.title,place:p.place??base.place,items};
}
const nothing={title:'',place:'garden',items:[]};
// A short sum tells whether a guest's stored copy still equals what the others have.
function boardSum(b){
  let h=5381;const s=JSON.stringify([b.title,b.place,b.items],(k,v)=>typeof v==='string'&&v.length>4000?v.length+v.slice(-60):v);
  for(let n=0;n<s.length;n++)h=(h*33^s.charCodeAt(n))>>>0;
  return h+':'+s.length;
}
const kept=k=>{try{return JSON.parse(localStorage.getItem(k))||{};}catch{return {};}};
const keep=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));}catch{}};
function rememberSum(s){
  const sum=boardSum(s.base);
  if(s.owner){const r={...s.keys,sum};try{sessionStorage.setItem('share-'+s.id,JSON.stringify(r));}catch{}return;}
  if(s.readonly)return;
  const all=Object.entries(kept('prostor-joined')).filter(([t])=>t!==s.token).slice(-19);
  keep('prostor-joined',Object.fromEntries([...all,[s.token,{id:s.id,sum}]]));
}
const viewOnly=()=>!!live?.readonly;
function publicData(board){
  return {title:board.title,place:board.place,items:board.items.map(i=>{
    const item={...i};delete item.link;return item;
  })};
}
function stopShare(){
  if(live)clearTimeout(live.timer);live=null;Peers.stop();
  document.body.classList.remove('screening');
  $('sessionBar')?.remove();
}
function resumeShare(b){
  if(doc?.board!==b||live)return;
  // Only an explicit sharing session can publish this board.
  let session;
  try { session=JSON.parse(sessionStorage.getItem('share-'+b.id)); }
  catch { return; }
  if(!session?.token)return;
  // Step 0 asks for the whole board. If this copy changed after the last exchange, differences are kept side by side.
  const mine=publicData(b);
  startLive({...session,seq:0},session.sum===boardSum(mine)?mine:nothing);live.whole=true;
}
function startLive(session,base){
  stopShare();
  live={...session,keys:session,base:{...base,items:base.items.map(copyOf)},id:doc.board.id};
  if(session.readonly)document.body.classList.add('screening');
  const bar=document.createElement('button');bar.id='sessionBar';document.body.append(bar);
  bar.onclick=()=>live?.owner?actions.share():actions.disconnect();
  bar.textContent=session.readonly?'Просмотр · Выйти':'На связи';
  const loop=async current=>{
    let wait=550;
    try{
      // Someone was faster: their changes are merged in, ours go again at once instead of losing the next turn too.
      if(canSync(current)){if(await (current.pending=sync(current)))wait=20+Math.random()*60;}else { if(current===live)current.timer=setTimeout(()=>loop(current),550);return;}
      if(current===live)current.offline=false;
      if(current===live)bar.textContent=live.readonly?'Просмотр · Выйти':live.owner?'Общий доступ':'На связи · Выйти';
    }catch(e){if(current===live){bar.textContent='Нет связи · Выйти';current.offline=true;}}
    if(current===live)current.timer=setTimeout(()=>loop(current),wait);
  };
  live.timer=setTimeout(()=>loop(live),100);
  Peers.start(live);
}
const same=eq;
function merge(base,local,remote){
  const before=new Map(base.items.map(i=>[i.id,i])), mine=new Map(local.items.map(i=>[i.id,i]));
  const merged=new Map(remote.items.map(i=>[i.id,i]));
  for(const i of base.items)if(!mine.has(i.id)&&same(merged.get(i.id),i))merged.delete(i.id);
  for(const i of local.items){
    const was=before.get(i.id),other=merged.get(i.id);
    if(same(i,was)||same(i,other))continue;
    if(!was||same(was,other)){merged.set(i.id,i);continue;}
    if(!other){merged.set(i.id,i);continue;}
    if(!was&&!isBox(i))continue;
    const o={...other};
    let conflict=!was;
    if(was)for(const k of new Set([...Object.keys(was),...Object.keys(i)])){
      if(same(was[k],i[k]))continue;
      if(k==='comments'){o.comments=[...new Set([...(other.comments||[]),...(i.comments||[])])];continue;}
      if(!same(other[k],was[k])&&!same(other[k],i[k]))conflict=true;
      o[k]=i[k];
    }
    if(conflict&&isBox(i)){
      const copy={...i,id:uid(),x:i.x+i.w+26};merged.set(copy.id,copy);
      toast('Одновременная правка сохранена рядом отдельной копией');
    }else merged.set(i.id,o);
  }
  // Someone brought an object to the front here while the others left the order alone.
  const p=diff({...base,items:base.items.filter(i=>mine.has(i.id))},{...local,items:local.items.filter(i=>before.has(i.id))});
  let all=[...merged.values()];
  if(p?.order&&!diff({...base,items:base.items.filter(i=>remote.items.some(r=>r.id===i.id))},{...remote,items:remote.items.filter(i=>before.has(i.id))})?.order){
    const at=new Map(local.items.map((i,n)=>[i.id,n]));
    all=all.map((i,n)=>[at.get(i.id)??1e9+n,i]).sort((a,b)=>a[0]-b[0]).map(x=>x[1]);
  }
  const items=all.filter(i=>i.t!=='arrow'||[i.a,i.b].every(p=>!p.id||merged.has(p.id)));
  return {items,title:base.title===local.title?remote.title:local.title,place:base.place===local.place?remote.place:local.place};
}
function canSync(s){
  return s&&s===live&&doc?.board.id===s.id&&!act&&!editing&&!replay&&!showing&&!dialog.open&&
    !document.activeElement?.matches('[contenteditable],input,textarea');
}
async function sync(s){
  if(!canSync(s))return;
  const patch=s.readonly||s.whole?null:diff(s.base,publicData(doc.board));
  const payload=patch&&JSON.stringify({seq:s.seq,...patch}),sent=patch&&{...patch,set:patch.set.map(c=>({...c,set:copyOf(c.set)}))};
  const reply=await service('sync?seq='+s.seq,payload||undefined,{'X-Session':s.token});
  if(s!==live)return;
  if(reply.saved){s.base=patched(s.base,sent);s.seq=reply.seq;rememberSum(s);return;}
  if(!reply.patch||!canSync(s))return;
  const remote=patched(s.whole?nothing:s.base,reply.patch),changed=new Set(reply.patch.set.map(c=>c.id));
  validateBoard({...remote,items:remote.items.filter(i=>changed.has(i.id))});
  const next=s.readonly?remote:merge(s.base,publicData(doc.board),remote);
  s.base=remote;s.seq=reply.seq;s.whole=false;
  receive(next);
  if(!s.readonly&&diff(remote,publicData(doc.board)))return true;
  rememberSum(s);
}
// Objects that did not change stay the same objects: selection, caches and undo go on working.
function receive(next){
  const was=doc.map,seen=doc.items.length===next.items.length&&next.items.every((i,n)=>doc.items[n].id===i.id);
  let moved=!seen||doc.board.title!==next.title||doc.board.place!==next.place;
  const items=next.items.map(i=>{
    const old=was.get(i.id);
    if(old){const {link,...rest}=old;if(eq(rest,i))return old;}
    moved=true;const item=copyOf(i);if(old?.link)item.link=old.link;return item;
  });
  if(!moved)return;
  const dressed=doc.board.place!==next.place;
  Object.assign(doc.board,{title:next.title,place:next.place,items});doc.items=items;doc.map=byId(items);
  pick([...sel].filter(id=>doc.map.has(id)));$('title').value=next.title;if(dressed)dress();
  if(!viewOnly())doc.onchange();else{ver++;dirty=true;if(view!=='board')dataView();}
}

/* ---- who else is here ---- */
const PEER_COLORS=['#b4552d','#2f7a5b','#3d6a9e','#8a5a9c','#a3781c','#a84560'];
const Peers={
  me:uid(),at:{x:0,y:0},list:new Map(),timer:0,on:null,
  start(s){this.stop();this.on=s;this.at=Wd(W/2,H/2);this.beat(s);},
  stop(){clearTimeout(this.timer);this.on=null;for(const p of this.list.values())p.el.remove();this.list.clear();},
  async beat(s){
    if(s!==this.on)return;
    try{
      if(!document.hidden){
        const r=await service('here',JSON.stringify({id:this.me,x:Math.round(this.at.x),y:Math.round(this.at.y),name:kept('prostor-me').name||''}),{'X-Session':s.token});
        if(s!==this.on)return;
        this.show(r.peers);
      }
    }catch{if(s===this.on)this.show([]);}
    if(s===this.on)this.timer=setTimeout(()=>this.beat(s),this.list.size?200:1200);
  },
  show(peers){
    const ids=new Set(peers.map(p=>p.id)),idle=!this.list.size;
    for(const [id,p] of this.list)if(!ids.has(id)){p.el.remove();this.list.delete(id);}
    for(const p of peers){
      let q=this.list.get(p.id);
      if(!q){
        const el=document.createElement('div');el.className='peer';
        el.innerHTML='<svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 3l15 7.5-6.3 2L9.5 19z" fill="currentColor" stroke="#fffdf6" stroke-width="1.6" stroke-linejoin="round"/></svg><span></span>';
        el.style.setProperty('--c',PEER_COLORS[[...p.id].reduce((a,c)=>a+c.charCodeAt(0),0)%PEER_COLORS.length]);
        document.body.append(el);q={el,x:p.x,y:p.y};this.list.set(p.id,q);
      }
      q.tx=p.x;q.ty=p.y;const name=p.name||'Гость';if(q.name!==name)q.el.lastChild.textContent=q.name=name;
    }
    if(idle&&this.list.size)requestAnimationFrame(()=>this.frame());
  },
  frame(){
    if(!this.list.size)return;
    for(const q of this.list.values()){
      q.x+=(q.tx-q.x)*.22;q.y+=(q.ty-q.y)*.22;
      const p=S(q.x,q.y),out=p.x<8||p.y<8||p.x>W-30||p.y>H-30;
      q.el.hidden=view!=='board'||!!showing||away;
      q.el.classList.toggle('far',out);
      q.el.style.transform=`translate(${Math.max(8,Math.min(W-30,p.x))}px,${Math.max(8,Math.min(H-30,p.y))}px)`;
    }
    requestAnimationFrame(()=>this.frame());
  }
};
addEventListener('pointermove',e=>{if(Peers.on&&doc)Peers.at=Wd(e.clientX,e.clientY);},{passive:true,capture:true});
async function join(token,tablet=false){
  const r=await service('sync',undefined,{'X-Session':token});
  const data=validateBoard(patched(nothing,r.patch)),known=!r.readonly&&kept('prostor-joined')[token];
  await flush();
  const old=known&&await getBoard(known.id).catch(()=>null);
  // The same link continues in the same copy, unless this device changed it on its own.
  const again=old&&!old.trash&&boardSum(publicData(old))===known.sum;
  const b=again?Object.assign(old,data):{...data,id:uid(),created:Date.now(),updated:Date.now()};
  await navigate(b);
  startLive({token,seq:r.seq,readonly:r.readonly},data);
  if(tablet&&!r.readonly)setTool('pen');
  if(!r.readonly){
    save();rememberSum(live);
    toast(old&&!old.trash&&!again?'Ваша прежняя копия изменилась без связи. Она осталась в «Моих досках» отдельно.':'Правки отправляются участникам. При выходе останется локальная копия.');
  }
}
const nameField=()=>input('peerName','Ваше имя рядом с курсором',kept('prostor-me').name||'').replace('<input','<input maxlength="24" placeholder="Гость"');
document.addEventListener('input',e=>{if(e.target.id==='peerName')keep('prostor-me',{name:e.target.value.trim()});});
function sharePanel(){
  const s=live;
  if(s.offline)return sheet('Связь потеряна','<p>Проверьте, работает ли сервер. Доска хранится в браузере.</p>'+button('disconnect','Закрыть сеанс'));
  const url=mode=>s.url+'#'+mode+'='+(mode==='view'?s.view:s.edit);
  sheet('Общий доступ',input('readOnly','Только просмотр',url('view'))+input('editLink','Редактирование',url('edit'))+nameField()+
    '<p>Телефон как планшет · откройте камеру телефона и наведите её на QR-код. Подключение даёт право редактирования.</p><img alt="Подключение с телефона" class="qr" id="qr">'+
    (s.url.includes('127.0.0.1')?'<p>Сейчас ссылки открываются на этом компьютере. Для телефона запустите сервер с параметром --lan.</p>':'')+
    '<footer>'+button('close','Готово')+button('disconnect','Отключить ссылки')+'</footer>');
  for(const id of ['readOnly','editLink']){$(id).readOnly=true;$(id).onclick=e=>e.target.select();}
  service('qr',url('pen')).then(r=>{if($('qr'))$('qr').src=r.src;}).catch(e=>message(e.message));
}
Object.assign(actions,{
  async share(){
    if(live?.owner)return sharePanel();
    if(live)return sheet('Совместная работа','<p>Вы подключены к общей доске.</p>'+nameField()+button('disconnect','Отключиться'));
    sheet('Поделиться','<p>Доступ получат все, у кого есть ссылка. Передаются объекты этой доски, включая комментарии, изображения и записи. Вложенные доски останутся на устройстве.</p><p>Ссылки действуют до отключения или остановки сервера. Для обмена по Wi-Fi используйте доверенную сеть. Соединение HTTP не шифруется.</p>');
    if(location.protocol==='file:')return message(serviceHint+'. Для телефона добавьте --lan. Перенести доску можно через «Скачать → Сохранить копию».');
    const info=await service('info');
    if(!info.local)return message('Откройте общий доступ на компьютере с сервером');
    $('feedback')?.insertAdjacentHTML('beforebegin','<footer>'+button('publish','Включить доступ по ссылке')+'</footer>');
  },
  async publish(){
    await flush();const data=publicData(clone(doc.board)),info=await service('info');
    const keys=await service('create',JSON.stringify(data));
    const s={...keys,url:info.url,token:keys.owner};
    sessionStorage.setItem('share-'+doc.board.id,JSON.stringify(s));startLive(s,data);sharePanel();
  },
  async disconnect(){
    await settleShare();
    if(live?.owner){
      try{await service('stop','',{'X-Session':live.owner});}catch(e){if(!e.message.includes('отключена'))return message('Нет связи. Закройте сервер, чтобы отозвать ссылки.');}
      sessionStorage.removeItem('share-'+doc.board.id);
    }
    const readonly=live.readonly;stopShare();dialog.close();
    if(location.hash)window.history.replaceState(null,'',location.pathname);
    if(readonly)await home();else toast('Общий доступ отключён');
  }
});
async function settleShare(){
  const s=live;
  if(!s||s.readonly||s.offline)return;
  try{
    await s.pending;
    if(live!==s||same(publicData(doc.board),s.base))return;
    if(dialog.open)dialog.close();
    if(document.activeElement?.matches('input,textarea,[contenteditable]'))document.activeElement.blur();
    for(let n=0;n<3&&canSync(s)&&!same(publicData(doc.board),s.base);n++){
      await (s.pending=sync(s));
    }
  }catch{toast('Последние правки остались на этом устройстве');}
}
function initLaunch(){
  if('serviceWorker' in navigator&&location.protocol!=='file:'&&!window.ProstorNative)navigator.serviceWorker.register('./sw.js').catch(()=>toast('Офлайн-кэш недоступен'));
  const load=async()=>{
    const hash=location.hash.slice(1),params=new URLSearchParams(hash);
    if(hash==='quick'||params.has('note')){
      window.history.replaceState(null,'',location.pathname);
      if(doc)await home();await actions.quick(params.get('note')||'');return;
    }
    for(const key of ['view','edit','pen'])if(params.has(key)){
      try{await join(params.get(key),key==='pen');}catch(e){message(e.message);}
      break;
    }
  };
  addEventListener('hashchange',load);load();
}
// Read-only sessions draw directly from the server. No local editing tools or drafts.
for(const type of ['pointerdown','keydown','paste','drop','dblclick','cut']){
  addEventListener(type,e=>{
    if(!viewOnly()||e.target.id==='sessionBar')return;
    if(type==='pointerdown'&&e.target===cv)return;
    if(type==='keydown'&&e.key==='Escape')actions.disconnect();
    e.stopImmediatePropagation();
  },true);
}

