import re
from urllib.parse import quote

import requests

from config import WATCH_REGION

TMDB_BASE = "https://api.themoviedb.org/3"
TMDB_IMG = "https://image.tmdb.org/t/p/w500"
TM_BASE = "https://app.ticketmaster.com/discovery/v2"
CINEMETA_BASE = "https://v3-cinemeta.strem.io"
TMAZE_BASE = "https://api.tvmaze.com"

TAG_RE = re.compile(r"<[^>]+>")
RUNTIME_HM_RE = re.compile(r"(?:(\d+)\s*h)?\s*(\d+)\s*min", re.IGNORECASE)

DETAIL_LIMIT = 8


def _tmdb_details(api_key, item_type, tmdb_id):
    base_type = "movie" if item_type == "movie" else "tv"
    try:
        details = requests.get(
            f"{TMDB_BASE}/{base_type}/{tmdb_id}",
            params={"api_key": api_key, "language": "es-ES"},
            timeout=10,
        ).json()
        providers_resp = requests.get(
            f"{TMDB_BASE}/{base_type}/{tmdb_id}/watch/providers",
            params={"api_key": api_key},
            timeout=10,
        ).json()
    except (requests.RequestException, ValueError):
        return {}

    region = (providers_resp.get("results") or {}).get(WATCH_REGION) or {}
    names = []
    for key in ("flatrate", "free", "rent", "buy"):
        for p in region.get(key) or []:
            name = p.get("provider_name")
            if name and name not in names:
                names.append(name)

    out = {"where_to_watch": ", ".join(names[:4])}
    if item_type == "movie":
        runtime = details.get("runtime")
        if runtime:
            out["duration_min"] = runtime
    else:
        if details.get("number_of_seasons"):
            out["seasons"] = details["number_of_seasons"]
        if details.get("number_of_episodes"):
            out["episodes"] = details["number_of_episodes"]
        runtimes = [t for t in (details.get("episode_run_time") or []) if t]
        if runtimes:
            out["duration_min"] = max(runtimes)
    return out


def search_tmdb(api_key, query):
    try:
        resp = requests.get(
            f"{TMDB_BASE}/search/multi",
            params={"api_key": api_key, "query": query, "language": "es-ES"},
            timeout=10,
        )
        resp.raise_for_status()
        results = resp.json().get("results", [])
    except requests.RequestException:
        return []
    out = []
    for r in results:
        if r.get("media_type") not in ("movie", "tv"):
            continue
        poster = None
        if r.get("poster_path"):
            poster = f"{TMDB_IMG}{r['poster_path']}"
        date = r.get("release_date") or r.get("first_air_date") or ""
        item = {
            "external_id": str(r.get("id")),
            "type": "movie" if r.get("media_type") == "movie" else "series",
            "title": r.get("title") or r.get("name"),
            "description": r.get("overview", ""),
            "year": int(date[:4]) if date[:4].isdigit() else None,
            "poster_url": poster,
            "rating": round(float(r.get("vote_average") or 0), 1),
        }
        out.append(item)

    for item in out[:DETAIL_LIMIT]:
        extra = _tmdb_details(api_key, item["type"], item["external_id"])
        for key, value in extra.items():
            if value:
                item[key] = value
    return out


def search_ticketmaster(api_key, query):
    try:
        resp = requests.get(
            f"{TM_BASE}/events.json",
            params={"apikey": api_key, "keyword": query, "size": 12},
            timeout=10,
        )
        resp.raise_for_status()
        embedded = (resp.json().get("_embedded") or {}).get("events", [])
    except requests.RequestException:
        return []
    out = []
    for ev in embedded:
        images = ev.get("images") or [{}]
        venue = ""
        embedded_venues = (ev.get("_embedded") or {}).get("venues") or []
        if embedded_venues:
            venue = embedded_venues[0].get("name", "")
        date = ((ev.get("dates") or {}).get("start") or {}).get("localDate")
        out.append({
            "external_id": ev.get("id"),
            "type": "event",
            "title": ev.get("name"),
            "description": "",
            "event_date": date,
            "venue": venue,
            "ticket_url": (ev.get("url") or ""),
            "poster_url": images[0].get("url"),
        })
    return out


def _parse_year(value):
    text = str(value or "")
    return int(text[:4]) if text[:4].isdigit() else None


def _parse_runtime_min(value):
    match = RUNTIME_HM_RE.search(str(value or ""))
    if not match:
        return None
    hours, minutes = int(match.group(1) or 0), int(match.group(2))
    total = hours * 60 + minutes
    return total or None


def _as_text_list(value, limit=3):
    items = value if isinstance(value, list) else [value] if value else []
    texts = [str(v).strip() for v in items if str(v or "").strip()]
    return ", ".join(texts[:limit])


