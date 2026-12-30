<?php
declare(strict_types=1);

// Contatore aggregato Solo buone notizie.
// Conserva SOLO conteggi giornalieri per ora/modo/dispositivo/provenienza
// grossolana. Non conserva IP, user-agent, cookie, identificatori,
// contenuti, fonti o preferenze. IP/UA sono letti solo in memoria per
// filtro bot prudente e non vengono mai scritti o loggati da questo file.

const SETUP_TOKEN_SHA256 = 'd7f5eff335e88a891fe589a6129b8230e7a79057a44469d76dce0542bf1319a1';
const LINK_KEY_SHA256 = '19fe2363c95938f59078ac941fce894901b11f2bbe47cbe88a8c5ab4fefe2a63';
const RETENTION_DAYS = 730;
const MAX_OPENS_PER_MINUTE = 600;

function stats_dir(): string {
    $candidates = [
        dirname(__DIR__) . DIRECTORY_SEPARATOR . 'App_Data',
        dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . 'App_Data',
    ];
    foreach ($candidates as $dir) {
        if (is_dir($dir) && is_writable($dir)) return $dir;
    }
    return $candidates[0];
}
function stats_file(): string { return stats_dir() . DIRECTORY_SEPARATOR . 'good-news-stats.json'; }
function config_file(): string { return stats_dir() . DIRECTORY_SEPARATOR . 'good-news-stats-config.json'; }
function read_json_file(string $file): array {
    if (!is_file($file)) return [];
    $raw = @file_get_contents($file);
    if ($raw === false || $raw === '') return [];
    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}
