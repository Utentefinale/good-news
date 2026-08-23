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

      fetch("proxy.php?url=" + encodeURIComponent(link) + "&type=ogimage")
        .then(res => res.json())
        .then(data => {
            console.log("Immagine trovata:", data.image);
            const articleLink = data.articleUrl || link;

            // filtro parole escluse
            const combined = (title + " " + description).toLowerCase();
            if (excludeWords.some(word => combined.includes(word))) {
              return;
            }

            // card Material
            const card = document.createElement("div");
            card.className = "card";
            card.innerHTML = `
              ${data.image ? `<img src="${data.image}" alt="Immagine di anteprima">` : ""}
              <div class="card-content">
                <div class="card-title">${title}</div>
                <div class="card-desc">${description.replace(/<[^>]+>/g, "").slice(0, 200)}...</div>
                <a href="${articleLink}" target="_blank" rel="noopener noreferrer">Leggi</a>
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
