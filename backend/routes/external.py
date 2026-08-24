from flask import Blueprint, jsonify, request

from config import TICKETMASTER_API_KEY, TMDB_API_KEY
from services.external_apis import (
    search_cinemeta,
    search_openlibrary,
    search_ticketmaster,
    search_tmdb,
    search_tvmaze,
)

external_bp = Blueprint("external", __name__)


@external_bp.get("/search")
def search():
    query = (request.args.get("q") or "").strip()
    kind = request.args.get("type", "all")
    configured = {
        "tmdb": bool(TMDB_API_KEY),
        "ticketmaster": bool(TICKETMASTER_API_KEY),
        "free_sources": True,
    }
    if len(query) < 2:
        return jsonify(results=[], configured=configured)

    results = []
    if TMDB_API_KEY and kind in ("all", "movie", "series"):
        results.extend(search_tmdb(TMDB_API_KEY, query))
    else:
        if kind in ("all", "movie"):
            results.extend(search_cinemeta(query))
        if kind in ("all", "series"):
            results.extend(search_tvmaze(query))
    if kind in ("all", "book"):
        results.extend(search_openlibrary(query))
    if TICKETMASTER_API_KEY and kind in ("all", "event"):
        results.extend(search_ticketmaster(TICKETMASTER_API_KEY, query))
    return jsonify(results=results, configured=configured)
