const topics = ["Ultime notizie", "tecnologia", "scienza", "Italia", "Mondo", "Salute", "Personali"];
const topicFeedUrls = {
  "Ultime notizie": "https://news.google.com/rss?hl=it-IT&gl=IT&ceid=IT:it",
  tecnologia: "https://news.google.com/rss/headlines/section/topic/TECHNOLOGY?hl=it-IT&gl=IT&ceid=IT:it",
  scienza: "https://news.google.com/rss/headlines/section/topic/SCIENCE?hl=it-IT&gl=IT&ceid=IT:it",
  Italia: "https://news.google.com/rss/headlines/section/topic/NATION?hl=it-IT&gl=IT&ceid=IT:it",
  Mondo: "https://news.google.com/rss/headlines/section/topic/WORLD?hl=it-IT&gl=IT&ceid=IT:it",
  Salute: "https://news.google.com/rss/headlines/section/topic/HEALTH?hl=it-IT&gl=IT&ceid=IT:it",
};
const personalTopic = "Personali";
const defaultWords = ["morto", "morti", "guerra", "guerre", "violenza", "ucciso", "uccisi", "rissa", "calcio", "sport", "addio", "morte"];
const mutedWords = new Set(JSON.parse(localStorage.getItem("mutedWords") || JSON.stringify(defaultWords)));
const mutedSources = new Set(JSON.parse(localStorage.getItem("mutedSources") || "[]"));
const personalSources = new Set(JSON.parse(localStorage.getItem("personalSources") || "[]"));
let activeTopic = 0;
let activeSource = "";
const reliabilityLabels = { reliable: "Fonte affidabile", unknown: "Affidabilita sconosciuta", unreliable: "Fonte reputata non affidabile" };
const escapeHtml = value => String(value).replace(/[&<>'"]/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[character]);
const themeColor = document.querySelector('meta[name="theme-color"]');
const darkMode = window.matchMedia("(prefers-color-scheme: dark)");
function syncThemeColor() { themeColor.content = "#111110"; }
syncThemeColor(darkMode);
darkMode.addEventListener("change", syncThemeColor);

function saveState() {
  localStorage.setItem("mutedWords", JSON.stringify([...mutedWords]));
  localStorage.setItem("mutedSources", JSON.stringify([...mutedSources]));
  localStorage.setItem("personalSources", JSON.stringify([...personalSources]));
}

function renderMuteList(elementId, values, remove, refresh = renderMuteLists) {
  const element = document.getElementById(elementId);
  element.innerHTML = values.length
    ? values.map(value => `<div class="mute-row"><span>${escapeHtml(value)}</span><button type="button" class="remove-mute" data-value="${escapeHtml(value)}" aria-label="Rimuovi ${escapeHtml(value)}"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div>`).join("")
    : `<p class="empty-muted">Nessun elemento silenziato.</p>`;
  element.querySelectorAll(".remove-mute").forEach(button => button.addEventListener("click", () => {
    remove(button.dataset.value);
    saveState();
    refresh();
    loadNews();
  }));
}

function renderMuteLists() {
  renderMuteList("mutedWordsList", [...mutedWords], value => mutedWords.delete(value));
  renderMuteList("mutedSourcesList", [...mutedSources], value => mutedSources.delete(value));
}

function renderPersonalSources() {
  renderMuteList("personalSourcesList", [...personalSources], value => personalSources.delete(value), renderPersonalSources);
}

function renderTopics() {
  const select = document.getElementById("topicSelect");
  select.innerHTML = topics.map((topic, index) => `<option value="${index}" ${index === activeTopic ? "selected" : ""}>${escapeHtml(topic.toUpperCase())}</option>`).join("");
  document.getElementById("personalBtn").classList.toggle("d-none", topics[activeTopic] !== personalTopic);
  document.getElementById("compactCategoryLabel").textContent = topics[activeTopic].toUpperCase();
}
document.getElementById("topicSelect").addEventListener("change", event => selectTopic(Number(event.target.value)));

function isMutedSource(sourceKey) {
  const normalize = source => source.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0];
  const normalized = normalize(sourceKey);
  return [...mutedSources].some(source => {
    const mutedDomain = normalize(source);
    return normalized === mutedDomain || normalized.endsWith(`.${mutedDomain}`);
  });
}

function selectTopic(index) {
  activeTopic = (index + topics.length) % topics.length;
  renderTopics();
  loadNews();
}

document.getElementById("addWordForm").addEventListener("submit", event => {
  event.preventDefault();
  const value = document.getElementById("newWord").value.trim().toLowerCase();
  if (value) mutedWords.add(value);
  event.target.reset(); saveState(); renderMuteLists(); loadNews();
});
document.getElementById("addSourceForm").addEventListener("submit", event => {
  event.preventDefault();
  const value = document.getElementById("newSource").value.trim().toLowerCase();
  if (value) mutedSources.add(value);
  event.target.reset(); saveState(); renderMuteLists(); loadNews();
});
document.getElementById("addPersonalSourceForm").addEventListener("submit", event => {
  event.preventDefault();
  const value = document.getElementById("newPersonalSource").value.trim();
  try {
    const url = new URL(value);
    if (!/^https?:$/.test(url.protocol)) throw new Error("protocollo non supportato");
    personalSources.add(url.href);
    event.target.reset();
    saveState();
    renderPersonalSources();
    if (topics[activeTopic] === personalTopic) loadNews();
  } catch (error) {
    document.getElementById("newPersonalSource").setCustomValidity("Inserisci un URL http o https valido.");
    document.getElementById("newPersonalSource").reportValidity();
  }
});
document.getElementById("newPersonalSource").addEventListener("input", event => event.target.setCustomValidity(""));

function formatRelativeDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "data non disponibile";
  const hours = Math.max(0, Math.floor((Date.now() - date.getTime()) / 3600000));
  if (hours < 1) return "meno di un'ora fa";
  if (hours < 24) return `${hours} ${hours === 1 ? "ora" : "ore"} fa`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? "giorno" : "giorni"} fa`;
}

function setupLongPress(card, sourceUrl, sourceName) {
  let pressTimer;
  const cancel = () => clearTimeout(pressTimer);
  card.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    pressTimer = setTimeout(() => {
      activeSource = sourceUrl || sourceName;
      document.getElementById("muteSourceModalText").textContent = `Vuoi silenziare ${sourceName}?`;
      bootstrap.Modal.getOrCreateInstance(document.getElementById("muteSourceModal")).show();
    }, 550);
  });
  ["pointerup", "pointercancel", "pointermove"].forEach(type => card.addEventListener(type, cancel));
}

document.getElementById("confirmMuteSourceBtn").addEventListener("click", () => {
  if (activeSource) {
    mutedSources.add(activeSource); saveState();
    bootstrap.Modal.getOrCreateInstance(document.getElementById("muteSourceModal")).hide();
    renderMuteLists(); loadNews();
  }
});

/* --- Swipe sulle card: sinistra = condividi, destra = silenzia --- */
const SWIPE_THRESHOLD = 72;
const SWIPE_SLOP = 10;
const SWIPE_MAX = 120;
const shareIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V4"/><path d="m7 8 5-5 5 5"/><path d="M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6"/></svg>`;
const muteIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="m16 9 5 6"/><path d="m21 9-5 6"/></svg>`;

let toastTimer;
let toastUndoAction = null;
function showToast(message, undoAction = null) {
  const toast = document.getElementById("toast");
  document.getElementById("toastText").textContent = message;
  toastUndoAction = undoAction;
  document.getElementById("toastUndo").hidden = !undoAction;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; toastUndoAction = null; }, 6000);
}
document.getElementById("toastUndo").addEventListener("click", () => {
  document.getElementById("toast").hidden = true;
  if (toastUndoAction) toastUndoAction();
  toastUndoAction = null;
});

async function shareNews(title, url) {
  if (navigator.share) {
    try {
      await navigator.share({ title, url });
      return;
    } catch (error) {
      if (error.name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    showToast("Link copiato");
  } catch (error) {
    showToast("Non riesco a condividere questo articolo");
  }
}

let pendingMute = null;
function openMuteDialog(item) {
  pendingMute = item;
  document.getElementById("swipeMuteNewsTitle").textContent = item.title;
  document.getElementById("swipeMuteSourceName").textContent = item.source;
  const candidates = GoodNewsWords.extractMuteCandidates(item.title);
  const chips = document.getElementById("swipeMuteChips");
  chips.innerHTML = candidates.map(candidate =>
    `<button type="button" class="mute-chip" data-value="${escapeHtml(candidate.value)}">${escapeHtml(candidate.label)}</button>`).join("");
  chips.querySelectorAll(".mute-chip").forEach(chip =>
    chip.addEventListener("click", () => chooseMute("word", chip.dataset.value, chip.textContent)));
  document.getElementById("swipeMuteNoWords").hidden = candidates.length > 0;
  document.getElementById("swipeMuteWordsLabel").hidden = candidates.length === 0;
  const dialog = document.getElementById("swipeMuteDialog");
  dialog.showModal();
  document.getElementById("swipeMuteSourceBtn").focus();
}

function chooseMute(type, value, label) {
  document.getElementById("swipeMuteDialog").close();
  const set = type === "word" ? mutedWords : mutedSources;
  set.add(value);
  saveState();
  renderMuteLists();
  const matches = type === "word"
    ? card => GoodNewsWords.titleMatchesMutedWord(card.dataset.title, value)
    : card => isMutedSource(card.dataset.source);
  const removed = [];
  document.querySelectorAll(".news-card-item").forEach(card => {
    if (matches(card)) {
      removed.push({ node: card, parent: card.parentNode, next: card.nextSibling });
      card.remove();
    }
  });
  const container = document.getElementById("newsContainer");
  let emptyNote = null;
  if (!container.querySelector(".news-card-item")) {
    emptyNote = document.createElement("p");
    emptyNote.className = "alert alert-info";
    emptyNote.textContent = "Nessuna notizia trovata.";
    container.appendChild(emptyNote);
  }
  const hidden = removed.length > 1 ? ` · ${removed.length} notizie nascoste` : "";
  const message = type === "word"
    ? `Silenzata la parola «${label}»${hidden}`
    : `Silenzata la fonte ${label}${hidden}`;
  showToast(message, () => {
    set.delete(value);
    saveState();
    renderMuteLists();
    if (emptyNote) emptyNote.remove();
    [...removed].reverse().forEach(({ node, parent, next }) => parent.insertBefore(node, next));
  });
}
document.getElementById("swipeMuteSourceBtn").addEventListener("click", () => {
  if (pendingMute) chooseMute("source", pendingMute.sourceKey, pendingMute.source);
});
document.getElementById("swipeMuteCancel").addEventListener("click", () =>
  document.getElementById("swipeMuteDialog").close());
document.getElementById("swipeMuteDialog").addEventListener("click", event => {
  const dialog = event.currentTarget;
  const rect = dialog.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
});

function setupSwipe(article, item) {
  const wrap = article.querySelector(".swipe-wrap");
  const inner = article.querySelector(".news-card");
  let pointerId = null;
  let startX = 0, startY = 0, deltaX = 0;
  let locked = null;
  let suppressClickUntil = 0;

  const reset = () => {
    inner.style.transform = "";
    wrap.classList.remove("is-swiping", "is-armed");
    wrap.removeAttribute("data-direction");
    wrap.style.removeProperty("--swipe-progress");
    pointerId = null;
    locked = null;
    deltaX = 0;
  };

  article.addEventListener("dragstart", event => event.preventDefault());
  article.addEventListener("click", event => {
    if (Date.now() < suppressClickUntil) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);

  article.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button > 0) return;
    if (event.target.closest("button")) return;
    pointerId = event.pointerId;
    startX = event.clientX;
    startY = event.clientY;
    deltaX = 0;
    locked = null;
  });

  article.addEventListener("pointermove", event => {
    if (event.pointerId !== pointerId) return;
    if (document.querySelector("dialog[open], .modal.show")) { reset(); return; }
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    if (!locked) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_SLOP) return;
      locked = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      if (locked === "x") {
        try { article.setPointerCapture(pointerId); } catch (error) { /* puntatore sintetico */ }
        wrap.classList.add("is-swiping");
      }
    }
    if (locked !== "x") return;
    event.preventDefault();
    deltaX = dx;
    const clamped = Math.sign(dx) * (Math.min(Math.abs(dx), SWIPE_MAX) +
      Math.max(0, Math.abs(dx) - SWIPE_MAX) * 0.25);
    inner.style.transform = `translateX(${clamped}px)`;
    wrap.dataset.direction = dx < 0 ? "left" : "right";
    wrap.style.setProperty("--swipe-progress",
      Math.min(Math.abs(dx) / SWIPE_THRESHOLD, 1));
    wrap.classList.toggle("is-armed", Math.abs(dx) >= SWIPE_THRESHOLD);
  });

  const finish = event => {
    if (event.pointerId !== pointerId) return;
    const wasSwipe = locked === "x";
    const triggered = wasSwipe && Math.abs(deltaX) >= SWIPE_THRESHOLD;
    const direction = deltaX < 0 ? "left" : "right";
    reset();
    if (!wasSwipe) return;
    suppressClickUntil = Date.now() + 400;
    if (!triggered) return;
    if (direction === "left") {
      shareNews(item.title, article.querySelector(".card-title a").href);
    } else {
      openMuteDialog(item);
    }
  };
  article.addEventListener("pointerup", finish);
  article.addEventListener("pointercancel", finish);
}

document.addEventListener("click", event => {
  const source = event.target.closest(".card-source-button");
  document.querySelectorAll(".reputation-tooltip.is-visible").forEach(tooltip => tooltip.classList.remove("is-visible"));
  if (source) {
    event.stopPropagation();
    source.querySelector(".reputation-tooltip").classList.add("is-visible");
  }
});

const skeletonVariations = [
  { w1: "88%", w2: "55%", w3: "32%", w4: "20%" },
  { w1: "94%", w2: "68%", w3: "28%", w4: "24%" },
  { w1: "78%", w2: "45%", w3: "36%", w4: "18%" },
  { w1: "85%", w2: "60%", w3: "30%", w4: "22%" },
  { w1: "90%", w2: "50%", w3: "34%", w4: "20%" },
  { w1: "82%", w2: "64%", w3: "26%", w4: "25%" },
];

function renderSkeletons(count = 6) {
  const newsContainer = document.getElementById("newsContainer");
  newsContainer.setAttribute("aria-busy", "true");
  newsContainer.innerHTML = Array.from({ length: count }, (_, i) => {
    const v = skeletonVariations[i % skeletonVariations.length];
    return `<article class="col-12 col-lg-6 news-skeleton-item" aria-hidden="true"><div class="news-card news-card-skeleton"><div class="news-image-wrap"><div class="skeleton-image"></div></div><div class="news-copy"><div class="skeleton-line skeleton-title-1" style="--skeleton-w1: ${v.w1};"></div><div class="skeleton-line skeleton-title-2" style="--skeleton-w2: ${v.w2};"></div><div class="skeleton-line skeleton-source-line" style="--skeleton-w3: ${v.w3};"></div><div class="skeleton-line skeleton-date-line" style="--skeleton-w4: ${v.w4};"></div></div></div></article>`;
  }).join("");
}

// Le immagini passano dal proxy per evitare hotlink protection e mixed content
const imageProxyUrl = url => `proxy.php?type=image&url=${encodeURIComponent(url)}`;

let currentLoadId = 0;

async function loadNews() {
  const loadId = ++currentLoadId;
  const topic = topics[activeTopic];
  const newsContainer = document.getElementById("newsContainer");
  renderSkeletons();
  try {
    let items = [];
    if (topic === personalTopic) {
      const results = await Promise.all([...personalSources].map(source => fetch(`proxy.php?type=scrape&url=${encodeURIComponent(source)}`).then(response => response.json())));
      items = results.flatMap(result => result.items || []);
    } else {
      const url = "proxy.php?url=" + encodeURIComponent(topicFeedUrls[topic]);
      const response = await fetch(url);
      const xml = new DOMParser().parseFromString(await response.text(), "text/xml");
      items = [...xml.querySelectorAll("item")].map(item => {
        const title = item.querySelector("title")?.textContent || "";
        const sourceElement = item.querySelector("source");
        return {
          title: title.split(" - ").slice(0, -1).join(" - ").trim() || title,
          link: item.querySelector("link")?.textContent || "#",
          sourceUrl: sourceElement?.getAttribute("url") || "",
          source: sourceElement?.textContent?.trim() || title.split(" - ").pop() || "Fonte non disponibile",
          publishedAt: item.querySelector("pubDate")?.textContent || "",
        };
      });
    }

    if (loadId !== currentLoadId) return;

    const filteredItems = items.filter(item => {
      const { title: newsTitle, sourceUrl, source } = item;
      const sourceKey = sourceUrl || source;
      return !([...mutedWords].some(word => GoodNewsWords.titleMatchesMutedWord(newsTitle, word)) || isMutedSource(sourceKey));
    });

    newsContainer.removeAttribute("aria-busy");

    if (filteredItems.length === 0) {
      newsContainer.innerHTML = '<p class="alert alert-info">Nessuna notizia trovata.</p>';
      return;
    }

    newsContainer.innerHTML = "";
    filteredItems.forEach((item, index) => {
      const { title: newsTitle, link, sourceUrl, source, publishedAt } = item;
      const sourceKey = sourceUrl || source;
      const card = document.createElement("article");
      card.className = "col-12 col-lg-6 news-card-item";
      card.style.animationDelay = `${Math.min(index * 35, 350)}ms`;
      card.dataset.source = sourceKey;
      card.dataset.title = newsTitle;
      card.innerHTML = `<div class="swipe-wrap"><div class="swipe-action swipe-action-mute" aria-hidden="true">${muteIcon}<span>Silenzia</span></div><div class="swipe-action swipe-action-share" aria-hidden="true"><span>Condividi</span>${shareIcon}</div><div class="news-card"><div class="news-image-wrap"><img class="news-image" draggable="false" src="${escapeHtml(item.image ? imageProxyUrl(item.image) : "fallback-news.svg")}" alt="Immagine illustrativa: ${escapeHtml(newsTitle)}" loading="lazy" referrerpolicy="no-referrer"></div><div class="news-copy"><h2 class="card-title"><a href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">${escapeHtml(newsTitle)}</a></h2><div class="card-meta"><button class="card-source card-source-button" type="button"><span class="card-source-name">${escapeHtml(source)}</span><span class="reliability-dot reliability-unknown" aria-hidden="true"></span><span class="reputation-tooltip">${reliabilityLabels.unknown}</span></button><span class="card-date">${formatRelativeDate(publishedAt)}</span></div></div></div></div>`;
      newsContainer.appendChild(card);
      setupLongPress(card, sourceKey, source);
      setupSwipe(card, { title: newsTitle, source, sourceKey });

      (async () => {
        try {
          const detailRequest = fetch(`proxy.php?type=ogimage&url=${encodeURIComponent(link)}&source=${encodeURIComponent(sourceUrl)}&title=${encodeURIComponent(newsTitle)}`).then(result => result.json());
          const detail = await Promise.race([detailRequest, new Promise((_, reject) => setTimeout(() => reject(new Error("timeout dettagli")), 12000))]);
          if (loadId !== currentLoadId) return;
          const image = detail.image;
          const imageElement = card.querySelector(".news-image");
          const dot = card.querySelector(".reliability-dot");
          if (image) imageElement.src = imageProxyUrl(image);
          imageElement.onerror = () => { imageElement.onerror = null; imageElement.src = "fallback-news.svg"; };
          if (detail.reliability) { dot.className = `reliability-dot reliability-${detail.reliability}`; dot.title = reliabilityLabels[detail.reliability] || reliabilityLabels.unknown; dot.setAttribute("aria-label", dot.title); dot.parentElement.querySelector(".reputation-tooltip").textContent = dot.title; }
          const articleLink = detail.articleUrl || link;
          card.querySelector(".card-title a").href = articleLink;
        } catch (error) {
          console.warn("Dettagli non disponibili:", error.message);
        }
      })();
    });
  } catch (error) {
    if (loadId !== currentLoadId) return;
    newsContainer.removeAttribute("aria-busy");
    newsContainer.innerHTML = '<p class="alert alert-warning">Non riesco a recuperare le notizie in questo momento.</p>';
  }
}

