<?php
header("Access-Control-Allow-Origin: *");
header("Content-Type: application/json; charset=UTF-8");

if (!isset($_GET['url'])) {
    echo json_encode(["error" => "Nessun URL fornito"]);
    exit;
}

$url = $_GET['url'];
$sourceUrl = $_GET['source'] ?? '';
$title = $_GET['title'] ?? 'news';

// Scarica un contenuto e conserva l'URL raggiunto dopo gli eventuali redirect.
function fetchUrl($url) {
    $ch = curl_init($url);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_FOLLOWLOCATION, true);
    curl_setopt($ch, CURLOPT_MAXREDIRS, 10);
    curl_setopt($ch, CURLOPT_TIMEOUT, 20);
    curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 8);
    curl_setopt($ch, CURLOPT_ENCODING, '');
    // Senza uno user agent Google News può restituire la propria pagina invece
    // di reindirizzare alla testata che ha pubblicato l'articolo.
    curl_setopt($ch, CURLOPT_USERAGENT, 'Mozilla/5.0 (compatible; GoodNews/1.0)');
    curl_setopt($ch, CURLOPT_HTTPHEADER, ['Accept: text/html,application/xhtml+xml']);
    curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false); // se hai problemi SSL
    curl_setopt($ch, CURLOPT_SSL_VERIFYHOST, false);
    $result = curl_exec($ch);
    if (curl_errno($ch)) {
        if (PHP_VERSION_ID < 80500) curl_close($ch);
        return null;
    }
    $effectiveUrl = curl_getinfo($ch, CURLINFO_EFFECTIVE_URL);
    $contentType = curl_getinfo($ch, CURLINFO_CONTENT_TYPE);
    if (PHP_VERSION_ID < 80500) curl_close($ch);
    return [
        'body' => $result,
        'url' => $effectiveUrl,
        'contentType' => $contentType,
    ];
}

function isGoogleNewsUrl($url) {
    $host = strtolower(parse_url($url, PHP_URL_HOST) ?? '');
    return $host === 'news.google.com' || substr($host, -16) === '.news.google.com';
}

function getSocialImage($html) {
    if (!$html) return null;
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

    $image = $xpath->evaluate('string((//link[@rel="image_src"]/@href | //*[@itemprop="image"]/@content | //*[@itemprop="image"]/@src | //img[@data-src]/@data-src | //img[@data-lazy-src]/@data-lazy-src | //img/@src)[1])');
    if ($image !== '') {
        return html_entity_decode($image, ENT_QUOTES | ENT_HTML5, 'UTF-8');
    }

    foreach ($xpath->query('//script[@type="application/ld+json"]') as $script) {
        $json = json_decode($script->textContent, true);
        $images = $json['image'] ?? ($json['thumbnailUrl'] ?? null);
        if (is_string($images) && $images !== '') {
            return $images;
        }
        if (is_array($images)) {
            $image = $images['url'] ?? ($images[0] ?? null);
            if (is_string($image) && $image !== '') {
                return $image;
            }
        }
    }

    return null;
}

function isImageContentType($contentType) {
    return $contentType && stripos($contentType, 'image/') === 0;
}

function getSourceFallbackImage($url) {
    $host = parse_url($url, PHP_URL_HOST);
    return $host ? 'https://www.google.com/s2/favicons?domain=' . rawurlencode($host) . '&sz=256' : null;
}

function getImageFromPage($html, $baseUrl) {
    if (!$html) return null;
    $image = getSocialImage($html);
    if ($image) {
        return absoluteUrl($image, $baseUrl);
    }

    libxml_use_internal_errors(true);
    $document = new DOMDocument();
    $document->loadHTML($html);
    $xpath = new DOMXPath($document);
    foreach ($xpath->query('//img') as $imageNode) {
        $candidate = $imageNode->getAttribute('data-src')
            ?: $imageNode->getAttribute('data-lazy-src')
            ?: $imageNode->getAttribute('src');
        if ($candidate && !preg_match('/data:image|logo|avatar|icon/i', $candidate)) {
            return absoluteUrl($candidate, $baseUrl);
        }
    }

    return null;
}

function getCanonicalUrl($html, $baseUrl) {
    if (!$html) return '';
    libxml_use_internal_errors(true);
    $document = new DOMDocument();
    $document->loadHTML($html);
    $xpath = new DOMXPath($document);
    $canonical = $xpath->evaluate('string((//link[translate(@rel, "ABCDEFGHIJKLMNOPQRSTUVWXYZ", "abcdefghijklmnopqrstuvwxyz") = "canonical"]/@href | //meta[@property="og:url"]/@content)[1])');
    return absoluteUrl(html_entity_decode($canonical, ENT_QUOTES | ENT_HTML5, 'UTF-8'), $baseUrl);
}

