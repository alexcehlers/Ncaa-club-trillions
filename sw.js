const API_URL = 'https://script.google.com/macros/s/AKfycbyZKyCrHfH-WnA35mUers9oVM6i152Dyhiga3toWBioXEspxbQG68w1-NiDmT3gWDk4Kg/exec';
const SHELL_CACHE = 'ncaa-hub-shell-v1';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== SHELL_CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  if (event.request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const res = await fetch(event.request, { cache: 'no-store' });
        if (res && res.ok) {
          const cache = await caches.open(SHELL_CACHE);
          cache.put('./', res.clone()).catch(() => {});
        }
        return res;
      } catch (_) {
        const cache = await caches.open(SHELL_CACHE);
        return (await cache.match('./')) || (await cache.match(event.request)) || Response.error();
      }
    })());
  }
});

self.addEventListener('push', (event) => {
  const fetchBriefNotification = async () => {
    let title = '🏈 NCAA Weekly Analyst Brief';
    let body = 'Your weekly College GameDay breakdown is ready!';

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(API_URL + '?api=1&briefOnly=1&_t=' + Date.now(), {
        redirect: 'follow',
        signal: controller.signal
      });
      if (res.ok) {
        const json = await res.json();
        if (json && json.latestBrief) {
          title = json.latestBrief.title || title;
          body = json.latestBrief.body || body;
        }
      }
    } catch (_) {
      // Fallback title/body already set so iOS always receives a notification
    } finally {
      clearTimeout(timer);
    }

    return self.registration.showNotification(title, {
      body,
      icon: './apple-touch-icon.png',
      badge: './apple-touch-icon.png',
      tag: 'weekly-analyst-brief',
      renotify: true,
      data: { url: './?tab=analyst' }
    });
  };

  event.waitUntil(fetchBriefNotification());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = new URL('./?tab=analyst', self.registration.scope).href;

  event.waitUntil((async () => {
    const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windowClients) {
      if (client.url.startsWith(self.registration.scope) && 'focus' in client) {
        client.postMessage({ type: 'OPEN_ANALYST' });
        return client.focus();
      }
    }
    if (self.clients.openWindow) {
      return self.clients.openWindow(targetUrl);
    }
  })());
});
