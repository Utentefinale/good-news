<?php
header("Access-Control-Allow-Origin: *");
header("Content-Type: application/json; charset=UTF-8");

if (!isset($_GET['url'])) {
    echo json_encode(["error" => "Nessun URL fornito"]);
    exit;
}

$url = $_GET['url'];

// Scarica un contenuto e conserva l'URL raggiunto dopo gli eventuali redirect.
function fetchUrl($url) {
    $ch = curl_init($url);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_FOLLOWLOCATION, true);
    curl_setopt($ch, CURLOPT_MAXREDIRS, 10);
    // Senza uno user agent Google News può restituire la propria pagina invece
    // di reindirizzare alla testata che ha pubblicato l'articolo.
    curl_setopt($ch, CURLOPT_USERAGENT, 'Mozilla/5.0 (compatible; GoodNews/1.0)');
    curl_setopt($ch, CURLOPT_HTTPHEADER, ['Accept: text/html,application/xhtml+xml']);
    curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false); // se hai problemi SSL
    curl_setopt($ch, CURLOPT_SSL_VERIFYHOST, false);
    $result = curl_exec($ch);
    if (curl_errno($ch)) {
        curl_close($ch);
        return null;
    }
    $effectiveUrl = curl_getinfo($ch, CURLINFO_EFFECTIVE_URL);
    curl_close($ch);
    return [
        'body' => $result,
        'url' => $effectiveUrl,
    ];
}

function isGoogleNewsUrl($url) {
    $host = strtolower(parse_url($url, PHP_URL_HOST) ?? '');
    return $host === 'news.google.com' || substr($host, -16) === '.news.google.com';
}

function getSocialImage($html) {
    libxml_use_internal_errors(true);
    $document = new DOMDocument();
    $document->loadHTML($html);
    $xpath = new DOMXPath($document);

    foreach (['og:image', 'og:image:secure_url', 'twitter:image', 'twitter:image:src'] as $property) {
        $query = sprintf(
            '//meta[translate(@property, "ABCDEFGHIJKLMNOPQRSTUVWXYZ", "abcdefghijklmnopqrstuvwxyz") = "%1$s" or translate(@name, "ABCDEFGHIJKLMNOPQRSTUVWXYZ", "abcdefghijklmnopqrstuvwxyz") = "%1$s"]/@content',
            $property
        );
        $image = $xpath->evaluate("string($query)");
        if ($image !== '') {
            return html_entity_decode($image, ENT_QUOTES | ENT_HTML5, 'UTF-8');
        }
    }

    return null;
}

// Se è richiesta un'immagine Open Graph
if (isset($_GET['type']) && $_GET['type'] === 'ogimage') {
    $article = fetchUrl($url);
    if (!$article) {
        echo json_encode(["error" => "Impossibile scaricare l'URL"]);
        exit;
    }

    // Non usare i metadati della pagina di Google News: contengono il suo logo.
    $image = isGoogleNewsUrl($article['url']) ? null : getSocialImage($article['body']);
    echo json_encode([
        "image" => $image,
        "articleUrl" => $article['url'],
    ]);
    exit;
}

// Altrimenti → restituisce il feed RSS originale come testo
$feed = fetchUrl($url);
if (!$feed) {
    echo json_encode(["error" => "Impossibile scaricare il feed"]);
    exit;
}

header("Content-Type: application/xml; charset=UTF-8");
echo $feed['body'];
