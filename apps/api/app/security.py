import base64
import hashlib
import hmac
import json
import secrets
import time

from .config import JWT_SECRET, JWT_TTL_SECONDS
from .errors import ApiError


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _unb64url(value: str) -> bytes:
    padding = "=" * (-len(value) % 4)
    return base64.urlsafe_b64decode(value + padding)


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1, dklen=64)
    return f"{salt}:{digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    parts = (stored or "").split(":")
    if len(parts) != 2 or not parts[0] or not parts[1]:
        return False
    salt, key = parts
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1, dklen=64)
    try:
        expected = bytes.fromhex(key)
    except ValueError:
        return False
    return hmac.compare_digest(digest, expected)


def issue_token(user_id: str, email: str) -> str:
    header = _b64url(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode("utf-8"))
    now = int(time.time())
    payload = _b64url(json.dumps({"sub": user_id, "email": email, "iat": now, "exp": now + JWT_TTL_SECONDS}, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{header}.{payload}".encode("ascii")
    signature = _b64url(hmac.new(JWT_SECRET.encode("utf-8"), signing_input, hashlib.sha256).digest())
    return f"{header}.{payload}.{signature}"


def verify_token(token: str) -> dict:
    parts = (token or "").split(".")
    if len(parts) != 3:
        raise ApiError(401, "请重新登录")
    header, payload, signature = parts
    signing_input = f"{header}.{payload}".encode("ascii")
    expected = _b64url(hmac.new(JWT_SECRET.encode("utf-8"), signing_input, hashlib.sha256).digest())
    if not hmac.compare_digest(expected, signature):
        raise ApiError(401, "请重新登录")
    try:
        claims = json.loads(_unb64url(payload))
    except (ValueError, json.JSONDecodeError):
        raise ApiError(401, "请重新登录") from None
    if not isinstance(claims, dict) or not claims.get("sub"):
        raise ApiError(401, "请重新登录")
    expires = claims.get("exp")
    if isinstance(expires, (int, float)) and expires < time.time():
        raise ApiError(401, "请重新登录")
    return claims
