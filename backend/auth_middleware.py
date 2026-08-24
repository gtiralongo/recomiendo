from functools import wraps

from flask import g, jsonify, request

from config import local_auth_enabled
from fb import get_db

try:
    from firebase_admin import auth as fb_auth

    _HAS_FIREBASE = True
except Exception:
    _HAS_FIREBASE = False


def require_auth(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        header = request.headers.get("Authorization", "")
        if not header.startswith("Bearer "):
            return jsonify(error="Falta el token de acceso"), 401
        token = header.split(" ", 1)[1]

        if local_auth_enabled():
            from routes.auth_local import lookup_token

            found = lookup_token(token)
            if found:
                g.uid, g.email = found
                return fn(*args, **kwargs)
            return jsonify(error="Token inválido o expirado"), 401

        if not _HAS_FIREBASE:
            return jsonify(error="Backend sin soporte de Firebase"), 500
        try:
            decoded = fb_auth.verify_id_token(token)
        except Exception:
            return jsonify(error="Token inválido o expirado"), 401
        g.uid = decoded["uid"]
        g.email = decoded.get("email")
        return fn(*args, **kwargs)

    return wrapper


def get_profile(uid):
    doc = get_db().collection("users").document(uid).get()
    return doc.to_dict() if doc.exists else None


def find_user_by_username(username):
    q = (
        get_db()
        .collection("users")
        .where("username_lower", "==", username.strip().lower())
        .limit(1)
        .get()
    )
    for doc in q:
        data = doc.to_dict()
        data["uid"] = doc.id
        return data
    return None
