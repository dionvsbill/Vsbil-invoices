const CACHE_NAME = 'vsbil-invoice-v1.0.3-admin-recovery-20261223';
const urlsToCache = [
    '/',
    '/index.html',
    '/user.html',
    '/help.html',
    '/support.html',
    '/report.html',
    '/reports.html',
    '/contact.html',
    '/privacy.html',
    '/terms.html',
    '/cookie.html',
    '/showcase.html',
    '/shared-invoice.html',
    '/view.html',
    '/invoice-login.html',
    '/offline.html',
    '/css/styles.css',
    '/css/components.css',
    '/css/animations.css',
    '/js/app.js',
    '/js/apps.js',
    '/js/auth-service.js',
    '/js/reports.js',
    '/js/support-service.js',
    '/js/ai-support-client.js',
    '/js/invoice-import.js',
    '/api.html',
    '/openapi.yaml',
    '/js/showcase.js',
    '/js/shared-card.js',
    '/js/view.js',
    '/js/supabase.js',
    '/assets/vsbil-logo.svg',
    'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap',
    'https://cdn.quilljs.com/1.3.7/quill.snow.css',
    'https://cdn.quilljs.com/1.3.7/quill.min.js'
];

// Install Service Worker
self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => {
                console.log('Opened cache');
                return cache.addAll(urlsToCache);
            })
            .then(() => self.skipWaiting())
    );
});

// Activate Service Worker
self.addEventListener('activate', event => {
    event.waitUntil(
        Promise.all([
            caches.keys().then(cacheNames => Promise.all(
                cacheNames.map(cacheName => {
                    if (cacheName !== CACHE_NAME) {
                        console.log('Deleting old cache:', cacheName);
                        return caches.delete(cacheName);
                    }
                })
            )),
            self.clients.claim()
        ])
    );
});

// Fetch Strategy: Cache First, then Network
self.addEventListener('fetch', event => {
    // Skip non-GET requests
    if (event.request.method !== 'GET') return;

    // Skip Supabase requests
    if (event.request.url.includes('supabase.co')) {
        return;
    }

    event.respondWith(
        caches.match(event.request)
            .then(response => {
                // Cache hit - return response
                if (response) {
                    return response;
                }

                // Clone the request
                const fetchRequest = event.request.clone();

                return fetch(fetchRequest).then(response => {
                    // Check if we received a valid response
                    if (!response || response.status !== 200 || response.type !== 'basic') {
                        return response;
                    }

                    // Clone the response
                    const responseToCache = response.clone();

                    caches.open(CACHE_NAME)
                        .then(cache => {
                            cache.put(event.request, responseToCache);
                        });

                    return response;
                }).catch(() => {
                    // If network fails, show offline page
                    if (event.request.url.includes('.html')) {
                        return caches.match('/offline.html');
                    }
                    
                    // For other requests, return a fallback
                    return new Response('Network error', {
                        status: 408,
                        headers: { 'Content-Type': 'text/plain' }
                    });
                });
            })
    );
});

// Push Notifications
self.addEventListener('push', event => {
    const options = {
        body: event.data?.text() || 'New notification from Vsbil Invoice',
        icon: '/assets/vsbil-logo.svg',
        badge: '/assets/vsbil-logo.svg',
        vibrate: [100, 50, 100],
        data: {
            dateOfArrival: Date.now(),
            primaryKey: 1
        },
        actions: [
            {
                action: 'explore',
                title: 'View',
                icon: '/assets/vsbil-logo.svg'
            },
            {
                action: 'close',
                title: 'Close',
                icon: '/assets/vsbil-logo.svg'
            }
        ]
    };

    event.waitUntil(
        self.registration.showNotification('Vsbil Invoice', options)
    );
});

// Notification Click Handler
self.addEventListener('notificationclick', event => {
    event.notification.close();

    if (event.action === 'close') {
        return;
    }

    event.waitUntil(
        clients.matchAll({ type: 'window', includeUncontrolled: true })
            .then(windowClients => {
                for (const client of windowClients) {
                    if (client.url === '/' && 'focus' in client) {
                        return client.focus();
                    }
                }
                if (clients.openWindow) {
                    return clients.openWindow('/');
                }
            })
    );
});

// Background Sync
self.addEventListener('sync', event => {
    if (event.tag === 'sync-invoices') {
        event.waitUntil(syncInvoices());
    }
});

async function syncInvoices() {
    // Implement offline sync logic here
    console.log('Syncing invoices...');
}