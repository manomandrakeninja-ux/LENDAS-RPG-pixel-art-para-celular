// Service worker do LENDAS: guarda o núcleo do build para jogar sem internet,
// garantindo que personagens, NPCs, monstros, terrenos e sons atualizados sempre cheguem na hora.
// A lista __PRECACHE__ e a versão são preenchidas pelo build (vite.config.js).
// Todos os caminhos são relativos ao próprio sw.js (o GitHub Pages usa base './').
const VERSION = '__VERSION__';
const CACHE = `lendas-${VERSION}`;
const PRECACHE = /*__PRECACHE__*/[];

// Bundles com hash de conteúdo gerados pelo Vite (imutáveis: podem ficar cache-first).
const HASHED_BUNDLE = /\/assets\/[^/]+-[A-Za-z0-9_-]{6,}\.(js|css|woff2?)$/i;
// Núcleo leve instalado imediatamente (evita 245 downloads simultâneos no celular).
const CORE_SHELL = /^(\.\/|\.\/index\.html|\.\/manifest\.webmanifest|\.\/favicon\.png|\.\/assets\/[^/]+-[A-Za-z0-9_-]{6,}\.(js|css|woff2?))$/i;

self.addEventListener('install', (event) => {
  // O motor 3D é opcional e entra no cache ao ser solicitado pelo jogador.
  const core = PRECACHE.filter(file => CORE_SHELL.test(file) && !file.startsWith('./assets/three-'));
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => Promise.all(core.map((file) => {
        const url = new URL(file, self.location).href;
        return fetch(url, { cache: HASHED_BUNDLE.test(url) ? 'force-cache' : 'reload', credentials: 'same-origin' })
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

async function handleNavigate(request) {
  const indexUrl = new URL('./index.html', self.location).href;
  const rootUrl = new URL('./', self.location).href;
  try {
    // Usa string URL (nunca new Request(navigateRequest, ...), que lança TypeError no Safari/iOS/Firefox).
    const response = await fetch(request.url, { cache: 'no-cache', credentials: 'same-origin', redirect: 'follow' });
    if (response.ok) {
      const copy = response.clone();
      caches.open(CACHE).then((cache) => cache.put(indexUrl, copy)).catch(() => {});
    }
    return response;
  } catch {
    const cached = (await caches.match(indexUrl)) || (await caches.match(rootUrl));
    if (cached) return cached;
    return new Response('Sem conexão com a internet. Tente novamente quando voltar online.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') return;

  // Páginas: rede primeiro (pega a versão nova), cache seguro quando estiver sem internet.
  if (request.mode === 'navigate') {
    event.respondWith(handleNavigate(request));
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
            caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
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
    fetch(request.url, { cache: 'no-cache', credentials: 'same-origin' }).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
      }
      return response;
    }).catch(() => offlineFallback(request))
  );
});
