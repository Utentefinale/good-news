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

  try {
    const res = await fetch(url);
    const text = await res.text();
    const parser = new DOMParser();
    const xml = parser.parseFromString(text, "text/xml");
    const items = xml.querySelectorAll("item");

    const newsContainer = document.getElementById("newsContainer");
    newsContainer.innerHTML = "";

    items.forEach(item => {
      const title = item.querySelector("title")?.textContent || "";
      const description = item.querySelector("description")?.textContent || "";
      const link = item.querySelector("link")?.textContent || "#";
      const publishedAt = item.querySelector("pubDate")?.textContent || "";
      const titleParts = title.split(" - ");
      const source = titleParts.length > 1 ? titleParts.pop() : "Fonte non disponibile";
      const newsTitle = titleParts.join(" - ").trim() || title;
      const preview = description.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
      const previewWords = preview.split(" ").filter(Boolean).slice(0, 500).join(" ");
      const escapedTitle = escapeHtml(newsTitle);
      const escapedSource = escapeHtml(source);
      const escapedPreview = escapeHtml(previewWords);
      const relativeDate = formatRelativeDate(publishedAt);

      fetch("proxy.php?url=" + encodeURIComponent(link) + "&type=ogimage")
        .then(res => res.json())
        .then(data => {
            console.log("Immagine trovata:", data.image);
            const articleLink = data.articleUrl || link;
            const articleContent = data.content || preview;
            const contentWords = articleContent.split(/\s+/).filter(Boolean).slice(0, 500).join(" ");
            const escapedContent = escapeHtml(contentWords);
            const imageUrl = data.image
              ? `proxy.php?type=image&url=${encodeURIComponent(data.image)}`
              : "";

            // filtro parole escluse
            const combined = (title + " " + description).toLowerCase();
            if (excludeWords.some(word => combined.includes(word))) {
              return;
            }

            // card Material
            const card = document.createElement("article");
            card.className = "card";
            card.innerHTML = `
              <div class="card-content">
                <h2 class="card-title"><a href="${escapeHtml(articleLink)}" target="_blank" rel="noopener noreferrer">${escapedTitle}</a></h2>
                <p class="card-source">${escapedSource} <span class="card-date">· ${relativeDate}</span></p>
                ${imageUrl ? `<img src="${imageUrl}" alt="Immagine di anteprima della notizia" loading="lazy">` : ""}
                <details class="card-preview">
                  <summary>${escapeHtml(contentWords.slice(0, 180)) || "Contenuto non disponibile"}</summary>
                  <p>${escapedContent}${articleContent.split(/\s+/).filter(Boolean).length > 500 ? "..." : ""}</p>
                </details>
              </div>
            `;
            newsContainer.appendChild(card);
        })
        .catch(err => console.error("Impossibile recuperare l'immagine:", err));


      
    });
  } catch (err) {
    console.error(err);
    alert("Errore nel recupero notizie");
  }
});
