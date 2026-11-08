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
function fetchUrl($url, $customHeaders = []) {
    $ch = curl_init($url);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_FOLLOWLOCATION, true);
    curl_setopt($ch, CURLOPT_MAXREDIRS, 10);
    curl_setopt($ch, CURLOPT_TIMEOUT, 15);
    curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 6);
    curl_setopt($ch, CURLOPT_ENCODING, '');
    curl_setopt($ch, CURLOPT_USERAGENT, 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36');
    $headers = array_merge([
        'Accept: text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        'Accept-Language: it-IT,it;q=0.9,en-US;q=0.8,en;q=0.7',
    ], $customHeaders);
    curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);
    curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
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

// Decodifica l'URL originale di Google News nell'URL effettivo dell'articolo della testata giornalistica.
function decodeGoogleNewsUrl($url) {
    if (!isGoogleNewsUrl($url)) {
        return $url;
    }

    $parsed = parse_url($url);
    $path = trim($parsed['path'] ?? '', '/');
    $segments = explode('/', $path);

    $artIndex = array_search('articles', $segments);
    if ($artIndex === false) {
        $artIndex = array_search('read', $segments);
    }
    if ($artIndex === false || !isset($segments[$artIndex + 1])) {
        return $url;
    }

    $artId = explode('?', $segments[$artIndex + 1])[0];
    if (!$artId) {
        return $url;
    }

    // Metodo 1: Decodifica diretta base64 (payload protobuf legacy contenente l'URL in chiaro)
    $b64 = strtr($artId, '-_', '+/');
    $pad = strlen($b64) % 4;
    if ($pad > 0) {
        $b64 .= str_repeat('=', 4 - $pad);
    }
    $decodedBytes = @base64_decode($b64, true);
    if ($decodedBytes) {
        if (preg_match('/https?:\/\/[a-zA-Z0-9_.\/?:#@!$&*+,;=%~-]+/i', $decodedBytes, $matches)) {
            $candidate = rtrim($matches[0], '.,;');
            if (stripos($candidate, 'news.google.com') === false && stripos($candidate, 'google.com') === false) {
                return $candidate;
            }
        }
    }

    // Metodo 2: Recupero pagina articolo su Google News e risoluzione batchexecute Fbv4je
    $query = [];
    if (!empty($parsed['query'])) {
        parse_str($parsed['query'], $query);
    }
    $hl = $query['hl'] ?? 'it';
    $gl = $query['gl'] ?? 'IT';
    $ceid = $query['ceid'] ?? 'IT:it';

    $articleUrl = "https://news.google.com/rss/articles/{$artId}?hl=" . urlencode($hl) . "&gl=" . urlencode($gl) . "&ceid=" . urlencode($ceid);
    $page = fetchUrl($articleUrl, ['Referer: https://news.google.com/']);
    if (!$page || empty($page['body'])) {
        $articleUrl = "https://news.google.com/articles/{$artId}?hl=" . urlencode($hl) . "&gl=" . urlencode($gl) . "&ceid=" . urlencode($ceid);
        $page = fetchUrl($articleUrl, ['Referer: https://news.google.com/']);
    }

    if ($page && !empty($page['body'])) {
        // Se cURL ha seguito un reindirizzamento al sito web esterno
        if (!empty($page['url']) && !isGoogleNewsUrl($page['url'])) {
            return $page['url'];
        }

        // Verifica se l'HTML contiene un link diretto all'articolo originale
        if (preg_match('/<c-wiz[^>]+data-n-au="([^"]+)"/', $page['body'], $auMatch) && !empty($auMatch[1])) {
            $dest = html_entity_decode($auMatch[1], ENT_QUOTES | ENT_HTML5, 'UTF-8');
            if (stripos($dest, 'google.com') === false) {
                return $dest;
            }
        }
        if (preg_match('/<a[^>]+href="(https?:\/\/(?!news\.google|www\.google)[^"]+)"[^>]*>/i', $page['body'], $aMatch)) {
            $dest = html_entity_decode($aMatch[1], ENT_QUOTES | ENT_HTML5, 'UTF-8');
            if (stripos($dest, 'google.com') === false) {
                return $dest;
            }
        }

        // Cerca signature e timestamp per chiamata batchexecute
        if (preg_match('/data-n-a-sg="([^"]+)"/', $page['body'], $sgMatch) &&
            preg_match('/data-n-a-ts="([^"]+)"/', $page['body'], $tsMatch)) {
            $signature = $sgMatch[1];
            $timestamp = $tsMatch[1];

            $batchUrl = 'https://news.google.com/_/DotsSplashUi/data/batchexecute?rpcids=Fbv4je';
            $inner = json_encode([
                'garturlreq',
                [['X', 'X', ['X', 'X'], null, null, 1, 1, 'US:en', null, 1, null, null, null, null, null, 0, 1], 'X', 'X', 1, [1, 1, 1], 1, 1, null, 0, 0, null, 0],
                $artId,
                is_numeric($timestamp) ? (int)$timestamp : $timestamp,
                $signature
            ], JSON_UNESCAPED_SLASHES);

            $payload = json_encode([[['Fbv4je', $inner, null, 'generic']]]);
            $postData = 'f.req=' . urlencode($payload);

            $ch = curl_init($batchUrl);
            curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
            curl_setopt($ch, CURLOPT_POST, true);
            curl_setopt($ch, CURLOPT_POSTFIELDS, $postData);
            curl_setopt($ch, CURLOPT_HTTPHEADER, [
                'Content-Type: application/x-www-form-urlencoded;charset=UTF-8',
                'User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36',
                'Referer: https://news.google.com/'
            ]);
            curl_setopt($ch, CURLOPT_TIMEOUT, 8);
            curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 4);
            curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
            curl_setopt($ch, CURLOPT_SSL_VERIFYHOST, false);
            $batchResp = curl_exec($ch);
            if (PHP_VERSION_ID < 80500) curl_close($ch);

                        // La risposta è JSON annidato: le virgolette interne sono escapate (\"garturlres\")
            if (!empty($batchResp)) {
                $decoded = null;
                $chunks = preg_split('/\R\R/', $batchResp);
                $outer = isset($chunks[1]) ? json_decode($chunks[1], true) : null;
                if (is_array($outer) && isset($outer[0][2]) && is_string($outer[0][2])) {
                    $innerRes = json_decode($outer[0][2], true);
                    if (is_array($innerRes) && isset($innerRes[1]) && is_string($innerRes[1])) {
                        $decoded = $innerRes[1];
                    }
                }
                if (!$decoded && preg_match('/garturlres\\\\?",\\\\?"(https?:[^"\\\\]+)/', $batchResp, $resMatch)) {
                    $decoded = $resMatch[1];
                }
                if ($decoded && stripos($decoded, 'google.com') === false) {
                    return $decoded;
                }
            }
        }
    }

    return $url;
}