function getArticleContent($html) {
    if (!$html) return '';
    libxml_use_internal_errors(true);
    $document = new DOMDocument();
    $document->loadHTML($html);
    $xpath = new DOMXPath($document);

    foreach ($xpath->query('//script|//style|//nav|//header|//footer|//aside') as $node) {
        $node->parentNode->removeChild($node);
    }

    $containers = $xpath->query('//article | //main | //*[@itemprop="articleBody"]');
    $paragraphs = [];
    foreach ($containers as $container) {
        foreach ($xpath->query('.//p', $container) as $paragraph) {
            $text = trim(preg_replace('/\s+/', ' ', $paragraph->textContent));
            if (mb_strlen($text) >= 40) {
                $paragraphs[] = $text;
            }
        }
        if (count($paragraphs) >= 3) {
            break;
        }
    }

    if (count($paragraphs) < 3) {
        $paragraphs = [];
        foreach ($xpath->query('//p') as $paragraph) {
            $text = trim(preg_replace('/\s+/', ' ', $paragraph->textContent));
            if (mb_strlen($text) >= 40) {
                $paragraphs[] = $text;
            }
        }
    }

    return implode("\n\n", array_unique($paragraphs));
}

function getArticleDescription($html, $articleContent) {
    if (!$html) return '';
    libxml_use_internal_errors(true);
    $document = new DOMDocument();
    $document->loadHTML($html);
    $xpath = new DOMXPath($document);
    $description = $xpath->evaluate('string((//meta[@name="description"]/@content | //meta[@property="og:description"]/@content | //meta[@name="twitter:description"]/@content)[1])');
    $description = trim(preg_replace('/\s+/', ' ', html_entity_decode($description, ENT_QUOTES | ENT_HTML5, 'UTF-8')));
    if ($description !== '') return $description;
    $paragraphs = preg_split('/\n\s*\n/', $articleContent);
    return trim($paragraphs[0] ?? '');
}

function getSourceReliability($url) {
    $host = strtolower(preg_replace('/^www\./', '', parse_url($url, PHP_URL_HOST) ?? ''));
    $trusted = ['ansa.it', 'agi.it', 'adnkronos.com', 'bbc.com', 'corriere.it', 'ilpost.it', 'ilsole24ore.com', 'lastampa.it', 'repubblica.it', 'rai.it', 'reuters.com', 'sky.it'];
    $unreliable = ['lercio.it'];
    foreach ($trusted as $domain) {
        if ($host === $domain || substr($host, -strlen('.' . $domain)) === '.' . $domain) return 'reliable';
    }
    foreach ($unreliable as $domain) {
        if ($host === $domain || substr($host, -strlen('.' . $domain)) === '.' . $domain) return 'unreliable';
    }
    return 'unknown';
}

function scrapeNewsItems($html, $baseUrl, $contentType = '') {
    if (!$html) return [];
    libxml_use_internal_errors(true);
    $document = new DOMDocument();
    $document->loadHTML($html);
    $xpath = new DOMXPath($document);
    $items = [];
    $seen = [];
    $articleNodes = $xpath->query('//article | //*[@itemtype="http://schema.org/NewsArticle"] | //*[@itemtype="https://schema.org/NewsArticle"]');

    if (!$articleNodes->length && (stripos($contentType, 'xml') !== false || stripos($html, '<rss') !== false || stripos($html, '<feed') !== false)) {
        $articleNodes = $xpath->query('//item | //entry');
    }

    if (!$articleNodes->length) {
        $articleNodes = $xpath->query('//h2/parent::* | //h3/parent::*');
    }

    foreach ($articleNodes as $node) {
        $title = trim(preg_replace('/\s+/', ' ', $xpath->evaluate('string((.//h1 | .//h2 | .//h3 | .//title | .//a)[1])', $node)));
        $link = trim($xpath->evaluate('string((.//a[@href])[1]/@href | (.//link[not(@href)] | .//guid)[1])', $node));
        if (!$link && $node->nodeName === 'entry') $link = trim($xpath->evaluate('string((.//link[@href])[1]/@href)', $node));
        $publishedAt = trim($xpath->evaluate('string((.//time/@datetime | .//pubDate | .//published | .//updated | .//meta[@itemprop="datePublished"]/@content)[1])', $node));
        $image = trim($xpath->evaluate('string((.//img/@data-src | .//img/@data-lazy-src | .//img/@src)[1])', $node));
        if (!$title || !$link || mb_strlen($title) < 12) continue;
        $link = absoluteUrl(html_entity_decode($link, ENT_QUOTES | ENT_HTML5, 'UTF-8'), $baseUrl);
        if (!$link || isset($seen[$link])) continue;
        $seen[$link] = true;
        $items[] = [
            'title' => html_entity_decode($title, ENT_QUOTES | ENT_HTML5, 'UTF-8'),
            'link' => $link,
            'source' => parse_url($baseUrl, PHP_URL_HOST) ?: 'Sito personale',
            'sourceUrl' => $baseUrl,
            'publishedAt' => $publishedAt,
            'image' => $image ? absoluteUrl(html_entity_decode($image, ENT_QUOTES | ENT_HTML5, 'UTF-8'), $baseUrl) : null,
        ];
        if (count($items) >= 20) break;
    }
    return $items;
}

