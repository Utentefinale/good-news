// Service worker di Solo buone notizie.
//
// Percorso di aggiornamento (v18): l'installazione è tollerante — ogni asset
// dell'app shell viene scaricato e messo in cache singolarmente, quindi un
// singolo 404 (come manifest.webmanifest su IIS/Aruba, che non serve quella
// estensione) non blocca più l'installazione del nuovo service worker.
// In activate tutte le cache delle versioni precedenti vengono cancellate,
// così la vecchia cache non può continuare a servire index/app vecchi.
// HTML/JS/CSS/JSON same-origin sono network-first (aggiornamenti immediati,
// fallback offline dalla cache); immagini e font sono cache-first.
// I dati utente in localStorage non vengono mai toccati.

const CACHE_NAME = "buone-notizie-v21";
const APP_SHELL = [
  "./",
  "./index.html",
  "./style.css?v=17",
  "./app.js?v=11",
  "./words.js?v=1",
  "./matrix.js?v=16",
  "./b097cf50bc.js",
  "./Fruity%20Kiwi.otf",
  "./app-icon.svg",
  "./icon-192.png",
  "./icon-512.png",
  "./apple-touch-icon.png",
  "./fallback-news.svg",
  "./stats.js?v=1",
  "./privacy.html",
  "./manifest.json"
];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Niente cache.addAll: un solo asset mancante rifiuterebbe tutto.
    await Promise.allSettled(APP_SHELL.map(async url => {
      const response = await fetch(url, { cache: "reload" });
      if (response.ok) await cache.put(url, response);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter(name => name !== CACHE_NAME)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

const isNetworkFirst = (request, url) => {
  if (request.mode === "navigate") return true;
  if (["document", "style", "script", "worker", "manifest"].includes(request.destination)) return true;
  return /\.(?:html?|js|css|json)$/i.test(url.pathname);
};

const isCacheFirst = (request, url) =>
  ["image", "font"].includes(request.destination) ||
  /\.(?:png|jpe?g|gif|webp|svg|ico|avif|woff2?|ttf|otf)$/i.test(url.pathname);

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    // no-cache: rivalida sempre col server, niente HTML/JS stantii
    // serviti dalla cache HTTP in assenza di Cache-Control.
    const response = await fetch(request, { cache: "no-cache" });
    if (response.ok) cache.put(request, response.clone()).catch(() => {});
    return response;
  } catch (error) {
    const cached = await cache.match(request) ||
      await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    if (request.mode === "navigate") {
      const shell = await cache.match("./index.html") || await cache.match("./");
      if (shell) return shell;
    }
    throw error;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok || response.type === "opaque") {
    cache.put(request, response.clone()).catch(() => {});
  }
  return response;
}

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Il proxy notizie è dinamico: mai in cache, sempre rete.
  // (Le immagini via proxy restano cache-first qui sotto.)
  if (url.pathname.endsWith("/stats.php")) return;
  if (url.pathname.endsWith("/proxy.php") &&
      url.searchParams.get("type") !== "image") {
    return;
  }

  if (isCacheFirst(request, url) ||
      (url.pathname.endsWith("/proxy.php") && url.searchParams.get("type") === "image")) {
    event.respondWith(cacheFirst(request));
  } else if (isNetworkFirst(request, url)) {
    event.respondWith(networkFirst(request));
  }
  // Tutto il resto va in rete senza intercettazione.
});
