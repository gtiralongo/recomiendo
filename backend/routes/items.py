import secrets
from datetime import datetime, timezone

from flask import Blueprint, g, jsonify, request

from auth_middleware import find_user_by_username, require_auth
from config import ITEM_TYPES, STATUSES, VISIBILITIES
from fb import get_db

items_bp = Blueprint("items", __name__)

COMMON_FIELDS = {"type", "title", "description", "genre", "year", "poster_url", "rating",
                 "status", "favorite", "visibility", "where_to_watch", "duration_min"}
TYPE_FIELDS = {
    "movie": {"director", "cast"},
    "series": {"seasons", "episodes"},
    "event": {"event_date", "venue", "city", "ticket_url"},
    "book": {"author", "pages"},
}


def now_iso():
    return datetime.now(timezone.utc).isoformat()


def serialize(doc):
    data = doc.to_dict() or {}
    data.pop("share_token", None)
    for key in ("created_at", "updated_at"):
        val = data.get(key)
        if hasattr(val, "isoformat"):
            data[key] = val.isoformat()
    data["id"] = doc.id
    return data


def validate_payload(data, partial=False):
    item_type = data.get("type")
    if not partial:
        if item_type not in ITEM_TYPES:
            return "Tipo de item inválido"
        title = (data.get("title") or "").strip()
        if not title:
            return "El título es obligatorio"
    elif item_type is not None and item_type not in ITEM_TYPES:
        return "Tipo de item inválido"
    if data.get("status") and data["status"] not in STATUSES:
        return "Estado inválido"
    if data.get("visibility") and data["visibility"] not in VISIBILITIES:
        return "Visibilidad inválida"
    rating = data.get("rating")
    if rating is not None and rating != "":
        try:
            r = float(rating)
            if not 0 <= r <= 10:
                raise ValueError
            data["rating"] = r
        except (TypeError, ValueError):
            return "La puntuación debe ser un número entre 0 y 10"
    year = data.get("year")
    if year not in (None, ""):
        try:
            data["year"] = int(year)
        except (TypeError, ValueError):
            return "El año debe ser un número"
    duration = data.get("duration_min")
    if duration not in (None, ""):
        try:
            data["duration_min"] = int(duration)
        except (TypeError, ValueError):
            return "La duración debe ser un número de minutos"
    pages = data.get("pages")
    if pages not in (None, ""):
        try:
            data["pages"] = int(pages)
        except (TypeError, ValueError):
            return "Las páginas deben ser un número"
    wtw = data.get("where_to_watch")
    if wtw is not None and not isinstance(wtw, str):
        return "where_to_watch debe ser texto"
    allowed = COMMON_FIELDS | TYPE_FIELDS.get(data.get("type") or "", set())
    clean = {k: v for k, v in data.items() if k in allowed}
    return clean


@items_bp.get("")
@require_auth
def list_items():
    db = get_db()
    q = db.collection("users").document(g.uid).collection("items")
    t = request.args.get("type")
    status = request.args.get("status")
    search = (request.args.get("q") or "").strip().lower()
    fav = request.args.get("favorite")

    docs = q.stream()
    items = []
    for d in docs:
        item = serialize(d)
        if t and item.get("type") != t:
            continue
        if status and item.get("status") != status:
            continue
        if fav == "1" and not item.get("favorite"):
            continue
        if search and search not in (item.get("title") or "").lower():
            continue
        items.append(item)
    items.sort(key=lambda i: i.get("created_at") or "", reverse=True)
    return jsonify(items=items)


@items_bp.post("")
@require_auth
def create_item():
    data = request.get_json(silent=True) or {}
    result = validate_payload(data)
    if isinstance(result, str):
        return jsonify(error=result), 400
    db = get_db()
    payload = {
        **result,
        "status": result.get("status") or "pending",
        "favorite": bool(result.get("favorite")),
        "visibility": result.get("visibility") or "private",
        "share_token": None,
        "created_at": now_iso(),
        "updated_at": now_iso(),
    }
    ref = db.collection("users").document(g.uid).collection("items").add(payload)
    return jsonify(item={"id": ref[1].id, **payload}), 201


@items_bp.get("/<item_id>")
@require_auth
def get_item(item_id):
    doc = (
        get_db()
        .collection("users")
        .document(g.uid)
        .collection("items")
        .document(item_id)
        .get()
    )
    if not doc.exists:
        return jsonify(error="Item no encontrado"), 404
    return jsonify(item=serialize(doc))


@items_bp.patch("/<item_id>")
@require_auth
def update_item(item_id):
    data = request.get_json(silent=True) or {}
    db = get_db()
    ref = db.collection("users").document(g.uid).collection("items").document(item_id)
    snap = ref.get()
    if not snap.exists:
        return jsonify(error="Item no encontrado"), 404
    merged = {**snap.to_dict(), **data}
    result = validate_payload(merged, partial=True)
    if isinstance(result, str):
        return jsonify(error=result), 400
    allowed_keys = COMMON_FIELDS.union(
        TYPE_FIELDS.get(snap.to_dict().get("type") or "", set())
    )
    changes = {k: v for k, v in result.items() if k in allowed_keys}
    changes["updated_at"] = now_iso()
    if "visibility" in data and data["visibility"] != "link":
        changes["share_token"] = None
    ref.update(changes)
    return jsonify(item={**serialize(ref.get()), **changes})


@items_bp.delete("/<item_id>")
@require_auth
def delete_item(item_id):
    ref = (
        get_db()
        .collection("users")
        .document(g.uid)
        .collection("items")
        .document(item_id)
    )
    snap = ref.get()
    if not snap.exists:
        return jsonify(error="Item no encontrado"), 404
    token = snap.to_dict().get("share_token")
    if token:
        get_db().collection("shared_links").document(token).delete()
    ref.delete()
    return jsonify(ok=True)


@items_bp.post("/<item_id>/link")
@require_auth
def generate_share_link(item_id):
    db = get_db()
    ref = db.collection("users").document(g.uid).collection("items").document(item_id)
    snap = ref.get()
    if not snap.exists:
        return jsonify(error="Item no encontrado"), 404
    token = secrets.token_urlsafe(12)
    ref.update({"visibility": "link", "share_token": token, "updated_at": now_iso()})
    db.collection("shared_links").document(token).set(
        {"owner_uid": g.uid, "item_id": item_id, "created_at": now_iso()}
    )
    return jsonify(token=token)


@items_bp.post("/<item_id>/send")
@require_auth
def send_to_friend(item_id):
    data = request.get_json(silent=True) or {}
    username = (data.get("username") or "").strip()
    note = (data.get("note") or "").strip()[:200]
    friend = find_user_by_username(username)
    if not friend:
        return jsonify(error="No existe un usuario con ese username"), 404
    if friend["uid"] == g.uid:
        return jsonify(error="No podés enviarte un item a vos mismo"), 400

    db = get_db()
    snap = (
        db.collection("users")
        .document(g.uid)
        .collection("items")
        .document(item_id)
        .get()
    )
    if not snap.exists:
        return jsonify(error="Item no encontrado"), 404
    me_profile = db.collection("users").document(g.uid).get().to_dict() or {}
    inbox_ref = (
        db.collection("users")
        .document(friend["uid"])
        .collection("inbox")
        .add({
            "item": serialize(snap),
            "from_uid": g.uid,
            "from_username": me_profile.get("username", ""),
            "note": note,
            "created_at": now_iso(),
        })
    )
    return jsonify(inbox_id=inbox_ref[1].id), 201
