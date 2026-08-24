from flask import Blueprint, g, jsonify, request

from auth_middleware import find_user_by_username, get_profile, require_auth
from fb import get_db

social_bp = Blueprint("social", __name__)


def friendship_id(a, b):
    return "__".join(sorted([a, b]))


@social_bp.post("/friends/request")
@require_auth
def request_friend():
    data = request.get_json(silent=True) or {}
    username = (data.get("username") or "").strip()
    target = find_user_by_username(username)
    if not target:
        return jsonify(error="No existe un usuario con ese username"), 404
    if target["uid"] == g.uid:
        return jsonify(error="No podés agregarte a vos mismo"), 400

    db = get_db()
    me_profile = get_profile(g.uid)
    if not me_profile:
        return jsonify(error="Primero configurá tu perfil con un username"), 400

    fid = friendship_id(g.uid, target["uid"])
    if db.collection("friendships").document(fid).get().exists:
        return jsonify(error="Ya son amigos"), 409

    pending = (
        db.collection("friend_requests")
        .where("from_uid", "==", g.uid)
        .where("to_uid", "==", target["uid"])
        .limit(1)
        .get()
    )
    if len(list(pending)):
        return jsonify(error="Ya enviaste una solicitud a este usuario"), 409

    ref = db.collection("friend_requests").add({
        "from_uid": g.uid,
        "from_username": me_profile.get("username"),
        "to_uid": target["uid"],
        "to_username": target.get("username"),
        "status": "pending",
    })
    return jsonify(request_id=ref[1].id), 201


@social_bp.get("/friends/requests")
@require_auth
def list_requests():
    db = get_db()
    incoming = db.collection("friend_requests").where("to_uid", "==", g.uid).stream()
    outgoing = db.collection("friend_requests").where("from_uid", "==", g.uid).stream()
    inc = [{**r.to_dict(), "id": r.id} for r in incoming]
    out = [{**r.to_dict(), "id": r.id} for r in outgoing]
    return jsonify(incoming=inc, outgoing=out)


@social_bp.post("/friends/accept")
@require_auth
def accept_request():
    data = request.get_json(silent=True) or {}
    req_id = data.get("request_id")
    db = get_db()
    req_ref = db.collection("friend_requests").document(req_id)
    snap = req_ref.get()
    if not snap.exists:
        return jsonify(error="Solicitud no encontrada"), 404
    req = snap.to_dict()
    if req["to_uid"] != g.uid:
        return jsonify(error="No autorizado"), 403
    fid = friendship_id(req["from_uid"], req["to_uid"])
    db.collection("friendships").document(fid).set({
        "users": sorted([req["from_uid"], req["to_uid"]]),
        "created_at": req.get("created_at") or "",
    })
    req_ref.delete()

    other = db.collection("users").document(req["from_uid"]).get().to_dict() or {}
    return jsonify(friend={"uid": req["from_uid"], "username": other.get("username")})


@social_bp.post("/friends/reject")
@require_auth
def reject_request():
    data = request.get_json(silent=True) or {}
    db = get_db()
    req_ref = db.collection("friend_requests").document(data.get("request_id"))
    snap = req_ref.get()
    if not snap.exists:
        return jsonify(error="Solicitud no encontrada"), 404
    if snap.to_dict()["to_uid"] != g.uid:
        return jsonify(error="No autorizado"), 403
    req_ref.delete()
    return jsonify(ok=True)


@social_bp.get("/friends")
@require_auth
def list_friends():
    db = get_db()
    fids = db.collection("friendships").where("users", "array-contains", g.uid).stream()
    friends = []
    for doc in fids:
        users = doc.to_dict()["users"]
        other_uid = users[0] if users[1] == g.uid else users[1]
        profile = db.collection("users").document(other_uid).get().to_dict() or {}
        friends.append({"uid": other_uid, "username": profile.get("username", "")})
    friends.sort(key=lambda f: f["username"])
    return jsonify(friends=friends)


@social_bp.delete("/friends/<uid>")
@require_auth
def remove_friend(uid):
    fid = friendship_id(g.uid, uid)
    get_db().collection("friendships").document(fid).delete()
    return jsonify(ok=True)


@social_bp.get("/inbox")
@require_auth
def inbox():
    docs = (
        get_db()
        .collection("users")
        .document(g.uid)
        .collection("inbox")
        .stream()
    )
    items = []
    for d in docs:
        entry = d.to_dict()
        entry["id"] = d.id
        for key in ("created_at",):
            val = entry.get(key)
            if hasattr(val, "isoformat"):
                entry[key] = val.isoformat()
        item = entry.get("item") or {}
        for key in ("created_at", "updated_at"):
            val = item.get(key)
            if hasattr(val, "isoformat"):
                item[key] = val.isoformat()
        items.append(entry)
    items.sort(key=lambda i: i.get("created_at") or "", reverse=True)
    return jsonify(items=items)


@social_bp.delete("/inbox/<entry_id>")
@require_auth
def delete_inbox_entry(entry_id):
    get_db().collection("users").document(g.uid).collection("inbox").document(
        entry_id
    ).delete()
    return jsonify(ok=True)
