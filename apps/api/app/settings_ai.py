import base64
import hashlib
import os
from urllib.parse import urlsplit, urlunsplit

import httpx
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from .config import AI_API_KEY, AI_BASE_URL, AI_CREDENTIAL_SECRET, AI_MODEL
from .db import pool
from .errors import ApiError
from .utils import js_iso

_encryption_key = hashlib.sha256(AI_CREDENTIAL_SECRET.encode("utf-8")).digest()


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _unb64url(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def encrypt_secret(value: str) -> str:
    if not value:
        return ""
    iv = os.urandom(12)
    payload = AESGCM(_encryption_key).encrypt(iv, value.encode("utf-8"), None)
    ciphertext, tag = payload[:-16], payload[-16:]
    return f"{_b64url(iv)}.{_b64url(tag)}.{_b64url(ciphertext)}"


def decrypt_secret(value: str) -> str:
    if not value:
        return ""
    parts = value.split(".")
    if len(parts) != 3:
        return ""
    iv, tag, ciphertext = (_unb64url(part) for part in parts)
    return AESGCM(_encryption_key).decrypt(iv, ciphertext + tag, None).decode("utf-8")


async def get_ai_configuration(user_id: str) -> dict:
    row = await pool.fetchrow("SELECT base_url, api_key_encrypted, model, updated_at FROM ai_settings WHERE user_id = $1", user_id)
    if row is None:
        return {"baseUrl": AI_BASE_URL, "apiKey": AI_API_KEY, "model": AI_MODEL, "source": "environment", "updatedAt": None}
    return {
        "baseUrl": row["base_url"],
        "apiKey": decrypt_secret(row["api_key_encrypted"]),
        "model": row["model"],
        "source": "user",
        "updatedAt": js_iso(row["updated_at"]),
    }


def public_ai_settings(configuration: dict) -> dict:
    return {
        "baseUrl": configuration["baseUrl"],
        "model": configuration["model"],
        "hasApiKey": bool(configuration["apiKey"]),
        "source": configuration["source"],
        "updatedAt": configuration["updatedAt"],
    }


async def save_ai_settings(user_id: str, base_url: str, model: str, api_key=None, clear_api_key=None) -> dict:
    current = await get_ai_configuration(user_id)
    if clear_api_key:
        resolved_key = ""
    elif api_key is not None:
        resolved_key = api_key
    else:
        resolved_key = current["apiKey"]
    row = await pool.fetchrow(
        """
        INSERT INTO ai_settings (user_id, base_url, api_key_encrypted, model) VALUES ($1, $2, $3, $4)
        ON CONFLICT (user_id) DO UPDATE SET base_url = EXCLUDED.base_url, api_key_encrypted = EXCLUDED.api_key_encrypted,
          model = EXCLUDED.model, updated_at = now()
        RETURNING updated_at
        """,
        user_id,
        base_url,
        encrypt_secret(resolved_key),
        model,
    )
    return {"baseUrl": base_url, "model": model, "hasApiKey": bool(resolved_key), "source": "user", "updatedAt": js_iso(row["updated_at"])}


async def reset_ai_settings(user_id: str) -> dict:
    await pool.execute("DELETE FROM ai_settings WHERE user_id = $1", user_id)
    return public_ai_settings(await get_ai_configuration(user_id))


def resolve_ai_base_url(base_url: str) -> str:
    parts = urlsplit(base_url)
    hostname = (parts.hostname or "").lower()
    if os.environ.get("DOCKER_CONTAINER") == "true" and hostname in ("localhost", "127.0.0.1", "::1"):
        netloc = "host.docker.internal" + (f":{parts.port}" if parts.port else "")
        parts = parts._replace(netloc=netloc)
    return urlunsplit(parts).rstrip("/")


async def fetch_ai_models(user_id: str, base_url: str, api_key=None) -> list[str]:
    current = await get_ai_configuration(user_id)
    credential = api_key if api_key is not None else current["apiKey"]
    target = resolve_ai_base_url(base_url)
    headers = {"authorization": f"Bearer {credential}"} if credential else {}
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            response = await client.get(f"{target}/models", headers=headers)
    except httpx.HTTPError as error:
        raise ApiError(502, f"无法连接模型服务 {target}：{error or '网络连接失败'}") from None
    if response.status_code >= 400:
        hint = "，请检查 API Key" if response.status_code in (401, 403) else "，请检查 Base URL 是否包含正确的 /v1 路径" if response.status_code == 404 else ""
        raise ApiError(502, f"模型列表请求失败 ({response.status_code}){hint}")
    try:
        payload = response.json()
    except ValueError:
        payload = None
    if not isinstance(payload, dict):
        raise ApiError(502, "服务返回成功，但没有可用模型")
    models: list[str] = []
    seen: set[str] = set()
    for item in payload.get("data") or []:
        if isinstance(item, dict) and isinstance(item.get("id"), str) and item["id"] not in seen:
            seen.add(item["id"])
            models.append(item["id"])
    for item in payload.get("models") or []:
        if isinstance(item, dict) and isinstance(item.get("name"), str) and item["name"] not in seen:
            seen.add(item["name"])
            models.append(item["name"])
    models = sorted(model for model in models if model)
    if not models:
        raise ApiError(502, "服务返回成功，但没有可用模型")
    return models[:200]
