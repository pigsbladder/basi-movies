#!/usr/bin/env python3
"""
radarr_import.py
────────────────
Bulk-adds movies from movies.json into Radarr via the Radarr API v3.

Features:
  • Time-window mode: only runs between configured hours (e.g. 11pm–4am)
  • Progress saving: resumes exactly where it left off on next run
  • Rate limiting: configurable delay between API calls
  • Dry-run mode: test without adding anything

USAGE:
  python3 radarr_import.py

SCHEDULING (Mac — run once a night, script handles the window):
  crontab -e
  0 23 * * * /usr/bin/python3 /path/to/radarr_import.py >> /path/to/radarr_import.log 2>&1
"""

import json
import time
import urllib.request
import urllib.error
import urllib.parse
import os
import sys
from datetime import datetime

# ─── CONFIG ────────────────────────────────────────────────────────────────────

RADARR_URL      = 'http://localhost:7878'       # Radarr address (localhost since it's on your Mac)
API_KEY         = 'YOUR_RADARR_API_KEY'         # Radarr → Settings → General → API Key
QUALITY_PROFILE = 1                             # Run with SHOW_CONFIG=True first to find your ID
ROOT_FOLDER     = '/movies'                     # Your Radarr root folder path

# Time window: script will only run (and auto-stop) within these hours
# Set both to None to disable the window and run anytime
TIME_WINDOW_START = 23    # 11:00 PM  (24h format)
TIME_WINDOW_END   = 4     # 4:00 AM

# How long to wait between API calls (seconds). 0.3 = 300ms, ~3 movies/sec
DELAY_SECONDS = 0.3

# When True: prints what it WOULD do without actually adding to Radarr
DRY_RUN = False

# When True: prints your quality profile IDs and root folders, then exits
SHOW_CONFIG = False

# Trigger Radarr to search/download immediately after adding each movie.
# ⚠️  WARNING: Setting True will start downloading 862 movies right away.
# Leave False — you can trigger searches manually in Radarr, or in batches.
SEARCH_ON_ADD = False

# ─── PATHS ─────────────────────────────────────────────────────────────────────

SCRIPT_DIR    = os.path.dirname(os.path.abspath(__file__))
DATA_FILE     = os.path.join(SCRIPT_DIR, '..', 'data', 'movies.json')
PROGRESS_FILE = os.path.join(SCRIPT_DIR, '..', 'logs', 'radarr_progress.json')
LOG_FILE      = os.path.join(SCRIPT_DIR, '..', 'logs', 'radarr_import.log')

# ─── HELPERS ───────────────────────────────────────────────────────────────────

def log(msg):
    line = f"[{datetime.now().strftime('%Y-%m-%d %H:%M:%S')}] {msg}"
    print(line, flush=True)
    os.makedirs(os.path.dirname(LOG_FILE), exist_ok=True)
    with open(LOG_FILE, 'a') as f:
        f.write(line + '\n')

def in_time_window():
    """Returns True if current time is within the configured run window."""
    if TIME_WINDOW_START is None or TIME_WINDOW_END is None:
        return True
    hour = datetime.now().hour
    if TIME_WINDOW_START > TIME_WINDOW_END:
        # Window spans midnight (e.g. 23 → 4)
        return hour >= TIME_WINDOW_START or hour < TIME_WINDOW_END
    else:
        return TIME_WINDOW_START <= hour < TIME_WINDOW_END

def radarr_request(method, endpoint, data=None):
    """Make a request to the Radarr API. Returns (status_code, response_dict)."""
    url = RADARR_URL.rstrip('/') + endpoint
    headers = {
        'X-Api-Key': API_KEY,
        'Content-Type': 'application/json',
    }
    body = json.dumps(data).encode('utf-8') if data else None
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return resp.status, json.loads(resp.read().decode('utf-8'))
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode('utf-8'))
        except Exception:
            return e.code, {}
    except Exception as e:
        return 0, {'error': str(e)}

