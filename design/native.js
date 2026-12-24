'use strict';
// Inside the Android app the phone itself saves files, reads PDF, reaches a computer in the Wi-Fi and hands over shared things.
// In a browser this file does nothing.
if(window.ProstorNative){
  const phone=window.ProstorNative,calls=new Map();let count=0,remote='';
  window.nativeReply=(n,ok,value)=>{const c=calls.get(n);calls.delete(n);if(c)ok?c[0](value):c[1](Error(value));};
  const ask=(what,...args)=>new Promise((yes,no)=>{calls.set(++count,[yes,no]);phone[what](count,...args);});
  const base64=blob=>new Promise((yes,no)=>{const r=new FileReader();r.onload=()=>yes(r.result.slice(r.result.indexOf(',')+1));r.onerror=()=>no(r.error);r.readAsDataURL(blob);});
  const give=async(blob,name)=>{
    const step=3*262144;
    for(let at=0;at===0||at<blob.size;at+=step)phone.append(name,await base64(blob.slice(at,at+step)),at===0);
  };
  const safeName=n=>n.replace(/[\\/:*?"<>|\n\r]/g,' ').replace(/^\.+/,'').slice(0,90)||'Доска';
  let batch=[],batchT=0;
  download=async(blob,name)=>{
    name=safeName(name);
    try{
      await give(blob,name);await ask('save',name);
      batch.push(name);clearTimeout(batchT);batchT=setTimeout(()=>batch=[],6000);
      const names=[...batch];
      toast(names.length>1?`Сохранено файлов: ${names.length}. Папка «Загрузки/Простор»`:'Сохранено в «Загрузки/Простор»','Отправить',()=>phone.share(JSON.stringify(names)),9000);
      if(dialog.open)message('Сохранено в «Загрузки/Простор»');
    }catch(e){toast('Не получилось сохранить. '+e.message);}
  };
  service=async(url,body,headers={})=>{
    const op=url.split('?')[0];
    if(op==='pdf'){
      const name='in-'+uid()+'.pdf';await give(body,name);
      const pages=await ask('pdf',name);
      return Promise.all(pages.map(async p=>{
        const blob=await (await fetch(p.url)).blob();phone.drop(p.url.slice(5));
        return {w:p.w,h:p.h,src:'data:image/jpeg;base64,'+await base64(blob)};
      }));
    }
    if(!remote||!['sync','here'].includes(op))throw Error('Это доступно в версии для компьютера');
    return JSON.parse(await ask('http',remote+'/api/'+url,headers['X-Session']||'',body??null));
  };
  const linkOf=t=>t.match(/(http:\/\/[^\s/]+)\/\S*#(view|edit|pen)=([\w-]+)/);
  const connect=async link=>{remote=link[1];await join(link[3],link[2]==='pen');};
  const shareOnComputer=actions.share;
  Object.assign(actions,{
    share(){
      if(live)return shareOnComputer();
      sheet('Поделиться',(doc?'<p>Отправьте копию доски: её можно открыть в Просторе на другом телефоне или компьютере.</p><footer>'+button('sendCopy','Отправить копию')+'</footer>':'')+
        '<h3>Работать вместе</h3><p>Откройте общий доступ на компьютере в той же сети Wi-Fi и вставьте сюда ссылку.</p>'+input('joinLink','Ссылка на общую доску','','url')+nameField()+'<footer>'+button('joinBoard','Подключиться')+'</footer>');
    },
    async sendCopy(){
      const name=safeName(fname())+'.prostor';
      await give(new Blob([JSON.stringify({app:'prostor',v:1,board:{...doc.board,items:doc.items,cam}})]),name);
      dialog.close();phone.share(JSON.stringify([name]));
    },
    async joinBoard(){
      const link=linkOf($('joinLink').value);
      if(!link)return message('Нужна ссылка целиком, она начинается с http:// и содержит знак #');
      message('Подключаюсь…');await connect(link);
    }
  });
  // Links open in the phone's browser.
  document.addEventListener('click',e=>{const a=e.target.closest?.('a[href]');if(a&&/^https?:/i.test(a.getAttribute('href'))){e.preventDefault();phone.open(a.href,true);}},true);
  const click=HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click=function(){if(/^https?:/i.test(this.href)&&!this.download)phone.open(this.href,true);else click.call(this);};

  window.nativeInsets=(top,bottom)=>{const s=document.documentElement.style;s.setProperty('--safe-t',top+'px');s.setProperty('--safe',bottom+'px');dispatchEvent(new Event('resize'));};
  window.nativePause=()=>{if(editing)save();flush();};
  // One step back at a time: whatever is on top closes first. false lets the app go to the background.
  window.nativeBack=()=>{
    if(dialog.open)dialog.close();
    else if(editing)endEdit();
    else if($('scrubber'))$('scrubber').lastChild.click();
    else if(showing)endShow();
    else if(away)lookDown();
    else if(document.activeElement?.matches('input,textarea,[contenteditable]'))document.activeElement.blur();
    else if(!$('find').hidden)findClose();
    else if(!$('panel').hidden)closePanel();
    else if(focus)exitFocus();
    else if(viewOnly())actions.disconnect();
    else if(doc&&sel.size)pick([]);
    else if(doc&&view!=='board')setView('board');
    else if(doc&&tool!=='select')setTool('select');
    else if(doc)home();
    else return false;
    return true;
  };
  window.nativeNote=async text=>{
    const link=linkOf(text);
    try{
      if(link)return await connect(link);
      if(dialog.open)dialog.close();
      if(doc)await home();
      await actions.quick(text);
    }catch(e){message(e.message);}
  };
  window.nativeShared=async list=>{
    if(!list.length)return toast('Не удалось открыть файл');
    try{
      if(dialog.open)dialog.close();
      for(const f of list){
        const file=new File([await (await fetch(f.url)).blob()],f.name,{type:f.type});phone.drop(f.file);
        if(/\.(prostor|json)$/i.test(f.name)){
          const t=new DataTransfer();t.items.add(file);$('copyFile').files=t.files;await $('copyFile').onchange({target:$('copyFile')});continue;
        }
        if(!doc)await navigate({id:uid(),title:'',place:prefs.last||'garden',items:[],created:Date.now(),updated:Date.now()});
        if(f.type==='application/pdf')await actions.pdfFile(file);
        else if(f.type.startsWith('image/'))await addImage(file,mid());
        else toast('Такой файл Простор пока не открывает');
      }
    }catch(e){toast(e.message);}
  };
  const paint=dress;
  dress=function(...a){const r=paint(...a);phone.look(!!doc&&!isDark());return r;};
  const wait=setInterval(()=>{if(window.READY){clearInterval(wait);phone.ready();}},30);
}