function absoluteUrl($url, $baseUrl) {
    if (!$url || preg_match('/^https?:\/\//i', $url)) {
        return $url;
    }

    $base = parse_url($baseUrl);
    if (!$base || empty($base['scheme']) || empty($base['host'])) {
        return $url;
    }

    if (strpos($url, '//') === 0) {
        return $base['scheme'] . ':' . $url;
    }

    $path = strpos($url, '/') === 0
        ? $url
        : rtrim(dirname($base['path'] ?? '/'), '/') . '/' . $url;

    return $base['scheme'] . '://' . $base['host'] . $path;
}

if (isset($_GET['type']) && $_GET['type'] === 'scrape') {
    if (!filter_var($url, FILTER_VALIDATE_URL) || !preg_match('/^https?:\/\//i', $url)) {
        http_response_code(400);
        echo json_encode(['error' => 'URL non valido', 'items' => []]);
        exit;
    }
    $page = fetchUrl($url);
    $items = $page ? scrapeNewsItems($page['body'], $page['url'] ?: $url, $page['contentType'] ?? '') : [];
    echo json_encode(['items' => $items], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

// Se è richiesta un'immagine Open Graph
if (isset($_GET['type']) && $_GET['type'] === 'ogimage') {
    $article = fetchUrl($url);
    $source = $sourceUrl ? fetchUrl($sourceUrl) : null;
    if (!$article && !$source) {
        echo json_encode(["error" => "Impossibile scaricare l'URL"]);
        exit;
    }

    $article = $article ?: $source;
    $canonicalUrl = isGoogleNewsUrl($article['url']) ? '' : getCanonicalUrl($article['body'], $article['url']);
    $image = isGoogleNewsUrl($article['url']) ? null : getImageFromPage($article['body'], $canonicalUrl ?: $article['url']);
    if (!$image && $source && !isGoogleNewsUrl($source['url'])) {
        $image = getImageFromPage($source['body'], $source['url']);
    }
    $fallbackImage = $image ?: 'https://loremflickr.com/720/480/' . rawurlencode($title);
    $content = isGoogleNewsUrl($article['url']) ? '' : getArticleContent($article['body']);
    if (!$content && $source && !isGoogleNewsUrl($source['url'])) {
        $content = getArticleContent($source['body']);
    }
    $description = isGoogleNewsUrl($article['url']) ? '' : getArticleDescription($article['body'], $content);
    if (!$description && $source && !isGoogleNewsUrl($source['url'])) $description = getArticleDescription($source['body'], $content);
    $sourceForRating = $source['url'] ?? $article['url'];
    echo json_encode([
        "image" => $image,
        "fallbackImage" => $fallbackImage,
        "articleUrl" => $canonicalUrl ?: $article['url'],
        "description" => $description,
        "content" => $content,
        "reliability" => getSourceReliability($sourceForRating),
    ]);
    exit;
}

if (isset($_GET['type']) && $_GET['type'] === 'image') {
    $image = fetchUrl($url);
    if (!$image || !$image['body']) {
        http_response_code(404);
        exit;
    }
    if (!isImageContentType($image['contentType'])) {
        http_response_code(415);
        exit;
    }
    header('Cache-Control: public, max-age=86400');
    header('Content-Type: ' . $image['contentType']);
    echo $image['body'];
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
