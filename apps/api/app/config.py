import os
from pathlib import Path


def _load_env_files() -> None:
    """按 Node dotenv 的语义加载 .env：不覆盖已有环境变量。"""
    for candidate in (Path.cwd() / ".env", Path.cwd().parent.parent / ".env"):
        if not candidate.is_file():
            continue
        for raw in candidate.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key = key.strip()
            if key.startswith("export "):
                key = key[len("export "):].strip()
            if not key or key in os.environ:
                continue
            os.environ[key] = value.strip().strip('"').strip("'")


_load_env_files()


def _env(name: str, default: str) -> str:
    value = os.environ.get(name)
    return value if value else default


if os.environ.get("APP_ENV") == "production" and not os.environ.get("JWT_SECRET"):
    raise RuntimeError("生产环境必须设置 JWT_SECRET")

_database_url = _env("DATABASE_URL", "postgresql://vitafold:vitafold@localhost:5433/vitafold")
_jwt_secret = _env("JWT_SECRET", "vitafold-local-development-secret-change-me")

DATABASE_URL = _database_url
JWT_SECRET = _jwt_secret
JWT_TTL_SECONDS = 7 * 24 * 60 * 60
PORT = int(_env("API_PORT", "3001"))
RENDER_URL = _env("RENDER_URL", "http://localhost:4100").rstrip("/")
API_ORIGIN = _env("API_ORIGIN", "http://localhost:3001")
WEB_ORIGINS = _env("WEB_ORIGIN", "http://localhost:3000").split(",")
AI_BASE_URL = _env("AI_BASE_URL", "https://api.openai.com/v1")
AI_API_KEY = os.environ.get("AI_API_KEY", "")
AI_MODEL = _env("AI_MODEL", "gpt-4o-mini")
AI_CREDENTIAL_SECRET = _env("AI_CREDENTIAL_SECRET", _jwt_secret)
LOCAL_STORAGE_DIR = os.environ.get("LOCAL_STORAGE_DIR") or str(Path.cwd() / ".." / ".." / ".data" / "uploads")

S3 = {
    "endpoint": os.environ.get("S3_ENDPOINT") or None,
    "region": _env("S3_REGION", "us-east-1"),
    "bucket": os.environ.get("S3_BUCKET", ""),
    "access_key_id": os.environ.get("S3_ACCESS_KEY_ID", ""),
    "secret_access_key": os.environ.get("S3_SECRET_ACCESS_KEY", ""),
    "force_path_style": os.environ.get("S3_FORCE_PATH_STYLE", "true") != "false",
}
