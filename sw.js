// 오프라인 지원: 네트워크 우선 → 느리거나(3초) 실패하면 캐시.
// 앱이 작아서 매번 최신 파일을 받아도 부담이 없고, HTML/JS/CSS 버전이 섞이지 않음.
// 앱 파일을 수정해 배포할 때는 CACHE 버전을 올리세요.
const CACHE = 'overload-v4';
const ASSETS = ['./', 'index.html', 'styles.css', 'app.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];
const TIMEOUT_MS = 3000;

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const key = req.mode === 'navigate' ? 'index.html' : req;

  // 응답 본문을 쓰기 전에 복제본을 떠서 캐시 → 'body already used' 경쟁 방지
  const network = fetch(req).then((res) => {
    const copy = res.ok ? res.clone() : null;
    return { res, saved: copy ? caches.open(CACHE).then((c) => c.put(key, copy)) : Promise.resolve() };
  });
  e.waitUntil(network.then((n) => n.saved).catch(() => {})); // 동기 구간에서 등록

  const fromCache = async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(key, { ignoreSearch: true })) || (req.mode === 'navigate' ? cache.match('./') : undefined);
  };

  e.respondWith((async () => {
    // 헬스장 지하처럼 연결이 불안정할 때: 3초 안에 응답이 없으면 캐시로
    const timeout = new Promise((r) => setTimeout(r, TIMEOUT_MS, 'timeout'));
    try {
      const first = await Promise.race([network, timeout]);
      if (first !== 'timeout') return first.res;
      return (await fromCache()) || (await network).res;
    } catch {
      return (await fromCache()) || Response.error();
    }
  })());
});

// 휴식 알림을 누르면 열려 있는 앱 창으로 이동
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const c = list.find((w) => 'focus' in w);
      return c ? c.focus() : self.clients.openWindow('./');
    })
  );
});
