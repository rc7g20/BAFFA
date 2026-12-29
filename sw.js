// 離線快取：連網時先取最新版；網路太慢（超過 SLOW 毫秒）或離線時才用快取
// 同網域還有 Fauna_REC，只能清除自己（PREFIX 開頭）的快取
const PREFIX = "zooarch-analysis-";
const CACHE = PREFIX + "v1.3.3";
const SLOW = 4000;
const ASSETS = ["./", "./index.html", "./BAFFA.html", "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-maskable-512.png"];
self.addEventListener("install", (e) => {
  // reload：略過瀏覽器的 HTTP 暫存（GitHub Pages 為 10 分鐘），以免把舊檔存進新版快取
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: "reload" })))));
  self.skipWaiting();
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  const key = url.origin + url.pathname;
  const net = fetch(e.request.url, { cache: "no-cache" }).then(async (r) => {
    if (r.ok) { const cp = r.clone(); await (await caches.open(CACHE)).put(key, cp); }
    return r;
  });
  e.waitUntil(net.catch(() => {}));
  e.respondWith(caches.open(CACHE).then((c) => c.match(key)).then((hit) => {
    if (!hit) return net;
    // 只有工具本體需要等最新版；index.html 只是轉址，直接用快取以免等兩次
    if (e.request.mode !== "navigate" || !url.pathname.endsWith("/BAFFA.html")) return hit;
    const slow = new Promise((ok) => setTimeout(() => ok(hit), SLOW));
    return Promise.race([net.then((r) => (r.ok ? r : hit)).catch(() => hit), slow]);
  }));
});
