
const CACHE_NAME = 'chevron-accounting-v1';
const urlsToCache = [
    '/',
    '/index.html',
    '/css/styles.css',
    '/css/bottom-division.css',
    '/css/modal.css',
    '/css/return-modal.css',
    '/css/pwa.css',
    '/js/script.js',
    '/js/dashboard.js',
    '/js/suppliers.js',
    '/js/customers.js',
    '/js/inventory.js',
    '/js/returns.js',
    '/js/settings.js',
    '/js/api.js',
    '/js/alerts.js',
    '/js/pwa.js',
    '/img/admin.jpg',
    '/icons/icon-192x192.png',
    '/icons/icon-152x152.png',
    '/icons/icon-180x180.png'
];

// Install event - cache resources
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) => {
                console.log('Opened cache');
                // Cache files one by one to avoid failures
                return Promise.all(
                    urlsToCache.map(url => {
                        return cache.add(url).catch(err => {
                            console.log('Failed to cache:', url, err);
                        });
                    })
                );
            })
    );
});

// Fetch event - serve from cache, fallback to network
self.addEventListener('fetch', (event) => {
    event.respondWith(
        caches.match(event.request)
            .then((response) => {
                // Return cached version or fetch from network
                return response || fetch(event.request);
            }
        )
    );
});

// Activate event - clean up old caches
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((cacheNames) => {
            return Promise.all(
                cacheNames.map((cacheName) => {
                    if (cacheName !== CACHE_NAME) {
                        return caches.delete(cacheName);
                    }
                })
            );
        })
    );
});

// Background sync for offline data
self.addEventListener('sync', event => {
  if (event.tag === 'background-sync') {
    event.waitUntil(doBackgroundSync());
  }
});

function doBackgroundSync() {
  // Handle offline data synchronization
  return new Promise((resolve) => {
    // Implement your sync logic here
    console.log('Background sync triggered');
    resolve();
  });
}

// Push notifications
self.addEventListener('push', event => {
  const options = {
    body: event.data ? event.data.text() : 'New notification from Chevron Accounting',
    icon: '/icons/icon-192x192.png',
    badge: '/icons/icon-72x72.png',
    vibrate: [100, 50, 100],
    data: {
      dateOfArrival: Date.now(),
      primaryKey: 1
    }
  };

  event.waitUntil(
    self.registration.showNotification('Chevron Accounting', options)
  );
});