def load_progress():
    """Load set of already-processed movie IDs from disk."""
    if os.path.exists(PROGRESS_FILE):
        with open(PROGRESS_FILE) as f:
            return set(json.load(f).get('done', []))
    return set()

def save_progress(done_ids):
    """Persist processed movie IDs to disk."""
    os.makedirs(os.path.dirname(PROGRESS_FILE), exist_ok=True)
    with open(PROGRESS_FILE, 'w') as f:
        json.dump({'done': list(done_ids), 'updated': datetime.now().isoformat()}, f)

# ─── SHOW CONFIG ───────────────────────────────────────────────────────────────

def show_config():
    print("\n=== Checking Radarr connection... ===")
    code, status = radarr_request('GET', '/api/v3/system/status')
    if code != 200:
        print(f"ERROR: Cannot connect to Radarr at {RADARR_URL}")
        print(f"  → Check RADARR_URL and API_KEY in this script")
        print(f"  → Response: {code} {status}")
        return

    print(f"Connected to Radarr v{status.get('version', '?')}\n")

    print("=== QUALITY PROFILES ===")
    _, profiles = radarr_request('GET', '/api/v3/qualityprofile')
    for p in profiles:
        print(f"  ID: {p['id']}  →  {p['name']}")

    print("\n=== ROOT FOLDERS ===")
    _, folders = radarr_request('GET', '/api/v3/rootfolder')
    for f in folders:
        print(f"  {f['path']}  (free: {f.get('freeSpace', 0) // 1_000_000_000:.0f} GB)")

    print("\nSet QUALITY_PROFILE and ROOT_FOLDER above, then set SHOW_CONFIG = False.")

# ─── MAIN ──────────────────────────────────────────────────────────────────────

