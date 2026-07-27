<?php
/**
 * radarr_import.php
 * Bulk-adds all movies from movies.json into Radarr via the Radarr API v3.
 *
 * USAGE:
 *   1. Fill in your config below (Radarr URL, API key, quality profile, root folder)
 *   2. Run once via browser or CLI: php radarr_import.php
 *   3. Check radarr_import.log for results
 *
 * HOW IT WORKS:
 *   For each movie → lookup by title+year → grab TMDB ID → POST to Radarr
 *   Skips movies already in Radarr. Logs everything to radarr_import.log.
 */

// ─── CONFIG ────────────────────────────────────────────────────────────────────
$RADARR_URL      = 'http://YOUR_RADARR_HOST:7878';   // e.g. http://192.168.1.10:7878
$API_KEY         = 'YOUR_RADARR_API_KEY';             // Radarr → Settings → General → API Key
$QUALITY_PROFILE = 1;                                 // Run getProfiles() below to find your profile ID
$ROOT_FOLDER     = '/movies';                         // Your Radarr root folder path
$DELAY_MS        = 300;                               // Milliseconds between API calls (be nice to Radarr)
$DRY_RUN         = false;                             // Set true to test without actually adding movies
// ───────────────────────────────────────────────────────────────────────────────

$DATA_FILE = __DIR__ . '/../data/movies.json';
$LOG_FILE  = __DIR__ . '/../logs/radarr_import.log';

// Make sure logs directory exists
if (!is_dir(dirname($LOG_FILE))) {
    mkdir(dirname($LOG_FILE), 0755, true);
}

// ─── HELPERS ───────────────────────────────────────────────────────────────────

function log_msg($msg) {
    global $LOG_FILE;
    $line = '[' . date('Y-m-d H:i:s') . '] ' . $msg . "\n";
    file_put_contents($LOG_FILE, $line, FILE_APPEND);
    echo $line;
    // Flush output so browser shows progress in real-time
    if (ob_get_level()) ob_flush();
    flush();
}

function radarr_get($endpoint) {
    global $RADARR_URL, $API_KEY;
    $url = rtrim($RADARR_URL, '/') . $endpoint;
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER     => ["X-Api-Key: $API_KEY"],
        CURLOPT_TIMEOUT        => 15,
    ]);
    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($response === false || $httpCode >= 400) return null;
    return json_decode($response, true);
}

function radarr_post($endpoint, $data) {
    global $RADARR_URL, $API_KEY;
    $url = rtrim($RADARR_URL, '/') . $endpoint;
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_POST           => true,
        CURLOPT_POSTFIELDS     => json_encode($data),
        CURLOPT_HTTPHEADER     => [
            "X-Api-Key: $API_KEY",
            "Content-Type: application/json",
        ],
        CURLOPT_TIMEOUT        => 15,
    ]);
    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return ['code' => $httpCode, 'body' => json_decode($response, true)];
}

// ─── HELPER: Print your quality profile IDs (run once to find the right ID) ───
function getProfiles() {
    $profiles = radarr_get('/api/v3/qualityprofile');
    if (!$profiles) { echo "Could not connect to Radarr. Check URL and API key.\n"; return; }
    echo "\n=== QUALITY PROFILES ===\n";
    foreach ($profiles as $p) {
        echo "  ID: {$p['id']}  Name: {$p['name']}\n";
    }
    echo "\n=== ROOT FOLDERS ===\n";
    $folders = radarr_get('/api/v3/rootfolder');
    foreach ($folders as $f) {
        echo "  Path: {$f['path']}\n";
    }
    echo "\nSet \$QUALITY_PROFILE and \$ROOT_FOLDER in the config above, then set SHOW_CONFIG=false.\n";
}

// ─── STEP 0: Show config info if requested ─────────────────────────────────────
define('SHOW_CONFIG', false); // Set to true to print profiles/folders then exit
if (SHOW_CONFIG) {
    getProfiles();
    exit;
}

// ─── STEP 1: Validate connection ───────────────────────────────────────────────
log_msg("=== Radarr Import Started ===");
log_msg("Dry run: " . ($DRY_RUN ? 'YES' : 'NO'));

$status = radarr_get('/api/v3/system/status');
if (!$status) {
    log_msg("ERROR: Cannot connect to Radarr at $RADARR_URL — check URL and API key.");
    exit(1);
}
log_msg("Connected to Radarr v{$status['version']}");

