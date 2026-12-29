// 앱 껍데기만 캐시한다. 데이터(Supabase)는 항상 네트워크에서 가져온다.
const CACHE = "our-money-v7";
// 신호가 약할 때 빈 화면 대신 캐시한 페이지를 보이기까지 기다리는 시간
const PAGE_WAIT_MS = 4000;
const SHELL = ["/", "/plan/", "/check/", "/ledger/", "/calendar/", "/settings/", "/manifest.webmanifest", "/icon-192.png", "/fonts/pretendard/pretendard.css", "/fonts/inter/inter.woff2"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  // 페이지: 네트워크 우선, 실패하거나 너무 늦으면 캐시
  if (req.mode === "navigate") {
    const cached = () => caches.match(url.pathname).then((r) => r || caches.match("/"));
    const network = fetch(req).then((res) => {
      // 정상 응답만, 주소의 ?쿼리(로그인 콜백의 code 등)는 빼고 경로로만 저장한다
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(url.pathname, copy));
      }
      return res;
    });
    const late = new Promise((resolve) => setTimeout(resolve, PAGE_WAIT_MS)).then(cached).then((r) => r || network);
    e.respondWith(Promise.race([network, late]).catch(cached));
    e.waitUntil(network.catch(() => undefined));
    return;
  }
  // 빌드 산출물: 캐시 우선
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/fonts/")) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});