// Estrae ricorsivamente l'URL dell'immagine da oggetti e array JSON-LD (Schema.org)
function extractImageFromJsonLd($data) {
    if (is_string($data)) {
        return preg_match('/^https?:\/\//i', $data) ? $data : null;
    }
    if (!is_array($data)) {
        return null;
    }

    if (isset($data['image'])) {
        if (is_string($data['image']) && preg_match('/^https?:\/\//i', $data['image'])) {
            return $data['image'];
        }
        if (is_array($data['image'])) {
            if (isset($data['image']['url']) && is_string($data['image']['url']) && preg_match('/^https?:\/\//i', $data['image']['url'])) {
                return $data['image']['url'];
            }
            foreach ($data['image'] as $item) {
                $candidate = extractImageFromJsonLd($item);
                if ($candidate) return $candidate;
            }
        }
    }

    if (isset($data['thumbnailUrl']) && is_string($data['thumbnailUrl']) && preg_match('/^https?:\/\//i', $data['thumbnailUrl'])) {
        return $data['thumbnailUrl'];
    }

    if (isset($data['primaryImageOfPage'])) {
        $candidate = extractImageFromJsonLd($data['primaryImageOfPage']);
        if ($candidate) return $candidate;
    }

    if (isset($data['@graph']) && is_array($data['@graph'])) {
        foreach ($data['@graph'] as $node) {
            $candidate = extractImageFromJsonLd($node);
            if ($candidate) return $candidate;
        }
    }

    foreach ($data as $key => $val) {
        if (is_array($val) && $key !== 'publisher' && $key !== 'author') {
            $candidate = extractImageFromJsonLd($val);
            if ($candidate) return $candidate;
        }
    }

    return null;
}

