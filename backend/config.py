import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(os.path.dirname(os.path.abspath(__file__))).parent
load_dotenv(ROOT / ".env")

PORT = int(os.environ.get("PORT", "5000"))
ALLOWED_ORIGINS = os.environ.get("ALLOWED_ORIGINS", "*")
TMDB_API_KEY = os.environ.get("TMDB_API_KEY", "")
TICKETMASTER_API_KEY = os.environ.get("TICKETMASTER_API_KEY", "")

DATA_DIR = ROOT / "data"
SERVICE_ACCOUNT = ROOT / "backend" / "serviceAccountKey.json"
AUTH_MODE = os.environ.get("AUTH_MODE", "auto")
WATCH_REGION = os.environ.get("WATCH_REGION", "AR")


def firebase_credentials_present():
    cred_path = os.environ.get("GOOGLE_APPLICATION_CREDENTIALS", "")
    return bool((cred_path and os.path.exists(cred_path)) or SERVICE_ACCOUNT.exists())


def local_auth_enabled():
    if AUTH_MODE == "local":
        return True
    if AUTH_MODE == "firebase":
        return False
    return not firebase_credentials_present()


ITEM_TYPES = ("movie", "series", "event", "book")
STATUSES = ("pending", "watching", "done")
VISIBILITIES = ("private", "link", "public")
