const CACHE='prostor-shell-7';
const shell=['./','index.html','app.webmanifest','icon.svg','style.css','fonts.css','sketch.css','studio.css',
  ...['app','engine','place','arrange','studio','media','connect','native'].map(n=>n+'.js'),
  ...['Onest','Forum'].flatMap(n=>['cyrillic','latin'].map(a=>'fonts/'+n+'-'+a+'.woff2')),
  ...['attic','garden','terrace','cafe'].flatMap(n=>['day','dusk','lit'].map(m=>'art/'+n+'_'+m+'.webp')),
  ...['bench','flower','books','mug','fir'].map(n=>'art/keep_'+n+'.webp'),'art/tools.webp'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(c=>c.addAll(shell)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const name of await caches.keys())if(name.startsWith('prostor-shell-')&&name!==CACHE)await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==location.origin||url.pathname.includes('/api/'))return;
  event.respondWith(caches.match(event.request,{ignoreSearch:true}).then(c=>c||fetch(event.request)));
});
