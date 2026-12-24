'use strict';
const dialog = $('studio'), boards = async () => {
  const all=await db('boards','readonly',s=>s.getAll());
  const usable=all.filter(b=>b && Array.isArray(b.items) && b.items.every(i=>i&&typeof i==='object'));
  if(usable.length!==all.length)toast('Некоторые доски не удалось прочитать. Их данные сохранены.');
  return usable;
};
const putBoard = b => db('boards','readwrite',s=>s.put(b));
const getBoard = id => db('boards','readonly',s=>s.get(id));
const nameOf = b => b.title || 'Без названия';
const button = (action,label,id='') => `<button data-action="${action}" data-id="${esc(id)}">${esc(label)}</button>`;
const input = (id,label,value='',type='text') => `<label>${label}<input type="${type}" id="${id}" value="${esc(value)}"></label>`;
const area = (id,label,value='') => `<label>${label}<textarea id="${id}" rows="4">${esc(value)}</textarea></label>`;
const optionsFor = (rows,chosen) => rows.map(([v,n])=>`<option value="${esc(v)}" ${v===chosen?'selected':''}>${esc(n)}</option>`).join('');
const selectField = (id,label,rows,selected) => `<label>${label}<select id="${id}">${optionsFor(rows,selected)}</select></label>`;
const message = t => { if(dialog.open) $('feedback').textContent=t; else toast(t); };
const actions = {close:()=>dialog.close()};
function sheet(title,body,wide=false){
  closePanel();
  dialog.classList.toggle('large',wide);
  dialog.innerHTML=`<header><h2>${esc(title)}</h2><button data-action="close" aria-label="Закрыть">×</button></header>${body}<p id="feedback" role="status"></p>`;
  if(!dialog.open) dialog.showModal();
  dialog.scrollTop=0;
}
document.addEventListener('click',async e=>{
  if(e.target===dialog && (e.clientX<dialog.offsetLeft||e.clientX>dialog.offsetLeft+dialog.offsetWidth||e.clientY<dialog.offsetTop||e.clientY>dialog.offsetTop+dialog.offsetHeight)){dialog.close();return;}
  const b=e.target.closest('[data-action]');
  if(!b || b.disabled) return;
  try { b.disabled=true; await actions[b.dataset.action](b.dataset.id,b); }
  catch(err){ console.error(err); message(err.message || 'Не удалось выполнить действие'); }
  finally { b.disabled=false; }
});
// The two large actions use the same painted objects as the tool rail.
function toolArt(index,extra=''){
  return `<i class="t ${extra}" aria-hidden="true" style="--c:${index%4};--w:${Math.floor(index/4)}"></i>`;
}

