'use strict';
function drawRoom(){
  const place=doc?.board.place||prefs.last||'garden';
  let el=$('decor');if(!el){el=document.createElement('div');el.id='decor';$('world').append(el);}
  const chosen=(prefs.decor?.[place]??[0,1,2,3]).filter(i=>KEEPSAKES[i]&&i<prefs.finished);
  el.classList.toggle('dark',Place.dark);
  const picture=(name,style)=>`<img alt="" src="${sceneArt('keep',name)}" style="${style}">`;
  el.innerHTML=chosen.length?picture('bench','left:0;bottom:0;width:100%')+chosen.map(i=>{const [name,,x,w]=KEEPSAKES[i];return picture(name,`left:${x}%;width:${w}%;bottom:67%`);}).join(''):'';
}
// file, name, left edge and width on the bench in percent
const KEEPSAKES=[['flower','Цветок',4,22],['books','Книги',29,23],['mug','Кружка',56,11],['fir','Ёлочка',71,25]];
actions.decor=()=>{
  const id=doc.board.place,active=prefs.decor?.[id]??[0,1,2,3];
  sheet('Обустроить место','<p>За каждую из первых четырёх законченных досок откроется предмет. У каждого места своя коллекция.</p>'+
    KEEPSAKES.map(([,n],i)=>`<label class="check"><input type="checkbox" data-decor="${i}" ${i>=prefs.finished?'disabled':active.includes(i)?'checked':''}>${n} ${i>=prefs.finished?'· после '+(i+1)+(i?'-х досок':'-й доски'):''}</label>`).join('')+
    selectField('season','Погода',[['','Как в этом месте'],['auto','По сезону'],['snow','Снег'],['rain','Дождь'],['leaves','Листья'],['clear','Ясно']],prefs.season)+
    '<footer>'+button('decorate','Применить')+'</footer>');
};
actions.decorate=()=>{
  (prefs.decor||={})[doc.board.place]=[...dialog.querySelectorAll('[data-decor]:checked')].map(e=>+e.dataset.decor);
  prefs.season=$('season').value;Place.seed();drawRoom();savePrefs();dialog.close();lookUp();
};

