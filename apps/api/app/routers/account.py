import asyncio

from fastapi import APIRouter, Depends

from ..db import pool
from ..deps import get_library, require_user, user_by_id, version_from_row
from ..storage import delete_file
from ..utils import js_iso

router = APIRouter(dependencies=[Depends(require_user)])


@router.get("/account/export")
async def export_account(user_id: str = Depends(require_user)):
    user = await user_by_id(user_id)
    library = await get_library(user_id)
    versions = await pool.fetch("SELECT document FROM versions WHERE user_id = $1", user_id)
    files = await pool.fetch("SELECT id, filename, mime, size, created_at FROM files WHERE user_id = $1", user_id)
    return {
        "user": user,
        "library": library,
        "versions": [version_from_row(row["document"]) for row in versions],
        "files": [
            {
                "id": row["id"],
                "filename": row["filename"],
                "mime": row["mime"],
                "size": str(row["size"]),
                "created_at": js_iso(row["created_at"]),
            }
            for row in files
        ],
    }


@router.delete("/account")
async def delete_account(user_id: str = Depends(require_user)):
    files = await pool.fetch("SELECT storage_key FROM files WHERE user_id = $1", user_id)
    await pool.execute("DELETE FROM users WHERE id = $1", user_id)
    await asyncio.gather(*[delete_file(row["storage_key"]) for row in files])
    return {"ok": True}
