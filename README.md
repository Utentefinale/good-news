# Solo buone notizie

Piccola web app che cerca notizie su Google News e mostra gli articoli, escludendo le parole indesiderate.

## Funzionalità

- Argomenti disponibili: ultime notizie (predefinito), tecnologia, scienza, Italia, mondo, salute e siti personali.
- Carousel di categorie con caricamento automatico all’apertura e al cambio pagina.
- Modale a schede per gestire parole e siti silenziati, salvati localmente.
- Swipe sulle card: a sinistra per condividere l'articolo, a destra per silenziare la fonte o una parola del titolo (solo nomi e verbi vengono proposti).
- Immagini di anteprima recuperate dai metadati dell’articolo originale.
- Descrizioni recuperate dalla pagina originale e indicatore conservativo dell’affidabilità della fonte.
- Loader a tutto schermo durante il recupero delle notizie.
- Bootstrap 5 per la base UI e le interazioni.
- Tema chiaro e scuro automatico in base alle preferenze del sistema.
- Layout responsive per desktop e mobile, con immagini laterali e fallback stock pertinenti.

## Requisiti

- Un server web con PHP 7.4+.
- Estensioni PHP `cURL` e `DOM` abilitate.
- Connessione Internet, necessaria per Google News e per gli articoli delle testate.

## Avvio in locale

Dalla cartella del progetto avvia il server PHP:

```bash
php -S localhost:8000
```

Poi visita [http://localhost:8000](http://localhost:8000) nel browser.

## Struttura

| File | Scopo |
| --- | --- |
| `index.html` | Struttura della pagina e controlli di ricerca. |
| `style.css` | Stili, layout responsive e tema automatico chiaro/scuro. |
| `app.js` | Ricerca, filtro e rendering delle card degli articoli. |
| `proxy.php` | Recupero del feed e delle immagini Open Graph, evitando il logo di Google News. |
| `sitemap.xml` | Sitemap della pagina principale, da inviare agli strumenti per webmaster. |

## Come funziona

### Categorie e feed Google News

La prima categoria (`ULTIME NOTIZIE`) è quella caricata all'avvio. Ogni feed RSS è richiesto tramite `proxy.php?url=<url codificato>`:

| Categoria | URL |
| --- | --- |
| Ultime notizie | `https://news.google.com/rss?hl=it-IT&gl=IT&ceid=IT:it` |
| Tecnologia | `https://news.google.com/rss/headlines/section/topic/TECHNOLOGY?hl=it-IT&gl=IT&ceid=IT:it` |
| Scienza | `.../topic/SCIENCE?...` |
| Italia | `.../topic/NATION?...` |
| Mondo | `.../topic/WORLD?...` |
| Salute | `.../topic/HEALTH?...` |
| Personali | Nessun feed Google: pagine dei siti aggiunti dall'utente, lette con `proxy.php?type=scrape`. |

### Flusso

1. `app.js` scarica il feed, lo interpreta come XML e ricava titolo, link, fonte e data da ogni `<item>`.
2. Le notizie contenenti parole silenziate o provenienti da fonti silenziate sono scartate (parole, fonti e siti personali sono salvati in `localStorage`).
3. Le card sono mostrate subito; per ognuna `proxy.php?type=ogimage` risolve l'URL originale dell'articolo (decodifica del link Google News, anche via RPC `batchexecute`), recupera l'immagine Open Graph e calcola l'indicatore di affidabilità della fonte.
4. Le immagini passano da `proxy.php?type=image` per evitare hotlink protection e mixed content; in caso di errore si usa `fallback-news.svg`.
5. Se il caricamento di una categoria è superato da una richiesta più recente, il risultato viene ignorato.

### Endpoint di `proxy.php`

| Parametro | Funzione |
| --- | --- |
| `url` | Scarica il feed RSS indicato. |
| `type=ogimage` | Restituisce JSON con immagine, URL articolo e affidabilità. |
| `type=image` | Inoltra l'immagine richiesta. |
| `type=scrape` | Estrae gli articoli da un sito personale. |

### PWA

`sw.js` mette in cache la shell dell'app (`CACHE_NAME`, da incrementare a ogni modifica ai file statici) e `manifest.webmanifest` ne permette l'installazione.

I metadati SEO e l'URL canonico sono definiti in `index.html`; se cambia il dominio o il percorso di pubblicazione, aggiornali insieme a `sitemap.xml`.

## Uso

1. Scorri il carousel centrale per cambiare categoria: le notizie si aggiornano automaticamente.
2. Apri il pulsante con l’icona del volume silenziato per gestire parole e siti esclusi.
3. Tieni premuta una card per silenziare direttamente la relativa fonte, oppure scorri una card a destra per silenziare la fonte o una parola del titolo e a sinistra per condividerla.

## Licenza

Copyright © 2026 [Dario Antonacci](https://darioantonacci.it).

Il codice di questo progetto è rilasciato con licenza MIT: puoi vederlo, usarlo, copiarlo, modificarlo e ridistribuirlo, anche per scopi commerciali, **a condizione di mantenere sempre l'attribuzione all'autore originale, Dario Antonacci**, includendo l'avviso di copyright e il testo della licenza in ogni copia o parte sostanziale del software. Vedi il file [LICENSE](LICENSE) per il testo completo.

I componenti di terze parti (Bootstrap, Font Awesome, font "Fruity Kiwi") restano soggetti alle rispettive licenze.

## Statistiche aggregate

Vedi [STATS.md](STATS.md): conteggi aperture senza identificatori, dashboard privata e accesso report quotidiano.
