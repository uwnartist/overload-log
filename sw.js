// 오프라인 지원: 네트워크 우선 → 실패 시 캐시.
// 앱이 작아서 매번 최신 파일을 받아도 부담이 없고, HTML/JS/CSS 버전이 섞이지 않음.
// 앱 파일을 수정해 배포할 때는 CACHE 버전을 올리세요.
const CACHE = 'overload-v3';
const ASSETS = ['./', 'index.html', 'styles.css', 'app.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];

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

  // 동기 구간에서 만든 프로미스 하나로 응답과 캐시 갱신을 모두 처리 (await 이후 waitUntil 호출 금지)
  const network = fetch(req);
  const update = network
    .then((res) => (res.ok ? caches.open(CACHE).then((c) => c.put(key, res.clone())) : undefined))
    .catch(() => {});
  e.waitUntil(update);

  e.respondWith(
    network.catch(async () => {
      const cache = await caches.open(CACHE);
      return (await cache.match(key, { ignoreSearch: true }))
        || (req.mode === 'navigate' && (await cache.match('./')))
        || Response.error();
    })
  );
});
