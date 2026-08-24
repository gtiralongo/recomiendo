import hashlib
import re
import secrets
import sqlite3

from flask import Blueprint, current_app, jsonify, request

from config import DATA_DIR
from fb import _conn

auth_local_bp = Blueprint("auth_local", __name__)

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def init_auth_schema():
    with _conn() as c:
        c.execute(
            "CREATE TABLE IF NOT EXISTS accounts ("
            " uid TEXT PRIMARY KEY,"
            " email TEXT UNIQUE NOT NULL,"
            " pw_hash TEXT NOT NULL,"
            " salt TEXT NOT NULL)"
        )
        c.execute(
            "CREATE TABLE IF NOT EXISTS sessions ("
            " token TEXT PRIMARY KEY,"
            " uid TEXT NOT NULL,"
            " created_at TEXT DEFAULT CURRENT_TIMESTAMP)"
        )


init_auth_schema()


def hash_password(password, salt):
    return hashlib.pbkdf2_hmac(
        "sha256", password.encode(), bytes.fromhex(salt), 120_000
    ).hex()


def create_session(uid):
    token = secrets.token_hex(32)
    with _conn() as c:
        c.execute("INSERT INTO sessions (token, uid) VALUES (?, ?)", (token, uid))
    return token


def lookup_token(token):
    if not token or len(token) != 64:
        return None
    try:
        with _conn() as c:
            row = c.execute(
                "SELECT a.uid, a.email FROM sessions s"
                " JOIN accounts a ON a.uid = s.uid WHERE s.token = ?",
                (token,),
            ).fetchone()
    except sqlite3.OperationalError:
        return None
    return (row["uid"], row["email"]) if row else None


def account_response(uid, email, token=None):
    data = {"uid": uid, "email": email}
    if token:
        data["token"] = token
    return jsonify(data)


@auth_local_bp.post("/auth/register")
def register():
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    if not EMAIL_RE.match(email):
        return jsonify(error="Email inválido", code="auth/invalid-email"), 400
    if len(password) < 6:
        return jsonify(error="La contraseña debe tener al menos 6 caracteres", code="auth/weak-password"), 400
    salt = secrets.token_hex(16)
    pw_hash = hash_password(password, salt)
    uid = secrets.token_hex(16)
    try:
        with _conn() as c:
            c.execute(
                "INSERT INTO accounts (uid, email, pw_hash, salt) VALUES (?, ?, ?, ?)",
                (uid, email, pw_hash, salt),
            )
    except sqlite3.IntegrityError:
        return jsonify(error="Ese email ya está registrado.", code="auth/email-already-in-use"), 409
    current_app.logger.info("Cuenta local creada: %s", email)
    return account_response(uid, email, create_session(uid)), 201


@auth_local_bp.post("/auth/login")
def login():
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    with _conn() as c:
        row = c.execute(
            "SELECT * FROM accounts WHERE email = ?", (email,)
        ).fetchone()
    if not row or not secrets.compare_digest(row["pw_hash"], hash_password(password, row["salt"])):
        return jsonify(error="Email o contraseña incorrectos.", code="auth/invalid-credential"), 401
    return account_response(row["uid"], row["email"], create_session(row["uid"]))
