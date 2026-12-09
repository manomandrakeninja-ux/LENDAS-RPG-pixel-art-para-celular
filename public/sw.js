// Service worker do LENDAS: guarda os arquivos do build para jogar sem internet,
// garantindo que personagens, NPCs, monstros, terrenos e sons atualizados sempre cheguem na hora.
// A lista __PRECACHE__ e a versão são preenchidas pelo build (vite.config.js).
// Todos os caminhos são relativos ao próprio sw.js (o GitHub Pages usa base './').
const VERSION = '__VERSION__';
const CACHE = `lendas-${VERSION}`;
const PRECACHE = /*__PRECACHE__*/[];

// Bundles com hash de conteúdo gerados pelo Vite (imutáveis: podem ficar cache-first).
const HASHED_BUNDLE = /\/assets\/[^/]+-[A-Za-z0-9_-]{6,}\.(js|css|woff2?)$/i;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => Promise.all(PRECACHE.map((file) => {
        const url = new URL(file, self.location).href;
        return fetch(new Request(url, { cache: 'reload' }))
          .then((response) => (response.ok ? cache.put(url, response) : undefined))
          .catch(() => {});
      })))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('lendas-') && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

async function offlineFallback(request) {
  const exact = await caches.match(request);
  if (exact) return exact;
  const cleanUrl = request.url.split('?')[0];
  if (cleanUrl !== request.url) {
    const base = await caches.match(cleanUrl);
    if (base) return base;
  }
  return Response.error();
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  // Páginas: rede primeiro (pega a versão nova), cache quando estiver sem internet.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(new Request(request, { cache: 'no-cache' })).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(new URL('./index.html', self.location).href, copy));
        }
        return response;
      }).catch(() => caches.match(new URL('./index.html', self.location).href))
    );
    return;
  }

  // Bundles JS/CSS/fontes com hash do Vite: cache-first (cada deploy gera novo hash).
  if (HASHED_BUNDLE.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        }).catch(() => offlineFallback(request));
      })
    );
    return;
  }

  // Assets sem hash (personagens, NPCs, monstros, terrenos, construções, VFX, UI, áudio):
  // REDE PRIMEIRO para que deploys novos nunca fiquem presos em sprites antigos, com fallback offline.
  event.respondWith(
    fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy));
      }
      return response;
    }).catch(() => offlineFallback(request))
  );
});
