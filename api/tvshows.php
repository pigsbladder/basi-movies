<?php
/**
 * BASI Movies — TV Shows CRUD API
 * Identical to movies.php but operates on data/tvshows.json + data/tvshows.js
 *
 * GET  /api/tvshows.php           → returns full tvshows array
 * POST /api/tvshows.php           → body: {"action":"add","movie":{...}}
 *                                         {"action":"delete","id":123}
 *                                         {"action":"update","id":123,"movie":{...}}
 */

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: https://basi.onl');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

$DATA_FILE = __DIR__ . '/../data/tvshows.json';

// ── Helpers ───────────────────────────────────────────────────────────────────

function readShows($file) {
    if (!file_exists($file)) return [];
    $json = file_get_contents($file);
    $data = json_decode($json, true);
    return is_array($data) ? $data : [];
}

function writeShows($file, $shows) {
    $tmp = $file . '.tmp';
    $json = json_encode(array_values($shows), JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
    $ok = file_put_contents($tmp, $json);
    if ($ok === false) return false;
    if (!rename($tmp, $file)) return false;

    // Also regenerate tvshows.js for file:// local access
    $jsFile = dirname($file) . '/tvshows.js';
    $js = 'window.__TV__ = ' . json_encode(array_values($shows), JSON_UNESCAPED_UNICODE) . ';';
    file_put_contents($jsFile, $js); // non-fatal

    return true;
}

function sanitizeShow($raw) {
    $title = trim($raw['title'] ?? '');
    if ($title === '') return false;

    $displayTitle = trim($raw['displayTitle'] ?? $title);
    $article      = trim($raw['article'] ?? '');
    $year         = (int)($raw['year'] ?? 0);
    if ($year < 1888 || $year > 2099) return false;

    $rt_score      = trim($raw['rt_score'] ?? '');
    $rating        = in_array($raw['rating'] ?? '', ['G','PG','PG-13','R','NC-17','NR','TV-G','TV-PG','TV-14','TV-MA',''])
                        ? ($raw['rating'] ?? '') : '';
    $platform      = in_array($raw['platform'] ?? '', ['Emby','Apple TV','Fandango','Netflix','Disney+','Max','Hulu',''])
                        ? ($raw['platform'] ?? '') : '';
    // TV shows don't use local_version / movies_anywhere meaningfully
    $local_version   = in_array($raw['local_version'] ?? '', ['Yes','No','N/A'])
                        ? $raw['local_version'] : 'N/A';
    $movies_anywhere = in_array($raw['movies_anywhere'] ?? '', ['Yes','No','N/A'])
                        ? $raw['movies_anywhere'] : 'N/A';
    $format        = in_array($raw['format'] ?? '', ['4K','HD','SD',''])
                        ? ($raw['format'] ?? '') : '';
    $last_watched  = trim($raw['last_watched'] ?? '');
    if ($last_watched !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $last_watched)) {
        $last_watched = '';
    }
    $length    = trim($raw['length'] ?? ''); // e.g. "5 seasons"
    $my_rating = max(0, min(5, (int)($raw['my_rating'] ?? 0)));
    $date_added = trim($raw['date_added'] ?? '');
    if ($date_added !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $date_added)) {
        $date_added = '';
    }

    return [
        'title'           => $title,
        'displayTitle'    => $displayTitle,
        'article'         => $article,
        'year'            => $year,
        'rt_score'        => $rt_score,
        'rating'          => $rating,
        'platform'        => $platform,
        'local_version'   => $local_version,
        'movies_anywhere' => $movies_anywhere,
        'format'          => $format,
        'last_watched'    => $last_watched,
        'length'          => $length,
        'my_rating'       => $my_rating,
        'date_added'      => $date_added,
    ];
}

function respond($status, $payload) {
    http_response_code($status);
    echo json_encode($payload);
    exit;
}

// ── Router ────────────────────────────────────────────────────────────────────

$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $shows = readShows($DATA_FILE);
    respond(200, $shows);
}

if ($method === 'POST') {
    $body = json_decode(file_get_contents('php://input'), true);
    if (!$body || !isset($body['action'])) {
        respond(400, ['error' => 'Missing action']);
    }

    $shows = readShows($DATA_FILE);

    // ── ADD ──────────────────────────────────────────────────────────────────
    if ($body['action'] === 'add') {
        if (!isset($body['movie']) || !is_array($body['movie'])) {
            respond(400, ['error' => 'Missing show data']);
        }
        $clean = sanitizeShow($body['movie']);
        if (!$clean) {
            respond(400, ['error' => 'Invalid show data — check required fields (title, year)']);
        }
        $maxId = count($shows) ? max(array_column($shows, 'id')) : 0;
        $clean['id'] = $maxId + 1;
        $shows[] = $clean;
        if (!writeShows($DATA_FILE, $shows)) {
            respond(500, ['error' => 'Failed to write data file — check file permissions']);
        }
        respond(201, ['success' => true, 'show' => $clean]);
    }

    // ── DELETE ───────────────────────────────────────────────────────────────
    if ($body['action'] === 'delete') {
        $id = (int)($body['id'] ?? 0);
        if (!$id) respond(400, ['error' => 'Missing or invalid id']);
        $before = count($shows);
        $shows = array_filter($shows, fn($s) => (int)$s['id'] !== $id);
        if (count($shows) === $before) {
            respond(404, ['error' => 'Show not found']);
        }
        if (!writeShows($DATA_FILE, $shows)) {
            respond(500, ['error' => 'Failed to write data file — check file permissions']);
        }
        respond(200, ['success' => true, 'deleted' => $id]);
    }

    // ── UPDATE ───────────────────────────────────────────────────────────────
    if ($body['action'] === 'update') {
        $id = (int)($body['id'] ?? 0);
        if (!$id || !isset($body['movie'])) {
            respond(400, ['error' => 'Missing id or show data']);
        }
        $idx = null;
        foreach ($shows as $i => $s) {
            if ((int)$s['id'] === $id) { $idx = $i; break; }
        }
        if ($idx === null) respond(404, ['error' => 'Show not found']);
        $clean = sanitizeShow($body['movie']);
        if (!$clean) respond(400, ['error' => 'Invalid show data']);
        $clean['id'] = $id;
        if (empty($clean['date_added']) && !empty($shows[$idx]['date_added'])) {
            $clean['date_added'] = $shows[$idx]['date_added'];
        }
        $shows[$idx] = $clean;
        if (!writeShows($DATA_FILE, $shows)) {
            respond(500, ['error' => 'Failed to write data file']);
        }
        respond(200, ['success' => true, 'show' => $clean]);
    }

    respond(400, ['error' => 'Unknown action']);
}

respond(405, ['error' => 'Method not allowed']);