function getSocialImage($html) {
    if (!$html) return null;
    libxml_use_internal_errors(true);
    $document = new DOMDocument();
    $document->loadHTML($html);
    $xpath = new DOMXPath($document);

    // 1. Meta tag Open Graph e Twitter card
    foreach (['og:image', 'og:image:url', 'og:image:secure_url', 'twitter:image', 'twitter:image:src', 'thumbnail'] as $property) {
        $query = sprintf(
            '//meta[translate(@property, "ABCDEFGHIJKLMNOPQRSTUVWXYZ", "abcdefghijklmnopqrstuvwxyz") = "%1$s" or translate(@name, "ABCDEFGHIJKLMNOPQRSTUVWXYZ", "abcdefghijklmnopqrstuvwxyz") = "%1$s"]/@content',
            $property
        );
        $image = trim($xpath->evaluate("string($query)"));
        if ($image !== '' && !preg_match('/^data:image|spacer|pixel|1x1/i', $image)) {
            return html_entity_decode($image, ENT_QUOTES | ENT_HTML5, 'UTF-8');
        }
    }

    // 2. Dati strutturati JSON-LD (Schema.org NewsArticle, Article, ecc.)
    foreach ($xpath->query('//script[@type="application/ld+json"]') as $script) {
        $json = json_decode($script->textContent, true);
        if ($json) {
            $candidate = extractImageFromJsonLd($json);
            if ($candidate && !preg_match('/^data:image|spacer|pixel|1x1/i', $candidate)) {
                return html_entity_decode($candidate, ENT_QUOTES | ENT_HTML5, 'UTF-8');
            }
        }
    }

    // 3. Link rel="image_src" e itemprop="image"
    $linkImage = trim($xpath->evaluate('string((//link[@rel="image_src"]/@href | //*[@itemprop="image"]/@content | //*[@itemprop="image"]/@src)[1])'));
    if ($linkImage !== '' && !preg_match('/^data:image|spacer|pixel|1x1/i', $linkImage)) {
        return html_entity_decode($linkImage, ENT_QUOTES | ENT_HTML5, 'UTF-8');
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

    // Cerca le immagini principali all'interno del contenuto dell'articolo
    $selectors = [
        '//article//figure//img | //article//img',
        '//main//figure//img | //main//img',
        '//*[@class and (contains(@class, "article") or contains(@class, "post") or contains(@class, "story"))]//img',
        '//img'
    ];
    foreach ($selectors as $selector) {
        foreach ($xpath->query($selector) as $imageNode) {
            $candidate = $imageNode->getAttribute('data-src')
                ?: $imageNode->getAttribute('data-lazy-src')
                ?: $imageNode->getAttribute('data-original')
                ?: $imageNode->getAttribute('src');
            $candidate = trim($candidate);
            if ($candidate && !preg_match('/data:image|logo|avatar|icon|pixel|spacer|tracking|share|banner|badge|\.svg(\?|$)/i', $candidate)) {
                return absoluteUrl($candidate, $baseUrl);
            }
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
    $realUrl = isGoogleNewsUrl($url) ? decodeGoogleNewsUrl($url) : $url;
    $article = fetchUrl($realUrl);

    if (!$article && $realUrl !== $url) {
        $article = fetchUrl($url);
    }

    $source = (!$article && $sourceUrl) ? fetchUrl($sourceUrl) : null;
    if (!$article && !$source) {
        echo json_encode([
            "error" => "Impossibile scaricare l'URL",
            "image" => null,
            "fallbackImage" => null,
            "articleUrl" => $realUrl,
        ], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        exit;
    }

    $target = $article ?: $source;
    $isGoogle = isGoogleNewsUrl($target['url']);
    $canonicalUrl = $isGoogle ? '' : getCanonicalUrl($target['body'], $target['url']);
    $finalArticleUrl = $canonicalUrl ?: ($isGoogle ? $realUrl : $target['url']);

    // Estrai la vera immagine di copertina dalla pagina dell'articolo
    $image = $isGoogle ? null : getImageFromPage($target['body'], $finalArticleUrl);
    $content = $isGoogle ? '' : getArticleContent($target['body']);
    $description = $isGoogle ? '' : getArticleDescription($target['body'], $content);

    echo json_encode([
        "image" => $image,
        "fallbackImage" => null,
        "articleUrl" => $finalArticleUrl,
        "description" => $description,
        "content" => $content,
        "reliability" => getSourceReliability($finalArticleUrl),
    ], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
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
