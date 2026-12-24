// Guarda as telas no celular (abrem na hora, mesmo com o PC desligado) e mostra os avisos com a tela bloqueada.
// Nada do que é seu passa por aqui: pasta, sessão e conversa vêm sempre do PC.
const COFRE = 'remoto-__MARCA__';
const TELAS = ['/', '/app.css', '/app.js', '/texto.js', '/icone.svg', '/icone.png', '/fontes/manrope-latin.woff2', '/fontes/dm-sans-latin.woff2'];

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const cofre = await caches.open(COFRE);
  await cofre.addAll(TELAS.map((t) => new Request(t, { cache: 'reload' })));
  await self.skipWaiting();
})()));

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const n of await caches.keys()) if (n.startsWith('remoto-') && n !== COFRE) await caches.delete(n);
  await self.clients.claim();
})()));

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  // O resto, inclusive /entrar e /api, vai direto para a rede.
  if (e.request.method !== 'GET' || u.origin !== location.origin || !TELAS.includes(u.pathname)) return;
  e.respondWith(caches.open(COFRE).then((c) => c.match(u.pathname)).then((r) => r || fetch(e.request)));
});

self.addEventListener('push', (e) => {
  let a = {};
  try { a = e.data.json(); } catch { /* o iPhone exige mostrar alguma coisa a cada aviso */ }
  e.waitUntil(self.registration.showNotification(a.titulo || 'Remoto', {
    body: a.texto || 'Tem novidade numa conversa.', tag: a.assunto, icon: '/icone.png', data: { caminho: a.caminho || '/' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const { caminho } = e.notification.data;
  e.waitUntil((async () => {
    const [aberta] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (!aberta) return self.clients.openWindow(caminho);
    await aberta.focus().catch(() => {});
    aberta.postMessage({ caminho });
  })());
});
