import json
import os
import sqlite3
import uuid

from config import DATA_DIR, firebase_credentials_present


class LocalFirestoreError(RuntimeError):
    pass


def _conn():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    c = sqlite3.connect(DATA_DIR / "recomiendo.db")
    c.row_factory = sqlite3.Row
    return c


def init_schema():
    with _conn() as c:
        c.execute(
            "CREATE TABLE IF NOT EXISTS docs ("
            " path TEXT NOT NULL,"
            " doc_id TEXT NOT NULL,"
            " data TEXT NOT NULL,"
            " seq INTEGER PRIMARY KEY AUTOINCREMENT,"
            " UNIQUE(path, doc_id))"
        )


init_schema()


def _full_path(parent_path, doc_id):
    return f"{parent_path}/{doc_id}" if parent_path else ""


class DocSnapshot:
    def __init__(self, doc_id, data):
        self.id = doc_id
        self._data = data
        self.exists = data is not None

    def to_dict(self):
        import copy

        return copy.deepcopy(self._data) if self._data is not None else None


class QueryResult(list):
    pass


class DocRef:
    def __init__(self, client, parent_path, doc_id):
        self._client = client
        self.parent_path = parent_path
        self.id = doc_id
        self.path = _full_path(parent_path, doc_id)

    def get(self):
        row = self._client._fetch_one(self.path)
        return DocSnapshot(self.id, json.loads(row["data"]) if row else None)

    def set(self, data, merge=False):
        with self._client._connect() as c:
            existing = c.execute(
                "SELECT data FROM docs WHERE path = ?", (self.path,)
            ).fetchone()
            if existing and merge:
                merged = {**json.loads(existing["data"]), **data}
                c.execute(
                    "UPDATE docs SET data = ? WHERE path = ?",
                    (json.dumps(merged), self.path),
                )
            else:
                c.execute(
                    "INSERT INTO docs (path, doc_id, data) VALUES (?, ?, ?)"
                    " ON CONFLICT(path, doc_id) DO UPDATE SET data = excluded.data",
                    (self.path, self.id, json.dumps(data)),
                )

    def update(self, changes):
        snap = self.get()
        if not snap.exists:
            raise LocalFirestoreError(f"document {self.path} not found")
        merged = {**snap.to_dict(), **changes}
        with self._client._connect() as c:
            c.execute(
                "UPDATE docs SET data = ? WHERE path = ?", (json.dumps(merged), self.path)
            )

    def delete(self):
        with self._client._connect() as c:
            c.execute("DELETE FROM docs WHERE path = ?", (self.path,))
            like_prefix = self.path + "/"
            c.execute("DELETE FROM docs WHERE path LIKE ?", (like_prefix + "%",))

    def collection(self, name):
        return CollectionRef(self._client, self.path, name)


class CollectionRef:
    def __init__(self, client, parent_path, name):
        self._client = client
        self.parent_path = parent_path
        self.name = name
        self.collection_path = f"{parent_path}/{name}" if parent_path else name

    def document(self, doc_id=None):
        return DocRef(self._client, self.collection_path, doc_id or uuid.uuid4().hex)

    def add(self, data):
        ref = self.document()
        ref.set(data)
        return (None, ref)

    def stream(self):
        return self._query([])

    def where(self, field, op, value):
        return Query(self._client, self.collection_path, [(field, op, value)])

    def limit(self, n):
        q = Query(self._client, self.collection_path, [])
        q._limit = n
        return q

    def _query(self, filters, limit_n=None):
        rows = self._client._fetch_collection(self.collection_path)
        out = []
        for row in rows:
            data = json.loads(row["data"])
            ok = True
            for field, op, value in filters:
                actual = data.get(field)
                if op == "==":
                    ok = actual == value
                elif op == "array-contains":
                    ok = isinstance(actual, list) and value in actual
                else:
                    raise LocalFirestoreError(f"operador no soportado: {op}")
                if not ok:
                    break
            if ok:
                out.append(DocSnapshot(row["doc_id"], data))
                if limit_n is not None and len(out) >= limit_n:
                    break
        return QueryResult(out)


class Query:
    def __init__(self, client, collection_path, filters):
        self._client = client
        self._collection_path = collection_path
        self._filters = list(filters)
        self._limit_n = None

    def where(self, field, op, value):
        self._filters.append((field, op, value))
        return self

    def limit(self, n):
        self._limit_n = n
        return self

    def get(self):
        parts = self._collection_path.rsplit("/", 1)
        parent = parts[0] if len(parts) > 1 else ""
        name = parts[-1]
        return CollectionRef(self._client, parent, name)._query(
            self._filters, self._limit_n
        )

    def stream(self):
        return self.get()


class LocalClient:
    def _connect(self):
        return _conn()

    def _fetch_one(self, path):
        with _conn() as c:
            return c.execute("SELECT * FROM docs WHERE path = ?", (path,)).fetchone()

    def _fetch_collection(self, collection_path):
        prefix = collection_path + "/"
        with _conn() as c:
            return c.execute(
                "SELECT * FROM docs WHERE path LIKE ? ORDER BY seq",
                (prefix + "%",),
            ).fetchall()

    def collection(self, name):
        return CollectionRef(self, "", name)


_client = None


def get_local_client():
    global _client
    if _client is None:
        _client = LocalClient()
    return _client


def get_db():
    if os.environ.get("FORCE_FIRESTORE") == "1" or firebase_credentials_present():
        try:
            import firebase_admin
            from firebase_admin import credentials, firestore

            try:
                firebase_admin.get_app()
            except ValueError:
                cred_path = os.environ.get("GOOGLE_APPLICATION_CREDENTIALS", "")
                if cred_path and os.path.exists(cred_path):
                    cred = credentials.Certificate(cred_path)
                elif SERVICE_ACCOUNT.exists():
                    cred = credentials.Certificate(str(SERVICE_ACCOUNT))
                else:
                    cred = credentials.ApplicationDefault()
                firebase_admin.initialize_app(cred)
            return firestore.client()
        except Exception as e:
            raise LocalFirestoreError(
                f"No se pudo iniciar Firebase: {e}. "
                "Revisá serviceAccountKey.json o usá modo local (borrá la credencial)."
            )
    return get_local_client()
