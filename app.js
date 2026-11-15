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
function syncThemeColor(event) { themeColor.content = event.matches ? "#000000" : "#ffffff"; }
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
      return !([...mutedWords].some(word => newsTitle.toLowerCase().includes(word)) || isMutedSource(sourceKey));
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
      card.style.animationDelay = `${Math.min(index * 45, 500)}ms`;
      card.dataset.source = sourceKey;
      card.innerHTML = `<div class="news-card"><div class="news-image-wrap"><img class="news-image" src="${escapeHtml(item.image ? imageProxyUrl(item.image) : "fallback-news.svg")}" alt="Immagine illustrativa: ${escapeHtml(newsTitle)}" loading="lazy" referrerpolicy="no-referrer"></div><div class="news-copy"><h2 class="card-title"><a href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">${escapeHtml(newsTitle)}</a></h2><div class="card-meta"><button class="card-source card-source-button" type="button"><span class="card-source-name">${escapeHtml(source)}</span><span class="reliability-dot reliability-unknown" aria-hidden="true"></span><span class="reputation-tooltip">${reliabilityLabels.unknown}</span></button><span class="card-date">${formatRelativeDate(publishedAt)}</span></div></div></div>`;
      newsContainer.appendChild(card);
      setupLongPress(card, sourceKey, source);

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