const menuGlyphs = {
  search:'<circle cx="10.5" cy="10.5" r="6.8"/><path d="m16 16 5 5"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',
  arrange:'<rect x="3" y="3" width="7" height="8" rx="1.6"/><rect x="14" y="3" width="7" height="5" rx="1.6"/><rect x="3" y="15" width="7" height="6" rx="1.6"/><rect x="14" y="12" width="7" height="9" rx="1.6" class="wash"/>',
  lasso:'<path d="M7.5 15C4.8 14 2 12.5 2 9c0-3.5 4-6.2 9.8-6.2S22 5.7 22 9.2s-4.7 6.7-9.6 6.5M11 18c0 3 3.8 4 6 2"/><ellipse cx="9.5" cy="15.7" rx="2.6" ry="2.2" class="wash"/>',
  focus:'<path d="M3 9V5.5Q3 3 5.5 3H9m6 0h3.5Q21 3 21 5.5V9m0 6v3.5q0 2.5-2.5 2.5H15m-6 0H5.5Q3 21 3 18.5V15"/><circle cx="12" cy="12" r="4" class="wash"/>',
  toggleMap:'<path d="M9 3 3 5.5v15L9 18l6 3 6-2.5v-15L15 6z"/><path d="M9 3v15l6 3V6z" class="wash"/>',
  history:'<path d="M3 9a9 9 0 1 1 .8 8M2.5 4.5v5h5"/><path d="M12 7v5l3.8 2.4"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4m8-4v4"/><path d="M7 14h2m4 0h3m-9 3h2" />',
  share:'<path d="m8 10.5 8-4m-8 7 8 4"/><circle cx="5.5" cy="12" r="2.8"/><circle cx="18" cy="5" r="2.8" class="wash"/><circle cx="18" cy="19" r="2.8" class="wash"/>',
  tips:'<path class="wash" d="M9 17c0-4-4.2-4.8-4.2-9A7.2 7.2 0 0 1 19.2 8c0 4.2-4.2 5-4.2 9Z"/><path d="M10 20h4m-3 2h2m-1-5v-6l-2-2m2 2 2-2"/>',
  table:'<rect x="2" y="4" width="20" height="16" rx="2"/><path class="wash" d="M2 9h20V6q0-2-2-2H4Q2 4 2 6z"/><path d="M2 14.5h20M9 9v11"/>',
  formula:'<path d="M3 13h3l3 7 4-16h9m-7 6 6 7m0-7-6 7"/>',
  markdown:'<rect x="1.5" y="5" width="21" height="14" rx="2.5"/><path d="M5 15V9l3 4 3-4v6m6-6v6m-2.5-2.5L17 15l2.5-2.5"/>',
  pdf:'<path d="M5 3q0-1 2-1h7l5 5v13q0 2-2 2H7q-2 0-2-2Z"/><path d="M14 2v6h5"/><path d="M9 18c6-11 0-11 2-6 1 4 8 4 4 3-4-1-10 4-6 3Z"/>',
  photo:'<path d="M7 7 9 4h6l2 3h3q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V9q0-2 2-2Z"/><circle cx="12" cy="13" r="4" class="wash"/>',
  image:'<rect x="2" y="4" width="20" height="16" rx="2"/><circle cx="8" cy="9" r="2" class="wash"/><path d="m3 18 5-4 3 2 5-6 6 7"/>',
  voice:'<rect x="8.5" y="2" width="7" height="13" rx="3.5" class="wash"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v4m-3 0h6"/>',
  web:'<path d="m10 14 4-4m-5 1-3 3a3 3 0 1 0 4 4l3-3m2-2 3-3a3 3 0 1 0-4-4l-3 3" transform="translate(-4 -4) scale(1.33)"/>',
  copyBoard:'<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 5V4q0-1-2-1H5Q3 3 3 5v9q0 2 2 2"/>',
  makeTemplate:'<path d="M5 4q0-2 2-2h10q2 0 2 2v18l-7-5-7 5z"/><path d="M9 8h6m-3-3v6"/>',
  trash:'<path d="M3 6h18M9 6V3h6v3M5 6l1 14q0 1 2 1h8q2 0 2-1l1-14m-9 4v7m4-7v7"/>',
  saveInfo:'<path d="m4 12 5 5L20 6"/>'
};
function menuIcon(key){
  return `<svg class="menu-icon" viewBox="0 0 24 24" aria-hidden="true">${menuGlyphs[key]}</svg>`;
}
function command(key,label,extra=''){
  return `<button data-action="${key}" ${extra}>${menuIcon(key)}<span>${label}</span></button>`;
}

