# Statistiche aggregate — Solo buone notizie

## Cosa viene conteggiato

Solo aperture aggregate: giorno/fascia oraria Europe/Rome, PWA installata
(`standalone`) o browser, classe dispositivo (telefono/tablet/desktop) e
categoria di provenienza (diretta/ricerca/social/altro). Nessun IP,
user-agent, cookie, identificatore, contenuto, fonte o parola viene
conservato. DNT/GPC escludono il conteggio. Retention: 730 giorni.
Dati e configurazione stanno in `App_Data` sul server Aruba, fuori dalla
cartella web `good-news`.

## Accesso privato (Dario)

Dashboard: https://darioantonacci.it/good-news/stats.php

Alla prima apertura serve il codice di attivazione monouso comunicato
separatamente da Muse; Dario sceglie poi la propria password (minimo 12
caratteri). Il codice non è nel repository: nel codice c'è solo il suo hash
SHA-256 e smette di funzionare dopo l'attivazione. Accessi successivi con
la password scelta; sessione HttpOnly/Secure/SameSite=Strict di 12 ore.

## Report quotidiano (cron 08:30)

Endpoint JSON di sola lettura:
`GET https://darioantonacci.it/good-news/stats.php?format=json`
con header `Authorization: Bearer <token>`.

Il token di sola lettura viene mostrato una sola volta all'attivazione
(o ruotandolo dalla dashboard). Va conservato fuori da repository e
documentazione, in un archivio segreto; mai scriverlo in file del repo,
cron, log o report. Se il token non è disponibile al run, il report deve
dire che le visite non sono verificabili e chiedere a Dario di ruotarlo
dalla dashboard, senza inventare numeri.

Metriche da riportare dal JSON (`summary`):

- `yesterday`: aperture ieri, con `standalone` e `browser`;
- `today`: aperture oggi finora, con `standalone` e `browser`;
- `last_7_days`: totale 7 giorni, con `standalone` e `browser`;
- `last_28_days`: totale 28 giorni, con `standalone` e `browser`.

Sono aperture, non visitatori unici: senza identificatori non è possibile
distinguere persone diverse e non va dichiarato il contrario.
