// Barre compatte allo scroll: top bar più piccola e bottom bar con sola
// categoria corrente, toccandola torna normale.
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const html = read("index.html"), css = read("style.css"), js = read("app.js"), sw = read("sw.js");

assert.ok(html.includes('id="compactCategoryBtn"'), "pulsante categoria compatta");
assert.ok(html.includes('id="compactCategoryLabel"'), "etichetta categoria");
assert.ok(html.includes('width="22"'), "icona top bar più piccola");
assert.ok(css.includes("body.is-scrolled .brand-name"), "top bar rimpicciolisce allo scroll");
assert.ok(css.includes(".glass-footer.is-compact .compact-category"), "bottom compatta mostra categoria");
assert.ok(css.includes("min-height: 44px"), "touch target adeguato");
assert.ok(css.includes("prefers-reduced-motion"), "reduced motion rispettato");
assert.ok(js.includes("compactCategoryLabel\").textContent = topics[activeTopic]"), "categoria sempre corretta");
assert.ok(js.includes('footer.classList.add("is-compact")'), "compattamento allo scroll");
assert.ok(js.includes('footer.classList.remove("is-compact")'), "riespansione tocco/cima");
assert.ok(sw.includes("buone-notizie-v17"), "service worker v17");
console.log("bars.test.js: tutti i controlli passati");