function studioMenu(){
  const place=doc.board.place, lit=lampsLit();
  const mapShown=!$('mapView').hidden && view==='board';
  const art=sceneArt(place,Place.dark?'lit':'day');
  const lamps=Array.from({length:7},(_,i)=>`<i class="${i<lit?'burning':''}"></i>`).join('');
  return `
    <div class="more-head">
      <button data-m="bFind">${menuIcon('search')}Найти на доске<kbd>Ctrl F</kbd></button>
      <button data-dismiss aria-label="Закрыть меню">${menuIcon('close')}</button>
    </div>
    <div class="main-commands">
      <button data-action="boardInfo">
        <span class="still-life">${toolArt(10,'pages')}${toolArt(1,'pencil')}</span>
        <b>Моя доска</b><small>Название и папка</small>
      </button>
      <button data-action="insert">
        <span class="still-life">${toolArt(4,'pin')}${toolArt(9,'postcard')}<i class="plus-seal" aria-hidden="true"></i></span>
        <b>Добавить</b><small>Файлы и записи</small>
      </button>
    </div>
    <div class="board-commands">
      ${command('arrange','Навести порядок')}${command('lasso','Лассо')}
      ${command('focus','Фокус')}${command('toggleMap','Мини-карта',`aria-pressed="${mapShown}"`)}
      ${command('history','История')}${command('calendar','Календарь')}
      ${command('share','Поделиться')}${command('tips','Подсказки')}
    </div>
    <div class="play-commands">
      <button data-m="bShow" title="По кадрам, один за другим">${toolArt(13)}Показать</button>
      <button data-m="bReplay" title="Как всё рисовалось с начала">${toolArt(15)}Перемотать</button>
      <button data-m="bExport" title="PDF, изображение или копия доски">${toolArt(14)}Скачать</button>
    </div>
    <div class="scene-commands" style="background-image:linear-gradient(90deg, #16271df5 0%, #16271d99 55%, #16271dcc),url(${art})">
      <button data-m="bPlace" aria-label="Место и свет. ${PLACES[place].name}. Горит ламп ${lit} из 7">
        ${toolArt(11)}<span>Место и свет<span class="light-row">${lamps}<small>${lit}/7</small></span></span>
      </button>
      <button data-m="bLook">${toolArt(12)}Поднять глаза</button>
    </div>`;
}
const draftPrefix='prostor-draft:';
const draftKey=(b,i)=>draftPrefix+b.id+':'+i.id;
function draft(i,value){
  if(temporary)return;
  try { localStorage.setItem(draftKey(doc.board,i), JSON.stringify({board:doc.board.id,title:doc.board.title,place:doc.board.place,i,value,at:Date.now()})); }
  catch { toast('Черновик не сохранён. Закончите ввод и скачайте копию.'); }
}
function clearDraft(b){
  try {
    for(const k of Object.keys(localStorage).filter(k=>k.startsWith(draftPrefix+b.id+':'))){
      const d=JSON.parse(localStorage[k]),i=b.items.find(x=>x.id===d.i.id);
      if(!i || (i.t==='frame'?i.title:i.text)===d.value.trimEnd() || (i.t==='frame'?i.title:i.text)===d.value.trim()) localStorage.removeItem(k);
    }
  } catch {}
}
async function recoverDrafts(){
  let keys;
  try{keys=Object.keys(localStorage).filter(k=>k.startsWith(draftPrefix));}catch{return;}
  let skipped=0;
  for(const key of keys){
    try {
      await recoverOne(key);
    } catch { skipped++; }
  }
  if(skipped)toast('Часть черновиков не удалось восстановить. Исходные данные сохранены.');
}
async function recoverOne(key){
    const value=localStorage.getItem(key);
    if(!value)return;
    const d=JSON.parse(value);
    if(!d?.board||!d.i?.id||typeof d.value!=='string')throw Error('Повреждённый черновик');
    const b=await getBoard(d.board) || {id:d.board,title:d.title,place:d.place,created:d.at,items:[]};
    const field=d.i.t==='frame'?'title':'text';
    let it=b.items.find(x=>x.id===d.i.id);
    if(it?.[field]!==d.value && d.value!==d.i[field]){
      if(!it || it[field]!==d.i[field]){
        it={...d.i,id:it?uid():d.i.id,y:d.i.y+(it?it.h+30:0)};
        b.items.push(it);
      }
      it[field]=d.value; fitItem(it); b.updated=Date.now(); b.rev=(b.rev||0)+1;
      await putBoard(b);
    }
    if(localStorage.getItem(key)===value) localStorage.removeItem(key);
}
// Original libraries already have a key-value store. Keep their history
// there so the old editor can remain open while the new one starts.
const hasVersions=()=>!temporary && storage.objectStoreNames.contains('versions');
async function versionsFor(id){
  if(!hasVersions())return (await db('kv','readonly',s=>s.get('history:'+id)))||[];
  const rows=await db('versions','readonly',s=>s.index('board').getAll(id));
  return rows.sort((a,b)=>a.at-b.at);
}
const checkpoints=new Map();
async function archive(b,manual=false){
  if(!manual && Date.now()-(checkpoints.get(b.id)||0)<30000) return;
  const at=Date.now(), snapshot=clone(b);
  delete snapshot._checkpoint;
  checkpoints.set(b.id,at);
  const old=await versionsFor(b.id);
  const entry={key:uid(),board:b.id,at,snapshot};
  if(!hasVersions())return db('kv','readwrite',s=>s.put([...old.slice(-19),entry],'history:'+b.id));
  await db('versions','readwrite',s=>{
    for(const v of old.slice(0,Math.max(0,old.length-19))) s.delete(v.key);
    return s.put(entry);
  });
}
function fresh(b,title){
  const copy={...clone(b),id:uid(),title,created:Date.now(),updated:Date.now()};
  for(const key of ['rev','done','counted','trash','template','parent','star','_checkpoint','session','inbox']) delete copy[key];
  return copy;
}
async function navigate(b){
  if(!b || b.trash) return message('Доска в корзине или недоступна на этом устройстве');
  await settleShare();await flush(); if(unsaved) return;
  dialog.close(); leaveBoard(); open(b);
}
function enterBoard(b){
  clearTimeout(tipTimer);
  replay=null; fly=null; $('upBoard').hidden=!b.parent;
  $('mapView').hidden=!prefs.map;
  $('upBoard').onclick=async()=>navigate(await getBoard(b.parent));
  queueMicrotask(()=>{drawRoom(); resumeShare(b);});
}
function leaveBoard(){
  resetPointers();
  stopShare(); exitFocus(); $('mapView').hidden=true; $('upBoard').hidden=true;
  $('find').hidden=true; replay=fly=null; document.body.classList.remove('showing');
}
function initialView(items){
  if(!narrow()) return fit(1);
  const center=items.find(i=>i.kind==='ellipse'&&i.text==='Главная идея');
  if(center){
    const u=union(doc,items),top=$('views').getBoundingClientRect().bottom+8,end=$('tools').getBoundingClientRect().top-8;
    const z=Math.max(.8,Math.min(1,(W-26)/344,(end-top)/u.h));
    // On a very small screen the bottom card may wait below, the first one is always whole.
    cam={x:center.x+center.w/2-W/2/z,y:Math.min(u.y-top/z,u.y+u.h/2-(top+end)/2/z),z};fly=null;dirty=true;return;
  }
  const first=items.find(i=>i.t==='frame') || items.find(i=>i.t==='card') || items[0];
  const r=bounds(doc,first),z=Math.min(1.15,(W-28)/Math.max(300,Math.min(390,r.w)));
  cam={z,x:r.x+Math.min(r.w/2,(W/2-24)/z)-W/2/z,y:r.y-(Math.min(H*.31,205))/z};
  fly=null; dirty=true;
}
function adaptTemplate(k,l){
  if(!narrow()) return;
  const cards=l.filter(i=>i.t==='card'),fs=l.filter(i=>i.t==='frame');
  if(k==='plan'){
    const title=l[0]; title.size=21; fitItem(title); title.x=-26; title.y=-62;
    cards.forEach((c,n)=>{c.x=0;c.y=[0,163,330,330,515][n]; if(n===2||n===3){c.w=145;c.x=n===2?-46:111;fitItem(c);}});
  }
  if(k==='think'){
    Object.assign(l[0],{x:-90,y:-62,w:180,h:124});
    cards.forEach((c,n)=>{c.w=150;c.h=112;c.x=[-75,22,22,-75,-172,-172][n];c.y=[-330,-193,81,218,81,-193][n];fitItem(c);});
  }
  if(k==='gather'||k==='explain') fs.forEach((f,n)=>{
    const child=l[l.indexOf(f)+1]; f.x=0; f.y=n*440; f.w=290; f.h=380;
    child.x=22; child.y=f.y+29;
    if(child.t==='text'){child.size=24;fitItem(child);}
  });
}
async function trashBoard(b,trash){
  b.trash=trash; b.rev=(b.rev||0)+1; await putBoard(b);
}
$('quick').onclick=()=>actions.quick();
$('browse').onclick=()=>actions.library();
let tipTimer;
function teachOnce(key,text){
  if(prefs.hints?.[key]||viewOnly())return;
  clearTimeout(tipTimer);tipTimer=setTimeout(()=>{
    if(!doc||dialog.open||away||editing||!$('toast').hidden||view!=='board'||replay||!$('panel').hidden)return;
    (prefs.hints||={})[key]=true;savePrefs();toast(text,null,null,4300);
  },1900);
}
let libraryRows=[],filterChoice='';
function filterBoards(){
  const val=$('searchAll').value.toLowerCase().trim(),f=filterChoice=$('filter').value;
  const rows=libraryRows.filter(b=>{
    if(f==='trash'?!b.trash:b.trash) return false;
    if(f==='star'&&!b.star || f==='template'&&!b.template || f.startsWith('/')&&b.folder!==f.slice(1)) return false;
    return !val || [nameOf(b),b.folder,...b.items.flatMap(i=>[i.text,i.title,i.url,i.comments?.join(' ')])].join(' ').toLowerCase().includes(val);
  });
  $('results').innerHTML=rows.map(b=>`<article>${button(b.trash?'restore':b.template?'useTemplate':'go',(b.star?'★ ':'')+nameOf(b),b.id)}<small>${esc(b.folder||'')} · ${b.trash?'Восстановить':b.template?'По шаблону':new Date(b.updated).toLocaleDateString('ru')}</small>${b.trash?'':button('manage','•••',b.id)}</article>`).join('')||'<p>Здесь пока пусто</p>';
}
Object.assign(actions,{
  async library(){
    libraryRows=(await boards()).sort((a,b)=>b.updated-a.updated);
    const folders=[...new Set(libraryRows.map(b=>b.folder).filter(Boolean))].sort();
    sheet('Мои доски',input('searchAll','Поиск по названию и содержимому','','search')+
      selectField('filter','Показать',[['','Все доски'],['star','★ Избранное'],['template','Шаблоны'],['trash','Корзина'],...folders.map(f=>['/'+f,f])],filterChoice)+
      '<div id="results"></div><footer>'+button('quick','Записать мысль')+button('backup','Скачать архив')+button('loadBackup','Импорт архива')+'</footer>');
    $('filter').onchange=$('searchAll').oninput=filterBoards; filterBoards(); $('searchAll').focus();
  },
  async quick(initial=''){
    const choices=(await boards()).filter(b=>!b.trash&&!b.template).map(b=>[b.id,nameOf(b)]);
    sheet('Быстрая запись',area('thought','Что запомнить?',initial)+selectField('target','Сохранить в',[['','Входящие'],...choices],'')+'<footer>'+button('note','Сохранить')+'</footer>');
    $('thought').focus();
  },
  async note(){
    const t=$('thought').value.trim(); if(!t) return;
    const b=$('target').value?await getBoard($('target').value):(await boards()).find(b=>b.inbox&&!b.trash)||{...fresh({items:[],place:'garden'},'Входящие'),inbox:true};
    const u=union(new Doc(b),b.items),c=newCard(u?.x||0,u?u.y+u.h+40:0,{text:t}); fitItem(c); b.items.push(c);
    b.updated=Date.now();b.rev=(b.rev||0)+1; await putBoard(b);dialog.close();await home(); toast('Запись сохранена','Открыть',()=>navigate(b));
  },
  async go(id){await navigate(await getBoard(id));},
  async restore(id){await trashBoard(await getBoard(id),false);await home();await actions.library();},
  async manage(id){
    const b=id?await getBoard(id):doc.board;
    sheet('Свойства доски',input('boardName','Название',b.title)+input('folder','Папка',b.folder)+
      `<label class="check"><input type="checkbox" id="star" ${b.star?'checked':''}> Избранное</label>`+
      '<footer class="board-options">'+[
        ['saveInfo','Готово'],['copyBoard','Дублировать'],['makeTemplate','В шаблоны'],['trash','В корзину']
      ].map(([key,label])=>command(key,label,`data-id="${esc(id)}"`)).join('')+'</footer>');
  },
  boardInfo(){return actions.manage('');},
  async saveInfo(id){
    const b=id?await getBoard(id):doc.board;
    b.title=$('boardName').value.trim().slice(0,80); b.folder=$('folder').value.trim(); b.star=$('star').checked;
    if(id){ b.rev=(b.rev||0)+1; await putBoard(b); await home(); await actions.library(); }
    else { $('title').value=b.title; save();dialog.close(); }
  },
  async trash(id){
    if(doc){await flush();if(unsaved)return;}
    const b=id?await getBoard(id):doc.board; await trashBoard(b,true); dialog.close(); await home();toast('Доска в корзине','Вернуть',async()=>{await trashBoard(b,false); if(!doc) home();});
  },
  async copyBoard(id){const b=id?await getBoard(id):doc.board; const n=fresh(b,nameOf(b)+' · копия'); await putBoard(n); await navigate(n);},
  async useTemplate(id){const b=await getBoard(id),n=fresh(b,nameOf(b)); await putBoard(n); await navigate(n);},
  async makeTemplate(id){
    const b=id?await getBoard(id):doc.board,n=fresh(b,$('boardName').value||nameOf(b));n.template=true;await putBoard(n);dialog.close();toast('Шаблон сохранён в «Моих досках»');
  },
  async backup(){download(new Blob([JSON.stringify({app:'prostor-library',boards:await boards()})],{type:'application/json'}),'Простор.json');},
  loadBackup(){chooseFile('.json',async f=>{
    const data=JSON.parse(await f.text()); if(data.app!=='prostor-library') throw Error('Нужен архив Простора');
    const ids=new Map(data.boards.map(b=>[b.id,uid()]));
    for(const b of data.boards){validateBoard(b); b.id=ids.get(b.id);b.parent=ids.get(b.parent);for(const i of b.items) if(i.link)i.link=ids.get(i.link);}
    await db('boards','readwrite',s=>{data.boards.forEach(b=>s.put(b));});dialog.close();await home();
  });},
  tips(){sheet('Как работать','<p>Двойной щелчок или касание дважды открывает текст. На пустом месте появится карточка.</p><p>Потяните за плюс у карточки или нажмите Tab при вводе, чтобы продолжить цепочку.</p><p>Вставьте список на доску. Каждая строка станет карточкой. Внутри текста вставка сохраняет строки.</p><p>В свойствах «•••» можно открыть вложенную доску, добавить срок и комментарий. Shift расширяет выделение. Для телефона есть лассо.</p><p>Данные хранятся в этом браузере. Скачивайте архив в разделе «Мои доски».</p>');}
});

