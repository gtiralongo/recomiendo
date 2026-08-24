from flask import Blueprint, jsonify

from fb import get_db

public_bp = Blueprint("public", __name__)


def clean_item(doc):
    data = doc.to_dict() or {}
    data.pop("share_token", None)
    for key in ("created_at", "updated_at"):
        val = data.get(key)
        if hasattr(val, "isoformat"):
            data[key] = val.isoformat()
    data["id"] = doc.id
    return data


@public_bp.get("/s/<token>")
def shared_item(token):
    db = get_db()
    link = db.collection("shared_links").document(token).get()
    if not link.exists:
        return jsonify(error="Este link ya no es válido"), 410
    link_data = link.to_dict()
    doc = (
        db.collection("users")
        .document(link_data["owner_uid"])
        .collection("items")
        .document(link_data["item_id"])
        .get()
    )
    if not doc.exists:
        return jsonify(error="Este item fue eliminado por su dueño"), 410
    owner = db.collection("users").document(link_data["owner_uid"]).get().to_dict() or {}
    return jsonify(item=clean_item(doc), shared_by=owner.get("username", ""))


@public_bp.get("/u/<username>")
def public_profile(username):
    db = get_db()
    found = (
        db.collection("users")
        .where("username_lower", "==", username.lower())
        .limit(1)
        .get()
    )
    user_doc = None
    for d in found:
        user_doc = d
        break
    if user_doc is None:
        return jsonify(error="Usuario no encontrado"), 404
    profile = user_doc.to_dict()
    items = []
    if profile.get("is_public") or False:
        q = (
            db.collection("users")
            .document(user_doc.id)
            .collection("items")
            .where("visibility", "==", "public")
            .stream()
        )
        items = [clean_item(d) for d in q]
        items.sort(key=lambda i: i.get("created_at") or "", reverse=True)
    return jsonify(profile={
        "username": profile.get("username"),
        "bio": profile.get("bio", ""),
        "is_public": bool(profile.get("is_public")),
    }, items=items)
