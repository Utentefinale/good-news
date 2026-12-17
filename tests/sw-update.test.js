// Test del percorso di aggiornamento del service worker (mock, niente browser).
// Simula la situazione reale su iPhone: vecchia cache v14 presente con il
// vecchio index, un asset dell'app shell che risponde 404 (come faceva
// manifest.webmanifest su IIS) -> il nuovo SW deve installarsi comunque,
// cancellare la vecchia cache in activate e servire il nuovo index.
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const BASE = "https://example.test/good-news/";
const keyOf = (input, ignoreSearch = false) => {
  const raw = typeof input === "string" ? input : input.url;
  const url = new URL(raw, BASE);
  if (ignoreSearch) url.search = "";
  return url.href;
};

class MockCache {
  constructor() { this.store = new Map(); }
  async put(input, response) { this.store.set(keyOf(input), response); }
  async match(input, options = {}) {
    if (options.ignoreSearch) {
      const wanted = keyOf(input, true);
      for (const [key, value] of this.store) {
        if (keyOf(key, true) === wanted) return value.clone();
      }
      return undefined;
    }
    const hit = this.store.get(keyOf(input));
    return hit ? hit.clone() : undefined;
  }
}

const cacheStores = new Map();
const caches = {
  async open(name) {
    if (!cacheStores.has(name)) cacheStores.set(name, new MockCache());
    return cacheStores.get(name);
  },
  async keys() { return [...cacheStores.keys()]; },
  async delete(name) { return cacheStores.delete(name); },
  async match() { throw new Error("caches.match globale non deve essere usato"); }
};

// Vecchia cache v14 con il vecchio index (pre-swipe).
(async () => {
  const oldCache = await caches.open("buone-notizie-v14");
  await oldCache.put("./index.html", new Response("VECCHIO INDEX"));
  await oldCache.put("./", new Response("VECCHIO INDEX"));

  let online = true;
  const fetchMock = async (input) => {
    if (!online) throw new TypeError("offline");
    const url = keyOf(input);
    if (url.endsWith("/manifest.json")) {
      return new Response("not found", { status: 404 }); // asset mancante
    }
    if (url.endsWith("/index.html") || url.endsWith("/good-news/")) {
      return new Response("NUOVO INDEX CON SWIPE");
    }
    return new Response("asset " + url);
  };

  const listeners = {};
  let skipWaitingCalled = false;
  let claimCalled = false;
  const self = {
    addEventListener: (type, fn) => { listeners[type] = fn; },
    skipWaiting: async () => { skipWaitingCalled = true; },
    clients: { claim: async () => { claimCalled = true; } }
  };

  const code = fs.readFileSync(path.join(__dirname, "..", "sw.js"), "utf8");
  assert.ok(code.includes("buone-notizie-v16"), "cache v16");
  assert.ok(!code.includes("manifest.webmanifest\""), "niente manifest.webmanifest in APP_SHELL");
  assert.ok(!code.includes(".addAll("), "niente cache.addAll");
  vm.runInNewContext(code, { self, caches, fetch: fetchMock, URL, console });

  const fire = async (type, event) => {
    let waited;
    listeners[type]({ waitUntil: p => { waited = p; }, ...event });
    await waited;
  };

  // Install con un 404 nell'app shell: deve riuscire lo stesso.
  await fire("install", {});
  assert.ok(skipWaitingCalled, "skipWaiting chiamato");
  const newCache = cacheStores.get("buone-notizie-v16");
  assert.ok(newCache, "cache v16 creata");
  assert.ok(!(await newCache.match("./manifest.json")), "404 non messo in cache");
  assert.strictEqual(
    await (await newCache.match("./index.html")).text(),
    "NUOVO INDEX CON SWIPE",
    "nuovo index in cache v16"
  );

  // Activate: vecchia cache cancellata, claim chiamato.
  await fire("activate", {});
  assert.ok(claimCalled, "clients.claim chiamato");
  assert.deepStrictEqual(await caches.keys(), ["buone-notizie-v16"]);

  const fireFetch = async (request) => {
    let responded;
    listeners.fetch({ request, respondWith: p => { responded = p; } });
    return responded ? await responded : undefined;
  };
  const navRequest = {
    url: BASE, method: "GET", mode: "navigate", destination: "document"
  };

  // Navigazione online: network-first, mai il vecchio index.
  const onlineResponse = await fireFetch({ ...navRequest });
  assert.strictEqual(await onlineResponse.text(), "NUOVO INDEX CON SWIPE");

  // Navigazione offline: fallback alla cache v16.
  online = false;
  const offlineResponse = await fireFetch({ ...navRequest });
  assert.strictEqual(await offlineResponse.text(), "NUOVO INDEX CON SWIPE");
  online = true;

  // Il proxy notizie dinamico non viene intercettato.
  const proxyResult = await fireFetch({
    url: BASE + "proxy.php?url=https%3A%2F%2Fexample.test%2Ffeed",
    method: "GET", mode: "cors", destination: ""
  });
  assert.strictEqual(proxyResult, undefined, "proxy.php non intercettato");

  console.log("sw-update.test.js: tutti i controlli passati");
})().catch(error => {
  console.error(error);
  process.exit(1);
});