def _cinemeta_details(imdb_id):
    try:
        resp = requests.get(f"{CINEMETA_BASE}/meta/movie/{imdb_id}.json", timeout=10)
        resp.raise_for_status()
        m = resp.json().get("meta") or {}
    except (requests.RequestException, ValueError):
        return {}
    out = {}
    if m.get("description"):
        out["description"] = m["description"]
    try:
        rating = float(m.get("imdbRating"))
        if 0 < rating <= 10:
            out["rating"] = round(rating, 1)
    except (TypeError, ValueError):
        pass
    minutes = _parse_runtime_min(m.get("runtime"))
    if minutes:
        out["duration_min"] = minutes
    genre = _as_text_list(m.get("genres") or m.get("genre"))
    if genre:
        out["genre"] = genre
    director = _as_text_list(m.get("director"))
    if director:
        out["director"] = director
    cast = _as_text_list(m.get("cast"), limit=5)
    if cast:
        out["cast"] = cast
    return out


def search_cinemeta(query):
    try:
        resp = requests.get(
            f"{CINEMETA_BASE}/catalog/movie/top/search={quote(query)}.json",
            timeout=10,
        )
        resp.raise_for_status()
        metas = (resp.json().get("metas") or [])[:DETAIL_LIMIT]
    except (requests.RequestException, ValueError):
        return []
    out = []
    seen = set()
    for m in metas:
        imdb_id = m.get("id")
        title = m.get("name")
        if not imdb_id or not title or title.lower() in seen:
            continue
        seen.add(title.lower())
        item = {
            "external_id": imdb_id,
            "type": "movie",
            "title": title,
            "year": _parse_year(m.get("releaseInfo")),
            "poster_url": m.get("poster") or None,
        }
        for key, value in _cinemeta_details(imdb_id).items():
            if value:
                item[key] = value
        out.append(item)
    return out


def search_tvmaze(query):
    try:
        resp = requests.get(
            f"{TMAZE_BASE}/search/shows",
            params={"q": query},
            timeout=10,
        )
        resp.raise_for_status()
        results = resp.json()[:DETAIL_LIMIT]
    except (requests.RequestException, ValueError):
        return []
    out = []
    seen = set()
    for res in results:
        show = res.get("show") or {}
        name = show.get("name")
        if not name or name.lower() in seen:
            continue
        seen.add(name.lower())
        image = (show.get("image") or {})
        item = {
            "external_id": f"tvmaze-{show.get('id')}",
            "type": "series",
            "title": name,
            "description": TAG_RE.sub("", show.get("summary") or "").strip(),
            "year": _parse_year(show.get("premiered")),
            "poster_url": image.get("original") or image.get("medium"),
        }
        rating = (show.get("rating") or {}).get("average")
        try:
            rating = float(rating)
            if 0 < rating <= 10:
                item["rating"] = round(rating, 1)
        except (TypeError, ValueError):
            pass
        genre = _as_text_list(show.get("genres"))
        if genre:
            item["genre"] = genre
        minutes = show.get("runtime")
        if minutes:
            item["duration_min"] = minutes
        network = (show.get("network") or {}).get("name") or (show.get("webChannel") or {}).get("name")
        if network:
            item["where_to_watch"] = network
        out.append(item)
    return out


def search_openlibrary(query):
    try:
        resp = requests.get(
            "https://openlibrary.org/search.json",
            params={
                "q": query,
                "limit": DETAIL_LIMIT,
                "fields": "key,title,author_name,first_publish_year,cover_i,subject,publisher,number_of_pages_median",
            },
            timeout=10,
        )
        resp.raise_for_status()
        docs = resp.json().get("docs", [])[:DETAIL_LIMIT]
    except (requests.RequestException, ValueError):
        return []
    out = []
    seen = set()
    for doc in docs:
        title = doc.get("title")
        if not title or title.lower() in seen:
            continue
        seen.add(title.lower())
        author = _as_text_list(doc.get("author_name"))
        cover_i = doc.get("cover_i")
        item = {
            "external_id": doc.get("key", ""),
            "type": "book",
            "title": title,
            "year": doc.get("first_publish_year"),
            "poster_url": f"https://covers.openlibrary.org/b/id/{cover_i}-L.jpg" if cover_i else None,
        }
        if not item["poster_url"] and doc.get("cover_edition_key"):
            item["poster_url"] = (
                f"https://covers.openlibrary.org/b/olid/{doc['cover_edition_key']}-L.jpg"
            )
        if author:
            item["author"] = author
        pages = doc.get("number_of_pages_median")
        if pages:
            item["pages"] = pages
        subjects = doc.get("subject") or []
        if subjects:
            item["genre"] = ", ".join(subjects[:2])
        out.append(item)
    return out
