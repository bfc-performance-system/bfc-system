// ══════════════════════════════════════════════════════════════════════
// BFC PERFORMANCE SYSTEM — SERVICE WORKER
// Maneja el caché inteligente para que el iPad siempre tenga la versión
// más reciente de forma automática, sin que el usuario tenga que hacer nada.
//
// Estrategia: Network-First con fallback a caché
// - Siempre intenta descargar la versión más reciente del servidor
// - Si no hay internet, usa la versión en caché (la última descargada)
// - Cuando hay una versión nueva, la instala y recarga la app sola
// ══════════════════════════════════════════════════════════════════════

const BFC_CACHE_VERSION = '20261213.154'; // ← mismo número que BFC_APP_VERSION en index.html
const BFC_CACHE_NAME = 'bfc-pms-v' + BFC_CACHE_VERSION;

// Archivos que se guardan en caché para funcionar sin internet
const ARCHIVOS_CACHE = [
  './',
  './index.html'
];

// ── INSTALACIÓN ───────────────────────────────────────────────────────
// Se ejecuta cuando se instala una versión nueva del Service Worker
self.addEventListener('install', function(event) {
  console.log('[BFC-SW] Instalando versión ' + BFC_CACHE_VERSION);
  event.waitUntil(
    caches.open(BFC_CACHE_NAME).then(function(cache) {
      return cache.addAll(ARCHIVOS_CACHE);
    }).then(function() {
      // Activar inmediatamente sin esperar a que se cierren todas las pestañas
      return self.skipWaiting();
    })
  );
});

// ── ACTIVACIÓN ────────────────────────────────────────────────────────
// Se ejecuta cuando el nuevo Service Worker toma el control
// Elimina cachés viejos de versiones anteriores
self.addEventListener('activate', function(event) {
  console.log('[BFC-SW] Activando versión ' + BFC_CACHE_VERSION);
  event.waitUntil(
    caches.keys().then(function(cacheNames) {
      return Promise.all(
        cacheNames.map(function(cacheName) {
          // Eliminar cualquier caché que no sea el de la versión actual
          if (cacheName !== BFC_CACHE_NAME && cacheName.startsWith('bfc-pms-')) {
            console.log('[BFC-SW] Eliminando caché viejo:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    }).then(function() {
      // Tomar control de todas las pestañas abiertas inmediatamente
      return self.clients.claim();
    })
  );
});

// ── INTERCEPTAR PETICIONES (Network-First) ────────────────────────────
// Para index.html: siempre intenta la red primero para tener la versión más reciente
// Para otros recursos: caché primero para velocidad
self.addEventListener('fetch', function(event) {
  var url = new URL(event.request.url);

  // Solo manejar peticiones del mismo origen (GitHub Pages)
  if (url.origin !== location.origin) return;

  // Para el archivo principal: Network-First (siempre busca la versión más reciente)
  var esArchivoPrincipal = url.pathname === '/' ||
    url.pathname.endsWith('/index.html') ||
    url.pathname.endsWith('/');

  if (esArchivoPrincipal) {
    event.respondWith(
      fetch(event.request, { cache: 'no-store' })
        .then(function(respuestaRed) {
          // Descargó la versión más reciente — guardarla en caché
          var respClonada = respuestaRed.clone();
          caches.open(BFC_CACHE_NAME).then(function(cache) {
            cache.put(event.request, respClonada);
          });
          return respuestaRed;
        })
        .catch(function() {
          // Sin internet — usar la versión en caché
          console.log('[BFC-SW] Sin internet — usando caché');
          return caches.match(event.request);
        })
    );
    return;
  }

  // Para otros recursos: caché primero
  event.respondWith(
    caches.match(event.request).then(function(respuestaCache) {
      return respuestaCache || fetch(event.request);
    })
  );
});

// ── DETECTOR DE ACTUALIZACIÓN ─────────────────────────────────────────
// Cuando el Service Worker recibe un mensaje de la app, reenvía a todos los clientes
self.addEventListener('message', function(event) {
  if (event.data && event.data.tipo === 'RECARGAR_APP') {
    self.clients.matchAll({ type: 'window' }).then(function(clientes) {
      clientes.forEach(function(cliente) {
        cliente.navigate(cliente.url);
      });
    });
  }
  // Reenviar mensajes de nueva versión a todos los clientes abiertos
  if (event.data && event.data.tipo === 'NUEVA_VERSION_LISTA') {
    self.clients.matchAll({ type: 'window' }).then(function(clientes) {
      clientes.forEach(function(cliente) {
        cliente.postMessage({ tipo: 'NUEVA_VERSION_LISTA' });
      });
    });
  }
});
