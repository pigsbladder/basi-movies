<?php
/**
 * BASI Movies — CRUD API
 * Handles add, delete, and update operations on data/movies.json
 *
 * GET  /api/movies.php           → returns full movies array
 * POST /api/movies.php           → body: {"action":"add","movie":{...}}
 *                                         {"action":"delete","id":123}
 */

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: https://basi.onl');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

// Path to the JSON data file (relative to this script: ../data/movies.json)
$DATA_FILE = __DIR__ . '/../data/movies.json';

// ── Helpers ───────────────────────────────────────────────────────────────────

function readMovies($file) {
    if (!file_exists($file)) return [];
    $json = file_get_contents($file);
    $data = json_decode($json, true);
    return is_array($data) ? $data : [];
}

function writeMovies($file, $movies) {
    // Write movies.json atomically using a temp file + rename
    $tmp = $file . '.tmp';
    $json = json_encode(array_values($movies), JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
    $ok  = file_put_contents($tmp, $json);
    if ($ok === false) return false;
    if (!rename($tmp, $file)) return false;

    // Also regenerate movies.js so file:// local access stays in sync
    $jsFile = dirname($file) . '/movies.js';
    $js = 'window.__MOVIES__ = ' . json_encode(array_values($movies), JSON_UNESCAPED_UNICODE) . ';';
    file_put_contents($jsFile, $js); // non-fatal if it fails

    return true;
}

function sanitizeMovie($raw) {
    // Validate and sanitize all fields; return cleaned array or false on error
    $title = trim($raw['title'] ?? '');
    if ($title === '') return false;

    $displayTitle = trim($raw['displayTitle'] ?? $title);
    $article      = trim($raw['article'] ?? '');
    $year         = (int)($raw['year'] ?? 0);
    if ($year < 1888 || $year > 2099) return false;

    $rt_score      = trim($raw['rt_score'] ?? '');
    $rating        = in_array($raw['rating'] ?? '', ['G','PG','PG-13','R','NC-17','NR',''])
                        ? ($raw['rating'] ?? '') : '';
    $platform      = in_array($raw['platform'] ?? '', ['Emby','Apple TV','Fandango',''])
                        ? ($raw['platform'] ?? '') : '';
    $local_version = in_array($raw['local_version'] ?? '', ['Yes','No','N/A'])
                        ? $raw['local_version'] : 'No';
    $movies_anywhere = in_array($raw['movies_anywhere'] ?? '', ['Yes','No','N/A'])
                        ? $raw['movies_anywhere'] : 'No';
    $format        = in_array($raw['format'] ?? '', ['4K','HD','SD',''])
                        ? ($raw['format'] ?? '') : '';
    $last_watched  = trim($raw['last_watched'] ?? '');
    // Validate date format YYYY-MM-DD
    if ($last_watched !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $last_watched)) {
        $last_watched = '';
    }
    $length    = trim($raw['length'] ?? '');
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

// GET → return the full list
if ($method === 'GET') {
    $movies = readMovies($DATA_FILE);
    respond(200, $movies);
}

// POST → add or delete
if ($method === 'POST') {
    $body = json_decode(file_get_contents('php://input'), true);
    if (!$body || !isset($body['action'])) {
        respond(400, ['error' => 'Missing action']);
    }

    $movies = readMovies($DATA_FILE);

    // ── ADD ──────────────────────────────────────────────────────────────────
    if ($body['action'] === 'add') {
        if (!isset($body['movie']) || !is_array($body['movie'])) {
            respond(400, ['error' => 'Missing movie data']);
        }

        $clean = sanitizeMovie($body['movie']);
        if (!$clean) {
            respond(400, ['error' => 'Invalid movie data — check required fields (title, year)']);
        }

        // Assign next ID
        $maxId = count($movies) ? max(array_column($movies, 'id')) : 0;
        $clean['id'] = $maxId + 1;

        $movies[] = $clean;

        if (!writeMovies($DATA_FILE, $movies)) {
            respond(500, ['error' => 'Failed to write data file — check file permissions']);
        }

        respond(201, ['success' => true, 'movie' => $clean]);
    }

    // ── DELETE ───────────────────────────────────────────────────────────────
    if ($body['action'] === 'delete') {
        $id = (int)($body['id'] ?? 0);
        if (!$id) respond(400, ['error' => 'Missing or invalid id']);

        $before = count($movies);
        $movies = array_filter($movies, fn($m) => (int)$m['id'] !== $id);

        if (count($movies) === $before) {
            respond(404, ['error' => 'Movie not found']);
        }

        if (!writeMovies($DATA_FILE, $movies)) {
            respond(500, ['error' => 'Failed to write data file — check file permissions']);
        }

        respond(200, ['success' => true, 'deleted' => $id]);
    }

    // ── UPDATE (optional — for future use) ────────────────────────────────────
    if ($body['action'] === 'update') {
        $id = (int)($body['id'] ?? 0);
        if (!$id || !isset($body['movie'])) {
            respond(400, ['error' => 'Missing id or movie data']);
        }

        $idx = null;
        foreach ($movies as $i => $m) {
            if ((int)$m['id'] === $id) { $idx = $i; break; }
        }
        if ($idx === null) respond(404, ['error' => 'Movie not found']);

        $clean = sanitizeMovie($body['movie']);
        if (!$clean) respond(400, ['error' => 'Invalid movie data']);

        $clean['id'] = $id; // preserve original ID
        // Preserve date_added from stored record if not in the update payload
        if (empty($clean['date_added']) && !empty($movies[$idx]['date_added'])) {
            $clean['date_added'] = $movies[$idx]['date_added'];
        }
        $movies[$idx] = $clean;

        if (!writeMovies($DATA_FILE, $movies)) {
            respond(500, ['error' => 'Failed to write data file']);
        }

        respond(200, ['success' => true, 'movie' => $clean]);
    }

    respond(400, ['error' => 'Unknown action']);
}

respond(405, ['error' => 'Method not allowed']);
