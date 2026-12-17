const CACHE_NAME = 'piremaxx-gestor-v82';
const APP_SHELL = [
  '/',
  '/index.html',
  '/vendas.html',
  '/venda-pdf.html',
  '/clientes.html',
  '/financeiro.html',
  '/financeiro-pagamentos.html',
  '/compras.html',
  '/produtos.html',
  '/frota.html',
  '/relatorios.html',
  '/configuracoes.html',
  '/novo-cliente.html',
  '/novo-produto.html',
  '/novo-servico.html',
  '/novo-comprador.html',
  '/login.html',
  '/offline.html',
  '/styles.css',
  '/mobile.css',
  '/vendas.css',
  '/menu-lateral.js',
  '/pwa.js',
  '/auth-guard.js',
  '/vendas.js',
  '/vendas-importadas.js',
  '/vendas-performance.js',
  '/manifest.webmanifest',
  '/public/images/icone%20pwa.png?v=25',
  '/public/apple-touch-icon.png',
  '/public/pwa-icon.svg',
  '/public/logo.png',
  '/public/logo.webp'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return Promise.allSettled(APP_SHELL.map(function (url) {
        return cache.add(new Request(url, { cache: 'reload' })).catch(function (err) {
          console.warn('Cache add skipped:', url, err);
        });
      }));
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key !== CACHE_NAME) return caches.delete(key);
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/v/')) return;

  // Arquivo grande e versionado por query (?v=...): cache-first evita baixar 1,2 MB em toda visita
  if (url.pathname === '/vendas-importadas.js') {
    event.respondWith(
      caches.match(event.request).then(function (cached) {
        if (cached) return cached;
        return fetch(event.request).then(function (response) {
          if (response && response.ok) {
            var copy = response.clone();
            caches.open(CACHE_NAME).then(function (cache) {
              cache.put(event.request, copy);
            });
          }
          return response;
        });
      })
    );
    return;
  }

  event.respondWith(
    fetch(event.request, { cache: 'no-cache' }).then(function (response) {
      if (response && response.ok) {
        var copy = response.clone();
        caches.open(CACHE_NAME).then(function (cache) {
          cache.put(event.request, copy);
        });
      }
      return response;
    }).catch(function () {
      return caches.match(event.request, { ignoreSearch: true }).then(function (cached) {
        if (cached) return cached;
        if (event.request.mode === 'navigate') {
          return caches.match('/index.html').then(function (indexFallback) {
            return indexFallback || caches.match('/offline.html');
          });
        }
        return new Response('', { status: 404, statusText: 'Not Found' });
      });
    })
  );
});