// ─── STEP 2: Get existing movies (to skip duplicates) ──────────────────────────
$existing = radarr_get('/api/v3/movie');
$existingTmdbIds = [];
if ($existing) {
    foreach ($existing as $m) {
        $existingTmdbIds[$m['tmdbId']] = true;
    }
}
log_msg("Radarr already has " . count($existingTmdbIds) . " movies — will skip these.");

// ─── STEP 3: Load movies.json ──────────────────────────────────────────────────
$movies = json_decode(file_get_contents($DATA_FILE), true);
if (!$movies) {
    log_msg("ERROR: Could not read movies.json");
    exit(1);
}
log_msg("Loaded " . count($movies) . " movies from movies.json");
log_msg("---");

// ─── STEP 4: Process each movie ────────────────────────────────────────────────
$stats = ['added' => 0, 'skipped' => 0, 'not_found' => 0, 'error' => 0];

foreach ($movies as $i => $movie) {
    $title   = $movie['displayTitle'] ?? $movie['title'];
    $year    = $movie['year'] ?? '';
    $num     = $i + 1;
    $total   = count($movies);

    // Search Radarr for this movie
    $query  = urlencode($title . ($year ? " $year" : ''));
    $results = radarr_get("/api/v3/movie/lookup?term=$query");

    if (!$results || count($results) === 0) {
        log_msg("[$num/$total] NOT FOUND: $title ($year)");
        $stats['not_found']++;
        usleep($DELAY_MS * 1000);
        continue;
    }

    // Pick the best match: prefer exact year match
    $match = null;
    foreach ($results as $r) {
        if (isset($r['year']) && $r['year'] == $year) {
            $match = $r;
            break;
        }
    }
    // Fall back to first result if no year match
    if (!$match) $match = $results[0];

    $tmdbId = $match['tmdbId'] ?? null;
    if (!$tmdbId) {
        log_msg("[$num/$total] NO TMDB ID: $title ($year)");
        $stats['error']++;
        usleep($DELAY_MS * 1000);
        continue;
    }

    // Skip if already in Radarr
    if (isset($existingTmdbIds[$tmdbId])) {
        log_msg("[$num/$total] ALREADY EXISTS: $title ($year) [tmdb:$tmdbId]");
        $stats['skipped']++;
        usleep($DELAY_MS * 1000);
        continue;
    }

    // Add to Radarr
    $payload = [
        'title'            => $match['title'],
        'year'             => $match['year'],
        'tmdbId'           => $tmdbId,
        'qualityProfileId' => (int)$QUALITY_PROFILE,
        'rootFolderPath'   => $ROOT_FOLDER,
        'monitored'        => true,
        'addOptions'       => [
            'searchForMovie' => false, // Set true to immediately trigger a search/download
        ],
        // Carry over your poster/images if available
        'images'           => $match['images'] ?? [],
    ];

    if ($DRY_RUN) {
        log_msg("[$num/$total] DRY RUN — would add: $title ($year) [tmdb:$tmdbId]");
        $stats['added']++;
    } else {
        $result = radarr_post('/api/v3/movie', $payload);
        if ($result['code'] === 201 || $result['code'] === 200) {
            log_msg("[$num/$total] ADDED: $title ($year) [tmdb:$tmdbId]");
            $stats['added']++;
        } elseif ($result['code'] === 400 && isset($result['body'][0]['errorMessage'])) {
            // Radarr returns 400 if movie already exists
            log_msg("[$num/$total] SKIPPED (exists): $title ($year) [tmdb:$tmdbId]");
            $stats['skipped']++;
        } else {
            $err = json_encode($result['body'] ?? 'unknown error');
            log_msg("[$num/$total] ERROR ($result[code]): $title ($year) — $err");
            $stats['error']++;
        }
    }

    usleep($DELAY_MS * 1000);
}

// ─── STEP 5: Summary ───────────────────────────────────────────────────────────
log_msg("---");
log_msg("=== DONE ===");
log_msg("  Added:      {$stats['added']}");
log_msg("  Skipped:    {$stats['skipped']}");
log_msg("  Not found:  {$stats['not_found']}");
log_msg("  Errors:     {$stats['error']}");
log_msg("Full log saved to: $LOG_FILE");
