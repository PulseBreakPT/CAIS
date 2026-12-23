// Guarda a aplicação no aparelho. Os dados não passam por aqui: vivem no armazenamento local e seguem por /api.
self.addEventListener('install',event => event.waitUntil(caches.open(NAME).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate',event => event.waitUntil(caches.keys().then(names => {
  // Fica também a versão anterior, para quem ainda a tem aberta.
  const old = names.filter(n => n.startsWith('cais-carga-') && n !== NAME);
  return Promise.all(old.slice(0,-1).map(n => caches.delete(n)));
}).then(() => self.clients.claim())));
const timeout = (request,ms) => new Promise((done,fail) => { const t = setTimeout(() => fail(new Error('lento')),ms); fetch(request).then(r => { clearTimeout(t); done(r); },e => { clearTimeout(t); fail(e); }); });
self.addEventListener('fetch',event => {
  const {request} = event, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  if (request.mode === 'navigate') {
    // Com rede vem a versão nova; sem rede, ou com rede fraca, abre a que está guardada.
    event.respondWith(timeout(request,3500).then(async r => { if (r.ok) (await caches.open(NAME)).put('./',r.clone()); return r; }).catch(async () => (await caches.match('./',{cacheName:NAME})) ?? (await caches.match('./')) ?? Response.error()));
    return;
  }
  event.respondWith(caches.match(request,{ignoreVary:true}).then(hit => hit ?? fetch(request)));
});
// Avisos: aparecem mesmo com a aplicação fechada. Ao tocar, abre-se na página certa.
self.addEventListener('push',event => { let m = {}; try { m = event.data.json(); } catch { /* aviso sem texto */ } event.waitUntil(self.registration.showNotification(m.title ?? 'Cais Carga',{body:m.body ?? '',tag:m.tag,renotify:Boolean(m.tag),icon:'./assets/icon-192.png',badge:'./assets/icon-192.png',lang:'pt-PT',data:{url:m.url ?? '#'}})); });
self.addEventListener('notificationclick',event => { event.notification.close(); const url = new URL('./' + (/^#[\w-]*$/.test(event.notification.data?.url) ? event.notification.data.url : ''),self.registration.scope).href; event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(async all => { const open = all.find(c => c.url.startsWith(self.registration.scope)); if (open) { await open.focus(); return open.navigate(url).catch(() => undefined); } return self.clients.openWindow(url); })); });
