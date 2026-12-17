const CACHE_NAME = "buone-notizie-v15";
const APP_SHELL = ["./", "./index.html", "./style.css", "./app.js", "./words.js", "./matrix.js", "./b097cf50bc.js", "./Fruity%20Kiwi.otf", "./app-icon.svg", "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png", "./fallback-news.svg", "./manifest.webmanifest"];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", event => {
  if (event.request.method === "GET") {
    event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request)));
  }
});