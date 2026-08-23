# Solo buone notizie

Piccola web app che cerca notizie su Google News e mostra gli articoli, escludendo le parole indesiderate.

## Funzionalità

- Argomenti disponibili: tecnologia, scienza, Italia, mondo e salute.
- Filtro di parole da escludere, modificabile dall’utente.
- Immagini di anteprima recuperate dai metadati dell’articolo originale.
- Descrizioni recuperate dalla pagina originale e indicatore conservativo dell’affidabilità della fonte.
- Loader a tutto schermo durante il recupero delle notizie.
- Bootstrap 5 per la base UI e le interazioni.
- Tema chiaro e scuro automatico in base alle preferenze del sistema.
- Layout responsive per desktop e mobile.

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

## Uso

1. Scegli un argomento dal menu.
2. Modifica, se necessario, le parole da escludere separandole con virgole.
3. Premi **Cerca**.
