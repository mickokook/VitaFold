import json

from fastapi import Header

from .db import json_param, pool
from .errors import ApiError
from .schemas import normalize_document, normalize_revision, normalize_version
from .security import verify_token
from .utils import js_iso


async def current_user_id(authorization: str | None) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise ApiError(401, "请重新登录")
    claims = verify_token(authorization[7:].strip())
    row = await pool.fetchrow("SELECT id FROM users WHERE id = $1", claims["sub"])
    if row is None:
        raise ApiError(401, "账号不存在或已删除")
    return row["id"]


def to_user(row) -> dict:
    return {"id": row["id"], "email": row["email"], "name": row["name"], "createdAt": js_iso(row["created_at"])}


async def user_by_id(user_id: str) -> dict:
    row = await pool.fetchrow("SELECT * FROM users WHERE id = $1", user_id)
    if row is None:
        raise ApiError(404, "账号不存在")
    return to_user(row)


def version_from_row(document) -> dict:
    raw = json.loads(document) if isinstance(document, str) else document
    return normalize_version(raw)


def revision_from_row(row) -> dict:
    snapshot = row["snapshot"]
    return normalize_revision({
        "id": row["id"],
        "versionId": row["version_id"],
        "branchId": row["branch_id"],
        "parentId": row["parent_id"],
        "mergeParentId": row["merge_parent_id"],
        "label": row["label"],
        "snapshot": json.loads(snapshot) if isinstance(snapshot, str) else snapshot,
        "createdAt": js_iso(row["created_at"]),
    })


async def get_library(user_id: str) -> dict:
    row = await pool.fetchrow("SELECT document FROM libraries WHERE user_id = $1", user_id)
    if row is None:
        raise ApiError(404, "资料库不存在")
    document = row["document"]
    return normalize_document(json.loads(document) if isinstance(document, str) else document)


async def save_library(user_id: str, library) -> dict:
    document = normalize_document(library)
    await pool.execute(
        "UPDATE libraries SET document = $2, updated_at = now() WHERE user_id = $1", user_id, json_param(document)
    )
    return document


async def get_version(user_id: str, version_id: str) -> dict:
    row = await pool.fetchrow("SELECT document FROM versions WHERE id = $1 AND user_id = $2", version_id, user_id)
    if row is None:
        raise ApiError(404, "投递版本不存在")
    return version_from_row(row["document"])


async def require_user(authorization: str | None = Header(default=None)) -> str:
    return await current_user_id(authorization)