let snapshots=[],calendarDate=new Date();
function versionPreview(){
  const v=snapshots[+$('time').value]; if(!v) return;
  $('when').textContent=new Date(v.at).toLocaleString('ru');
  const c=document.createElement('canvas');c.width=460;c.height=308;c.id='preview';$('preview').replaceWith(c);thumb(c,v.snapshot);
}
function historic(){return snapshots[+$('time').value].snapshot;}
async function followLink(i){
  if(i.link) return navigate(await getBoard(i.link));
  if(i.url && /^https?:\/\//i.test(i.url)) {const a=document.createElement('a');a.href=i.url;a.target='_blank';a.rel='noopener noreferrer';a.click();}
}
function cardBody(i){
  return [i.text,...(i.checks||[]).map(c=>(c.done?'☑ ':'☐ ')+c.text)].join('\n');
}
function textSize(i){return i.heading?23:CARD_FS;}
function itemLabel(i){return [i.locked?'▣':'',i.link?'↗ Доска':'',i.url?hostName(i.url):'',i.due?i.due.split('-').reverse().join('.'):'',i.comments?.length?'✎ '+i.comments.length:'',i.audio?'▶ Запись':''].filter(Boolean).join(' · ');}
function hostName(url){try{return new URL(url).hostname;}catch{return '';}}
function calendar(){
  const y=calendarDate.getFullYear(),m=calendarDate.getMonth(),days=new Date(y,m+1,0).getDate();
  const key=d=>[y,String(m+1).padStart(2,'0'),String(d).padStart(2,'0')].join('-');
  const cards=doc.items.filter(i=>i.t==='card');
  let grid='<div class="month">'+['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(n=>'<b>'+n+'</b>').join('')+'<i></i>'.repeat((new Date(y,m,1).getDay()+6)%7);
  for(let d=1;d<=days;d++) grid+='<div>'+button('newDay',d,key(d))+cards.filter(i=>i.due===key(d)).map(i=>button('selectCard',(i.status===2?'✓ ':'')+(i.text||'Задача'),i.id)).join('')+'</div>';
  sheet(calendarDate.toLocaleDateString('ru',{month:'long',year:'numeric'}),button('prevMonth','←')+button('nextMonth','→')+grid+'</div><p>Нажмите на дату, чтобы добавить карточку. Срок существующей карточки можно изменить в её свойствах.</p>',true);
}
Object.assign(actions,{
  async history(){
    await flush(); snapshots=await versionsFor(doc.board.id);
    sheet('История доски','<p>До 20 последних снимков. Во время работы автоматические снимки создаются с интервалом от 30 секунд.</p>'+
      (snapshots.length?`<canvas id="preview"></canvas><output id="when"></output><input type="range" id="time" min="0" max="${snapshots.length-1}" value="${snapshots.length-1}">`:'')+
      '<footer>'+button('checkpoint','Сохранить версию')+(snapshots.length?button('restoreVersion','Восстановить')+button('fork','Открыть копию'):'')+button('timeline','Перемотка')+button('video','Скачать видео')+'</footer>');
    if(snapshots.length){$('time').oninput=versionPreview;versionPreview();}
  },
  async checkpoint(){await archive(doc.board,true);await actions.history();},
  async fork(){const b=fresh(historic(),nameOf(historic())+' · версия');await putBoard(b);await navigate(b);},
  async restoreVersion(){
    const b=clone(historic()); await archive(doc.board,true);
    doc.begin();for(const i of [...doc.items].reverse()) if(doc.get(i.id))doc.remove(i);
    b.items.forEach(i=>doc.add(i)); doc.commit();doc.board.title=$('title').value=b.title;
    doc.board.place=b.place;doc.board.done=b.done;dress();save();pick([]);fit();dialog.close();
  },
  calendar,prevMonth(){calendarDate=new Date(calendarDate.getFullYear(),calendarDate.getMonth()-1,1);calendar();},
  nextMonth(){calendarDate=new Date(calendarDate.getFullYear(),calendarDate.getMonth()+1,1);calendar();},
  newDay(due){const c=newCard(0,0,{due}); dialog.close();addBatch([c]);edit(c,true);},
  selectCard(id){dialog.close();setView('board');pick([id]);goTo(doc.get(id),300,32);},
  follow(){return followLink(single());},
  async details(){
    const l=chosen(),i=single();
    if(!l.length)return;
    if(view!=='board'){const ids=[...sel];setView('board');pick(ids);goTo(union(doc,l),300,44);}
    const locked=l.some(i=>i.locked);
    const tools=button('lock',locked?'Открепить':'Закрепить')+(locked?'':(l.length>1?button('group',l.some(i=>i.group)?'Разгруппировать':'Сгруппировать')+button('align','Выровнять')+button('arrange','Разложить'):'')+(l.every(i=>i.t==='stroke')?button('shapeInk','В фигуру')+(window.ProstorNative?'':button('readInk','Распознать текст')):''));
    if(!i||locked) return sheet('Выбрано объектов · '+l.length,tools);
    const card=i.t==='card', list=(await boards()).filter(b=>b.id!==doc.board.id&&!b.template&&!b.trash);
    const rows=list.map(b=>[b.id,nameOf(b)]);
    const url=i.url || i.text?.match(/https?:\/\/[^\s]+/i)?.[0] || '';
    const formats=card||i.t==='text'?'<div class="formats">'+[['heading','Заголовок'],['bold','Жирный'],['strike','Зачёркнутый'],['bullet','Список']].map(([k,v])=>`<label class="check"><input type="checkbox" id="${k}" ${i[k]?'checked':''}>${v}</label>`).join('')+'</div>':'';
    const more=tools+button('focus','Размышлять')+(card?formats+
      selectField('link','Связанная доска',[['','Нет'],...rows],i.link)+button('child','Создать вложенную')+
      input('url','Ссылка',url,'url')+
      selectField('moveTo','Перенести карточку',[['','Оставить здесь'],...rows],''):'');
    const notes='<h3>Комментарии</h3>'+(i.comments||[]).map(c=>'<p>'+esc(c)+'</p>').join('')+input('comment','Добавить комментарий');
    sheet(card?'Карточка':'Свойства',
      (i.table||i.formula?button('editMedia','Изменить'):'')+
      (i.audio?`<audio controls src="${esc(i.audio)}"></audio>`:'')+
      (card&&i.link?button('follow','Открыть доску'):'')+
      (card&&hostName(url)?`<a href="${esc(/^https?:/i.test(url)?url:'#')}" target="_blank" rel="noopener noreferrer">${esc(i.text?.split('\n')[0]||hostName(url))} · ${esc(hostName(url))}</a>`:'')+
      (card?input('due','Срок',i.due,'date')+'<label>Чек-лист</label><div id="steps"></div>':more+formats)+notes+
      (card?'<details><summary>Ещё: вид, связи, перенос</summary>'+more+'</details>':'')+
      '<footer class="stay">'+button('applyDetails','Сохранить')+'</footer>');
    if(card)stepsEditor(i.checks||[]);
  },
  async applyDetails(){
    const i=single();
    if($('url')?.value && !/^https?:\/\//i.test($('url').value))return message('Введите ссылку с https:// или http://');
    const target=$('moveTo')?.value;
    change(o=>{
      for(const k of ['heading','bold','strike','bullet']) if($(k))o[k]=$(k).checked;
      if(o.t==='text'){o.baseSize ||=o.size;o.size=o.baseSize*(o.heading?1.5:1);}
      if(o.t==='card'){
        o.checks=[...$('steps').children].map(r=>({done:r.children[0].checked,text:r.children[1].value.trim()})).filter(c=>c.text);
        o.link=$('link').value;o.url=$('url').value;o.due=$('due').value;
      }
      const note=$('comment').value.trim();if(note)(o.comments ||= []).push(new Date().toLocaleString('ru')+' · '+note);
    });
    if(target){
      const b=await getBoard(target),u=union(new Doc(b),b.items); b.items.push({...clone(i),id:uid(),x:u?.x||0,y:u?u.y+u.h+40:0});
      b.updated=Date.now();b.rev=(b.rev||0)+1;await putBoard(b);bin(sel);
    }
    dialog.close();
  },
  async child(){
    const i=single(),b=fresh({items:[],place:doc.board.place},i.text?.slice(0,80)||'Новая доска');
    b.parent=doc.board.id;await putBoard(b);change(o=>o.link=b.id);await navigate(b);
  },
  lock(){const value=!chosen().some(i=>i.locked);doc.begin();for(const i of chosen()){doc.touch(i);i.locked=value;}doc.commit();dialog.close();},
  group(){const group=chosen().some(i=>i.group)?null:uid();change(i=>i.group=group);dialog.close();}
});


// One line per step, an empty line always waits at the end. Enter goes on, Backspace in an empty line goes back.
function stepsEditor(list){
  const box=$('steps');
  const row=(c={},before=null)=>{
    const r=document.createElement('div');
    r.innerHTML='<input type="checkbox" aria-label="Сделано"><input type="text" aria-label="Пункт" placeholder="Новый пункт">';
    r.children[0].checked=!!c.done;r.children[1].value=c.text||'';box.insertBefore(r,before);return r;
  };
  list.forEach(c=>row(c));row();
  box.oninput=()=>{if(box.lastElementChild.children[1].value)row();};
  box.onkeydown=e=>{
    if(e.target.type!=='text')return;
    const r=e.target.parentNode;
    if(e.key==='Enter'&&!e.isComposing){e.preventDefault();const next=r.nextElementSibling;(next&&!next.children[1].value?next:row({},next)).children[1].focus();}
    if(e.key==='Backspace'&&!e.target.value&&r.previousElementSibling){e.preventDefault();r.previousElementSibling.children[1].focus();if(r!==box.lastElementChild)r.remove();}
  };
  box.onpaste=e=>{
    const lines=e.clipboardData.getData('text/plain').split('\n').map(t=>t.trim()).filter(Boolean);
    if(lines.length<2||e.target.type!=='text')return;
    e.preventDefault();const r=e.target.parentNode,next=r.nextElementSibling;
    lines.forEach(t=>row({done:/^\[x\]/i.test(t),text:t.replace(/^\[[x ]\]\s*/i,'')},next));
    if(!r.children[1].value&&r!==box.lastElementChild)r.remove();if(box.lastElementChild.children[1].value)row();
  };
}
