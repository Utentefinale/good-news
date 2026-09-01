const topics = ["tecnologia", "scienza", "Italia", "Mondo", "Salute", "Personali"];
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
  document.getElementById("topicTrack").innerHTML = topics.map((topic, index) => `<button class="topic-item ${index === activeTopic ? "is-active" : ""}" data-index="${index}" type="button">${escapeHtml(topic.toUpperCase())}</button>`).join("");
  document.querySelectorAll(".topic-item").forEach(button => button.addEventListener("click", () => selectTopic(Number(button.dataset.index))));
  document.querySelector(`.topic-item[data-index="${activeTopic}"]`).scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
}

function isMutedSource(sourceKey) {
  const normalize = source => source.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0];
  const normalized = normalize(sourceKey);
  return [...mutedSources].some(source => {
    const mutedDomain = normalize(source);
    return normalized === mutedDomain || normalized.endsWith(`.${mutedDomain}`);
  });
}

let touchStartX = 0;
const topicViewport = document.querySelector(".topic-viewport");
topicViewport.addEventListener("touchstart", event => { touchStartX = event.touches[0].clientX; }, { passive: true });
topicViewport.addEventListener("touchend", event => {
  const distance = event.changedTouches[0].clientX - touchStartX;
  if (Math.abs(distance) > 40) selectTopic(activeTopic + (distance < 0 ? 1 : -1));
}, { passive: true });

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
      const menu = document.getElementById("cardMenu");
      menu.querySelector("button").textContent = `Silenzia ${sourceName}`;
      menu.hidden = false;
      menu.style.left = `${Math.min(event.clientX, window.innerWidth - 230)}px`;
      menu.style.top = `${Math.min(event.clientY, window.innerHeight - 60)}px`;
    }, 550);
  });
  ["pointerup", "pointercancel", "pointermove"].forEach(type => card.addEventListener(type, cancel));
}

document.getElementById("muteSourceBtn").addEventListener("click", () => {
  if (activeSource) {
    mutedSources.add(activeSource); saveState();
    document.getElementById("cardMenu").hidden = true;
    renderMuteLists(); loadNews();
  }
});
document.addEventListener("pointerdown", event => {
  if (!event.target.closest("#cardMenu")) document.getElementById("cardMenu").hidden = true;
});
document.addEventListener("click", event => {
  const source = event.target.closest(".card-source-button");
  document.querySelectorAll(".reputation-tooltip.is-visible").forEach(tooltip => tooltip.classList.remove("is-visible"));
  if (source) {
    event.stopPropagation();
    source.querySelector(".reputation-tooltip").classList.add("is-visible");
  }
});

async function loadNews() {
  const topic = topics[activeTopic];
  const loadingOverlay = document.getElementById("loadingOverlay");
  const newsContainer = document.getElementById("newsContainer");
  loadingOverlay.classList.remove("d-none");
  newsContainer.innerHTML = "";
  try {
    let items = [];
    if (topic === personalTopic) {
      const results = await Promise.all([...personalSources].map(source => fetch(`proxy.php?type=scrape&url=${encodeURIComponent(source)}`).then(response => response.json())));
      items = results.flatMap(result => result.items || []);
    } else {
      const url = "proxy.php?url=" + encodeURIComponent(`https://news.google.com/rss/search?q=${topic}&hl=it&gl=IT&ceid=IT:it`);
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
    await Promise.all(items.map(async item => {
      const { title: newsTitle, link, sourceUrl, source, publishedAt } = item;
      const sourceKey = sourceUrl || source;
      if ([...mutedWords].some(word => newsTitle.toLowerCase().includes(word)) || isMutedSource(sourceKey)) return;
      const card = document.createElement("article");
      card.className = "col-12 col-lg-6";
      card.dataset.source = sourceKey;
      card.innerHTML = `<div class="news-card"><div class="news-copy"><h2 class="card-title"><a href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">${escapeHtml(newsTitle)}</a></h2><button class="card-source card-source-button" type="button">${escapeHtml(source)} <span class="reliability-dot reliability-unknown" aria-hidden="true"></span><span class="reputation-tooltip">${reliabilityLabels.unknown}</span></button><p class="card-date">${formatRelativeDate(publishedAt)}</p></div><img class="news-image" src="${escapeHtml(item.image || "fallback-news.svg")}" alt="Immagine illustrativa: ${escapeHtml(newsTitle)}" loading="lazy"></div>`;
      newsContainer.appendChild(card);
      setupLongPress(card, sourceKey, source);
      try {
        const detailRequest = item.image ? Promise.resolve({ reliability: "unknown", articleUrl: link }) : fetch(`proxy.php?type=ogimage&url=${encodeURIComponent(link)}&source=${encodeURIComponent(sourceUrl)}&title=${encodeURIComponent(newsTitle)}`).then(result => result.json());
        const detail = await Promise.race([detailRequest, new Promise((resolve, reject) => setTimeout(() => reject(new Error("timeout dettagli")), 5000))]);
        const image = detail.image || detail.fallbackImage;
        const imageElement = card.querySelector(".news-image");
        const dot = card.querySelector(".reliability-dot");
        if (image) imageElement.src = image;
        imageElement.onerror = () => { imageElement.onerror = null; imageElement.src = "fallback-news.svg"; };
        if (detail.reliability) { dot.className = `reliability-dot reliability-${detail.reliability}`; dot.title = reliabilityLabels[detail.reliability] || reliabilityLabels.unknown; dot.setAttribute("aria-label", dot.title); dot.parentElement.querySelector(".reputation-tooltip").textContent = dot.title; }
        const articleLink = detail.articleUrl || link;
        card.querySelector(".card-title a").href = articleLink;
      } catch (error) { console.warn("Dettagli non disponibili:", error.message); }
    }));
  } catch (error) {
    newsContainer.innerHTML = '<p class="alert alert-warning">Non riesco a recuperare le notizie in questo momento.</p>';
  } finally { loadingOverlay.classList.add("d-none"); }
}

renderTopics();
renderMuteLists();
renderPersonalSources();
loadNews();