renderTopics();
renderMuteLists();
renderPersonalSources();
loadNews();

// Barre compatte allo scroll (stile Safari): la top bar si rimpicciolisce
// ancora e la bottom bar lascia solo la categoria corrente; toccandola
// torna normale, in cima si riespande da sola.
(() => {
  const footer = document.querySelector(".glass-footer");
  const compactBtn = document.getElementById("compactCategoryBtn");
  let ticking = false;
  let expandUntilY = -1;
  const syncBars = () => {
    ticking = false;
    const y = window.scrollY;
    document.body.classList.toggle("is-scrolled", y > 70);
    if (y < 24) {
      footer.classList.remove("is-compact");
      expandUntilY = -1;
    } else if (y > 70 && y > expandUntilY) {
      footer.classList.add("is-compact");
    }
  };
  window.addEventListener("scroll", () => {
    if (!ticking) { ticking = true; requestAnimationFrame(syncBars); }
  }, { passive: true });
  compactBtn.addEventListener("click", () => {
    footer.classList.remove("is-compact");
    // Resta espansa finché non si scorre ancora un po' verso il basso.
    expandUntilY = window.scrollY + 48;
  });
  syncBars();
})();


// Specchietto installazione: solo se non già installata, chiusura con
// X / "Non ora" / tocco fuori, animazione di uscita, silenzio 14 giorni.
(() => {
  const KEY = "sbn-install-dismissed-until";
  const standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  if (standalone) return;
  try { if (Date.now() < Number(localStorage.getItem(KEY) || 0)) return; } catch (e) {}
  let deferredPrompt = null;
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredPrompt = e; });
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const banner = document.createElement("div");
  banner.className = "install-banner";
  banner.setAttribute("role", "dialog");
  banner.setAttribute("aria-label", "Installa Solo buone notizie come app");
  banner.innerHTML =
    '<div class="install-banner-head"><div>' +
    '<div class="install-banner-title">Non perderti la dose di oggi</div>' +
    '<div class="install-banner-text">Installala come app e ritrova le buone notizie del mattino sempre lì, a portata di pollice.</div>' +
    (isIOS ? '<div class="install-banner-steps">Tocca <b>Condividi</b> e poi <b>Aggiungi alla schermata Home</b>.</div>' : '') +
    '</div><button class="install-banner-close" aria-label="Chiudi">×</button></div>' +
    '<div class="install-banner-actions">' +
    (isIOS ? '' : '<button class="install-banner-primary">Installa gratis</button>') +
    '<button class="install-banner-later">Non ora</button></div>';
  document.body.appendChild(banner);
  requestAnimationFrame(() => requestAnimationFrame(() => banner.classList.add("is-visible")));
  let closed = false;
  const close = () => {
    if (closed) return; closed = true;
    try { localStorage.setItem(KEY, String(Date.now() + 14 * 24 * 3600 * 1000)); } catch (e) {}
    banner.classList.remove("is-visible");
    banner.classList.add("is-leaving");
    document.removeEventListener("pointerdown", outside, true);
    setTimeout(() => banner.remove(), 380);
  };
  const outside = (e) => { if (!banner.contains(e.target)) close(); };
  document.addEventListener("pointerdown", outside, true);
  banner.querySelector(".install-banner-close").addEventListener("click", close);
  banner.querySelector(".install-banner-later").addEventListener("click", close);
  const primary = banner.querySelector(".install-banner-primary");
  if (primary) primary.addEventListener("click", async () => {
    if (deferredPrompt) { deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt = null; close(); }
    else {
      const steps = document.createElement("div");
      steps.className = "install-banner-steps";
      steps.innerHTML = "Apri il menu <b>⋮</b> del browser e scegli <b>Installa app</b> (o <b>Aggiungi alla schermata Home</b>).";
      banner.querySelector(".install-banner-head > div").appendChild(steps);
      primary.remove();
    }
  });
  window.addEventListener("appinstalled", close);
})();