function chooseFile(accept,fn,camera=false){
  const el=$('attach');el.value='';el.accept=accept;
  if(camera) el.setAttribute('capture','environment');else el.removeAttribute('capture');
  el.onchange=async()=>{if(!el.files.length)return;try{await fn(el.files[0]);}catch(e){message(e.message);}};
  el.click();
}
function editMedia(i){
  if(i.locked)return;
  if(i.table) gridEditor(i);else formulaEditor(i);
}
function gridEditor(i){
  sheet('Таблица',area('cells','Строки по одной на линию, столбцы через |',i?.table||'Задача | Срок | Кто\nЭскиз | Пятница | Я')+
    '<p>Можно вставить ячейки из электронной таблицы. Двойное нажатие откроет редактор снова.</p><footer>'+button('makeTable','Готово',i?.id)+'</footer>');
}
function formulaEditor(i){
  sheet('Формула',input('math','Выражение',i?.formula||'x = \\frac{-b ± \\sqrt{b^2 - 4ac}}{2a}')+
    '<p>Поддерживаются степени ^, индексы _, дроби \\frac{a}{b}, корни \\sqrt{x}, греческие буквы и знаки Unicode.</p><canvas id="mathPreview"></canvas><footer>'+button('makeFormula','Готово',i?.id)+'</footer>');
  $('math').oninput=()=>{try{formulaCanvas($('mathPreview'),$('math').value);message('');}catch(e){message(e.message);}};
  $('math').oninput();
}
// Compose a small expression from baseline-aligned boxes in canvas coordinates.
function formulaCanvas(canvas,value){
  let src=value.trim(),n=0;
  if(!src||src.length>400) throw Error('Введите от 1 до 400 символов');
  const g=canvas.getContext('2d');
  function parse(size,one=false,depth=0){
    if(depth>15)throw Error('Слишком много вложенных скобок');
    const parts=[];let width=0;
    while(n<src.length && src[n]!=='}'){
      const token=/^\\[a-z]+/i.exec(src.slice(n))?.[0]||src[n];
      n+=token.length;
      const arg=z=>{
        if(src[n]!=='{')return parse(z,true,depth+1);
        n++;const v=parse(z,false,depth+1);
        if(src[n++]!=='}')throw Error('Закройте фигурную скобку');return v;
      };
      let v;
      if(token==='\\frac'){
        const a=arg(size*.8),b=arg(size*.8),w=Math.max(a.w,b.w)+12;
        v={w,u:a.u+a.d+size*.35,d:b.u+b.d+4,paint(x,y){
          const line=y-size*.25;g.fillRect(x,line,w,1.7);a.paint(x+(w-a.w)/2,line-4-a.d);b.paint(x+(w-b.w)/2,line+4+b.u);
        }};
      }else if(token==='\\sqrt'){
        const a=arg(size);
        v={w:a.w+size*.9,u:a.u+6,d:a.d,paint(x,y){
          g.beginPath();g.moveTo(x,y-size*.25);g.lineTo(x+size*.2,y-size*.35);g.lineTo(x+size*.38,y+a.d*.65);g.lineTo(x+size*.68,y-a.u-4);g.lineTo(x+size*.72+a.w,y-a.u-4);g.stroke();a.paint(x+size*.7,y);
        }};
      }else if(token==='^'||token==='_'){
        const a=arg(size*.67),dy=token==='^'?-size*.5:size*.27;
        v={w:a.w,u:a.u-dy,d:a.d+dy,paint:(x,y)=>a.paint(x,y+dy)};
      }else if(token==='{'){n--;v=arg(size);}
      else{
        const t=({'\\pi':'π','\\alpha':'α','\\beta':'β','\\gamma':'γ','\\theta':'θ','\\sum':'∑','\\times':'×','\\infty':'∞','\\pm':'±','\\int':'∫'})[token]||token;
        const font=size+'px Cambria Math,serif';g.font=font;
        v={w:g.measureText(t).width,u:size*.82,d:size*.27,paint(x,y){g.font=font;g.fillText(t,x,y);}};
      }
      parts.push([v,width]);width+=v.w;if(one)break;
    }
    if(!parts.length)throw Error('Пропущено выражение');
    return {w:width,u:Math.max(...parts.map(([v])=>v.u)),d:Math.max(...parts.map(([v])=>v.d)),paint(x,y){parts.forEach(([v,dx])=>v.paint(x+dx,y));}};
  }
  const box=parse(34);if(n!==src.length)throw Error('Проверьте скобки');
  canvas.width=Math.ceil(2*(box.w+42));canvas.height=Math.ceil(2*(box.u+box.d+42));
  g.scale(2,2);g.fillStyle='#fffdf6';g.fillRect(0,0,canvas.width,canvas.height);g.fillStyle=g.strokeStyle='#22302c';g.lineWidth=1.8;box.paint(20,box.u+20);
}
function mediaImage(canvas,extra,id){
  const w=Math.min(800,canvas.width/2);
  const props={...extra,src:canvas.toDataURL(),w,h:w*canvas.height/canvas.width};
  if(id)change(i=>Object.assign(i,props),[doc.get(id)]);
  else addBatch([{t:'image',id:uid(),x:0,y:0,at:Date.now(),...props}]);
  dialog.close();
}
const serviceHint='Запустите python tools/serve.py и откройте http://localhost:8765';
async function service(url,body,headers={}){
  if(location.protocol==='file:')throw Error(serviceHint);
  const res=await fetch('./api/'+url,{method:body===undefined?'GET':'POST',headers:{'X-Prostor':'1',...headers},body});
  if(!res.ok)throw Error((await res.text()).slice(0,190)||'Сервер недоступен');
  return res.json();
}
let recording;
async function recordNote(){
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error('Для записи откройте приложение через HTTPS или localhost');
  const stream=await navigator.mediaDevices.getUserMedia({audio:true});
  if(!dialog.open){stream.getTracks().forEach(t=>t.stop());return;}
  const rec=recording=new MediaRecorder(stream),chunks=[];
  rec.ondataavailable=e=>chunks.push(e.data);
  rec.onstop=()=>{
    stream.getTracks().forEach(t=>t.stop());
    if(recording!==rec ||!rec.keep)return;
    const reader=new FileReader();reader.onload=()=>{addBatch([newCard(0,0,{text:'Голосовая заметка',audio:reader.result})]);dialog.close();};
    reader.readAsDataURL(new Blob(chunks,{type:rec.mimeType.split(';')[0]}));
  };
  sheet('Идёт запись','<p>Запись сохранится внутри карточки. Прослушать её можно через «•••».</p>'+button('endRecording','Остановить и сохранить'));
  rec.start();
  dialog.addEventListener('close',()=>{if(rec.state!=='inactive')rec.stop();},{once:true});
}
Object.assign(actions,{
  insert(){
    const items=[
      ['table','Таблица'],['formula','Формула'],['markdown','Markdown'],['pdf','Страницы PDF'],
      ['photo','Камера'],['image','Изображение'],['voice','Записать голос'],['web','Ссылка']
    ];
    sheet('Добавить','<div class="insert-commands">'+items.map(([a,n])=>command(a,n)).join('')+
      '</div>'+(location.protocol==='file:'?'<p>Для добавления страниц PDF откройте Простор через локальный сервер.</p>':''));

  },
  table(){gridEditor();},formula(){formulaEditor();},editMedia(){editMedia(single());},
  makeFormula(id){const c=document.createElement('canvas'),formula=$('math').value;formulaCanvas(c,formula);mediaImage(c,{formula},id);},
  makeTable(id){
    const table=$('cells').value.trim(),rows=table.split('\n').map(l=>l.split(/\||\t/).map(x=>x.trim()));
    const cols=Math.max(...rows.map(r=>r.length));
    if(!table||rows.length>90||cols>20) return message('Введите до 90 строк и 20 столбцов');
    const c=document.createElement('canvas'),g=c.getContext('2d');c.width=cols*360;c.height=rows.length*92;g.scale(2,2);
    rows.forEach((row,r)=>{for(let n=0;n<cols;n++){
      const x=n*180,y=r*46;g.fillStyle=r?'#fffdf6':'#26382f';g.fillRect(x,y,180,46);g.strokeStyle='#87948a';g.strokeRect(x+.5,y+.5,179,45);
      g.fillStyle=r?'#22302c':'#fffdf6';g.font='500 17px Onest';g.fillText(row[n]||'',x+10,y+29,158);
    }});
    mediaImage(c,{table},id);
  },
  markdown(){chooseFile('.md,.markdown,.txt',async f=>{
    const lines=(await f.text()).split(/\r?\n/).filter(t=>t.trim()); let y=0;
    const cards=lines.map(line=>{
      const url=line.match(/\[[^\]]+\]\((https?:\/\/[^)]+)\)/)?.[1];
      const text=line.replace(/^#{1,6}\s+|^\s*[-*+]\s+(\[[xX ]\]\s+)?/,'').replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/\*\*/g,'');
      const c=newCard(0,y,{text,url,heading:/^#/.test(line),bold:line.includes('**'),status:/\[[xX]\]/.test(line)?2:0,w:320});
      fitItem(c);y+=c.h+20;return c;
    });dialog.close();addBatch(cards);
  });},
  pdf(){chooseFile('.pdf',f=>actions.pdfFile(f));},
  async pdfFile(f){
    message('Открываю PDF…');const pages=await service('pdf',f);let y=0;
    const items=pages.map(p=>{const h=720*p.h/p.w,o={t:'image',x:0,y,w:720,h,src:p.src,at:Date.now(),id:uid(),locked:true};y+=h+36;return o;});
    dialog.close();addBatch(items);pick([]);setTool('pen');toast('Страницы закреплены. Пишите поверх них пером.');
  },
  image(){dialog.close();$('file').click();},
  photo(){chooseFile('image/*',async f=>{dialog.close();await addImage(f,mid());},true);},
  voice:recordNote,endRecording(){recording.keep=true;recording.stop();message('Сохраняю…');},
  web(){sheet('Ссылка',input('webAddress','Адрес','','url')+input('webTitle','Название')+'<p>Вы можете добавить обложку со своего устройства.</p><input type="file" id="cover" accept="image/*"><footer>'+button('addWeb','Добавить')+'</footer>');},
  async addWeb(){
    const url=$('webAddress').value.trim();if(!/^https?:\/\//i.test(url)||!hostName(url))return message('Укажите адрес с https:// или http://');
    const card=newCard(0,0,{text:$('webTitle').value||hostName(url),url,w:280,color:'blue'});fitItem(card);
    const file=$('cover').files[0];
    if(file){const bitmap=await createImageBitmap(file),c=document.createElement('canvas');c.width=560;c.height=280;c.getContext('2d').drawImage(bitmap,0,0,560,280);
      const group=card.group=uid();card.y=140;addBatch([{id:uid(),t:'image',src:c.toDataURL(),x:0,y:0,w:280,h:140,at:Date.now(),group,url},card]);
    }else addBatch([card]);dialog.close();
  },
  async readInk(){
    message('Распознаю штрихи…');
    const strokes=chosen().map(i=>Array.from({length:i.pts.length/3},(_,n)=>[i.x+i.pts[3*n],i.y+i.pts[3*n+1]]));
    const {text}=await service('ink',JSON.stringify(strokes));
    sheet('Результат распознавания',area('readText','Проверьте текст',text)+'<footer>'+button('inkCard','Добавить карточку')+'</footer>');
  },
  inkCard(){const c=newCard(0,0,{text:$('readText').value});fitItem(c);addBatch([c]);dialog.close();},
  timeline(){
    dialog.close();if(!doc.items.length)return toast('Доска пустая');
    startReplay();const el=document.createElement('div');el.id='scrubber';
    el.innerHTML='<button>Пауза</button><input type="range" min="0" max="1000" value="0" aria-label="Ход перемотки"><button>Готово</button>';document.body.append(el);
    const range=el.children[1],toggle=el.firstChild;
    const update=()=>{if(!replay)return el.remove();if(replay.total)range.value=1000*replay.t/replay.total;requestAnimationFrame(update);};update();
    range.oninput=()=>{if(!replay?.total)return;replay.paused=true;toggle.textContent='Дальше';replay.t=range.value*replay.total/1000;dirty=true;};
    toggle.onclick=()=>{if(!replay)return;replay.paused=!replay.paused;toggle.textContent=replay.paused?'Дальше':'Пауза';};
    el.lastChild.onclick=()=>{replay=fly=null;document.body.classList.remove('showing');dirty=true;el.remove();};
  },
  async video(){
    if(!doc.items.length)return message('Доска пустая');
    if(!window.MediaRecorder||!MediaRecorder.isTypeSupported('video/webm'))return message('Запись WebM недоступна в этом браузере');
    const c=document.createElement('canvas');c.width=1280;c.height=720;
    const u=union(doc,doc.items),z=Math.min(1200/u.w,640/u.h),g=c.getContext('2d');
    const list=[...doc.items].sort((a,b)=>a.at-b.at);await picturesReady(list);
    g.fillStyle='#fffdf6';g.fillRect(0,0,1280,720);
    g.translate(640,360);g.scale(z,z);g.translate(-u.x-u.w/2,-u.y-u.h/2);
    const stream=c.captureStream(25),rec=new MediaRecorder(stream,{mimeType:'video/webm'}),data=[];
    rec.ondataavailable=e=>data.push(e.data);rec.onstop=()=>{stream.getTracks().forEach(t=>t.stop());if(data.length)download(new Blob(data,{type:'video/webm'}),fname()+'.webm');};
    rec.start();const frames=Math.min(450,Math.max(45,list.length*6));let n=0;
    for(let k=1;k<=frames;k++){
      while(n<list.length*k/frames)drawItem(g,doc,list[n++],{z,dark:false});
      message('Запись видео · '+Math.round(k*100/frames)+'%');await new Promise(r=>setTimeout(r,40));if(!dialog.open)break;
    }
    rec.stop();message('Видео готово');
  }
});