def main():
    if SHOW_CONFIG:
        show_config()
        return

    # ── Check time window ──────────────────────────────────────────────────────
    if not in_time_window():
        if TIME_WINDOW_START is not None:
            log(f"Outside time window ({TIME_WINDOW_START}:00–{TIME_WINDOW_END}:00). Exiting.")
        return

    log("=" * 50)
    log("Radarr Import started")
    if TIME_WINDOW_START is not None:
        log(f"Time window: {TIME_WINDOW_START}:00 – {TIME_WINDOW_END}:00")
    log(f"Dry run: {'YES' if DRY_RUN else 'NO'}")
    log(f"Search on add: {'YES' if SEARCH_ON_ADD else 'NO'}")

    # ── Validate connection ────────────────────────────────────────────────────
    code, status = radarr_request('GET', '/api/v3/system/status')
    if code != 200:
        log(f"ERROR: Cannot connect to Radarr at {RADARR_URL}  (HTTP {code})")
        log("  → Set SHOW_CONFIG = True to diagnose the connection")
        return
    log(f"Connected to Radarr v{status.get('version', '?')}")

    # ── Load existing Radarr movies (skip duplicates) ──────────────────────────
    _, existing = radarr_request('GET', '/api/v3/movie')
    existing_tmdb = {m['tmdbId'] for m in (existing or [])}
    log(f"Radarr already has {len(existing_tmdb)} movies — will skip these")

    # ── Load movies.json ───────────────────────────────────────────────────────
    with open(DATA_FILE) as f:
        movies = json.load(f)
    log(f"Loaded {len(movies)} movies from movies.json")

    # ── Load progress (resume support) ────────────────────────────────────────
    done_ids = load_progress()
    remaining = [m for m in movies if m['id'] not in done_ids]
    if done_ids:
        log(f"Resuming — {len(done_ids)} already processed, {len(remaining)} remaining")
    log("-" * 50)

    # ── Process ───────────────────────────────────────────────────────────────
    stats = {'added': 0, 'skipped': 0, 'not_found': 0, 'error': 0}
    total = len(remaining)

    for idx, movie in enumerate(remaining, 1):
        # Check time window on each iteration — stop gracefully if window ends
        if not in_time_window():
            log("-" * 50)
            log(f"Time window ended. Stopping after {idx - 1}/{total} movies this session.")
            log(f"Progress saved — run again tomorrow night to continue.")
            save_progress(done_ids)
            break

        title = movie.get('displayTitle') or movie.get('title', '')
        year  = movie.get('year', '')
        movie_id = movie['id']

        # Lookup in Radarr
        query = urllib.parse.quote(f"{title} {year}".strip())
        code, results = radarr_request('GET', f'/api/v3/movie/lookup?term={query}')

        if code != 200 or not results:
            log(f"[{idx}/{total}] NOT FOUND: {title} ({year})")
            stats['not_found'] += 1
            done_ids.add(movie_id)
            save_progress(done_ids)
            time.sleep(DELAY_SECONDS)
            continue

        # Best match: prefer exact year, fall back to first result
        match = next((r for r in results if r.get('year') == year), results[0])
        tmdb_id = match.get('tmdbId')

        if not tmdb_id:
            log(f"[{idx}/{total}] NO TMDB ID: {title} ({year})")
            stats['error'] += 1
            done_ids.add(movie_id)
            save_progress(done_ids)
            time.sleep(DELAY_SECONDS)
            continue

        # Skip if already in Radarr
        if tmdb_id in existing_tmdb:
            log(f"[{idx}/{total}] ALREADY EXISTS: {title} ({year}) [tmdb:{tmdb_id}]")
            stats['skipped'] += 1
            done_ids.add(movie_id)
            save_progress(done_ids)
            time.sleep(DELAY_SECONDS)
            continue

        # Add to Radarr
        payload = {
            'title':            match['title'],
            'year':             match.get('year'),
            'tmdbId':           tmdb_id,
            'qualityProfileId': QUALITY_PROFILE,
            'rootFolderPath':   ROOT_FOLDER,
            'monitored':        True,
            'images':           match.get('images', []),
            'addOptions':       {'searchForMovie': SEARCH_ON_ADD},
        }

        if DRY_RUN:
            log(f"[{idx}/{total}] DRY RUN — would add: {title} ({year}) [tmdb:{tmdb_id}]")
            stats['added'] += 1
        else:
            code, result = radarr_request('POST', '/api/v3/movie', payload)
            if code in (200, 201):
                log(f"[{idx}/{total}] ADDED: {title} ({year}) [tmdb:{tmdb_id}]")
                stats['added'] += 1
                existing_tmdb.add(tmdb_id)
            elif code == 400:
                # Radarr returns 400 if movie already exists
                err = result[0].get('errorMessage', '') if isinstance(result, list) else str(result)
                log(f"[{idx}/{total}] SKIPPED (exists): {title} ({year}) — {err}")
                stats['skipped'] += 1
            else:
                log(f"[{idx}/{total}] ERROR ({code}): {title} ({year}) — {result}")
                stats['error'] += 1

        done_ids.add(movie_id)
        # Save progress every 10 movies (not every single one, for speed)
        if idx % 10 == 0:
            save_progress(done_ids)

        time.sleep(DELAY_SECONDS)

    else:
        # Loop completed without break = all movies processed
        save_progress(done_ids)
        log("-" * 50)
        log("=== ALL DONE — every movie has been processed ===")
        # Clean up progress file since we're done
        if os.path.exists(PROGRESS_FILE):
            os.remove(PROGRESS_FILE)
            log("Progress file removed (run complete).")

    log(f"  Added:      {stats['added']}")
    log(f"  Skipped:    {stats['skipped']}")
    log(f"  Not found:  {stats['not_found']}")
    log(f"  Errors:     {stats['error']}")
    log(f"  Log file:   {LOG_FILE}")


if __name__ == '__main__':
    main()
