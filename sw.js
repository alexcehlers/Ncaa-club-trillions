const API_URL = 'https://script.google.com/macros/s/AKfycbyZKyCrHfH-WnA35mUers9oVM6i152Dyhiga3toWBioXEspxbQG68w1-NiDmT3gWDk4Kg/exec';
const SUPABASE_URL = 'https://pwvububrckapongxfint.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_ML4l6UWISXYl89Xo2XLHBQ_2GZ4ymFh';
const SHELL_CACHE = 'ncaa-hub-shell-v2';

function formatBriefTitle_(wkStr) {
  const s = String(wkStr || '').trim();
  const isRecap = s.toLowerCase().endsWith('-recap');
  const base = isRecap ? s.slice(0, -6) : s;
  const lower = base.toLowerCase();
  const cfpMap = {
    'cfp-r1': 'CFP 1st Round',
    'cfp-qf': 'CFP Quarterfinals',
    'cfp-semi': 'CFP Semifinals',
    'cfp-natty': 'CFP Championship',
    'post': 'Postseason'
  };
  const label = cfpMap[lower] || ('Week ' + base);
  return label + (isRecap ? ' Recap' : ' Preview');
}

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
    let loaded = false;

    // Fast path: Supabase REST avoids iOS push 4.5s Apps Script cold-start timeouts
    const supaCtrl = new AbortController();
    const supaTimer = setTimeout(() => supaCtrl.abort(), 2500);
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/weekly_briefs?order=sort_order.desc&limit=1&select=brief_key,headline,generated_at_label`,
        {
          headers: {
            apikey: SUPABASE_PUBLISHABLE_KEY,
            Authorization: 'Bearer ' + SUPABASE_PUBLISHABLE_KEY,
            Accept: 'application/json'
          },
          signal: supaCtrl.signal
        }
      );
      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows) && rows[0] && rows[0].brief_key) {
          title = '🏈 ' + formatBriefTitle_(rows[0].brief_key);
          body = rows[0].headline || body;
          loaded = true;
        }
      }
    } catch (_) {
      // Fall through to Apps Script endpoint
    } finally {
      clearTimeout(supaTimer);
    }

    if (!loaded) {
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
