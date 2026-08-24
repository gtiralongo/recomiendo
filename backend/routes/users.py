from flask import Blueprint, g, jsonify, request

from auth_middleware import get_profile, require_auth
from fb import get_db

users_bp = Blueprint("users", __name__)


@users_bp.get("/me")
@require_auth
def me():
    db = get_db()
    profile = get_profile(g.uid)
    user = db.collection("users").document(g.uid).get()
    email = None
    if user.exists:
        email = user.to_dict().get("email")
    email = email or getattr(g, "email", None)
    return jsonify(profile=profile, uid=g.uid, email=email)


@users_bp.post("/me")
@require_auth
def upsert_me():
    data = request.get_json(silent=True) or {}
    username = (data.get("username") or "").strip()
    if not 3 <= len(username) <= 24:
        return jsonify(error="El username debe tener entre 3 y 24 caracteres"), 400
    db = get_db()
    ref = db.collection("users").document(g.uid)
    snap = ref.get()
    existing = (
        db.collection("users")
        .where("username_lower", "==", username.lower())
        .limit(1)
        .get()
    )
    if any(d.id != g.uid for d in existing):
        return jsonify(error="Ese username ya está en uso"), 409

    existing_data = snap.to_dict() or {}
    payload = {
        "username": username,
        "username_lower": username.lower(),
        "bio": (data.get("bio") if data.get("bio") is not None else existing_data.get("bio", ""))[:200] or "",
        "is_public": bool(data.get("is_public", existing_data.get("is_public", False))),
        "email": getattr(g, "email", None) or existing_data.get("email"),
    }
    ref.set(payload, merge=True)
    return jsonify(profile=payload)