function write_json_file(string $file, array $data): bool {
    $dir = dirname($file);
    if (!is_dir($dir) || !is_writable($dir)) return false;
    $tmp = $file . '.tmp-' . bin2hex(random_bytes(6));
    $ok = @file_put_contents($tmp, json_encode($data, JSON_UNESCAPED_SLASHES), LOCK_EX) !== false;
    if ($ok) $ok = @rename($tmp, $file);
    if (!$ok) @unlink($tmp);
    return $ok;
}
function no_store_headers(): void {
    header('Cache-Control: no-store, private');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: no-referrer');
}
function json_out(array $data, int $status = 200): void {
    no_store_headers();
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_SLASHES);
    exit;
}
function prune_days(array $days): array {
    $cutoff = (new DateTimeImmutable('today', new DateTimeZone('Europe/Rome')))
        ->modify('-' . (RETENTION_DAYS - 1) . ' days')->format('Y-m-d');
    foreach (array_keys($days) as $day) if ($day < $cutoff) unset($days[$day]);
    ksort($days);
    return $days;
}
function empty_day(): array {
    return ['total'=>0,'mode'=>['standalone'=>0,'browser'=>0],
      'device'=>['phone'=>0,'tablet'=>0,'desktop'=>0],
      'source'=>['direct'=>0,'search'=>0,'social'=>0,'other'=>0],
      'hours'=>array_fill(0,24,0)];
}
function record_open(array $input): void {
    $mode = in_array($input['mode'] ?? '', ['standalone','browser'], true) ? $input['mode'] : 'browser';
    $device = in_array($input['device'] ?? '', ['phone','tablet','desktop'], true) ? $input['device'] : 'desktop';
    $source = in_array($input['source'] ?? '', ['direct','search','social','other'], true) ? $input['source'] : 'other';
    $now = new DateTimeImmutable('now', new DateTimeZone('Europe/Rome'));
    $day = $now->format('Y-m-d'); $hour = (int)$now->format('G');
    $minute = $now->format('Y-m-d H:i');

    $file = stats_file();
    $fp = @fopen($file . '.lock', 'c');
    if ($fp === false || !flock($fp, LOCK_EX)) json_out(['ok'=>false], 503);
    try {
        $data = read_json_file($file);
        $days = isset($data['days']) && is_array($data['days']) ? $data['days'] : [];
        $bucket = isset($data['rate']) && is_array($data['rate']) ? $data['rate'] : [];
        if (($bucket['minute'] ?? '') !== $minute) $bucket = ['minute'=>$minute,'count'=>0];
        if ((int)$bucket['count'] >= MAX_OPENS_PER_MINUTE) json_out(['ok'=>false], 429);
        $bucket['count'] = (int)$bucket['count'] + 1;
        if (!isset($days[$day]) || !is_array($days[$day])) $days[$day] = empty_day();
        $days[$day]['total'] = (int)($days[$day]['total'] ?? 0) + 1;
        $days[$day]['mode'][$mode] = (int)($days[$day]['mode'][$mode] ?? 0) + 1;
        $days[$day]['device'][$device] = (int)($days[$day]['device'][$device] ?? 0) + 1;
        $days[$day]['source'][$source] = (int)($days[$day]['source'][$source] ?? 0) + 1;
        $days[$day]['hours'][$hour] = (int)($days[$day]['hours'][$hour] ?? 0) + 1;
        $days = prune_days($days);
        if (!write_json_file($file, ['version'=>1,'retention_days'=>RETENTION_DAYS,'days'=>$days,'rate'=>$bucket])) {
            json_out(['ok'=>false], 503);
        }
    } finally { flock($fp, LOCK_UN); fclose($fp); }
    json_out(['ok'=>true], 202);
}
function handle_post(): void {
    $dnt = $_SERVER['HTTP_DNT'] ?? '';
    $gpc = $_SERVER['HTTP_SEC_GPC'] ?? '';
    if ($dnt === '1' || $gpc === '1') json_out(['ok'=>true,'counted'=>false], 202);
    $secFetchSite = $_SERVER['HTTP_SEC_FETCH_SITE'] ?? '';
    if ($secFetchSite !== '' && $secFetchSite !== 'same-origin' && $secFetchSite !== 'same-site') json_out(['ok'=>false], 403);
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin !== '') {
        $originHost = parse_url($origin, PHP_URL_HOST);
        $host = preg_replace('/:\d+$/', '', $_SERVER['HTTP_HOST'] ?? '');
        if (!is_string($originHost) || !hash_equals(strtolower((string)$host), strtolower($originHost))) json_out(['ok'=>false], 403);
    }
    $ua = $_SERVER['HTTP_USER_AGENT'] ?? '';
    if ($ua === '' || preg_match('/bot|crawler|spider|slurp|headless|lighthouse|pingdom|uptime|curl|wget|python-requests/i', $ua)) {
        json_out(['ok'=>true,'counted'=>false], 202);
    }
    $raw = file_get_contents('php://input', false, null, 0, 1025);
    if ($raw === false || strlen($raw) > 1024) json_out(['ok'=>false], 413);
    $input = json_decode($raw, true);
    if (!is_array($input) || ($input['event'] ?? '') !== 'open') json_out(['ok'=>false], 400);
    record_open($input);
}
function config(): array { return read_json_file(config_file()); }
function save_config(array $cfg): bool { return write_json_file(config_file(), $cfg); }
function session_cookie_value(array $cfg): string {
    $exp = time() + 12 * 3600;
    $payload = (string)$exp;
    $sig = hash_hmac('sha256', $payload, (string)$cfg['session_secret']);
    return $payload . '.' . $sig;
}
function set_session(array $cfg): void {
    setcookie('sbn_stats', session_cookie_value($cfg), [
        'expires'=>time()+12*3600,'path'=>'/good-news/','secure'=>true,
        'httponly'=>true,'samesite'=>'Strict'
    ]);
}
function authenticated(array $cfg): bool {
    if (empty($cfg['password_hash']) || empty($cfg['session_secret'])) return false;
    $cookie = $_COOKIE['sbn_stats'] ?? '';
    if (!is_string($cookie) || strpos($cookie,'.') === false) return false;
    [$exp,$sig] = explode('.', $cookie, 2);
    if (!ctype_digit($exp) || (int)$exp < time()) return false;
    return hash_equals(hash_hmac('sha256',$exp,(string)$cfg['session_secret']), $sig);
}
function link_authorized(): bool {
    $k = $_GET['k'] ?? '';
    if (!is_string($k) || $k === '') return false;
    return hash_equals(LINK_KEY_SHA256, hash('sha256', $k));
}
function bearer_authorized(array $cfg): bool {
    if (empty($cfg['read_token_hash'])) return false;
    $auth = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    if (!preg_match('/^Bearer\s+(.+)$/', $auth, $m)) return false;
    return hash_equals((string)$cfg['read_token_hash'], hash('sha256', trim($m[1])));
}
function summary(): array {
    $data = read_json_file(stats_file());
    $days = isset($data['days']) && is_array($data['days']) ? prune_days($data['days']) : [];
    $tz = new DateTimeZone('Europe/Rome');
    $today = new DateTimeImmutable('today', $tz);
    $pick = function(string $day) use ($days): array {
        $d = $days[$day] ?? empty_day();
        return ['date'=>$day,'total'=>(int)($d['total']??0),
          'standalone'=>(int)($d['mode']['standalone']??0),'browser'=>(int)($d['mode']['browser']??0),
          'device'=>$d['device']??[],'source'=>$d['source']??[],'hours'=>$d['hours']??array_fill(0,24,0)];
    };
    $range = function(int $n) use ($today,$pick): array {
        $out=['days'=>$n,'total'=>0,'standalone'=>0,'browser'=>0,'daily'=>[]];
        for($i=$n-1;$i>=0;$i--){$d=$pick($today->modify("-$i days")->format('Y-m-d'));$out['daily'][]=$d;$out['total']+=$d['total'];$out['standalone']+=$d['standalone'];$out['browser']+=$d['browser'];}
        return $out;
    };
    return ['timezone'=>'Europe/Rome','retention_days'=>RETENTION_DAYS,
      'yesterday'=>$pick($today->modify('-1 day')->format('Y-m-d')),
      'today'=>$pick($today->format('Y-m-d')),
      'last_7_days'=>$range(7),'last_28_days'=>$range(28)];
}
function h($v): string { return htmlspecialchars((string)$v, ENT_QUOTES, 'UTF-8'); }
function page(string $body): void {
    no_store_headers(); header('Content-Type: text/html; charset=utf-8');
    echo '<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
      .'<meta name="robots" content="noindex,nofollow"><title>Statistiche Solo buone notizie</title>'
      .'<style>body{font-family:system-ui,sans-serif;max-width:760px;margin:40px auto;padding:0 20px;line-height:1.5}input,button{font:inherit;padding:10px;margin:6px 0;width:100%;box-sizing:border-box}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:8px;text-align:right}td:first-child,th:first-child{text-align:left}.card{border:1px solid #ddd;border-radius:16px;padding:20px;margin:16px 0}code{word-break:break-all}</style>'
      .$body.'</html>'; exit;
}
function handle_get(): void {
    $cfg = config();
    if (($_GET['format'] ?? '') === 'json') {
        if (!authenticated($cfg) && !bearer_authorized($cfg) && !link_authorized()) json_out(['ok'=>false,'error'=>'unauthorized'],401);
        json_out(['ok'=>true,'summary'=>summary()]);
    }
    $notice = '';
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        $action = $_POST['action'] ?? '';
        if ($action === 'setup' && empty($cfg['password_hash'])) {
            $token = (string)($_POST['setup_token'] ?? '');
            $password = (string)($_POST['password'] ?? '');
            if (!hash_equals(SETUP_TOKEN_SHA256, hash('sha256',$token))) $notice='Codice di attivazione non valido.';
            elseif (strlen($password) < 12) $notice='La password deve avere almeno 12 caratteri.';
            else {
                $readToken = bin2hex(random_bytes(24));
                $cfg = ['password_hash'=>password_hash($password,PASSWORD_DEFAULT),
                        'session_secret'=>bin2hex(random_bytes(32)),
                        'read_token_hash'=>hash('sha256',$readToken),
                        'created_at'=>gmdate('c')];
                if (!save_config($cfg)) $notice='Storage App_Data non scrivibile: attivazione non riuscita.';
                else { set_session($cfg); $_COOKIE['sbn_stats'] = session_cookie_value($cfg); $notice='Attivazione completata. Token di sola lettura per il report quotidiano (copialo ora, non verrà mostrato di nuovo): <code>'.h($readToken).'</code>'; }
            }
        } elseif ($action === 'login' && !empty($cfg['password_hash'])) {
            if (password_verify((string)($_POST['password'] ?? ''), (string)$cfg['password_hash'])) { set_session($cfg); header('Location: stats.php'); exit; }
            $notice='Password non valida.';
        } elseif ($action === 'logout') {
            setcookie('sbn_stats','',['expires'=>time()-3600,'path'=>'/good-news/','secure'=>true,'httponly'=>true,'samesite'=>'Strict']);
            header('Location: stats.php'); exit;
        } elseif ($action === 'rotate_read_token' && authenticated($cfg)) {
            $readToken = bin2hex(random_bytes(24));
            $cfg['read_token_hash'] = hash('sha256',$readToken);
            if (save_config($cfg)) $notice='Nuovo token di sola lettura (copialo ora): <code>'.h($readToken).'</code>';
            else $notice='Rotazione non riuscita.';
        }
    }
    if (empty($cfg['password_hash'])) {
        page('<h1>Attiva statistiche private</h1>'.($notice?'<p>'.h($notice).'</p>':'')
          .'<p>Inserisci il codice di attivazione monouso ricevuto da Muse e scegli una password di almeno 12 caratteri.</p>'
          .'<form method="post"><input type="hidden" name="action" value="setup">'
          .'<label>Codice di attivazione<input name="setup_token" autocomplete="one-time-code" required></label>'
          .'<label>Nuova password<input type="password" name="password" autocomplete="new-password" minlength="12" required></label>'
          .'<button>Attiva</button></form>');
    }
    if (!authenticated($cfg) && !link_authorized()) {
        page('<h1>Statistiche private</h1>'.($notice?'<p>'.h($notice).'</p>':'')
          .'<form method="post"><input type="hidden" name="action" value="login">'
          .'<label>Password<input type="password" name="password" autocomplete="current-password" required></label>'
          .'<button>Accedi</button></form>');
    }
    $s = summary();
    $rows='';
    foreach (array_reverse($s['last_28_days']['daily']) as $d) {
        $rows .= '<tr><td>'.h($d['date']).'</td><td>'.$d['total'].'</td><td>'.$d['standalone'].'</td><td>'.$d['browser'].'</td></tr>';
    }
    page('<h1>Statistiche Solo buone notizie</h1>'.($notice?'<div class="card">'.$notice.'</div>':'')
      .'<div class="card"><strong>Ieri:</strong> '.$s['yesterday']['total'].' aperture ('.$s['yesterday']['standalone'].' PWA, '.$s['yesterday']['browser'].' browser)<br>'
      .'<strong>Oggi:</strong> '.$s['today']['total'].' ('.$s['today']['standalone'].' PWA, '.$s['today']['browser'].' browser)<br>'
      .'<strong>Ultimi 7 giorni:</strong> '.$s['last_7_days']['total'].' ('.$s['last_7_days']['standalone'].' PWA, '.$s['last_7_days']['browser'].' browser)<br>'
      .'<strong>Ultimi 28 giorni:</strong> '.$s['last_28_days']['total'].' ('.$s['last_28_days']['standalone'].' PWA, '.$s['last_28_days']['browser'].' browser)</div>'
      .'<table><tr><th>Giorno</th><th>Aperture</th><th>PWA</th><th>Browser</th></tr>'.$rows.'</table>'
      .'<form method="post"><input type="hidden" name="action" value="rotate_read_token"><button>Genera nuovo token report quotidiano</button></form>'
      .'<form method="post"><input type="hidden" name="action" value="logout"><button>Esci</button></form>');
}

if ($_SERVER['REQUEST_METHOD'] === 'POST' && strpos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== false) handle_post();
handle_get();
