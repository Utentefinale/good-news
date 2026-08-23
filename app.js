function formatRelativeDate(dateValue) {
  const publishedDate = new Date(dateValue);
  if (Number.isNaN(publishedDate.getTime())) {
    return "data non disponibile";
  }

  const elapsedHours = Math.max(0, Math.floor((Date.now() - publishedDate.getTime()) / 3600000));
  if (elapsedHours < 1) {
    return "pubblicato meno di un'ora fa";
  }
  if (elapsedHours < 24) {
    return `pubblicato ${elapsedHours} ${elapsedHours === 1 ? "ora" : "ore"} fa`;
  }

  const elapsedDays = Math.floor(elapsedHours / 24);
  return `pubblicato ${elapsedDays} ${elapsedDays === 1 ? "giorno" : "giorni"} fa`;
}

const mutedSources = new Set(JSON.parse(localStorage.getItem("mutedSources") || "[]"));
let activeSource = "";
const reliabilityLabels = { reliable: "Fonte affidabile", unknown: "Affidabilità sconosciuta", unreliable: "Fonte reputata non affidabile" };

function saveMutedSources() {
  localStorage.setItem("mutedSources", JSON.stringify([...mutedSources]));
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
      card.classList.add("is-menu-target");
    }, 550);
  });
  card.addEventListener("pointerup", cancel);
  card.addEventListener("pointercancel", cancel);
  card.addEventListener("pointermove", cancel);
}

document.getElementById("filtersBtn").addEventListener("click", () => {
  const panel = document.getElementById("filtersPanel");
  panel.hidden = !panel.hidden;
  document.getElementById("filtersBtn").setAttribute("aria-expanded", String(!panel.hidden));
  if (!panel.hidden) document.getElementById("exclude").focus();
});

document.getElementById("muteSourceBtn").addEventListener("click", () => {
  if (activeSource) {
    mutedSources.add(activeSource);
    saveMutedSources();
    document.getElementById("cardMenu").hidden = true;
    document.querySelectorAll(`[data-source="${CSS.escape(activeSource)}"]`).forEach(card => card.remove());
  }
});

document.addEventListener("pointerdown", event => {
  if (!event.target.closest(".card-menu")) document.getElementById("cardMenu").hidden = true;
});

document.getElementById("searchBtn").addEventListener("click", async () => {
  const topic = document.getElementById("topic").value.trim();
  const excludeWords = document
    .getElementById("exclude").value
    .split(",")
    .map(w => w.trim().toLowerCase())
    .filter(Boolean);

  if (!topic) {
    alert("Inserisci un argomento!");
    return;
  }

  const url =
    "proxy.php?url=" +
    encodeURIComponent("https://news.google.com/rss/search?q=" + topic+"&hl=it&gl=IT&ceid=IT:it");

  const escapeHtml = value => value.replace(/[&<>'"]/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "'": "&#39;",
    '"': "&quot;"
  })[character]);

  const loadingOverlay = document.getElementById("loadingOverlay");
  const searchButton = document.getElementById("searchBtn");
  const newsContainer = document.getElementById("newsContainer");
  loadingOverlay.classList.remove("d-none");
  searchButton.disabled = true;
  newsContainer.innerHTML = "";

  try {
    const res = await fetch(url);
    const text = await res.text();
    const parser = new DOMParser();
    const xml = parser.parseFromString(text, "text/xml");
    const items = xml.querySelectorAll("item");

    const articles = [...items].map(async item => {
      const title = item.querySelector("title")?.textContent || "";
      const description = item.querySelector("description")?.textContent || "";
      const link = item.querySelector("link")?.textContent || "#";
      const sourceElement = item.querySelector("source");
      const sourceUrl = sourceElement?.getAttribute("url") || "";
      const sourceName = sourceElement?.textContent?.trim() || "Fonte non disponibile";
      const publishedAt = item.querySelector("pubDate")?.textContent || "";
      const titleParts = title.split(" - ");
      const source = sourceName || (titleParts.length > 1 ? titleParts.pop() : "Fonte non disponibile");
      const newsTitle = titleParts.join(" - ").trim() || title;
      const preview = description.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
      const previewWords = preview.split(" ").filter(Boolean).slice(0, 500).join(" ");
      const escapedTitle = escapeHtml(newsTitle);
      const escapedSource = escapeHtml(source);
      const escapedPreview = escapeHtml(previewWords);
      const relativeDate = formatRelativeDate(publishedAt);

      try {
        const response = await fetch("proxy.php?url=" + encodeURIComponent(link) + "&source=" + encodeURIComponent(sourceUrl) + "&type=ogimage");
        const data = await response.json();
            const articleLink = data.articleUrl || link;
            const articleContent = data.content || preview;
        const articleDescription = data.description || preview || "Descrizione non disponibile";
            const contentWords = articleContent.split(/\s+/).filter(Boolean).slice(0, 500).join(" ");
            const escapedContent = escapeHtml(contentWords);
            const escapedDescription = escapeHtml(articleDescription);
            const reliability = data.reliability || "unknown";
            const imageUrl = data.image || data.fallbackImage
              ? `proxy.php?type=image&url=${encodeURIComponent(data.image || data.fallbackImage)}`
              : "";

            // filtro parole escluse
            const combined = (title + " " + articleDescription).toLowerCase();
            if (excludeWords.some(word => combined.includes(word))) {
              return;
            }
            const sourceKey = sourceUrl || source;
            if (mutedSources.has(sourceKey)) return;

            // Bootstrap card
            const card = document.createElement("article");
            card.className = "col-12 col-md-6 col-xl-4";
            card.dataset.source = sourceKey;
            card.innerHTML = `
              <div class="card h-100 shadow-sm">
                ${imageUrl ? `<img class="card-img-top" src="${imageUrl}" alt="Immagine di anteprima della notizia" loading="lazy">` : ""}
                <div class="card-body d-flex flex-column">
                  <h2 class="card-title h5"><a href="${escapeHtml(articleLink)}" target="_blank" rel="noopener noreferrer">${escapedTitle}</a> <span class="reliability-dot reliability-${reliability}" title="${reliabilityLabels[reliability]}" aria-label="${reliabilityLabels[reliability]}"></span></h2>
                  <p class="card-source text-secondary small">${escapedSource} <span class="card-date">· ${relativeDate}</span></p>
                  <details class="card-preview mt-auto">
                    <summary>${escapedDescription}</summary>
                    <p>${escapedContent}${articleContent.split(/\s+/).filter(Boolean).length > 500 ? "..." : ""}</p>
                  </details>
                </div>
              </div>
            `;
            newsContainer.appendChild(card);
            setupLongPress(card, sourceKey, source);
      } catch (err) {
        console.error("Impossibile recuperare l'articolo:", err);
      }
    });
    await Promise.all(articles);
  } catch (err) {
    console.error(err);
    newsContainer.innerHTML = '<p class="alert alert-warning">Non riesco a recuperare le notizie in questo momento.</p>';
  } finally {
    loadingOverlay.classList.add("d-none");
    searchButton.disabled = false;
  }
});
